// MCP server for Blockout Studio. Plain Node, nothing to install.
// It starts the desktop app with a debugging port on this computer only, and drives the same functions its buttons use.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { homedir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import * as page from './page.mjs';

const given = process.env.BLOCKOUT_PLUGIN_DATA, DATA = given && !given.includes('${') ? given : path.join(homedir(), '.blockout-studio-plugin');
const STATE = path.join(DATA, 'state.json'), SITE = 'https://github.com/mauimauricio83/blockout-studio';
const sleep = (n) => new Promise((r) => setTimeout(r, n));
const readState = () => { try { return JSON.parse(readFileSync(STATE, 'utf8')); } catch { return {}; } };
const writeState = (o) => { mkdirSync(DATA, { recursive: true }); writeFileSync(STATE, JSON.stringify({ ...readState(), ...o })); };

// ---------- the app ----------
function findApp() {
  const set = process.env.BLOCKOUT_APP || readState().app; if (set && existsSync(set)) return set;
  const home = path.join(process.env.LOCALAPPDATA || '', 'Blockout Studio');
  try {
    const all = readdirSync(home).filter((d) => d.startsWith('app-')).map((d) => path.join(home, d, 'Blockout Studio.exe')).filter(existsSync);
    return all.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
  } catch { return null; }
}
let ws = null, serial = 0, starting = null; const waiting = new Map();
const pageAt = async (port) => { const r = await fetch(`http://127.0.0.1:${port}/json`, { signal: AbortSignal.timeout(1500) }); return (await r.json()).find((x) => x.type === 'page' && x.url.includes('app.html')); };
const freePort = () => new Promise((ok, no) => { const s = createServer(); s.on('error', no); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
function connect(url) {
  return new Promise((ok, no) => {
    const s = new WebSocket(url);
    s.onopen = () => { ws = s; ok(); }; s.onerror = () => no(new Error('Could not reach Blockout Studio.'));
    s.onmessage = (m) => { const d = JSON.parse(m.data); waiting.get(d.id)?.(d); waiting.delete(d.id); };
    s.onclose = () => { if (ws === s) ws = null; for (const f of waiting.values()) f({ error: { message: 'Blockout Studio was closed.' } }); waiting.clear(); };
  });
}
async function start() {
  if (process.platform !== 'win32') throw new Error('Blockout Studio only runs on Windows, so this plugin has to run on a Windows computer.');
  const { port: last } = readState(); let p = null;
  if (last) try { p = await pageAt(last); } catch { /* not running any more */ }
  if (!p) {
    const app = findApp(); if (!app) throw new Error(`Blockout Studio was not found. Download "Blockout Studio.exe" from ${SITE} and open it once, or call open_app with app_path set to where the .exe is.`);
    const port = await freePort(), env = { ...process.env, BLOCKOUT_DATA: path.join(DATA, 'profile') }; delete env.ELECTRON_RUN_AS_NODE; mkdirSync(env.BLOCKOUT_DATA, { recursive: true });
    const child = spawn(app, [`--remote-debugging-port=${port}`, '--remote-debugging-address=127.0.0.1'], { env, detached: true, stdio: 'ignore' }); let bad = null; child.on('error', (e) => { bad = e; }); child.unref();
    for (let i = 0; i < 180 && !p && !bad; i++) { await sleep(250); try { p = await pageAt(port); } catch { /* still starting */ } }
    if (bad) throw new Error(`Blockout Studio could not be started. ${bad.message}`); if (!p) throw new Error('Blockout Studio did not start in time. If a window of it that Claude opened is still there, close it and try again.');
    writeState({ port });
  }
  await connect(p.webSocketDebuggerUrl);
  for (let i = 0; i < 80; i++) { if (await raw('!!window.blockout?.S.project').catch(() => false)) return; await sleep(250); }
  throw new Error('Blockout Studio opened but did not finish loading.');
}
const ready = async () => { if (ws?.readyState === 1) return; await (starting ||= start().finally(() => { starting = null; })); };
const send = (method, params = {}) => new Promise((ok, no) => { if (ws?.readyState !== 1) return no(new Error('Blockout Studio was closed.')); const id = ++serial; waiting.set(id, (d) => (d.error ? no(new Error(d.error.message)) : ok(d.result))); ws.send(JSON.stringify({ id, method, params })); });
async function raw(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
  if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception?.description || r.exceptionDetails.text).split('\n')[0].replace(/^(Uncaught )?Error: /, ''));
  return r.result.value;
}
const call = async (fn, ...args) => { await ready(); return raw(`(${fn})(...${JSON.stringify(args)})`); };
const after = async (fn, ...args) => { await call(fn, ...args); return page.text(await call(page.inspect)); };
// Large results stay in the page and come over in pieces.
async function fetchBlob(key) {
  const parts = [], size = await call((k) => window.__out[k].size, key), step = 3e6;
  for (let i = 0; i < size; i += step) parts.push(Buffer.from(await call(async (k, a, b) => { const u = new Uint8Array(await window.__out[k].slice(a, b).arrayBuffer()); let s = ''; for (let j = 0; j < u.length; j += 32768) s += String.fromCharCode(...u.subarray(j, j + 32768)); return btoa(s); }, key, i, i + step), 'base64'));
  await call((k) => { delete window.__out[k]; }, key); return Buffer.concat(parts);
}

// ---------- files ----------
const full = (p, ext, what) => {
  if (typeof p !== 'string' || !path.isAbsolute(p)) throw new Error(`${what} must be a full path such as C:\\Users\\me\\Videos\\shot${ext}.`);
  return p.toLowerCase().endsWith(ext) ? path.normalize(p) : path.normalize(p) + ext;
};
const mayWrite = (files, overwrite) => {
  for (const f of files) { if (!existsSync(path.dirname(f))) throw new Error(`The folder ${path.dirname(f)} does not exist.`); if (existsSync(f) && !overwrite) throw new Error(`${f} already exists. Choose another name, or set overwrite if the user agreed to replace it.`); }
};
const mustExist = (p) => { if (typeof p !== 'string' || !path.isAbsolute(p) || !existsSync(p)) throw new Error(`No file at ${p}. Give a full path.`); return path.normalize(p); };

// ---------- long jobs ----------
let job = null;
const busy = () => { if (job && !job.done) throw new Error(`Still busy with: ${job.name}. Use job_status to wait for it.`); };
function run(name, progress, work) { busy(); job = { name, progress, done: false, since: Date.now() }; const j = job; work().then((v) => { j.result = v; }, (e) => { j.error = e.message; }).finally(() => { j.done = true; }); return watch(); }
async function watch(secs = 45) {
  if (!job) return 'Nothing has been started.'; const j = job, end = Date.now() + secs * 1000; while (!j.done && Date.now() < end) await sleep(200);
  if (!j.done) return `Still working on: ${j.name} (${Math.round((Date.now() - j.since) / 1000)} s so far). ${await j.progress().catch(() => '')}\nCall job_status to keep waiting.`;
  if (j.error) throw new Error(j.error); return j.result;
}
const setFile = async (selector, file) => { const { root } = await send('DOM.getDocument'), { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector }); await send('DOM.setFileInputFiles', { nodeId, files: [file] }); };

// ---------- tools ----------
const vec = { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 };
const layer = {
  type: 'object', required: ['name'], description: 'Finds the layer with this name and changes it, or makes it if kind is given and no layer has the name.',
  properties: {
    name: { type: 'string' }, kind: { enum: ['person', 'box', 'sphere', 'cylinder', 'cone', 'card', 'ramp', 'stairs', 'text', 'null', 'camera', 'sun', 'spot', 'point', 'chair', 'stool', 'table', 'roundtable', 'desk', 'sofa', 'armchair', 'bed', 'shelf', 'door', 'doorway', 'window', 'arch', 'pillar', 'fence', 'awning', 'house', 'tower', 'car', 'van', 'bus', 'bicycle', 'motorbike', 'lamppost', 'trafficlight', 'tree', 'pine', 'bush', 'bench', 'boat', 'cup', 'bottle', 'gun', 'rifle', 'sword', 'umbrella', 'phone', 'suitcase', 'dog', 'cat', 'horse', 'bird'], description: 'The names after point are library objects made at their real size; leave size out to keep it.' },
    rename: { type: 'string' }, remove: { type: 'boolean' },
    label: { type: 'string', description: 'Text printed on the figure or object, usually in capitals.' }, text: { type: 'string', description: 'For kind text.' },
    color: { type: 'string', description: '#rrggbb' }, size: { ...vec, description: 'Shapes: width, height, depth in metres. The position is the middle of the base.' }, height: { type: 'number', description: 'People: height in metres. Text: letter height.' },
    body: { enum: ['simple', 'posed'], description: 'People: simple is a plain block with a head, posed has arms and legs. Use simple when people run, jump, slide, fight or do other fast action: it gives the video model the path, timing and lean, and the prompt describes the limbs, which looks more natural. Use posed when an exact pose or gesture matters. New people are posed if this is left out.' },
    pose: { enum: Object.keys(page.POSES) }, face_travel: { type: 'boolean', description: 'Turn to face the direction of travel.' }, walk_style: { enum: ['natural', 'confident', 'tired', 'sneak', 'march', 'limp'], description: 'How posed people walk.' }, walk_cycle: { type: 'boolean', description: 'People walk or run by themselves when they move. On by default.' }, always_run: { type: 'boolean', description: 'People run even at walking speed, for a slow jog or slow motion.' },
    aim: { type: 'string', description: 'Cameras, sun and spots: name of the layer to keep in view, "point" to use the poi property, or "free" for a camera turned by its rotation property.' }, aim_height: { type: 'number' },
    parent: { type: ['string', 'null'], description: 'Name of a layer to attach to. Its position is then relative to that layer.' },
    from: { type: 'number', description: 'Second at which the layer appears. Two cameras with different from/to make a cut.' }, to: { type: ['number', 'null'], description: 'Second at which it disappears, or null for the end.' }, visible: { type: 'boolean' },
    props: { type: 'object', description: 'Property name to a fixed value, or to a list of keyframes [{"t":0,"v":[0,0,0],"ease":"ease"}]. A list replaces all keyframes of that property. Eases: linear, ease (stops at the key), easeIn, easeOut, smooth (passes through), hold. For a special move to the next keyframe add "curve" (sine, quad, cubic, quart, quint, expo, circ, back, bounce, elastic), and optionally "direction" (in, out, both) and "strength" (percent). People have sit, 0 standing to 100 seated, for both kinds of body.' },
  },
};
const scene = {
  name: { type: 'string' }, seconds: { type: 'number' }, fps: { type: 'number' }, vertical: { type: 'boolean', description: '720x1280 instead of 1280x720.' },
  target: { enum: ['none', 'seedance2', 'wanvace', 'wan5b'], description: 'Fits frame rate and length to the video model and warns about its limits.' },
  set: { type: 'object', description: 'Surroundings: set ("none", "floor", "room"), width, depth, height, and the values ambient, background, floor, grid, and speed. speed is percent of normal for the whole scene, camera included, and can be a list of keyframes: use it for slow motion and time ramps instead of slowing every layer. Keyframe times stay in timeline seconds; the video gets longer or shorter.' }, lines: { type: 'array', description: 'All dialogue of the shot; replaces the lines there were. It goes into the prompt, and there is a warning if a line does not fit its time or crosses a cut.', items: { type: 'object', required: ['who', 'text', 'at'], properties: { who: { type: 'string', description: 'Name of the person layer, or Voice-over.' }, text: { type: 'string' }, delivery: { type: 'string', description: 'How it is said, such as: whispering, or firm and declarative.' }, at: { type: 'number', description: 'Timeline second at which it starts.' }, to: { type: 'number', description: 'Leave out to fit the words.' } } } }, layers: { type: 'array', items: layer },
};
const capturing = (what, fn, a) => run(what, () => call(page.captureProgress), async () => { await call(fn, a); for (;;) { await sleep(400); const s = await call(page.captureProgress); if (s === null) break; } const said = await call(() => document.querySelector('.toast')?.textContent || ''); if (/^(Could not|Capture cancelled|There is too little)/.test(said)) throw new Error(said); return `${said}\n\n${page.text(await call(page.inspect))}`; });
const T = {
  open_app: ['Open Blockout Studio, or bring back the window Claude opened. The other tools open it by themselves; use this to check that it works or to say where the .exe is.', { app_path: { type: 'string' } }, [], async (a) => { if (a.app_path) writeState({ app: mustExist(a.app_path) }); await ready(); return page.text(await call(page.inspect)); }],
  new_scene: ['Start a new blockout from a description of its layers. It begins with "Camera 1", a sun and a floor, so change "Camera 1" and add the rest. Metres and seconds; y is up; the default camera stands at z = 7 and looks towards z = 0; people face +z (rotation y 0), so 90 faces +x and 180 faces away. Replaces the open scene, which undo brings back.', scene, ['layers'], async (a) => { busy(); await ready(); return after(page.build, a, page.POSES, true); }],
  edit_scene: ['Change the open shot: add, change or remove layers, or change its length, frame rate or surroundings. Only what is given changes. One undo step.', scene, [], async (a) => { busy(); return after(page.build, a, page.POSES, false); }],
  get_scene: ['Read the open scene: layers, values, keyframes, warnings for the target model, and a draft prompt that describes the action and the camera.', { layer: { type: 'string', description: 'Only this layer, with every value.' } }, [], async (a) => page.text(await call(page.inspect, a.layer))],
  preview: ['See the shot: frames at the given seconds (up to 12) in one picture. Look before exporting, and check framing, facing and timing.', { times: { type: 'array', items: { type: 'number' }, maxItems: 12, description: 'Timeline seconds, like keyframes.' }, look: { enum: ['full', 'clean', 'depth'] } }, [], async (a) => { busy(); const r = await call(page.sheet, a.times?.length ? a.times : null, a.look || 'full'); return [{ type: 'image', data: r.data, mimeType: 'image/jpeg' }, { type: 'text', text: `Frames at ${r.times.map((t) => t.toFixed(2)).join(', ')} s, left to right, top to bottom.` }]; }],
  undo: ['Undo the last change, or redo it.', { redo: { type: 'boolean' } }, [], async (a) => { busy(); return after(page.step, a.redo ? 1 : -1); }],
  shots: ['Work with several shots in one project: open one, or add one after the open shot.', { action: { enum: ['open', 'add_blank', 'add_copy', 'add_continuing'], description: 'add_continuing starts from the last frame of the open shot.' }, number: { type: 'integer', description: 'For open, counted from 1.' } }, ['action'], async (a) => { busy(); return after(page.shots, a.action, a.number); }],
  use_clip: ['Load a video as the reference clip of the open shot, for capture_motion and capture_scenery, or to compare timing.', { path: { type: 'string' }, start: { type: 'number', description: 'Second of the clip to begin at.' }, match_length: { type: 'boolean', description: 'Make the shot as long as the clip (up to 60 s).' } }, ['path'], async (a) => {
    busy(); const f = mustExist(a.path); await call(() => { window.__clip = blockout.S.project.ref?.asset || null; document.querySelector('.toast')?.remove(); }); await setFile('#vfile', f);
    for (let i = 0; i < 100; i++) { await sleep(200); const s = await call(page.clipState); if (s.ok) return after(page.clipSet, a.start || 0, !!a.match_length); if (s.bad) throw new Error(s.bad); } throw new Error('The clip did not load.'); }],
  capture_motion: ['Read a person and the camera move from the reference clip and turn them into keyframes. One person at a time; several people of one clip land in the same space if each is captured in turn. Slow: often several times as long as the clip lasts. The result is an estimate, so preview it.', {
    layer: { type: 'string', description: 'Name of the person to animate. Made if it does not exist. Not needed for camera only.' }, what: { enum: ['person_and_camera', 'person_only', 'body_on_the_spot', 'camera_only'] }, who: { enum: ['largest', 'left', 'right'], description: 'Which person in the clip, by where they are at the start.' },
    limbs: { type: 'boolean', description: 'Also read arms and legs. Closer to the clip but can be jittery. Off by default, which uses the built-in walk.' }, height: { type: 'number', description: 'Height of the person in metres. It sets the scale.' }, shaky_camera: { type: 'boolean', description: 'Keep the handheld shake.' }, detail: { enum: ['few', 'balanced', 'many'] } }, [], async (a) => { busy(); await ready(); return capturing('capturing motion', page.capture, a); }],
  capture_scenery: ['Build rough grey walls, blocks and a backdrop from the background of the reference clip, where they stood in the clip. Separate from capture_motion; if that already read the camera of this clip, this is quick and lands in the same space, so capture people first. Otherwise it copies the camera move too. The camera of the clip has to travel: one that stands still or only turns gives no depth. Everything is attached to a null called Scenery, which can be moved, scaled or removed. Replaces scenery captured earlier. Rough and incomplete, so preview it.', {
    amount: { enum: ['few', 'balanced', 'many'] }, keep_camera: { type: 'boolean', description: 'Leave the shot camera as it is.' }, shaky_camera: { type: 'boolean', description: 'Keep the handheld shake when the camera move is copied.' } }, [], async (a) => { busy(); await ready(); return capturing('capturing scenery', page.scenery, a); }],
  export_video: ['Export the open shot as a 720p MP4 (H.264, no sound). Ask the user where to save unless they already said.', { path: { type: 'string', description: 'Full path of the .mp4.' }, passes: { type: 'array', items: { enum: ['full', 'clean', 'depth'] }, description: 'full has labels and grid; clean has neither; depth is grey by distance. The extra ones get _clean and _depth in their names. Default: full.' }, stills: { type: 'boolean', description: 'Also save the first and last frame as PNG, for models that take them.' }, overwrite: { type: 'boolean' } }, ['path'], async (a) => {
    busy(); const f = full(a.path, '.mp4', 'path'), base = f.slice(0, -4), passes = a.passes?.length ? [...new Set(a.passes)] : ['full'], to = (p) => (p === 'full' || passes.length === 1 ? f : `${base}_${p}.mp4`), files = passes.map(to), pics = a.stills ? [`${base}_first.png`, `${base}_last.png`] : []; mayWrite([...files, ...pics], a.overwrite); await ready();
    return run('exporting', () => call(() => window.__progress || ''), async () => { for (const p of passes) { await call(page.exportPass, p); writeFileSync(to(p), await fetchBlob('video')); } for (const [i, p] of pics.entries()) { await call(page.still, i); writeFileSync(p, await fetchBlob('still')); } const i = await call(page.inspect); return `Saved:\n${[...files, ...pics].map((x) => `${x} (${(statSync(x).size / 1e6).toFixed(1)} MB)`).join('\n')}\n${i.plays || i.seconds} s, ${i.fps} fps, ${i.size}.${i.warnings.length ? `\nWarnings: ${i.warnings.join(' ')}` : ''}\n\n${page.text(i).slice(page.text(i).lastIndexOf('Draft prompt: '))}`; }); }],
  compare_render: ['Compare a finished render with the open shot: checks its cuts against the camera cuts and its length, and can save both side by side with the sound of the render. It does not judge the acting or the look.', { path: { type: 'string', description: 'Full path of the render.' }, side_by_side: { type: 'string', description: 'Full path of an .mp4 to save the comparison to.' }, overwrite: { type: 'boolean' } }, ['path'], async (a) => {
    busy(); const f = mustExist(a.path), to = a.side_by_side && full(a.side_by_side, '.mp4', 'side_by_side'); if (to) mayWrite([to], a.overwrite); await ready(); await call(page.compareReady);
    return run('comparing', () => Promise.resolve(''), async () => { try { await setFile('#rfile', f); let r = null; for (let i = 0; i < 1500 && !(r = await call(page.compared)); i++) await sleep(200); if (!r) throw new Error('The render could not be compared.'); if (to) { await call(page.comparedVideo); writeFileSync(to, await fetchBlob('video')); } return [r.said, ...r.rows.map((c) => `${c.t.toFixed(2)} s: ${{ ok: 'cut matches', off: `cut is ${Math.abs(c.off)} frames ${c.off > 0 ? 'late' : 'early'}`, missing: 'no cut here in the render', extra: 'a cut or jump that is not in the blockout' }[c.state]}`), to && `Saved ${to}.`].filter(Boolean).join('\n'); } finally { await call(page.closeDialog).catch(() => {}); } }); }],
  save_project: ['Save the whole project so that the user can open it in Blockout Studio. Ask the user where to save unless they already said.', { path: { type: 'string', description: 'Full path of the .json.' }, overwrite: { type: 'boolean' } }, ['path'], async (a) => { busy(); const f = full(a.path, '.json', 'path'); mayWrite([f], a.overwrite); await call(page.save); writeFileSync(f, await fetchBlob('project')); return `Saved ${f}.`; }],
  open_project: ['Open a project file made with Blockout Studio. From version 1.6 it opens in its own tab; before that it replaces the open scene.', { path: { type: 'string' } }, ['path'], async (a) => { busy(); const f = mustExist(a.path), src = readFileSync(f, 'utf8'); JSON.parse(src); return after(page.load, src, path.basename(f)); }],
  job_status: ['Wait for a capture or export that was still running, and get its result.', { cancel: { type: 'boolean', description: 'Stop a capture.' } }, [], async (a) => { if (a.cancel && job && !job.done) await call(page.cancel); return watch(); }],
};

// ---------- protocol ----------
const out = (o) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\n');
const READS = ['get_scene', 'preview', 'job_status'];
async function handle(m) {
  if (m.id === undefined) return;
  if (m.method === 'initialize') return out({ id: m.id, result: { protocolVersion: m.params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'blockout-studio', version: '0.5.0' }, instructions: 'Builds 3D motion blockouts in Blockout Studio on this computer. Build with new_scene, using body simple for people in fast action, look with preview, fix with edit_scene, then export_video. The exported MP4 is a motion reference for a video model. Before a paid render, let the user approve the blockout, then the characters and the environment or starting frame, or bring their own images: see the blockout-to-video skill.' } });
  if (m.method === 'ping') return out({ id: m.id, result: {} });
  if (m.method === 'tools/list') return out({ id: m.id, result: { tools: Object.entries(T).map(([name, [description, properties, required]]) => ({ name, description, inputSchema: { type: 'object', properties, ...(required.length && { required }) }, annotations: { readOnlyHint: READS.includes(name), destructiveHint: ['export_video', 'compare_render', 'save_project', 'open_project', 'new_scene'].includes(name), openWorldHint: false } })) } });
  if (m.method === 'tools/call') {
    const t = T[m.params?.name]; if (!t) return out({ id: m.id, error: { code: -32602, message: `Unknown tool ${m.params?.name}` } });
    try { const a = m.params.arguments || {}, miss = t[2].filter((k) => a[k] === undefined); if (miss.length) throw new Error(`Missing: ${miss.join(', ')}.`); const r = await t[3](a); return out({ id: m.id, result: { content: Array.isArray(r) ? r : [{ type: 'text', text: r }] } }); } catch (e) { return out({ id: m.id, result: { isError: true, content: [{ type: 'text', text: e.message }] } }); }
  }
  out({ id: m.id, error: { code: -32601, message: `Unknown method ${m.method}` } });
}
const lines = createInterface({ input: process.stdin }); let open = 0, over = false; const quit = () => { if (over && !open) process.exit(0); };
lines.on('line', (l) => { if (!l.trim()) return; let m; try { m = JSON.parse(l); } catch { return out({ id: null, error: { code: -32700, message: 'Not JSON' } }); } open++; handle(m).finally(() => { open--; quit(); }); });
lines.on('close', () => { over = true; quit(); });

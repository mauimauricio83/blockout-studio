// Capture motion: one window for everything that is read from the reference clip. People, camera and environment come out of the same pass over the clip,
// with one camera and one scale, so they fit together, and stay that way when more is captured later.
import * as THREE from 'three';
import { S, edited, emit, makeLayer, layerById, activeCamera, setSel, openShot, refAt, uid, PALETTE } from './model.js';
import { h, select, check, dialog, toast } from './dom.js';
import { getAsset } from './assets.js';
import { track, spotter, solve, solveCameraOnly, applyMotion, applyCamera, moves, BONES } from './mocap.js';
import { placePoints } from './camtrack.js';
import { solveShared } from './campool.js';
import { buildScenery } from './scenery.js';
import { clipCuts, clipParts, splitCameras, sameClipShots, sealPart, tidyParts, byName } from './parts.js';

const opt = { what: 'all', move: 'travel', dir: 'camera', detail: 'normal', lens: 'auto', cam: 'smooth', limbs: false, much: 'normal', part: 'all', split: false };
const WHAT = { all: 'Everything', people: 'People', environment: 'Environment' }, LENS = [['auto', 'Work it out'], ['18', 'Very wide (action camera)'], ['28', 'Wide (phone)'], ['50', 'Normal lens'], ['85', 'Zoomed in']];
const stopped = () => new DOMException('Cancelled', 'AbortError'), gap = (a, b) => Math.hypot(...a.map((x, i) => x - b[i])), V0 = () => new THREE.Vector3(0, 1.5, 6);
// What was read from each part of a clip: tracked people, background points, and the camera with its scale. Kept while the app is open.
const reads = new Map(), keep = (map, id, x) => { map.delete(id); map.set(id, x); if (map.size > 40) map.delete(map.keys().next().value); return x; };

// ---- the parts of the clip, and who is in them ----
function pagesOf(p) { // one page for each part of the clip in this shot, and in the other shots that show it
  return sameClipShots(p).concat(p.cur).filter((i, n, l) => l.indexOf(i) === n).sort((a, b) => a - b).flatMap((i) => {
    const d = i === p.cur ? p : p.shots[i].data, all = clipParts({ ...d, fps: p.fps }, d.ref); return all.map((q, k) => ({ shot: i, k, of: all.length, part: all.length > 1 ? q : null, from: q.from, end: q.end, at: q.from, ref: d.ref, dur: d.duration, layers: d.layers, name: all.length > 1 ? `Part ${k + 1}` : p.shots[i].name, short: q.end - q.from < 3, picks: null, seen: null, pic: null, job: null }));
  });
}
const secs = (g, f) => refAt({ ...g.ref, loop: false }, f / S.project.fps, g.dur) ?? g.ref.trim;
const readKey = (g) => JSON.stringify([g.ref.asset, g.ref.in, g.ref.trim, g.ref.speed, g.from, g.end, S.project.fps]);
// Finds the people of a part: at the given moment, or at the first of a few moments that shows anyone.
function look(spot, g, at = null) {
  const job = (async () => {
    const n = g.end - g.from, tries = at != null ? [at] : [0, 0.12, 0.25, 0.4, 0.55, 0.7, 0.85].map((k) => g.from + Math.round(n * k)).filter((f, i, l) => l.indexOf(f) === i); let first = null;
    for (const f of tries) { const r = await spot.people(secs(g, f)); if (g.job !== job) return; first ||= { f, r }; if (r.people.length || f === tries[tries.length - 1]) { const u = r.people.length ? { f, r } : first; g.at = u.f; g.pic = u.r.pic; g.seen = u.r.people; g.picks = null; return; } }
  })(); g.job = job; return job;
}
// Figures that people can be put on: those in the shot, and new ones.
const figures = (g, pages, spare = 1) => { const own = g.layers.filter((l) => l.type === 'person').map((l) => l.name), want = own.length + Math.max(1, ...pages.map((x) => x.seen?.length || 0)) + spare, out = own.map((n) => ({ name: n, old: true })); for (let k = 1; out.length < want; k++) { const n = `Person ${k}`; if (!own.includes(n)) out.push({ name: n, old: false }); } return out; };
// Who is captured, and as whom. The same clothes in another part most likely mean the same person.
function cast(g, pages, target) {
  if (g.picks || !g.seen) return; const free = figures(g, pages, 400), used = new Set(), before = pages.filter((x) => x !== g && x.picks).flatMap((x) => x.picks.map((q) => ({ ...q, rgb: x.seen[q.n].rgb }))), order = g.seen.map((p, n) => ({ p, n })).sort((a, b) => b.p.size - a.p.size), had = reads.get(readKey(g))?.people || [], picks = [];
  for (const [i, { p, n }] of order.entries()) {
    let name = null, on = true; const again = had.find((x) => x.start === g.at && gap(x.seed.at, p.at) < 0.5 * p.size && x.as && g.layers.some((l) => l.id === x.as)), like = opt.split ? null : before.filter((q) => !used.has(q.name)).map((q) => [gap(q.rgb, p.rgb), q]).sort((a, b) => a[0] - b[0])[0];
    if (target) { on = i === 0; if (on) name = target.name; } if (!name && again) name = g.layers.find((l) => l.id === again.as).name; if (!name && like && (like[0] < 45 || (g.seen.length === 1 && new Set(before.map((q) => q.name)).size === 1))) name = like[1].name;
    if (!name || used.has(name)) name = free.find((x) => !x.old && !used.has(x.name) && !(before.some((q) => q.name === x.name))).name; used.add(name); picks.push({ n, on, name });
  }
  g.picks = picks.sort((a, b) => a.n - b.n);
}

// ---- the window ----
const boxOn = (p, w, H) => [Math.max(1, p.b[0] * w - 8), Math.max(1, p.b[1] * H - 14), (p.b[2] - p.b[0]) * w + 16, Math.min(H - 2, p.b[3] * H + 8) - Math.max(1, p.b[1] * H - 14)];
export async function captureDialog(stage, { layer = null, what = null } = {}) {
  emit('stop'); const p = S.project, r = p.ref; if (!r) return toast('Open a reference clip first. The motion is read from it.', true);
  if (what) opt.what = what; opt.part = 'all'; let pages = [], cur = 0, spot = null, gone = false, handed = false; const target = layer?.type === 'person' ? layer : null;
  const pv = h('canvas', { class: 'pv pick', width: 640, height: 360, tabindex: 0, 'aria-label': 'The clip, with a frame around everyone found. Click a person to select or deselect them.' }), g2 = pv.getContext('2d'), say = h('p', { class: 'hint cnote' }, 'Opening the clip…'), list = h('div', { class: 'cast' }), chips = h('div', { class: 'chips cparts' }), more = h('div', { class: 'form' }), seg = h('span', { class: 'seg three', role: 'group', 'aria-label': 'What to capture' }), when = h('input', { type: 'range', min: 0, max: 1, step: 1, 'aria-label': 'Moment to look for people' }), whenT = h('span', { class: 'hint' }), moment = h('div', { class: 'row moment', title: 'If someone is missing, look at another moment. People are followed from that moment on.' }, h('span', { class: 'rl' }, 'Look at'), when, whenT);
  const go = h('button', { class: 'pri', disabled: true, onclick: () => start() }, 'Capture'), d = dialog('Capture motion', h('div', { class: 'capt' }, h('div', {}, chips, pv, moment, say), h('div', { class: 'cside' }, seg, list, more)), [h('button', { onclick: () => d.close() }, 'Cancel'), go]); d.classList.add('wide');
  d.addEventListener('close', () => { gone = true; if (!handed) spot?.close(); });
  const page = () => pages[cur], wantsPeople = () => opt.what !== 'environment';
  const draw = () => {
    const g = page(), src = g?.pic; if (!src) return; const k = Math.min(640 / src.width, 420 / src.height), w = Math.round(src.width * k), H = Math.round(src.height * k); if (pv.width !== w || pv.height !== H) { pv.width = w; pv.height = H; } g2.drawImage(src, 0, 0, w, H); if (!g.picks) return;
    for (const q of g.picks) { const [x, y, bw, bh] = boxOn(g.seen[q.n], w, H), on = q.on && wantsPeople(); if (on) { g2.fillStyle = '#1473e633'; g2.fillRect(x, y, bw, bh); } g2.lineWidth = on ? 3 : 2; g2.strokeStyle = on ? '#4da3ff' : '#ffffffa0'; g2.setLineDash(on ? [] : [6, 5]); g2.strokeRect(x, y, bw, bh); g2.setLineDash([]); const tag = on ? `${q.n + 1}  ${q.name}` : String(q.n + 1); g2.font = '600 13px "Segoe UI", system-ui'; const tw = g2.measureText(tag).width + 12; g2.fillStyle = on ? '#1473e6' : '#444c'; g2.fillRect(x, y, tw, 20); g2.fillStyle = '#fff'; g2.fillText(tag, x + 6, y + 14.5); }
  };
  const flip = (q, on = !q.on) => { q.on = on; show(); };
  const show = () => {
    const g = page(), many = pages.length > 1, shots = new Set(pages.map((x) => x.shot)).size > 1; seg.replaceChildren(...Object.entries(WHAT).map(([k, t]) => h('button', { 'aria-pressed': opt.what === k, onclick: () => { opt.what = k; show(); } }, t)));
    chips.hidden = !many; chips.replaceChildren(...pages.map((x, i) => h('button', { class: 'eb' + (i === cur ? ' on' : ''), 'aria-pressed': i === cur, title: `${(x.from / p.fps).toFixed(1)} to ${((x.end + 1) / p.fps).toFixed(1)} s`, onclick: () => { cur = i; show(); first(); } }, `${shots && x.of > 1 ? `${p.shots[x.shot].name}, ` : ''}${x.name}`, x.seen && h('small', {}, ` ${x.seen.length ? (wantsPeople() ? `${x.picks?.filter((q) => q.on).length ?? 0}/${x.seen.length}` : x.seen.length) : '–'}`))));
    if (!g) return; when.min = g.from; when.max = g.end; when.value = g.at; whenT.textContent = `${((g.at - g.from) / p.fps).toFixed(1)} s`; moment.hidden = !g.pic;
    const n = g.seen?.length; say.textContent = !g.seen ? 'Looking for people…' : opt.what === 'environment' ? (n ? 'Walls and objects are read from the background. The people are only used for the scale.' : 'Walls and objects are read from the background.') : n ? 'Click a person in the picture to select or deselect them.' : 'No one was found here. Move the slider to a moment that shows them, or capture only the camera move.';
    const figs = g.seen ? figures(g, pages) : []; list.hidden = !wantsPeople() || !n; list.replaceChildren(...(g.picks || []).map((q) => h('div', { class: 'cp' + (q.on ? '' : ' off') }, check(`Person ${q.n + 1}`, q.on, (v) => flip(q, v)), h('span', { class: 'hint' }, 'as'), select([...figs.filter((x) => x.old).map((x) => [x.name, x.name]), ...figs.filter((x) => !x.old).map((x) => [x.name, `${x.name} (new)`]), ...(figs.some((x) => x.name === q.name) ? [] : [[q.name, `${q.name} (new)`]])], q.name, (v) => { const o = g.picks.find((x) => x !== q && x.name === v); if (o) o.name = q.name; q.name = v; q.hand = true; show(); }, `Figure for person ${q.n + 1}`))));
    settings(many, shots); draw(); const some = pages.some((x) => x.picks?.some((q) => q.on)); go.disabled = !g.seen; go.textContent = wantsPeople() && opt.what === 'people' && n === 0 && !some ? 'Capture the camera' : 'Capture';
  };
  let open = false; const f = (l, c) => h('label', { class: 'f' }, h('span', {}, l), c), pick = (k, label, l) => f(label, select(l, opt[k], (v) => { opt[k] = v; show(); }, label));
  const settings = (many, shots) => {
    const env = opt.what !== 'people', ppl = wantsPeople(), path = env || opt.move === 'travel', det = h('details', { open, ontoggle: () => { open = det.open; } }, h('summary', {}, 'More settings'), h('div', { class: 'form' }, ppl && !env && pick('move', 'Movement', [['travel', 'Body and path across the floor'], ['body', 'Body only, on the spot']]), ppl && !path && pick('dir', 'Direction', [['camera', 'As seen by the shot camera'], ['keep', 'Keep the way each figure faces']]), ppl && check('Track arms and legs too (can be jittery)', opt.limbs, (v) => { opt.limbs = v; }), ppl && many && check('Use new figures in every part', opt.split, (v) => { opt.split = v; for (const x of pages) if (!x.picks?.some((q) => q.hand)) x.picks = null; for (const x of pages) cast(x, pages, target); show(); }), path && pick('cam', 'Camera', [['smooth', 'Copy the camera move, smoothed'], ['exact', 'Copy the camera move with its shake'], ['off', 'Leave my camera alone']]), path && pick('lens', 'Clip was filmed', LENS), env && pick('much', 'Environment', [['few', 'Only the largest things'], ['normal', 'Balanced'], ['many', 'As much as possible']]), pick('detail', 'Keyframes', [['light', 'Few (easy to edit)'], ['normal', 'Balanced'], ['full', 'Many (closest match)']])));
    more.replaceChildren(many ? pick('part', 'Read', [['all', shots ? `All ${pages.length} parts and shots` : `All ${pages.length} parts`], ['one', 'Only the part shown here']]) : '', env ? h('p', { class: 'hint' }, 'The environment needs a clip whose camera travels. One that stands still or only turns does not show how far away things are.') : '', det, h('p', { class: 'hint' }, `Replaces the keyframes these figures and the camera have during the clip${env && p.layers.some((l) => l.opts.scenery) ? ', and the environment captured earlier' : ''}. You can undo it.`));
  };
  pv.onclick = (e) => { const g = page(); if (!g?.picks || !wantsPeople()) return; const b = pv.getBoundingClientRect(), x = ((e.clientX - b.left) / b.width) * pv.width, y = ((e.clientY - b.top) / b.height) * pv.height, hit = g.picks.map((q) => [q, boxOn(g.seen[q.n], pv.width, pv.height)]).filter(([, k]) => x > k[0] && x < k[0] + k[2] && y > k[1] && y < k[1] + k[3]).sort((a, c) => Math.abs(x - a[1][0] - a[1][2] / 2) - Math.abs(x - c[1][0] - c[1][2] / 2))[0]; if (hit) flip(hit[0]); };
  pv.onkeydown = (e) => { const q = page()?.picks?.[+e.key - 1]; if (q && wantsPeople()) flip(q); };
  let wait = 0; when.oninput = () => { const g = page(), f2 = +when.value; whenT.textContent = `${((f2 - g.from) / p.fps).toFixed(1)} s`; clearTimeout(wait); wait = setTimeout(async () => { g.at = f2; g.seen = g.picks = null; show(); try { await look(spot, g, f2); } catch (e) { return fail(e); } if (gone) return; cast(g, pages, target); show(); }, 250); };
  const fail = (e) => { if (!gone && e.name !== 'AbortError') { say.textContent = e.message; } };
  const first = async () => { const g = page(); if (!g.pic) try { const c = await spot.picture(secs(g, g.at)); if (!g.pic) g.pic = c; if (!gone && page() === g) { draw(); show(); } } catch (e) { fail(e); } };
  const start = () => { handed = true; const jobs = opt.part === 'one' ? [page()] : pages; d.close(); run(stage, { pages: jobs, all: pages, spot, target }); };
  try {
    const a = await getAsset(r.asset); if (!a) throw new Error('Find the reference clip on this computer first.'); if (!r.cuts) { say.textContent = 'Looking for cuts in the clip…'; await clipCuts(r, { onProgress: (x) => { if (!gone) say.textContent = `Looking for cuts in the clip… ${Math.round(x * 100)}%`; } }); } if (gone) return;
    pages = pagesOf(p); if (pages.every((x) => x.short)) throw new Error('The clip covers too little of this shot to capture.'); pages = pages.filter((x) => !x.short); cur = Math.max(0, pages.findIndex((x) => x.shot === p.cur && x.from <= S.t * p.fps + 1e-6 && x.end + 1 > S.t * p.fps + 1e-6)); if (cur < 0) cur = 0; spot = await spotter(a.blob); if (gone) return spot.close(); show(); await first();
    for (const left = new Set(pages); left.size && !gone; ) { const g = left.has(page()) ? page() : [...left][0]; left.delete(g); if (g.seen) continue; await look(spot, g); if (gone) return; cast(g, pages, target); show(); }
  } catch (e) { fail(e); }
}
// The same without the window, for Claude. who: all, largest, left or right. names: figures from left to right, or for the one person.
export async function capture(stage, { what = 'all', who = 'all', names = [], part = null, move = 'travel', cam = 'smooth', limbs = false, detail = 'normal', much = 'normal', lens = 'auto', heights = {} } = {}) {
  const p = S.project, r = p.ref; if (!r) throw new Error('Open a reference clip first.'); Object.assign(opt, { what, move, cam, limbs, detail, much, lens, split: false, dir: 'camera' }); const w = watch('Capturing motion', 'Looking for people…'); let spot = null;
  try {
    const a = await getAsset(r.asset); if (!a) throw new Error('Find the reference clip on this computer first.'); await clipCuts(r, { signal: w.ac.signal }); let pages = pagesOf(p).filter((g) => g.shot === p.cur); if (part != null) { pages = pages.filter((g) => g.k === part - 1); if (!pages.length) throw new Error(`The clip has no part ${part} here.`); } pages = pages.filter((g) => !g.short); if (!pages.length) throw new Error('The clip covers too little of this shot to capture.'); spot = await spotter(a.blob);
    for (const g of pages) { if (w.ac.signal.aborted) throw stopped(); await look(spot, g); cast(g, pages, null); const n = g.picks.length, size = [...g.picks].sort((x, y) => g.seen[y.n].size - g.seen[x.n].size)[0], chosen = who === 'none' ? [] : who === 'all' ? g.picks : n ? [who === 'left' ? g.picks[0] : who === 'right' ? g.picks[n - 1] : size] : []; for (const q of g.picks) q.on = chosen.includes(q); chosen.forEach((q, i) => { if (names[i]) { const o = g.picks.find((x) => x !== q && x.name === names[i]); if (o) o.name = q.name; q.name = names[i]; } }); }
    await run(stage, { pages, all: pages, spot, w, heights });
  } catch (e) { spot?.close(); ended(e, w.d); }
}

// ---- the work ----
// The window with the clip playing while it is read.
function watch(title, first) {
  const ac = new AbortController(), bar = h('progress', { max: 1, value: 0 }), txt = h('p', { class: 'hint' }, first), pv = h('canvas', { class: 'pv', width: 480, height: 270 }), g = pv.getContext('2d');
  const d = dialog(title, [pv, bar, txt], [h('button', { onclick: () => ac.abort() }, 'Cancel')]); d.classList.add('busy'); d.addEventListener('cancel', (e) => { e.preventDefault(); ac.abort(); });
  const fit = (src) => { const k = Math.min(480 / src.width, 340 / src.height), w = Math.round(src.width * k), H = Math.round(src.height * k); if (pv.width !== w || pv.height !== H) { pv.width = w; pv.height = H; } g.drawImage(src, 0, 0, w, H); return [w, H]; };
  const specks = (dots, w, H) => { g.fillStyle = '#ffd23f'; for (const q of dots.live) { const e = q.p[q.p.length - 1]; g.fillRect((e[0] / dots.w) * w - 1, (e[1] / dots.h) * H - 1, 2.5, 2.5); } };
  return { ac, bar, txt, pv, g, d, fit, specks, lead: '', tick: async () => { await new Promise((ok) => setTimeout(ok, 30)); if (ac.signal.aborted) throw stopped(); } };
}
const ended = (e, d) => { d.close(); const n = e.done?.length; toast(e.name === 'AbortError' ? (n ? `Capture stopped. ${n === 1 ? 'The first part was' : `The first ${n} parts were`} kept.` : 'Capture cancelled. Nothing was changed.') : `Could not capture the ${opt.what === 'environment' ? 'environment' : 'motion'}. ${e.message}`, e.name !== 'AbortError'); };
async function readCamera(m, w) { // null when the background has too little to follow
  const fps = S.project.fps; w.txt.textContent = `${w.lead}Working out the camera move…`; w.bar.removeAttribute('value'); await w.tick();
  const cm = await solveShared(m.points, { fps, lens: opt.lens, tick: w.tick, onStep: (a, b) => { w.bar.value = a / b; } }); cm.early = m.early; await w.tick(); return !cm.enough || cm.err > 2.5 ? null : cm;
}
function facing(shot, from, stage) { // where the shot camera stands and looks as the clip begins
  const ahead = new THREE.Vector3(0, 0, -1); stage.sync(); stage.apply(from / S.project.fps); if (!shot) return { ahead, eye: V0() }; const n = stage.nodes.get(shot.id).root;
  ahead.applyQuaternion(n.getWorldQuaternion(new THREE.Quaternion())).setY(0); if (ahead.length() < 0.05) ahead.set(0, 0, -1); return { ahead: ahead.normalize(), eye: new THREE.Vector3().setFromMatrixPosition(n.matrixWorld) };
}
const moved = (l) => !!l && (l.props.position.keys.length > 0 || l.props.rotation.keys.length > 0), side = (ahead) => new THREE.Vector3().crossVectors(ahead, new THREE.Vector3(0, 1, 0)); // moved: still carries the move that was copied, so not undone or cleared since
const legsSeen = (p) => [25, 26, 27, 28].reduce((s, k) => s + (p.i[k].y < 1.02 ? p.i[k].visibility : 0), 0) / 4;
// How well someone serves to measure the scene by: large, and seen from head to foot.
const sizeUp = (p) => p.size * (0.3 + legsSeen(p));

async function run(stage, { pages, all, spot, target = null, w = null, heights = {} }) {
  const p = S.project, home = { cur: p.cur, t: S.t }, made = [], done = [], failed = [], fresh = new Map(), sealed = new Map(), born = new Map(), cams = opt.cam !== 'off' && (opt.what !== 'people' || opt.move === 'travel'), multi = pages.length > 1; w ||= watch('Capturing motion', 'Starting…'); let err = null;
  try {
    for (const [n, g] of pages.entries()) {
      if (S.project !== p || w.ac.signal.aborted) throw stopped(); w.lead = multi ? `${g.name} (${n + 1} of ${pages.length}). ` : ''; if (!g.seen) { w.txt.textContent = `${w.lead}Looking for people…`; await (g.job || look(spot, g)); if (!g.seen) await look(spot, g); } cast(g, all, target);
      if (p.cur !== g.shot) openShot(g.shot); if (g.part && cams && !fresh.has(g.shot)) { const from = pages.filter((x) => x.shot === g.shot).map((x) => x.part); fresh.set(g.shot, splitCameras(p, clipParts(p).filter((q) => from.some((x) => x.from === q.from))).map((l) => l.id)); } emit('structure'); stage.sync();
      try { done.push({ name: g.name, ...(await one(g)) }); } catch (e) { if (e.name === 'AbortError' || !multi) throw e; failed.push(`${g.name}: ${e.message}`); }
    }
    if (!done.length) throw new Error(failed.join(' '));
  } catch (e) { e.done = done; if (!done.length) for (const [i, ids] of fresh) { openShot(i); p.layers = p.layers.filter((l) => !ids.includes(l.id)); } err = e; } finally {
    for (const [l, x] of sealed) { tidyParts(l); l.opts.jog = x.jogs.every(Boolean); } for (const [l, parts] of born) hideBetween(l, parts); spot?.close();
    if (S.project === p) { if (p.cur !== home.cur) openShot(home.cur); S.t = home.t; if (done.length) edited(); else emit('structure'); emit('time'); }
  }
  if (err) return ended(err, w.d); w.d.close();
  const names = [...new Set(done.flatMap((q) => q.who.map((x) => x.name)))], got = [names.length && names.join(', ').replace(/, ([^,]*)$/, ' and $1'), done.some((q) => q.env) && (multi ? 'the environment' : done[0].env)].filter(Boolean).join(', and '), odd = done.filter((q) => q.notes.length);
  toast([got ? `Captured ${got}${multi ? ` in ${done.length} of ${pages.length} parts` : ''}.` : '', ...(multi ? [] : done[0].said), ...failed.map((x) => `Skipped ${x}`), ...odd.flatMap((q) => (multi ? [`${q.name}: ${q.notes.join(' ')}`] : q.notes))].filter(Boolean).join(' '), failed.length + odd.length > 0);

  async function one(g) {
    const r = p.ref, a = await getAsset(r.asset); if (!a) throw new Error('Find the reference clip on this computer first.'); const { from, end, part } = g, env = opt.what !== 'people', body = !env && opt.move === 'body', world = !body, chosen = opt.what === 'environment' ? [] : g.picks.filter((q) => q.on), solo = !env && !chosen.length; if (solo && body) throw new Error('No one is selected.');
    const key = readKey(g), rd = reads.get(key) || keep(reads, key, { people: [], points: null, early: 0, cams: new Map() }), found = (s) => rd.people.find((x) => x.start === g.at && gap(x.seed.at, s.at) < 0.3 * s.size), wanted = [...g.seen].sort((x, y) => sizeUp(y) - sizeUp(x)).filter((s, i) => (world && i < 6) || chosen.some((q) => g.seen[q.n] === s)); // everyone is followed, whoever is selected: the camera and the scale must not depend on that
    // One pass over the clip for everything that has not been read before.
    const need = wanted.filter((s) => !found(s)), points = world && !rd.points;
    if (need.length || points) {
      const m = await track(a.blob, { people: g.seen.map((s) => ({ ...s, read: need.includes(s) })), start: g.at, camera: points, from, to: end, signal: w.ac.signal, lm: spot.lm, onFrame: (n, N, src, people, dots) => {
        w.bar.value = n / N; w.txt.textContent = `${w.lead}Frame ${n} of ${N}`; const [W, H] = w.fit(src); if (dots) w.specks(dots, W, H); w.g.strokeStyle = '#4da3ff'; w.g.lineWidth = 3; for (const pts of people) { w.g.beginPath(); for (const [i, j] of BONES) { w.g.moveTo(pts[i].x * W, pts[i].y * H); w.g.lineTo(pts[j].x * W, pts[j].y * H); } w.g.stroke(); }
      } }); if (w.ac.signal.aborted) throw stopped(); need.forEach((s, i) => rd.people.push({ seed: { at: s.at, size: s.size }, start: g.at, tr: m.tracks[i], as: null })); if (points) { rd.points = m.points; rd.early = m.early; } if (body) rd.moving = m.moving;
    }
    let c = world ? rd.cams.get(opt.lens) : null; if (world && !c) { c = { cm: await readCamera(rd, w), base: null }; rd.cams.set(opt.lens, c); } const cm = c?.cm || null, lost = world && !cm;
    if (solo && !cm) throw new Error('There is too little fixed detail in the background to follow.'); if (opt.what === 'environment' && (!cm || !cm.travels)) throw new Error(cm ? 'The camera stands still or only turns in this clip, so there is no telling how far away things are. The environment needs a camera that travels.' : 'There is too little fixed detail in the background to follow.');
    w.txt.textContent = `${w.lead}Building the scene…`; w.bar.removeAttribute('value'); await w.tick();
    // Where it goes in the scene. As long as something from this part is still there, more of it lands in the same place.
    const was = c?.base, stays = was && (moved(layerById(was.layer)) || was.made.some((id) => layerById(id))); let shot = (stays && layerById(was.layer)) || activeCamera(p, from / p.fps); const { ahead, eye } = stays ? was : facing(shot, from, stage), right = side(ahead), ways = { right, ahead }, lens = cm?.lens || +opt.lens || 28, figure = (q) => p.layers.find((l) => l.type === 'person' && l.name === q.name), tall = (q) => heights[q?.name] || (q && figure(q)?.opts.height) || 1.75;
    const read = (s, q, space) => solve(found(s).tr, { fps: p.fps, lens, height: tall(q), ...ways, cam: cm, limbs: opt.limbs, space }), notes = [], said = []; let base = stays ? was : null;
    if (world && !base) { // the scale, from everyone who could be followed, or from the floor
      const sols = []; for (const s of wanted) { try { sols.push([s, read(s, chosen.find((q) => g.seen[q.n] === s), null)]); } catch { /* left the picture too soon */ } } let sol = sols[0]?.[1] || null;
      if (cm?.travels && sols.length > 1) { const list = sols.map(([, x]) => x).filter((x) => x.floor === sol.floor && Math.abs(Math.log(x.space.metres / sol.space.metres)) < 0.5), metres = Math.exp(list.reduce((n, x) => n + Math.log(x.space.metres), 0) / list.length), s = sols[0][0]; if (list.length > 1) { const floor = sol.floor; sol = read(s, chosen.find((q) => g.seen[q.n] === s), { ...sol.space, metres }); sol.floor = floor; } }
      const guess = !sol; if (!sol && cm) sol = solveCameraOnly(cm, { up: Math.max(0.2, eye.y), ...ways }); base = { ahead: ahead.clone(), eye: eye.clone(), space: sol?.space || null, rows: sol?.camera || null, guess: guess && !sol?.floor, layer: null, made: [] }; if (c) c.base = base;
    }
    // People.
    const who = [], spots = []; for (const q of chosen) {
      const s = g.seen[q.n]; let sol; try { sol = read(s, q, base?.space || null); } catch (e) { if (chosen.length === 1 && !env) throw e; notes.push(`${q.name} could not be followed.`); continue; }
      let l = figure(q); const add = !l, before = born.has(l); if (add) { const n = p.layers.filter((x) => x.type === 'person').length + who.filter((x) => x.add).length; l = makeLayer('person', { name: q.name, label: q.name.toUpperCase(), color: PALETTE[n % PALETTE.length] }); if (heights[q.name]) l.opts.height = heights[q.name]; }
      if (add && body) l.props.position.v = [eye.x + sol.at[0], 0, eye.z + sol.at[1]]; who.push({ q, l, sol, add, name: l.name, tr: found(s) }); if (part && (add || before)) born.set(l, [...(born.get(l) || []), { from, end }]);
    }
    if (chosen.length && !who.length && !env) throw new Error('No one could be followed through this clip.');
    for (const x of wanted) { const t = who.find((y) => y.tr === found(x)); let sol = t?.sol; if (!sol) { try { sol = read(x, null, base?.space || null); } catch { continue; } } for (let f = 0; f < sol.rows.length; f += Math.max(1, Math.round(p.fps / 4))) spots.push([eye.x + sol.at[0] + sol.rows[f].position[0], eye.z + sol.at[1] + sol.rows[f].position[2]]); }
    // The camera, unless an earlier capture already copied it: it may have been adjusted since.
    const mv = cm && moves(cm); if (cm && cams && !(base.layer && moved(layerById(base.layer)))) {
      if (mv.still && solo) said.push('The clip was filmed with a still camera, so there is no move to copy.'); else { if (!shot) { shot = makeLayer('camera', {}); p.layers.unshift(shot); } const n = applyCamera(shot, base.rows, { from, early: cm.early, lens, eye, smoothing: opt.cam === 'exact' ? 0.04 : 0.35, detail: opt.detail }); base.layer = shot.id; said.push(mv.still ? `${shot.name} now matches the clip's still camera.` : `${shot.name} follows the clip's camera: ${n} keyframes, ${cm.travels ? 'turning and travelling' : `turning ${Math.round(mv.turn)}° on the spot`}.`); }
    }
    const top = []; for (const x of [...who].reverse()) {
      const { l, sol } = x; if (x.add) p.layers.unshift(l); applyMotion(l, sol, { from, travel: !body, detail: opt.detail, keepFacing: body && opt.dir === 'keep', origin: body ? null : [eye.x, eye.z], limbs: opt.limbs }); if (!body) for (const k of l.props.position.keys) if (x.add) k.v[1] = 0; if (part) { sealPart(l, { from, end }, from + sol.first); const m = sealed.get(l) || { jogs: [] }; m.jogs.push(l.opts.jog); sealed.set(l, m); } x.tr.as = l.id; base?.made.push(l.id); top.unshift(l.id);
      const seen = x.tr.tr.frames.filter(Boolean).length / Math.max(1, end - g.at + 1); if (seen < 0.9) notes.push(`${l.name} was only found in ${Math.round(seen * 100)}% of frames, so the gaps are guesses.`); if (opt.limbs) { if (sol.filled) notes.push(`The legs of ${l.name} were out of view for ${Math.round(sol.unseen * 100)}% of the clip, so a walk was filled in there.`); else if (!sol.legs) notes.push(`The legs of ${l.name} were out of view, so they were left alone.`); }
    }
    let text = ''; if (env) { try { const e = environment(g, cm, rd, base, spots); text = e.text; base.made.push(e.top); if (!top.length) top.push(e.top); } catch (e) { if (opt.what === 'environment' || !who.length) throw e; notes.push(`The environment was left out. ${e.message}`); } }
    if (base?.guess && cm?.travels) notes.push('Neither a person nor the floor could be measured, so the size of the scene is a guess.'); if (lost && who.length) notes.push('The background had too little detail to follow the camera, so paths are relative to it.'); if (body && rd.moving === undefined) rd.moving = false;
    setSel(top.length ? top : shot ? [shot.id] : []); return { who, env: text, said, notes };
  }
}
// A figure that is only in some parts stays out of sight in the others.
function hideBetween(l, parts) {
  const p = S.project, f = p.fps, list = [...parts].sort((a, b) => a.from - b.from), end = list[list.length - 1].end; l.in = list[0].from / f; l.out = (end + 1) / f < p.duration - 1e-6 ? (end + 1) / f : null; const ks = []; list.slice(1).forEach((q, i) => { if (q.from > list[i].end + 1) ks.push([(list[i].end + 1) / f, 0], [q.from / f, 100]); });
  l.props.opacity.keys = ks.length ? [[l.in, 100], ...ks].map(([t, v]) => ({ id: uid(), t, v, e: 'hold' })) : [];
}
// The background as walls and blocks. One parent for all of it, so that it can be moved, scaled or hidden in one go.
function environment({ part, from, end }, cm, rd, base, people) {
  const p = S.project; if (!cm) throw new Error('There is too little fixed detail in the background.'); if (!cm.travels) throw new Error('The camera stands still or only turns, so there is no telling how far away things are.');
  const { boxes } = buildScenery(placePoints(rd.points, cm), { frames: cm.frames, rows: base.rows, space: base.space, eye: base.eye, right: side(base.ahead), ahead: base.ahead, people, detail: opt.much }); if (!boxes.length) throw new Error('Nothing solid enough stood out in the background. Clips with walls, fences, buildings or trees that the camera passes work best.');
  const t0 = from / p.fps, t1 = (end + 1) / p.fps, last = t1 >= p.duration - 1e-6, old = new Set(p.layers.filter((l) => l.opts.scenery && (!part || (l.in < t1 - 1e-6 && (l.out ?? p.duration) > t0 + 1e-6))).map((l) => l.id)); p.layers = p.layers.filter((l) => !old.has(l.id)); for (const l of p.layers) { if (old.has(l.parent)) l.parent = null; if (old.has(l.opts.aim)) l.opts.aim = 'poi'; }
  const top = makeLayer('null', { name: part ? `Environment part ${clipParts(p).findIndex((q) => q.from === from) + 1}` : 'Captured environment' }), made = boxes.map((b) => { const l = makeLayer('box', { name: b.name, size: b.size, pos: b.pos, rot: [0, b.turn, 0], color: b.name.startsWith('Backdrop') ? '#c3c8cf' : '#a4aab3' }); l.parent = top.id; l.opts.scenery = true; return l; }); top.opts.scenery = true; if (part) for (const l of [top, ...made]) { l.in = t0; l.out = last ? null : t1; } // seen in its own part only
  const i = p.layers.findIndex((l) => l.type === 'light' || l.type === 'env'); p.layers.splice(i < 0 ? p.layers.length : i, 0, top, ...made);
  const near = made.filter((l) => !l.name.startsWith('Backdrop')).length, far = made.length - near, n = (k, one, many) => `${k} ${k === 1 ? one : many}`; return { top: top.id, text: `the environment (${[near && n(near, 'wall or block', 'walls and blocks'), far && n(far, 'piece of backdrop', 'pieces of backdrop')].filter(Boolean).join(' and ')})` };
}

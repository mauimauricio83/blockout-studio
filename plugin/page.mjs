// Everything here except text() and POSES is sent to the app as source code and runs inside its page, so each function has to stand on its own.
/* global blockout, document, window, createImageBitmap */
const Z = [0, 0, 0];
export const POSES = {
  Stand: {},
  Sit: { legL: [90, 4, 0], legR: [90, 4, 0], kneeL: 90, kneeR: 90, armL: [35, 5, 0], armR: [35, 5, 0], elbowL: 50, elbowR: 50 },
  'Sit on floor': { torso: [8, 0, 0], legL: [85, 8, 0], legR: [85, 8, 0], kneeL: 8, kneeR: 8, armL: [-25, 14, 0], armR: [-25, 14, 0] },
  Crouch: { torso: [30, 0, 0], legL: [105, 10, 0], legR: [105, 10, 0], kneeL: 135, kneeR: 135, armL: [60, 6, 0], armR: [60, 6, 0], elbowL: 45, elbowR: 45 },
  Kneel: { legL: [85, 4, 0], kneeL: 90, legR: [0, 4, 0], kneeR: 90, armL: [30, 6, 0], elbowL: 50 },
  Point: { armR: [88, 4, 0] },
  Reach: { torso: [14, 0, 0], armL: [80, 0, 0], armR: [80, 0, 0], elbowL: 12, elbowR: 12 },
  'Reach up': { armR: [165, 6, 0], elbowR: 10 },
  'Hands up': { armL: [150, 25, 0], armR: [150, 25, 0], elbowL: 35, elbowR: 35 },
  'Arms out': { armL: [0, 88, 0], armR: [0, 88, 0] },
  'Hands on hips': { armL: [-22, 38, 0], armR: [-22, 38, 0], elbowL: 95, elbowR: 95 },
  'On phone': { armR: [48, 8, 0], elbowR: 138 },
  Typing: { armL: [32, 2, 0], armR: [32, 2, 0], elbowL: 65, elbowR: 65 },
  Carry: { torso: [-6, 0, 0], armL: [48, 0, 0], armR: [48, 0, 0], elbowL: 48, elbowR: 48 },
  Bow: { torso: [55, 0, 0], armL: [-12, 4, 0], armR: [-12, 4, 0] },
  'Mid-stride': { legL: [28, 0, 0], legR: [-24, 0, 0], kneeL: 6, kneeR: 18, armL: [-24, 4, 0], armR: [26, 4, 0], elbowL: 12, elbowR: 18 },
};
for (const p of Object.values(POSES)) for (const k of ['torso', 'armL', 'armR', 'legL', 'legR', 'elbowL', 'elbowR', 'kneeL', 'kneeR']) p[k] ??= /^(elbow|knee)/.test(k) ? 0 : Z;

// The scene in words, for Claude.
export function text(i) {
  return [`${i.name}: ${i.seconds} s${i.plays ? ` on the timeline, ${i.plays} s in the video because of the speed curve` : ''}, ${i.fps} fps (${i.frames} frames), ${i.size}, target ${i.target}.${i.shots.length > 1 ? ` Shots: ${i.shots.map((s, n) => (n === i.shot ? `[${s}]` : s)).join(', ')}.` : ''}${i.clip ? ` Reference clip: ${i.clip}.` : ''}`, ...i.layers.map((l) => `- ${l}`), i.cuts && `Cuts: ${i.cuts}`, ...(i.lines || []).map((x) => `Line: ${x}`), ...(i.media || []), i.warnings.length && `Warnings: ${i.warnings.join(' ')}`, `Draft prompt: ${i.prompt}`, i.simple.length && `${i.simple.join(' and ')}: simple ${i.simple.length > 1 ? 'bodies' : 'body'} without arms or legs. Describe how they run, jump and move in the prompt, and say there that the blocks are only stand-ins.`].filter(Boolean).join('\n');
}

export function inspect(only) {
  const B = blockout, p = B.S.project, r = (v) => (Array.isArray(v) ? `[${v.map((x) => +x.toFixed(2)).join(', ')}]` : typeof v === 'number' ? +v.toFixed(2) : v), byId = (id) => p.layers.find((l) => l.id === id)?.name || id;
  const layers = p.layers.filter((l) => !only || l.name === only || l.id === only); if (only && !layers.length) throw new Error(`No layer called ${only}. There are: ${p.layers.map((l) => l.name).join(', ')}.`);
  const show = (l) => {
    const o = l.opts, said = [l.type === 'null' ? 'helper' : l.type === 'shape' ? o.shape : l.type === 'light' ? o.kind : l.type === 'env' ? `surroundings, set ${o.set}` : l.type, o.label && `label ${o.label}`, l.type === 'shape' && `size ${r(o.size)}`, l.type === 'person' && `${o.height} m tall, ${o.body === 'block' ? 'simple' : 'posed'} body`, l.type === 'person' && o.walk && o.walk !== 'natural' && `walks ${o.walk}`, o.autoOrient && 'faces its travel', o.aim && `aims at ${o.aim === 'poi' ? 'its poi' : o.aim === 'free' ? 'its rotation' : byId(o.aim)}`, l.parent && `attached to ${byId(l.parent)}`, (l.in || l.out != null) && `from ${l.in} to ${l.out ?? 'the end'} s`, !l.visible && 'hidden'];
    for (const [id, q] of Object.entries(l.props)) {
      const basic = ['position', 'poi', 'focal'].includes(id) && !(id === 'poi' && o.aim !== 'poi'), dull = JSON.stringify(q.v) === '0' || JSON.stringify(q.v) === '[0,0,0]' || id === 'scale' || id === 'opacity';
      if (q.keys.length) said.push(q.keys.length > 8 && !only ? `${id}: ${q.keys.length} keyframes, ${r(q.keys[0].v)} to ${r(q.keys[q.keys.length - 1].v)}` : `${id}: ${q.keys.slice(0, 60).map((k) => `${+k.t.toFixed(2)}s ${r(k.v)} ${k.fx ? `${k.fx.c} ${k.fx.d}` : k.e}`).join('; ')}${q.keys.length > 60 ? `; and ${q.keys.length - 60} more` : ''}`); else if (basic || (only ? true : !dull && id === 'rotation')) said.push(`${id} ${r(q.v)}`);
    }
    return `${l.name} (${said.filter(Boolean).join(' | ')})`;
  };
  const warnings = [...B.targetIssues(p)], play = B.outDur ? B.outDur(p) : p.duration, cut = B.cuts ? B.cuts(p) : [], at = (t) => +(B.outTime ? B.outTime(p, t) : t).toFixed(2); for (const x of p.lines || []) { const m = B.lineIssue?.(p, x); if (m) warnings.push(`${x.who}, "${x.text}": ${m}`); } if (!p.layers.some((l) => l.type === 'camera' && l.visible)) warnings.push('There is no camera.');
  let prompt = B.describe(B.stage); if (prompt && typeof prompt !== 'string') prompt = prompt.text || JSON.stringify(prompt);
  return { name: p.name, seconds: +p.duration.toFixed(3), fps: p.fps, frames: B.frameCount(p), plays: Math.abs(play - p.duration) > 0.01 ? +play.toFixed(2) : 0, cuts: cut.length > 1 ? cut.map((c) => `${(B.stretches?.(p).find((s) => s.a === c.a) || {}).n || ''} ${c.cam?.name || 'no camera'} ${at(c.a)} to ${at(c.b)} s`.trim()).join(', ') : '', media: !p.bin ? [] : [...p.takes.map((x) => { const s = x.cam && B.spanOf(p, x), v = B.versions(s || null), i = v.findIndex((y) => y.asset === x.asset); return `Take on ${s ? `cut ${s.n}` : x.cam ? 'a removed camera' : 'the whole shot'}: ${x.name}${i >= 0 && v.length > 1 ? ` (version ${i + 1} of ${v.length})` : ''}${x.trim ? `, without its first ${x.trim.toFixed(2)} s` : ''}`; }), ...p.frames.map((x) => { const t = B.frameTime(p, x), s = x.cam && B.spanOf(p, x); return `${x.slot === 'at' ? 'Pinned frame' : `${x.slot === 'start' ? 'Start' : 'End'} frame of cut ${s?.n || '(gone)'}`}: ${x.name}${t == null ? '' : ` at ${t.toFixed(2)} s`}`; }), ...p.audio.flatMap((t) => t.clips.map((c) => `Sound on ${t.name}: ${c.name}, ${c.t.toFixed(2)} to ${(c.t + c.len).toFixed(2)} s of the video${t.mute ? ', muted' : ''}`)), p.bin.length && `Bin: ${p.bin.length} files.`].filter(Boolean), lines: (p.lines || []).map((x) => `${x.who}${x.how ? ` (${x.how})` : ''} at ${+x.t.toFixed(2)} to ${+x.out.toFixed(2)} s: "${x.text}"`), size: `${p.width}x${p.height}`, target: p.target, shots: p.shots.map((s) => s.name), shot: p.cur, clip: p.ref && `${p.ref.name}, ${p.ref.dur.toFixed(1)} s`, layers: layers.map(show), warnings, prompt, simple: p.layers.filter((l) => l.type === 'person' && l.visible && l.opts.body === 'block').map((l) => l.name) };
}

export function build(a, POSES, fresh) {
  const B = blockout, S = B.S, before = [...S.hist], at = S.histAt, clean = JSON.stringify(S.project);
  const back = (list, i) => { S.hist = list; S.histAt = i; };
  try {
    if (fresh) { B.loadProject(B.emptyProject()); B.flush(); }
    const p = S.project, bad = (m) => { throw new Error(m); }, uid = () => Math.random().toString(36).slice(2, 10), find = (n) => p.layers.find((l) => l.name === n) || p.layers.find((l) => l.id === n);
    if (a.name) p.name = String(a.name); if (a.vertical !== undefined) [p.width, p.height] = a.vertical ? [720, 1280] : [1280, 720]; if (a.aspect) { const f = (B.FRAMES || [['16:9', 1280, 720], ['9:16', 720, 1280]]).find((x) => x[0] === a.aspect); if (!f) bad(B.FRAMES ? `Unknown aspect ${a.aspect}. Use ${B.FRAMES.map((x) => x[0]).join(', ')}.` : 'This aspect needs Blockout Studio 1.9 or later.'); [, p.width, p.height] = f; }
    if (a.fps) p.fps = Math.min(60, Math.max(1, a.fps));
    let len = a.seconds; if (a.target) { p.target = a.target; const f = B.fitTarget(a.target, a.seconds || p.duration); if (f) { p.fps = f.fps; len = f.duration; } }
    if (len) { if (!(len >= 0.05 && len <= 7200)) bad('seconds must be between 0.05 and 7200.'); if (len !== p.duration) B.setLength(len); }
    const EASE = ['linear', 'ease', 'easeIn', 'easeOut', 'smooth', 'hold'];
    const set = (l, id, v) => {
      const q = l.props[id]; if (!q) bad(`${l.name} has no property ${id}. It has: ${Object.keys(l.props).join(', ')}.`);
      const like = (x) => (Array.isArray(q.v) ? Array.isArray(x) && x.length === 3 && x.every(Number.isFinite) : typeof q.v === 'number' ? Number.isFinite(x) : /^#[0-9a-f]{6}$/i.test(x)), want = Array.isArray(q.v) ? 'three numbers' : typeof q.v === 'number' ? 'a number' : 'a color like #2f7fe0';
      if (Array.isArray(v) && v.length && typeof v[0] === 'object') {
        const seen = new Map(); for (const k of v) { if (!Number.isFinite(k.t) || k.t < 0) bad(`${l.name} ${id}: each keyframe needs a time t in seconds.`); if (!like(k.v)) bad(`${l.name} ${id}: the value v must be ${want}.`); if (k.ease && !EASE.includes(k.ease)) bad(`Unknown ease ${k.ease}. Use ${EASE.join(', ')}.`); const t = Math.round(k.t * p.fps) / p.fps; const fx = k.curve && { c: k.curve, d: k.direction || 'both', a: k.strength ?? 100 }; if (fx && !B.CURVES?.[fx.c]) bad(B.CURVES ? `Unknown curve ${fx.c}. Use ${Object.keys(B.CURVES).join(', ')}.` : 'Curves need Blockout Studio 1.7 or later.'); if (fx && !['in', 'out', 'both'].includes(fx.d)) bad('direction is in, out or both.'); seen.set(t, { id: uid(), t, v: k.v, e: k.ease || 'ease', ...(fx && { fx }) }); }
        q.keys = [...seen.values()].sort((x, y) => x.t - y.t); q.v = q.keys[0].v;
      } else { if (!like(v)) bad(`${l.name} ${id} must be ${want}, or a list of keyframes.`); q.v = v; q.keys = []; }
    };
    const later = [];
    for (const d of a.layers || []) {
      if (d.kind === 'helper') d.kind = 'null';
      let l = find(d.name);
      if (d.remove) { if (!l) bad(`No layer called ${d.name}.`); if (l.type === 'env') bad('The surroundings cannot be removed.'); const gone = (x) => x === l || (l.type === 'null' && l.opts.scenery && x.parent === l.id && x.opts.scenery); p.layers = p.layers.filter((x) => !gone(x)); for (const x of p.layers) { if (x.parent === l.id) x.parent = null; if (x.opts.aim === l.id) x.opts.aim = 'poi'; } S.sel = []; continue; }
      if (!l) {
        if (!d.kind) bad(`No layer called ${d.name}. Give a kind to make it. There are: ${p.layers.map((x) => x.name).join(', ')}.`);
        const had = new Set(p.layers.map((x) => x.id)); B.add(d.kind); l = p.layers.find((x) => !had.has(x.id)); if (!l || (l.type === 'shape' && l.opts.shape !== d.kind)) bad(`Could not add ${d.name}. The kind ${d.kind} may need a newer Blockout Studio.`); l.name = d.name;
        if (['person', 'shape'].includes(l.type) && !['ramp', 'stairs'].includes(d.kind)) l.opts.label = d.name.toUpperCase(); if (l.type !== 'camera' && l.type !== 'light') l.props.position.v = d.kind === 'text' ? [0, 1.5, 0] : [0, 0, 0];
      }
      if (d.rename) l.name = d.rename; if (d.label !== undefined && 'label' in l.opts) l.opts.label = d.label; if (d.text !== undefined && l.type === 'text') l.opts.text = d.text;
      if (d.size) { if (l.type !== 'shape') bad(`${l.name} is not a shape, so it has no size. Use height for people.`); if (!d.size.every((x) => x > 0)) bad('Sizes must be above 0.'); l.opts.size = d.size; } if (d.height) { if (!('height' in l.opts)) bad(`${l.name} has no height. Shapes use size.`); l.opts.height = d.height; }
      if (d.body) { if (l.type !== 'person') bad(`${l.name} is not a person, so it has no body.`); if (!['simple', 'posed'].includes(d.body)) bad('body is simple or posed.'); l.opts.body = d.body === 'simple' ? 'block' : 'posable'; }
      if (l.type === 'person' && l.opts.body === 'block' && l.props.sit && ['Sit', 'Stand'].includes(d.pose)) { set(l, 'sit', d.pose === 'Sit' ? 100 : 0); d.pose = null; }
      if (l.type === 'person' && l.opts.body === 'block') { const limb = d.pose ? 'pose' : Object.keys(d.props || {}).find((k) => k in Object.values(POSES)[0]); if (limb) bad(`${l.name} has a simple body, so ${limb} would not show. Lean it with rotation, or set body to posed.`); }
      if (d.color) set(l, 'color', d.color); if (d.pose) { if (l.type !== 'person') bad(`${l.name} is not a person.`); for (const [k, v] of Object.entries(POSES[d.pose] || bad(`Unknown pose ${d.pose}.`))) set(l, k, v); }
      if (d.face_travel !== undefined) l.opts.autoOrient = d.face_travel; if (d.walk_cycle !== undefined) l.opts.gait = d.walk_cycle; if (d.always_run !== undefined) l.opts.jog = d.always_run; if (d.walk_style) { if (l.type !== 'person') bad(`${l.name} is not a person.`); l.opts.walk = d.walk_style; } if (d.aim_height !== undefined) l.opts.aimHeight = d.aim_height; if (d.visible !== undefined) l.visible = d.visible;
      if (d.from !== undefined) l.in = Math.max(0, d.from); if (d.to !== undefined) l.out = d.to != null && d.to >= p.duration ? null : d.to;
      for (const [k, v] of Object.entries(d.props || {})) set(l, k, v);
      if (l.type === 'camera' && !d.aim) { if (d.props?.rotation && !d.props.poi) l.opts.aim = 'free'; else if (d.props?.poi) l.opts.aim = 'poi'; }
      later.push([l, d]);
    }
    for (const [l, d] of later) { // names of layers made further down the list are known now
      if (d.aim) { if (!('aim' in l.opts)) bad(`${l.name} cannot aim.`); const o = { point: 'poi', free: 'free' }[d.aim] || find(d.aim)?.id || bad(`No layer called ${d.aim} to aim at.`); if (o === l.id) bad(`${l.name} cannot aim at itself.`); if (o === 'free' && l.type !== 'camera') bad('Only a camera can be free.'); l.opts.aim = o; }
      if (d.parent !== undefined) { const m = d.parent && (find(d.parent) || bad(`No layer called ${d.parent} to attach to.`)); for (let x = m; x; x = p.layers.find((y) => y.id === x.parent)) if (x === l) bad(`${l.name} cannot be attached to itself.`); l.parent = m?.id || null; }
    }
    if (a.set) { const e = p.layers.find((l) => l.type === 'env'); for (const [k, v] of Object.entries(a.set)) { if (k in e.props) set(e, k, v); else if (k in e.opts) e.opts[k] = v; else bad(`The surroundings have no ${k}. They have: ${[...Object.keys(e.opts), ...Object.keys(e.props)].join(', ')}.`); } }
    if (a.lines) { if (!Array.isArray(p.lines)) bad('Dialogue needs Blockout Studio 1.7 or later.'); p.lines = a.lines.map((x) => { if (!x.text || !Number.isFinite(x.at)) bad('Each line needs text and at.'); const need = B.sayTime(x.text), end = x.to ?? B.sceneTime(p, B.outTime(p, x.at) + need); return { id: uid(), who: x.who || 'Voice-over', text: x.text, how: x.delivery || '', t: x.at, out: Math.min(p.duration, end) }; }); }
    // One undo step for all of it.
    const next = B.validateProject(JSON.parse(JSON.stringify(p))); B.loadProject(next); const now = S.hist[S.histAt]; back([...before.slice(0, at + 1), ...(before[at] === now ? [] : [now])].slice(-150)); S.histAt = S.hist.length - 1;
    B.setTime(0); B.flush(); B.views.forEach((v) => v.fit?.());
  } catch (e) { B.loadProject(JSON.parse(clean)); back(before, at); throw e; }
 
}

export function step(dir) {
  const B = blockout, S = B.S, i = S.histAt + dir; if (i < 0 || i >= S.hist.length) throw new Error(dir < 0 ? 'Nothing to undo.' : 'Nothing to redo.');
  const h = S.hist; B.loadProject(JSON.parse(h[i])); S.hist = h; S.histAt = i; B.flush();
}
export function shots(action, n) {
  const B = blockout, p = B.S.project; if (action === 'open') { if (!p.shots[n - 1]) throw new Error(`There are ${p.shots.length} shots.`); B.goShot(n - 1); } else B.newShot({ add_blank: 'blank', add_copy: 'copy' }[action]);
  B.flush();
}
export function load(src, name) { const B = blockout; B.validateProject(JSON.parse(src)); return B.open(new File([src], name, { type: 'application/json' })); }
// Uses the app's own Save, so that 3D models travel with the project, but keeps the result here instead of asking.
export async function save() {
  const was = window.showSaveFilePicker; let got = null; const kept = new Promise((ok) => { got = ok; });
  window.showSaveFilePicker = async () => ({ name: 'the project', createWritable: async () => { let b; return { write: async (x) => { b = x; }, close: async () => got(b) }; } });
  try { dispatchEvent(new KeyboardEvent('keydown', { key: 's', code: 'KeyS', ctrlKey: true, bubbles: true, cancelable: true })); const b = await Promise.race([kept, new Promise((_, no) => setTimeout(() => no(new Error('The project could not be saved.')), 20000))]); (window.__out ||= {}).project = b; } finally { window.showSaveFilePicker = was; }
}

export async function sheet(times, pass, takes) {
  const B = blockout, p = B.S.project, last = Math.max(0, Math.ceil(p.duration * p.fps - 1e-6) - 1) / p.fps; times ||= Array.from({ length: 6 }, (_, i) => (last * i) / 5); times = times.map((t) => Math.min(last, Math.max(0, t)));
  const two = takes === 'beside', ratio = (p.width * (two ? 2 : 1)) / p.height, cols = Math.min(times.length, ratio < 1.1 ? 4 : ratio > 3 ? 1 : times.length < 5 ? 2 : 3), w = Math.round(Math.min(cols === 1 ? 1280 : 560, (cols === 1 ? 720 : 400) * ratio)), h = Math.round(w / ratio), pw = two ? w / 2 : w, vids = new Map(), miss = [], c = document.createElement('canvas'); c.width = cols * w; c.height = Math.ceil(times.length / cols) * h; const g = c.getContext('2d'); g.font = '600 16px system-ui';
  for (const [i, t] of times.entries()) { const m = await createImageBitmap(await B.frameBlob(t, pass)), x = (i % cols) * w, y = Math.floor(i / cols) * h; g.drawImage(m, x, y, pw, h); if (takes) { const v = await seen(t); if (v) { const k = Math.min(pw / v.videoWidth, h / v.videoHeight), a = v.videoWidth * k, b = v.videoHeight * k, ox = x + (two ? pw : 0); if (two) { g.fillStyle = '#000'; g.fillRect(ox, y, pw, h); } else g.globalAlpha = 0.6; g.drawImage(v, ox + (pw - a) / 2, y + (h - b) / 2, a, b); g.globalAlpha = 1; } else { miss.push(t); if (two) { g.fillStyle = '#222'; g.fillRect(x + pw, y, pw, h); g.fillStyle = '#999'; g.fillText('No take here', x + pw + 14, y + 44); } } } g.fillStyle = '#000b'; g.fillRect(x, y, 62, 24); g.fillStyle = '#fff'; g.fillText(`${t.toFixed(2)} s`, x + 7, y + 17); }
  for (const v of vids.values()) if (v) { URL.revokeObjectURL(v.src); v.removeAttribute('src'); v.load(); } return { times, miss, data: c.toDataURL('image/jpeg', 0.85).split(',')[1] };
  async function seen(t) {
    if (!B.takeAt) throw new Error('Takes need Blockout Studio 1.9 or later.'); const k = B.takeAt(p, t), at = k && B.takeTime(p, k, t); if (at == null) return null;
    if (!vids.has(k.asset)) { const a = await B.getAsset(k.asset); let v = null; if (a) { v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = URL.createObjectURL(a.blob); await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error(`${k.name} cannot be played.`)); }); } vids.set(k.asset, v); }
    const v = vids.get(k.asset); if (v) await new Promise((ok) => { v.onseeked = ok; setTimeout(ok, 4000); v.currentTime = at + 0.001; }); return v;
  }
}
export async function exportPass(pass, sound = true) { const B = blockout; window.__progress = ''; (window.__out ||= {}).video = await B.exportMp4(B.stage, { pass, sound, onProgress: (n, all) => { window.__progress = `${pass}: frame ${n} of ${all}.`; } }); }
export async function still(i) { const B = blockout, p = B.S.project; (window.__out ||= {}).still = await B.frameBlob(i ? (B.sceneTime || ((_, t) => t))(p, (B.frameCount(p) - 1) / p.fps) : 0, 'full'); }

export function clipState() { const r = blockout.S.project.ref, t = document.querySelector('.toast'); return { ok: !!r && r.asset !== window.__clip, bad: t?.classList.contains('bad') ? t.textContent : '' }; }
export function clipSet(start, match) {
  const B = blockout, p = B.S.project, r = p.ref; if (start >= r.dur) throw new Error(`The clip is only ${r.dur.toFixed(1)} s long.`); r.trim = start; if (match) B.setLength(Math.min(60, Math.floor((r.dur - start) * p.fps + 1e-6) / p.fps)); B.edited();
}
// Waits for the app to find the cuts in the clip. Null when this version cannot.
export async function clipCuts() {
  const B = blockout, r = B.S.project.ref; if (!B.clipCuts || !r) return null; await B.clipCuts(r); const parts = B.clipParts(B.S.project), f = B.S.project.fps; return { cuts: (r.cuts || []).length, parts: parts.map((q) => [+(q.from / f).toFixed(2), +((q.end + 1) / f).toFixed(2)]) };
}
export function partPicker() { // picks one part of a clip in an open capture window
  window.__part = (d, part) => { if (part == null) return; const s = [...d.querySelectorAll('select')].find((x) => x.getAttribute('aria-label') === 'Part of the clip'); if (!s || ![...s.options].some((o) => o.value === String(part - 1))) { d.close(); throw new Error(`The clip has no part ${part} here.`); } s.value = String(part - 1); s.dispatchEvent(new Event('change')); };
}
export function clipPlan(o) {
  const B = blockout; if (!B.cameraClips) throw new Error('Separate clips need Blockout Studio 1.8 or later.'); const p = B.S.project, t = { seedance2: { min: 4 }, wanvace: { step: 4 }, wan5b: { step: 4 } }[p.target] || {};
  window.__clips = B.cameraClips(p, { head: o.head || 0, tail: o.tail || 0, min: o.shortest ?? t.min ?? 0, step: t.step || 0, fill: o.handles || (p.ref?.cuts?.length ? 'still' : 'move') }); if (!window.__clips.length) throw new Error('No camera is live in this shot.'); B.keepHeads?.(window.__clips);
  return { list: B.clipList(p, window.__clips.map((c) => [name(c), c])), clips: window.__clips.map((c) => ({ name: name(c), seconds: +(c.frames.length / p.fps).toFixed(2), prompt: B.describe(B.stage, { cam: c.cam, a: c.sa, b: c.sb, shift: c.head / p.fps }) })) }; function name(c) { return `${String(c.n).padStart(2, '0')} ${c.name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim()}`; }
}
export async function clipVideo(i, pass, sound = true) { const B = blockout, c = window.__clips[i]; (window.__out ||= {}).video = await B.exportMp4(B.stage, { frames: c.frames, pass, sound, onProgress: (n, all) => { window.__progress = `clip ${i + 1} of ${window.__clips.length}, ${pass}: frame ${n} of ${all}.`; } }); }
export async function clipStill(i, last) { const B = blockout, p = B.S.project, c = window.__clips[i], q = c.frames[last ? c.frames.length - 1 : 0]; B.stage.only = c.cam; try { (window.__out ||= {}).still = await B.frameBlob(B.sceneTime(p, q.f / p.fps), 'full'); } finally { B.stage.only = null; } }
export async function capture(a) {
  const B = blockout, p = B.S.project; if (!p.ref) throw new Error('Load a reference clip with use_clip first.'); if (document.querySelector('dialog')) throw new Error('A window is open in Blockout Studio. Close it first.');
  if (B.capture) { // 1.9 and later: people, camera and environment in one go
    const what = { everything: 'all', environment: 'environment' }[a.what] || 'people', names = a.layers?.length ? a.layers : a.layer ? [a.layer] : []; for (const n of names) if (p.layers.some((x) => x.name === n && x.type !== 'person')) throw new Error(`${n} is not a person.`);
    if (a.height && names[0]) { const l = p.layers.find((x) => x.name === names[0]); if (l) l.opts.height = a.height; } document.querySelector('.toast')?.remove();
    B.capture(B.stage, { what, who: a.what === 'camera_only' ? 'none' : a.who || (names.length === 1 ? 'largest' : 'all'), names, part: a.part ?? null, move: a.what === 'body_on_the_spot' ? 'body' : 'travel', cam: a.what === 'person_only' || a.keep_camera ? 'off' : a.shaky_camera ? 'exact' : 'smooth', limbs: !!a.limbs, detail: { few: 'light', many: 'full' }[a.detail] || 'normal', much: a.amount && a.amount !== 'balanced' ? a.amount : 'normal', heights: a.height ? Object.fromEntries((names.length ? names : ['Person 1']).map((n) => [n, a.height])) : {} }); return;
  }
  if (a.what === 'everything' || a.what === 'environment' || a.layers?.length > 1) throw new Error('This needs Blockout Studio 1.9 or later.'); if (a.layers?.length) a.layer = a.layers[0]; if (a.who === 'all') a.who = 'largest'; const solo = a.what === 'camera_only'; let added = null, l = p.layers.find((x) => x.type === 'person' && x.name === a.layer);
  if (!solo) { if (!l) { const name = a.layer || 'Person'; if (p.layers.some((x) => x.name === name && x.type !== 'person')) throw new Error(`${name} is not a person.`); const had = new Set(p.layers.map((x) => x.id)); B.add('person'); l = added = p.layers.find((x) => !had.has(x.id)); l.name = name; l.opts.label = name.toUpperCase(); l.props.position.v = [0, 0, 0]; } if (a.height) l.opts.height = a.height; B.edited(); }
  document.querySelector('.toast')?.remove(); B.mocapDialog(B.stage, l); const d = document.querySelector('dialog'), pick = (n, v) => { const s = [...d.querySelectorAll('select')].find((x) => x.getAttribute('aria-label') === n); if (!s) throw new Error(`This version of Blockout Studio has no "${n}" setting. Get version 1.4 or later.`); s.value = v; s.dispatchEvent(new Event('change')); };
  try {
    window.__part(d, a.part); pick('Capture', { camera_only: 'camera', body_on_the_spot: 'body' }[a.what] || 'travel'); pick('Camera', a.what === 'person_only' ? 'off' : a.shaky_camera ? 'exact' : 'smooth'); pick('Person to follow', { left: 'left', right: 'right' }[a.who] || 'big'); pick('Keyframes', { few: 'light', many: 'full' }[a.detail] || 'normal');
    const box = [...d.querySelectorAll('label')].find((x) => x.textContent.startsWith('Track arms'))?.querySelector('input'); if (box && box.checked !== !!a.limbs) box.click();
  } catch (e) { d.close(); if (added) { p.layers = p.layers.filter((x) => x !== added); B.edited(); } throw e; }
  [...d.querySelectorAll('button')].find((b) => b.textContent === 'Capture').click();
}
export async function scenery(a) {
  const B = blockout; if (!B.sceneryDialog) throw new Error('This version of Blockout Studio cannot capture scenery. Get version 1.5 or later.'); if (!B.S.project.ref) throw new Error('Load a reference clip with use_clip first.'); if (document.querySelector('dialog')) throw new Error('A window is open in Blockout Studio. Close it first.');
  document.querySelector('.toast')?.remove(); B.sceneryDialog(B.stage); const d = document.querySelector('dialog'), pick = (n, v) => { const s = [...d.querySelectorAll('select')].find((x) => x.getAttribute('aria-label') === n); s.value = v; s.dispatchEvent(new Event('change')); };
  window.__part(d, a.part); pick('Amount', { few: 'few', many: 'many' }[a.amount] || 'normal'); pick('Camera', a.keep_camera ? 'off' : a.shaky_camera ? 'exact' : 'smooth'); [...d.querySelectorAll('button')].find((b) => b.textContent === 'Capture').click();
}
export function captureProgress() { const d = document.querySelector('dialog'); return d ? d.querySelector('p.hint')?.textContent || '' : null; }
export function cancel() { [...document.querySelectorAll('dialog button')].find((b) => b.textContent === 'Cancel')?.click(); }

// ---- files in the project ----
export function mediaReady() { if (!blockout.doBin) throw new Error('This needs Blockout Studio 1.9 or later.'); if (document.querySelector('dialog')) throw new Error('A window is open in Blockout Studio. Close it first.'); document.querySelector('.toast')?.remove(); return blockout.landed?.n || 0; }
export function landed(n) { const l = blockout.landed; return l && l.n > n ? { ids: l.list, bad: document.querySelector('.toast.bad')?.textContent || '' } : null; }
export function media() {
  const B = blockout, p = B.S.project; if (!p.bin) throw new Error('This needs Blockout Studio 1.9 or later.'); if (!p.bin.length) return 'The bin is empty.';
  const shots = p.shots.map((s) => s.id), on = (x) => { const u = []; if (p.ref?.asset === x.asset) u.push('reference clip'); for (const t of p.takes) if (t.asset === x.asset) u.push(`take on ${t.cam ? `cut ${B.spanOf(p, t)?.n || '?'}` : 'the whole shot'}`); for (const f of p.frames) if (f.asset === x.asset) u.push(`${f.slot === 'at' ? 'pinned' : f.slot} frame`); if (p.audio.some((t) => t.clips.some((c) => c.asset === x.asset))) u.push('sound'); return u; };
  return p.bin.map((x) => { const f = x.use === 'take' && x.from, same = f ? p.bin.filter((y) => y.use === 'take' && y.from && y.from.shot === f.shot && y.from.cam === f.cam && y.from.k === f.k) : [], s = f && f.shot === p.shots[p.cur].id && f.cam ? B.spanOf(p, f) : null, u = on(x); return `- ${x.id}: ${x.name} (${[x.kind, x.dur && `${x.dur.toFixed(2)} s`, x.w && `${x.w}x${x.h}`].filter(Boolean).join(', ')})${f ? `, version ${same.indexOf(x) + 1} of ${same.length} for ${f.cam ? (s ? `cut ${s.n}` : 'a cut') : 'the whole shot'}${f.shot !== p.shots[p.cur].id ? ` of shot ${shots.indexOf(f.shot) + 1 || '(removed)'}` : ''}` : ''}${x.note ? `. Note: ${x.note}` : ''}${u.length ? `. In use now: ${u.join(', ')}` : ''}`; }).join('\n');
}
// Puts files of the bin to use. ids: ids or names, newest first when a name is there twice.
export async function place(ids, o) {
  const B = blockout, bad = (m) => { throw new Error(m); }; if (o.shot) { if (!B.S.project.shots[o.shot - 1]) bad(`There is no shot ${o.shot}.`); B.goShot(o.shot - 1); B.flush(); }
  const p = B.S.project, st = B.stretches(p), cut = o.cut != null ? st.find((s) => s.n === o.cut) || bad(`There is no cut ${o.cut}. The shot has ${st.length}.`) : null, list = ids.map((k) => p.bin.find((x) => x.id === k) || [...p.bin].reverse().find((x) => x.name === k) || bad(`There is nothing called ${k} in the bin.`)), need = (x, kind) => { if (x.kind !== kind) bad(`${x.name} is not a ${kind === 'image' ? 'picture' : 'video'}.`); return x; }; if (o.note) for (const x of list) x.note = o.note; const keep = (x) => { if (o.overlay !== undefined) x.overlay = o.overlay; };
  if (o.as === 'remove') { p.bin = p.bin.filter((x) => !list.includes(x)); const no = (x) => !list.some((y) => y.asset === x.asset); for (const d of [p, ...p.shots.map((s) => s.data).filter(Boolean)]) { if (d.ref && !no(d.ref)) d.ref = null; d.refs = d.refs.filter(no); d.takes = d.takes.filter(no); d.frames = d.frames.filter(no); for (const t of d.audio) t.clips = t.clips.filter(no); d.layers = d.layers.filter((l) => l.type !== 'model' || no({ asset: l.opts.asset })); } }
  else if (o.as === 'off') { const no = (x) => !list.some((y) => y.asset === x.asset); p.takes = p.takes.filter((x) => !no(x) && (!cut || B.sameSpot(x, cut)) ? false : true); p.frames = p.frames.filter(no); for (const t of p.audio) t.clips = t.clips.filter(no); if (p.ref && !no(p.ref)) { p.refs = [p.ref, ...p.refs.filter((x) => x.asset !== p.ref.asset)]; p.ref = null; } }
  else if (o.as === 'take') { list.forEach((x) => need(x, 'video')); const each = !cut && !o.whole_shot && list.length > 1 && list.length === st.length; if (!cut && !each && !o.whole_shot && st.length > 1) bad(`The shot has ${st.length} cuts. Say which with cut, give one file for each cut in order, or set whole_shot.`); list.forEach((x, i) => keep(B.placeTake(x, each ? st[i] : st.length > 1 ? cut : null, { skip: o.skip }))); B.showRef(true); }
  else if (o.as === 'clip') { need(list[0], 'video'); B.showRef(true); B.useAsClip(list[0]); if (o.skip !== undefined) p.ref.trim = o.skip; keep(p.ref); }
  else if (o.as === 'start_frame' || o.as === 'end_frame') { if (!cut && st.length > 1 && list.length !== st.length) bad('Say which cut, or give one picture for each cut in order.'); list.forEach((x, i) => keep(B.pinFrame(need(x, 'image'), o.as.split('_')[0], cut || st[list.length > 1 ? i : 0] || bad('No camera is live in this shot.')))); B.showRef(true); }
  else if (o.as === 'pinned_frame') { if (!(o.at >= 0 && o.at < p.duration)) bad('Give at, a second of the timeline.'); keep(B.pinFrame(need(list[0], 'image'), 'at', null, Math.round(o.at * p.fps) / p.fps)); B.showRef(true); }
  else if (o.as === 'sound') { let t = o.at ?? (cut ? B.outTime(p, cut.a) : 0); const tn = o.track || (o.guide && 'Guide'), track = tn && (p.audio.find((x) => x.name === tn) || B.desk.addTrack(tn)); if (o.guide != null && track) { if (o.guide && !B.guides) throw new Error('Guide tracks need Blockout Studio 1.9 or later.'); track.guide = o.guide; } for (const x of list) { if (!(await B.buffer(x.asset))) bad(`${x.name} has no sound that can be used.`); const c = B.desk.place(x, t, track || null); if (o.skip) { c.trim = Math.min(o.skip, c.dur - 0.05); c.len = c.dur - c.trim; } if (o.length) c.len = Math.min(c.len, o.length); if (o.volume != null) c.gain = o.volume; if (o.fade_in != null) c.fi = o.fade_in; if (o.fade_out != null) c.fo = o.fade_out; t = c.t + c.len; } }
  B.edited(); B.flush();
}
export function framePlan(o) {
  const B = blockout, p = B.S.project; if (!B.cutFrames) throw new Error('This needs Blockout Studio 1.9 or later.'); const f = (n) => n.replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim();
  window.__frames = o.times?.length ? o.times.map((t) => { const at = Math.min(p.duration - 1 / p.fps, Math.max(0, Math.round(t * p.fps) / p.fps)); return { t: at, name: `f${String(Math.round(at * p.fps)).padStart(4, '0')}` }; }) : B.cutFrames({ first: ['start'], last: ['end'] }[o.which]).filter((x) => !o.cuts?.length || o.cuts.includes(x.s.n)); if (!window.__frames.length) throw new Error('There is no such cut.'); return window.__frames.map((x) => ({ name: f(x.name), t: +x.t.toFixed(3) }));
}
export async function frameAt(i, look) { const B = blockout; (window.__out ||= {}).still = await B.frameBlob(window.__frames[i].t, look); }
export async function soundFile() { const B = blockout, p = B.S.project; if (!B.hasSound?.(p, true)) return false; (window.__out ||= {}).sound = await B.mixWav(B.soundPlan({}), B.frameCount(p) / p.fps); return true; }
export async function packed() { if (!blockout.packed) throw new Error('Saving with files needs Blockout Studio 1.9 or later.'); (window.__out ||= {}).project = await blockout.packed(); }
export function opened(was) { const B = blockout, t = document.querySelector('.toast'); return { ok: t?.textContent.startsWith('Opened '), bad: t?.classList.contains('bad') ? t.textContent : '' }; }

export function compareReady() { if (!blockout.compareDialog) throw new Error('Comparing needs Blockout Studio 1.7 or later.'); if (document.querySelector('dialog')) throw new Error('A window is open in Blockout Studio. Close it first.'); }
export function compared() { const d = document.querySelector('dialog'); return d?.result ? { rows: d.result, said: d.querySelector('p.hint')?.textContent || '', fps: blockout.S.project.fps } : null; }
export async function comparedVideo() {
  const was = window.showSaveFilePicker, d = document.querySelector('dialog'); let got = null; const kept = new Promise((ok) => { got = ok; });
  window.showSaveFilePicker = async () => ({ name: 'the comparison', createWritable: async () => { const parts = []; return new WritableStream({ write: (x) => { parts.push([x.position || 0, x.data.slice()]); }, close: () => { const u = new Uint8Array(Math.max(...parts.map(([p, x]) => p + x.length))); for (const [p, x] of parts) u.set(x, p); got(new Blob([u])); } }); } });
  try { d.querySelector('.dfoot .pri').click(); const b = await Promise.race([kept, new Promise((_, no) => setTimeout(() => no(new Error('The comparison could not be saved.')), 300000))]); (window.__out ||= {}).video = b; } finally { window.showSaveFilePicker = was; }
}
export function closeDialog() { document.querySelector('dialog')?.close(); }

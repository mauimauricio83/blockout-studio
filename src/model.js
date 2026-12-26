// Project data model, keyframe evaluation, undo history.
import { LIBRARY } from './library.js';
import { ease, validFx } from './curves.js';
export const uid = () => Math.random().toString(36).slice(2, 10);
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const EASES = [
  ['linear', 'Linear'], ['ease', 'Soft both ways'], ['easeIn', 'Ease in (arrive soft)'],
  ['easeOut', 'Ease out (leave soft)'], ['smooth', 'Smooth through'], ['hold', 'Hold'],
];

const vec = (label, unit, step, dec = 2, extra = {}) => ({ label, kind: 'vec3', unit, step, dec, ...extra });
const num = (label, unit, step, min, max, dec = 0, extra = {}) => ({ label, kind: 'num', unit, step, min, max, dec, ...extra });
const col = (label, extra = {}) => ({ label, kind: 'color', ...extra });

const TRANSFORM = {
  position: vec('Position', 'm', 0.02, 2, { group: 'Transform' }),
  rotation: vec('Rotation', '°', 0.5, 1, { group: 'Transform' }),
  scale: vec('Scale', '%', 0.5, 0, { group: 'Transform' }),
};
const LOOK = {
  color: col('Color', { group: 'Appearance' }),
  opacity: num('Opacity', '%', 0.5, 0, 100, 0, { group: 'Appearance' }),
};
const joint = (label, axes) => vec(label, '°', 0.5, 0, { group: 'Pose', axes });
const bend = (label) => num(label, '°', 0.5, 0, 150, 0, { group: 'Pose' });
const LIMB = ['Swing forward', 'Out to the side', 'Turn'];
export const POSE = {
  torso: joint('Torso', ['Bend forward', 'Twist left', 'Lean left']),
  armL: joint('Left arm', LIMB), elbowL: bend('Left elbow'), armR: joint('Right arm', LIMB), elbowR: bend('Right elbow'),
  legL: joint('Left leg', LIMB), kneeL: bend('Left knee'), legR: joint('Right leg', LIMB), kneeR: bend('Right knee'),
};
export const DEFS = {
  camera: {
    position: TRANSFORM.position,
    poi: vec('Aim point', 'm', 0.02, 2, { group: 'Transform' }),
    rotation: vec('Tilt / Pan / Roll', '°', 0.25, 1, { group: 'Transform' }),
    focal: num('Focal length', 'mm', 0.2, 8, 300, 1, { group: 'Lens' }),
    shake: num('Handheld shake', '%', 0.5, 0, 300, 0, { group: 'Lens' }),
  },
  person: {
    ...TRANSFORM,
    headTurn: num('Head turn', '°', 0.5, -120, 120, 0, { group: 'Transform' }),
    headTilt: num('Head tilt', '°', 0.5, -80, 80, 0, { group: 'Transform' }),
    sit: num('Sit', '%', 0.5, 0, 100, 0, { group: 'Pose' }),
    ...POSE,
    ...LOOK,
  },
  shape: { ...TRANSFORM, ...LOOK },
  model: { ...TRANSFORM, ...LOOK },
  text: { ...TRANSFORM, ...LOOK },
  null: { ...TRANSFORM },
  light: {
    position: TRANSFORM.position,
    poi: vec('Aim at', 'm', 0.02, 2, { group: 'Transform' }),
    intensity: num('Intensity', '%', 0.5, 0, 1000, 0, { group: 'Light' }),
    color: col('Color', { group: 'Light' }),
    cone: num('Cone angle', '°', 0.3, 2, 85, 0, { group: 'Light' }),
    feather: num('Cone feather', '%', 0.5, 0, 100, 0, { group: 'Light' }),
  },
  env: {
    speed: num('Scene speed', '%', 0.5, 5, 400, 0, { group: 'Time' }),
    ambient: num('Ambient light', '%', 0.5, 0, 300, 0, { group: 'Global light' }),
    ambientColor: col('Ambient color', { group: 'Global light' }),
    background: col('Background', { group: 'Set' }),
    floor: col('Floor and walls', { group: 'Set' }),
    grid: num('Grid strength', '%', 0.5, 0, 100, 0, { group: 'Set' }),
  },
};
export const defsOf = (l) => DEFS[l.type] || {};
export function visibleProps(l) {
  return Object.keys(defsOf(l)).filter((id) => {
    if (id === 'poi') return l.type === 'light' ? l.opts.kind !== 'point' && !isLayerAim(l) : l.opts.aim === 'poi';
    if (id in POSE) return l.opts.body === 'posable';
    if (id === 'cone' || id === 'feather') return l.opts.kind === 'spot';
    return true;
  });
}
export const isLayerAim = (l) => l.opts.aim && l.opts.aim !== 'poi' && l.opts.aim !== 'free';

const P = (v) => ({ v, keys: [] });
const xf = (pos, rot = [0, 0, 0]) => ({ position: P(pos), rotation: P(rot), scale: P([100, 100, 100]) });
export const PALETTE = ['#2f7fe0', '#f0782a', '#2fa866', '#d8437a', '#8a5bd6', '#e2b01e', '#25a5b5', '#8b8f96'];
export const SHAPES = { box: 'Box', sphere: 'Sphere', cylinder: 'Cylinder', cone: 'Cone', card: 'Card', ramp: 'Ramp', stairs: 'Stairs', ...Object.fromEntries(Object.entries(LIBRARY).map(([k, x]) => [k, x.name])) };

export function makeLayer(kind, o = {}) {
  const base = (type, name, props, opts) => ({
    id: uid(), type, name, visible: true, solo: false, locked: false, in: 0, out: null, parent: null,
    ui: { open: false, only: null }, props, opts, ...o.layer,
  });
  const c = o.color || '#8b8f96';
  const pos = o.pos;
  const look = (color) => ({ color: P(color), opacity: P(100) });
  if (kind === 'camera') return base('camera', o.name || 'Camera', { position: P(pos || [0, 1.6, 7]), poi: P([0, 1.1, 0]), rotation: P([0, 0, 0]), focal: P(35), shake: P(0) }, { aim: 'poi', aimHeight: 1.2, shakeSpeed: 1 });
  if (kind === 'person') return base('person', o.name || 'Person', { ...xf(pos || [0, 0, 0], o.rot), headTurn: P(0), headTilt: P(0), sit: P(0), ...Object.fromEntries(Object.keys(POSE).map((k) => [k, P(POSE[k].kind === 'vec3' ? [0, 0, 0] : 0)])), ...look(o.color || PALETTE[0]) }, { body: 'posable', gait: true, walk: 'natural', height: 1.75, label: o.label ?? o.name ?? 'PERSON', labelMode: 'surface', labelSize: 100, autoOrient: false, grid: false });
  if (kind in SHAPES) {
    const size = o.size || { box: [1, 1, 1], sphere: [1, 1, 1], cylinder: [0.8, 1.2, 0.8], cone: [1, 1.4, 1], card: [2, 1.2, 0.04], ramp: [2, 1, 3], stairs: [2, 1.2, 2.4] }[kind] || [...LIBRARY[kind].size];
    return base('shape', o.name || SHAPES[kind], { ...xf(pos || [0, 0, 0], o.rot), ...look(c) }, { shape: kind, size, pivot: 'base', label: o.label ?? '', labelMode: kind === 'box' || kind === 'card' ? 'surface' : 'float', labelSize: 100, autoOrient: false, grid: false });
  }
  if (kind === 'model') return base('model', o.name || '3D model', { ...xf(pos || [0, 0, 0]), ...look(c) }, { asset: o.asset || null, file: o.file || '', fit: 0, flat: true, label: '', labelMode: 'float', labelSize: 100, autoOrient: false, grid: false });
  if (kind === 'text') return base('text', o.name || 'Text', { ...xf(pos || [0, 1.5, 0]), ...look(o.color || '#222222') }, { text: o.text || 'TEXT', height: 0.5, billboard: false });
  if (kind === 'null') return base('null', o.name || 'Helper', xf(pos || [0, 0, 0]), {});
  if (['sun', 'spot', 'point'].includes(kind)) return base('light', o.name || { sun: 'Sun', spot: 'Spot light', point: 'Point light' }[kind], { position: P(pos || (kind === 'sun' ? [4, 7, 5] : [2, 4, 3])), poi: P([0, 0, 0]), intensity: P(o.intensity ?? (kind === 'sun' ? 60 : 100)), color: P('#ffffff'), cone: P(30), feather: P(40) }, { kind, aim: 'poi', aimHeight: 1, shadow: kind !== 'point' });
  if (kind === 'env') return { ...base('env', 'Environment', { speed: P(100), ambient: P(55), ambientColor: P('#ffffff'), background: P('#e9eaec'), floor: P('#e6e7e9'), grid: P(60) }, { set: 'floor', gridSize: 1, gridColor: '#5b6068', width: 14, depth: 14, height: 4, edges: true }), id: 'env' };
  throw new Error('Unknown layer kind ' + kind);
}

// Frame shapes that video models offer. The short side is always 720.
export const FRAMES = [['21:9', 1680, 720], ['2:1', 1440, 720], ['16:9', 1280, 720], ['3:2', 1080, 720], ['4:3', 960, 720], ['1:1', 720, 720], ['3:4', 720, 960], ['2:3', 720, 1080], ['9:16', 720, 1280]];
export const frameName = (p) => FRAMES.find((f) => f[1] === p.width && f[2] === p.height)?.[0] || `${p.width}:${p.height}`;
export function emptyProject() {
  return { app: 'blockout-studio', version: 2, name: 'Untitled project', width: 1280, height: 720, fps: 24, target: 'none', shots: [{ id: uid(), name: 'Shot 1', data: null }], cur: 0, duration: 5, markers: [], lines: [], ref: null, refs: [], takes: [], frames: [], audio: [], heads: [], bin: [], layers: [makeLayer('camera', { name: 'Camera 1' }), makeLayer('sun'), makeLayer('env')] };
}
const K = (t, v, e = 'ease') => ({ id: uid(), t, v, e });
export function demoProject() {
  const p = emptyProject();
  p.name = 'Demo shot';
  const cam = p.layers[0];
  cam.props.position.keys = [K(0, [-3.4, 2.3, 8.4]), K(2.5, [-0.4, 1.7, 6], 'smooth'), K(5, [3.2, 1.35, 3.9])];
  cam.props.poi.keys = [K(0, [0, 0.9, -0.6]), K(5, [0.5, 1.3, 0])];
  cam.props.focal.keys = [K(0, 28), K(5, 45)];
  cam.ui.open = true;
  const a = makeLayer('person', { name: 'Hero', label: 'HERO', pos: [-3.2, 0, 1], color: PALETTE[0] });
  a.props.position.keys = [K(0, [-3.4, 0, -1.6], 'easeIn'), K(1.7, [-1.5, 0, 0.3], 'smooth'), K(3.4, [0.1, 0, 0.4])];
  a.props.position.keys[0].e = 'linear';
  a.opts.autoOrient = true;
  const b = makeLayer('person', { name: 'Friend', label: 'FRIEND', pos: [1.35, 0, 0.3], rot: [0, -70, 0], color: PALETTE[1] });
  b.props.armR.v = [15, 6, 0]; b.props.elbowR.v = 70;
  b.props.headTurn.keys = [K(1.2, 35), K(2.2, 0)];
  const car = makeLayer('box', { name: 'Car', label: 'CAR', size: [4.2, 1.4, 1.8], pos: [5, 0, -3.6], color: '#9aa0a8' });
  car.props.position.keys = [K(0, [7, 0, -3.6], 'linear'), K(5, [-5, 0, -3.6], 'linear')];
  const table = makeLayer('cylinder', { name: 'Table', label: 'TABLE', size: [0.9, 0.75, 0.9], pos: [2.5, 0, 0.9], color: '#c9ccd1' });
  p.layers.splice(1, 0, a, b, car, table);
  return p;
}

const n = (v, a, b, f) => (v != null && Number.isFinite(+v) ? clamp(+v, a, b) : f);
const text = (v, f = '') => String(v ?? f).slice(0, 300), list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
function clipRef(r) {
  if (!r || typeof r.asset !== 'string' || !(r.dur > 0)) return null; const trim = n(r.trim, 0, r.dur * 0.999, 0);
  return { asset: r.asset, name: String(r.name || 'Clip'), dur: +r.dur, in: n(r.in, 0, 7200, 0), out: r.out == null ? null : n(r.out, 0, 7200, null), trim, speed: n(r.speed, 0.1, 4, 1), loop: !!r.loop, sound: r.sound !== false, overlay: !!r.overlay, opacity: n(r.opacity, 5, 100, 50), ...(Array.isArray(r.cuts) && { cuts: r.cuts.filter((c) => c > 0 && c < r.dur).sort((a, b) => a - b) }) };
}
const spot = (x) => ({ cam: typeof x.cam === 'string' ? x.cam : null, k: Math.round(n(x.k, 0, 999, 0)) }); // which stretch of which camera
function validateShot(d, old) {
  const out = { duration: n(d.duration, 0.05, 7200, 5), markers: [], lines: [], ref: clipRef(d.ref) };
  out.refs = list(d.refs).map(clipRef).filter(Boolean);
  out.takes = list(d.takes).filter((x) => typeof x.asset === 'string' && x.dur > 0).map((x) => ({ id: x.id || uid(), asset: x.asset, name: text(x.name, 'Take'), dur: +x.dur, ...spot(x), trim: n(x.trim, 0, x.dur * 0.999, 0), speed: n(x.speed, 0.1, 4, 1), sound: x.sound !== false, overlay: x.overlay !== false, opacity: n(x.opacity, 5, 100, 60) }));
  out.frames = list(d.frames).filter((x) => typeof x.asset === 'string').map((x) => ({ id: x.id || uid(), asset: x.asset, name: text(x.name, 'Frame'), slot: ['start', 'end'].includes(x.slot) ? x.slot : 'at', t: n(x.t, 0, 7200, 0), ...spot(x), overlay: x.overlay !== false, opacity: n(x.opacity, 5, 100, 50) }));
  out.audio = list(d.audio).map((x, i) => ({ id: x.id || uid(), name: text(x.name, `Track ${i + 1}`), gain: n(x.gain, 0, 400, 100), pan: n(x.pan, -100, 100, 0), guide: !!x.guide, mute: !!x.mute, solo: !!x.solo, clips: list(x.clips).filter((c) => typeof c.asset === 'string' && c.dur > 0).map((c) => { const trim = n(c.trim, 0, c.dur - 0.01, 0); return { id: c.id || uid(), asset: c.asset, name: text(c.name, 'Sound'), dur: +c.dur, t: n(c.t, 0, 7200, 0), trim, len: n(c.len, 0.01, c.dur - trim, c.dur - trim), gain: n(c.gain, 0, 400, 100), pan: n(c.pan, -100, 100, 0), fi: n(c.fi, 0, 600, 0), fo: n(c.fo, 0, 600, 0), bass: n(c.bass, -24, 24, 0), treble: n(c.treble, -24, 24, 0), lowCut: n(c.lowCut, 0, 2000, 0), highCut: n(c.highCut, 0, 20000, 0), room: n(c.room, 0, 100, 0) }; }) }));
  out.heads = list(d.heads).map((x) => ({ ...spot(x), head: n(x.head, 0, 600, 0), len: n(x.len, 0, 7200, 0) }));
  if (Array.isArray(d.lines)) out.lines = d.lines.filter((x) => Number.isFinite(x?.t) && typeof x.text === 'string').map((x) => { const t = Math.max(0, x.t); return { id: x.id || uid(), who: String(x.who || ''), text: x.text, how: String(x.how || ''), t, out: n(x.out, t + 0.04, 7200, t + 1) }; }).sort((a, b) => a.t - b.t);
  if (Array.isArray(d.markers)) out.markers = d.markers.filter((m) => Number.isFinite(m?.t)).map((m) => ({ id: m.id || uid(), t: Math.max(0, m.t), name: String(m.name || '') }));
  out.layers = (Array.isArray(d.layers) ? d.layers : []).filter((l) => l && DEFS[l.type]).map((l) => {
    const kind = l.type === 'shape' ? (SHAPES[l.opts?.shape] ? l.opts.shape : 'box') : l.type === 'light' ? (['sun', 'spot', 'point'].includes(l.opts?.kind) ? l.opts.kind : 'sun') : l.type;
    const base = makeLayer(kind); if (l.type === 'person' && old) base.opts.body = 'block'; // people saved before limbs existed keep their look
    const m = { ...base, ...l, name: String(l.name || base.name), opts: { ...base.opts, ...l.opts }, ui: { ...base.ui, ...l.ui }, props: {} };
    for (const id in DEFS[l.type]) {
      const kindOf = DEFS[l.type][id].kind, def = base.props[id].v, src = l.props?.[id];
      const ok = (v) => kindOf === 'vec3' ? Array.isArray(v) && v.length === 3 && v.every(Number.isFinite) : kindOf === 'num' ? Number.isFinite(v) : /^#[0-9a-f]{6}$/i.test(v);
      m.props[id] = { v: ok(src?.v) ? src.v : def, keys: (src?.keys || []).filter((k) => Number.isFinite(k.t) && ok(k.v)).map((k) => ({ id: k.id || uid(), t: k.t, v: k.v, e: EASES.some((e) => e[0] === k.e) ? k.e : 'linear', ...(validFx(k.fx) && { fx: validFx(k.fx) }) })).sort((x, y) => x.t - y.t) };
    }
    return m;
  });
  if (!out.layers.some((l) => l.type === 'env')) out.layers.push(makeLayer('env'));
  return out;
}
export function validateProject(d) {
  if (!d || d.app !== 'blockout-studio' || !Array.isArray(d.layers)) throw new Error('This is not a Blockout Studio project file.');
  const old = !(d.version >= 2), side = (v) => Number.isInteger(+v) && +v >= 240 && +v <= 1920 && +v % 2 === 0, sized = side(d.width) && side(d.height);
  const all = Array.isArray(d.shots) && d.shots.length ? d.shots : [{ name: 'Shot 1' }], cur = clamp(Math.round(+d.cur || 0), 0, all.length - 1);
  const out = {
    app: 'blockout-studio', version: 2, name: String(d.name || 'Untitled project'), width: sized ? +d.width : 1280, height: sized ? +d.height : 720, fps: n(d.fps, 1, 60, 24), target: TARGETS[d.target] ? d.target : 'none',
    bin: list(d.bin).filter((x) => typeof x.asset === 'string').map(binItem), shots: all.map((x, i) => ({ id: x?.id || uid(), name: String(x?.name || `Shot ${i + 1}`), data: i === cur ? null : validateShot(x?.data || {}, old) })), cur, ...validateShot(d, old),
  };
  fillBin(out); return out;
}

// ---------- bin ----------
// Every outside file the project uses or keeps at hand. asset: where it is stored on this computer. use: 'take' for finished renders, 'frame' for stills.
// from: the shot, camera and stretch a take or frame belongs to, so that all versions for a cut can be found.
const KINDS = ['video', 'image', 'audio', 'model'];
function binItem(x) { return { id: x.id || uid(), asset: x.asset, name: text(x.name, 'File'), kind: KINDS.includes(x.kind) ? x.kind : 'video', use: ['take', 'frame', 'recording'].includes(x.use) ? x.use : '', dur: n(x.dur, 0, 1e6, 0), w: n(x.w, 0, 1e5, 0), h: n(x.h, 0, 1e5, 0), note: text(x.note), added: n(x.added, 0, 1e15, 0), from: x.from && typeof x.from === 'object' ? { shot: String(x.from.shot || ''), ...spot(x.from) } : null }; }
export const binOf = (asset, p = S.project) => p.bin.find((x) => x.asset === asset) || null;
export function addToBin(d, p = S.project) { const had = p.bin.find((x) => x.asset === d.asset); if (had) return Object.assign(had, d); const x = binItem({ added: Date.now(), ...d }); p.bin.push(x); return x; }
// Everything a shot points at: [{ asset, name, kind, dur, use }]
export function usedBy(d) { return [d.ref, ...(d.refs || [])].filter(Boolean).map((r) => ({ asset: r.asset, name: r.name, kind: 'video', dur: r.dur })).concat((d.takes || []).map((x) => ({ asset: x.asset, name: x.name, kind: 'video', dur: x.dur, use: 'take' })), (d.frames || []).map((x) => ({ asset: x.asset, name: x.name, kind: 'image', use: 'frame' })), (d.audio || []).flatMap((t) => t.clips.map((c) => ({ asset: c.asset, name: c.name, kind: 'audio', dur: c.dur }))), d.layers.filter((l) => l.type === 'model' && l.opts.asset).map((l) => ({ asset: l.opts.asset, name: l.opts.file || l.name, kind: 'model' }))); }
function fillBin(p) { for (const d of [p, ...p.shots.map((x) => x.data).filter(Boolean)]) for (const u of usedBy(d)) if (!binOf(u.asset, p)) p.bin.push(binItem({ ...u })); } // projects from before the bin

// ---------- shots ----------
// The open shot lives at the top level of the project; the others wait in shots[i].data.
const PARTS = ['duration', 'layers', 'markers', 'lines', 'ref', 'refs', 'takes', 'frames', 'audio', 'heads'];
const shotData = (p) => Object.fromEntries(PARTS.map((k) => [k, p[k]]));
export function openShot(i) {
  const p = S.project; if (i === p.cur || !p.shots[i]) return;
  p.shots[p.cur].data = shotData(p); Object.assign(p, p.shots[i].data); p.shots[i].data = null; p.cur = i;
  S.t = 0; S.selKeys.clear(); S.sel = S.sel.filter(layerById);
}
export function eachShot(fn) { const p = S.project; fn(shotData(p), p.cur); p.shots.forEach((x, i) => { if (x.data) fn(x.data, i); }); }
export function addShot(data, name) { const p = S.project; p.shots.splice(p.cur + 1, 0, { id: uid(), name, data: { markers: [], lines: [], ref: null, refs: [], takes: [], frames: [], audio: [], heads: [], ...data } }); openShot(p.cur + 1); }
export const cloneShot = () => structuredClone(shotData(S.project));

// ---------- reference clip timing ----------
export const refEnd = (r, D) => { const nat = r.loop ? D : r.in + (r.dur - r.trim) / r.speed; return Math.min(D, nat, r.out ?? nat); };
export function refAt(r, t, D) {
  if (!r || t < r.in - 1e-6 || t >= refEnd(r, D) - 1e-6) return null;
  let s = Math.max(0, t - r.in) * r.speed; if (r.loop) s %= r.dur - r.trim;
  return Math.min(r.dur - 0.001, r.trim + s);
}

// ---------- video model limits ----------
export const TARGETS = {
  none: { label: 'No specific model' },
  seedance2: { label: 'Seedance 2.0', fps: 24, min: 4, max: 15, note: '4 to 15 seconds. Reference clips can total 15 seconds.' },
  wanvace: { label: 'Wan 2.1 / 2.2 VACE (14B)', fps: 16, step: 4, max: 81 / 16, note: 'Usually 81 frames at 16 fps. Frame counts must be a multiple of 4, plus 1.' },
  wan5b: { label: 'Wan 2.2 (5B)', fps: 24, step: 4, max: 121 / 24, note: 'Usually 121 frames at 24 fps. Frame counts must be a multiple of 4, plus 1.' },
};
// ---------- scene speed ----------
// The environment's speed curve slows or speeds up everything at once. Keyframes keep their place on the timeline (scene time);
// what the viewer sees runs in output time. Without a speed change both are the same.
let warp = null;
function warpOf(p) {
  const q = p.layers?.find((l) => l.type === 'env')?.props.speed; if (!q || (!q.keys.length && q.v === 100)) return null;
  const key = JSON.stringify([q, p.duration]); if (warp?.key === key) return warp;
  const N = Math.min(400000, Math.max(2, Math.ceil(p.duration * 240))), h = p.duration / N, sum = new Float64Array(N + 1), at = (i) => 100 / clamp(evalProp(q, i * h, 'num'), 5, 400);
  let a = at(0); for (let i = 1; i <= N; i++) { const b = at(i); sum[i] = sum[i - 1] + ((a + b) / 2) * h; a = b; }
  return (warp = { key, N, h, sum });
}
export function outTime(p, t) { const w = warpOf(p); if (!w) return t; const f = clamp(t / w.h, 0, w.N), i = Math.min(w.N - 1, Math.floor(f)); return w.sum[i] + (w.sum[i + 1] - w.sum[i]) * (f - i); }
export function sceneTime(p, o) {
  const w = warpOf(p); if (!w) return o; let a = 0, b = w.N; if (o >= w.sum[b]) return p.duration; if (o <= 0) return 0;
  while (b - a > 1) { const m = (a + b) >> 1; w.sum[m] <= o ? (a = m) : (b = m); } return (a + (o - w.sum[a]) / (w.sum[b] - w.sum[a])) * w.h;
}
export const outDur = (p) => outTime(p, p.duration);
export const warped = (p) => !!warpOf(p);
export const speedAt = (p, t) => { const q = p.layers.find((l) => l.type === 'env')?.props.speed; return q ? clamp(evalProp(q, t, 'num'), 5, 400) : 100; };

// ---------- cuts and dialogue ----------
// Which camera is live when: [{ cam, a, b }], cam is null where no camera covers the time.
export function cuts(p) {
  const D = p.duration, e = 1e-6, ts = new Set([0, D]); for (const l of p.layers) if (l.type === 'camera') { if (l.in > e && l.in < D - e) ts.add(l.in); if (l.out != null && l.out > e && l.out < D - e) ts.add(l.out); }
  const s = [...ts].sort((a, b) => a - b), out = [];
  for (let i = 0; i + 1 < s.length; i++) { if (s[i + 1] - s[i] < 1e-4) continue; const cam = activeCamera(p, (s[i] + s[i + 1]) / 2), last = out[out.length - 1]; if (last && last.cam === cam) last.b = s[i + 1]; else out.push({ cam, a: s[i], b: s[i + 1] }); }
  return out;
}
// ---------- takes and frames ----------
// The live stretches of the shot, numbered as in the Cuts row. k tells several stretches of one camera apart.
export function stretches(p) { const seen = new Map(); let i = 0; return cuts(p).filter((s) => s.cam).map((s) => { const k = seen.get(s.cam.id) || 0; seen.set(s.cam.id, k + 1); return { ...s, k, n: ++i }; }); }
export const stretchAt = (p, t) => stretches(p).find((s) => t >= s.a - 1e-6 && t < s.b - 1e-6) || null;
export const sameSpot = (x, s) => (x.cam || null) === (s?.cam?.id ?? s?.cam ?? null) && (x.k || 0) === (s?.k || 0);
// Where a take or frame sits now: it follows its cut. Null when its camera is gone. A take without a camera covers the whole shot.
export function spanOf(p, x) { if (!x.cam) return { a: 0, b: p.duration, n: 0 }; return stretches(p).find((s) => s.cam.id === x.cam && s.k === x.k) || null; }
export function frameTime(p, x) { if (x.slot === 'at') return x.t < p.duration ? x.t : null; const s = spanOf(p, x), f = p.fps; return s ? (x.slot === 'start' ? Math.ceil(s.a * f - 1e-3) : Math.max(Math.ceil(s.a * f - 1e-3), Math.ceil(s.b * f - 1e-3) - 1)) / f : null; }
export function takeAt(p, t) { const s = stretchAt(p, t); return (s && p.takes.find((x) => x.cam && sameSpot(x, s))) || p.takes.find((x) => !x.cam) || null; }
export function takeTime(p, x, t) { const s = spanOf(p, x); if (!s || t < s.a - 1e-6 || t >= s.b - 1e-6) return null; const at = x.trim + (outTime(p, t) - outTime(p, s.a)) * x.speed; return at < x.dur - 1e-3 ? at : null; } // a take is a finished video, so it runs in output time
export const pinAt = (p, t) => p.frames.find((x) => { const f = frameTime(p, x); return f != null && Math.abs(f - t) < 0.5 / p.fps; }) || null;

// Seconds needed to say a line at a normal pace, with short breaths after commas and full stops.
export function sayTime(text) { const w = (text.match(/[\p{L}\p{N}]+(['’-][\p{L}\p{N}]+)*/gu) || []).length, stops = (text.trim().slice(0, -1).match(/[.!?…]+/g) || []).length, commas = (text.match(/[,;:]/g) || []).length; return w ? +(0.25 + w / 2.7 + stops * 0.35 + commas * 0.15).toFixed(2) : 0; }
export function lineIssue(p, x) {
  const need = sayTime(x.text), have = outTime(p, Math.min(x.out, p.duration)) - outTime(p, x.t), f = (v) => +v.toFixed(1);
  if (!need) return 'This line has no words.'; if (x.out > p.duration + 1e-6) return 'This line runs past the end of the shot.';
  if (have < need * 0.85) return `Too short: this line needs about ${f(need)} s and has ${f(have)} s.`;
  if (p.lines.some((y) => y !== x && y.id !== x.id && y.t < x.out - 0.05 && x.t < y.out - 0.05)) return 'This line overlaps another one.';
  const c = cuts(p).find((s) => s.a > x.t + 0.05 && s.a < x.out - 0.05); return c ? `A cut falls in the middle of this line, at ${f(outTime(p, c.a))} s.` : '';
}

export function targetIssues(p, duration = outDur(p), fps = p.fps, target = p.target) {
  const g = TARGETS[target], N = Math.max(1, Math.ceil(duration * fps - 1e-6)), out = []; if (!g?.fps) return out;
  if (fps !== g.fps) out.push(`${g.label} works at ${g.fps} fps; this project is ${fps} fps.`);
  if (g.min && duration < g.min - 1e-6) out.push(`Too short: ${g.label} needs at least ${g.min} s.`);
  if (duration > g.max + 0.5 / fps) out.push(`Longer than ${g.label} usually handles (${g.step ? `${Math.round(g.max * g.fps)} frames` : `${g.max} s`}).`);
  if (g.step && (N - 1) % g.step) out.push(`${N} frames: the count should be a multiple of ${g.step}, plus 1.`);
  return out;
}
export function fitTarget(target, duration) {
  const g = TARGETS[target]; if (!g?.fps) return null;
  let d = clamp(duration, g.min || 1 / g.fps, g.max), N = Math.max(1, Math.round(d * g.fps)); if (g.step) N = Math.min(Math.round(g.max * g.fps), Math.max(1, Math.round((N - 1) / g.step)) * g.step + 1);
  return { fps: g.fps, duration: N / g.fps, frames: N };
}

// ---------- evaluation ----------
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rgbHex = (c) => '#' + c.map((x) => clamp(Math.round(x), 0, 255).toString(16).padStart(2, '0')).join('');

// Each key type sets the velocity on both sides of the key; segments are cubic Hermite curves.
// Ease = zero velocity, linear = segment slope, smooth = velocity through neighbours.
function vel(keys, i, c, side, get, fx) {
  const k = keys[i], a = keys[side === 'out' ? i : i - 1], b = keys[side === 'out' ? i + 1 : i];
  const slope = (get(b, c) - get(a, c)) / (b.t - a.t);
  if (!fx) if (k.e === 'ease' || (k.e === 'easeIn' && side === 'in') || (k.e === 'easeOut' && side === 'out')) return 0;
  if (k.e === 'smooth' && i > 0 && i < keys.length - 1) return (get(keys[i + 1], c) - get(keys[i - 1], c)) / (keys[i + 1].t - keys[i - 1].t);
  return slope;
}
export function evalProp(prop, t, kind) {
  const ks = prop.keys;
  if (!ks.length) return prop.v;
  if (t <= ks[0].t) return ks[0].v;
  const last = ks[ks.length - 1];
  if (t >= last.t) return last.v;
  let i = 0;
  while (ks[i + 1].t <= t) i++;
  const a = ks[i], b = ks[i + 1];
  if (a.e === 'hold') return a.v;
  const T = b.t - a.t, fx = a.fx, raw = (t - a.t) / T, w = fx ? ease(fx, raw) : raw, s = fx ? clamp(w, 0, 1) : w, s2 = s * s, s3 = s2 * s; // a named curve replaces the timing, not the path
  const h = (get, c) => (2 * s3 - 3 * s2 + 1) * get(a, c) + (s3 - 2 * s2 + s) * T * vel(ks, i, c, 'out', get, fx) + (-2 * s3 + 3 * s2) * get(b, c) + (s3 - s2) * T * vel(ks, i + 1, c, 'in', get, fx) + (w === s ? 0 : (w - s) * T * (w < 0 ? vel(ks, i, c, 'out', get, fx) : vel(ks, i + 1, c, 'in', get, fx)));
  if (kind === 'num') return h((k) => k.v);
  if (kind === 'color') { const g = (k, c) => hexRgb(k.v)[c]; return rgbHex([0, 1, 2].map((c) => h(g, c))); }
  const g = (k, c) => k.v[c];
  return [h(g, 0), h(g, 1), h(g, 2)];
}
export function val(layer, id, t) {
  const d = DEFS[layer.type][id], v = evalProp(layer.props[id], t, d.kind);
  return d.kind === 'num' ? clamp(v, d.min, d.max) : v;
}
export const layerOut = (l, p) => l.out ?? p.duration;
export function isLive(l, p, t) {
  if (l.type === 'env') return true;
  if (!l.visible || t < l.in - 1e-6) return false;
  if (l.opts.scenery && l.parent && p.layers.some((x) => x.id === l.parent && x.opts.scenery && !x.visible)) return false; // captured scenery is hidden as a whole
  if (l.out != null && t >= l.out - 1e-6) return false;
  const soloed = p.layers.some((x) => x.solo);
  return !soloed || l.solo || (l.opts.scenery && p.layers.some((x) => x.id === l.parent && x.solo)) || l.type === 'camera' || l.type === 'light';
}
export const activeCamera = (p, t) => p.layers.find((l) => l.type === 'camera' && isLive(l, p, t)) || null;

// ---------- app state ----------
export const S = {
  slot: 'blockout-autosave',
  project: null, t: 0, sel: [], selKeys: new Set(), playing: false, loop: true, autoKey: false, tool: 'select',
  guides: false, pass: 'full', listeners: {}, hist: [], histAt: -1,
};
export const on = (ev, fn) => (S.listeners[ev] ||= []).push(fn);
export const emit = (ev, d) => (S.listeners[ev] || []).forEach((f) => f(d));
export const layerById = (id) => S.project.layers.find((l) => l.id === id);
export const selected = () => S.sel.map(layerById).filter(Boolean);
export const primary = () => selected()[0] || null;
export const frameOf = (t) => Math.round(t * S.project.fps);
export const snapT = (t) => Math.round(t * S.project.fps) / S.project.fps;
export const lastT = () => Math.max(0, (Math.ceil(S.project.duration * S.project.fps - 1e-6) - 1) / S.project.fps);
const same = (a, b) => Math.abs(a - b) < 0.5 / S.project.fps;
export const keyAt = (prop, t) => prop.keys.find((k) => same(k.t, t));
export const sortKeys = (prop) => prop.keys.sort((a, b) => a.t - b.t);

export function setVal(layer, id, v, t = S.t) {
  const d = DEFS[layer.type][id], prop = layer.props[id];
  if (d.kind === 'num') v = clamp(v, d.min, d.max);
  if (prop.keys.length || S.autoKey) {
    const k = keyAt(prop, t);
    if (k) k.v = v;
    else addKey(layer, id, t, v);
  } else prop.v = v;
}
export function addKey(layer, id, t = S.t, v = val(layer, id, t), e) {
  const prop = layer.props[id];
  let k = keyAt(prop, t);
  if (k) { k.v = v; if (e) k.e = e; return k; }
  k = { id: uid(), t: snapT(t), v, e: e || 'ease' };
  prop.keys.push(k); sortKeys(prop);
  return k;
}
export function removeKey(layer, id, k) {
  const p = layer.props[id], v = evalProp(p, S.t, DEFS[layer.type][id].kind);
  p.keys = p.keys.filter((x) => x !== k);
  if (!p.keys.length) p.v = v;
}
export function setTime(t) {
  S.t = clamp(snapT(t), 0, lastT());
  emit('time');
}
export function setSel(ids, keepKeys) {
  S.sel = ids; if (!keepKeys) S.selKeys.clear();
  emit('structure');
}
// Kept between launches, one slot for each open project (see tabs.js).
function keep(s) { try { localStorage.setItem(S.slot, s); } catch { emit('notkept'); } }
export function amend() { const s = JSON.stringify(S.project); S.hist[S.histAt] = s; keep(s); } // stores something that is not worth an undo step
export function commit() {
  if (S.hold) return; // part of a change to several layers: one undo step at the end
  const s = JSON.stringify(S.project);
  if (S.hist[S.histAt] === s) return;
  S.hist.length = S.histAt + 1;
  S.hist.push(s);
  if (S.hist.length > 150) S.hist.shift();
  S.histAt = S.hist.length - 1;
  keep(s);
  emit('history');
}
export function undo(dir) {
  const i = S.histAt + dir;
  if (i < 0 || i >= S.hist.length) return;
  S.histAt = i;
  S.project = JSON.parse(S.hist[i]);
  S.sel = S.sel.filter(layerById); S.selKeys.clear();
  S.t = clamp(S.t, 0, lastT());
  keep(S.hist[i]);
  emit('structure'); emit('history');
}
export function loadProject(p) {
  S.project = p; S.t = 0; S.sel = []; S.selKeys.clear(); S.hist = []; S.histAt = -1;
  commit(); emit('project'); emit('structure');
}
// A structural edit: rebuild panels and record one undo step.
export function edited() { emit('structure'); commit(); }
export function together(fn) { S.hold = true; try { fn(); } finally { S.hold = false; } edited(); }
export function descendants(id) {
  const out = new Set([id]);
  let grew = true;
  while (grew) { grew = false; for (const l of S.project.layers) if (l.parent && out.has(l.parent) && !out.has(l.id)) { out.add(l.id); grew = true; } }
  return out;
}

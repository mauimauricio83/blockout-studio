// One-click motion presets: each writes normal, editable keyframes starting at the playhead.
import * as THREE from 'three';
import { S, POSE, val, addKey, setVal, edited, snapT, lastT } from './model.js';
import { toast } from './dom.js';
const V3 = THREE.Vector3;

function animate(l, id, t0, dur, list) {
  const p = l.props[id], t1 = t0 + dur, e = 0.4 / S.project.fps;
  p.keys = p.keys.filter((k) => k.t < t0 - e || k.t > t1 + e);
  for (const [f, v, ez = 'ease'] of list) addKey(l, id, snapT(t0 + dur * f), v, ez);
}
const add = (a, b) => a.map((x, i) => x + b[i]);
function camInfo(stage, l) {
  stage.apply(S.t); const n = stage.nodes.get(l.id), inv = n.root.parent.matrixWorld.clone().invert();
  const dir = (v) => v.clone().transformDirection(inv);
  const f = new V3(0, 0, -1).applyQuaternion(n.wq), r = new V3(1, 0, 0).applyQuaternion(n.wq);
  const tgt = (n.target || n.wp.clone().addScaledVector(f, 6)).clone().applyMatrix4(inv), pos = new V3(...val(l, 'position', S.t));
  return { pos, tgt, dist: pos.distanceTo(tgt), f: dir(f), r: dir(r) };
}
const move = (get, withAim) => (l, t, d, k, st) => {
  const c = camInfo(st, l), v = get(c, k).toArray(), p = val(l, 'position', t), a = val(l, 'poi', t);
  animate(l, 'position', t, d, [[0, p], [1, add(p, v)]]);
  if (withAim && l.opts.aim === 'poi') animate(l, 'poi', t, d, [[0, a], [1, add(a, v)]]);
};
const orbit = (deg) => (l, t, d, k, st) => {
  const c = camInfo(st, l), a = deg * k, n = Math.max(2, Math.ceil(Math.abs(a) / 22.5)), o = c.pos.clone().sub(c.tgt), list = [], rot = val(l, 'rotation', t), rl = [];
  for (let i = 0; i <= n; i++) { const e = i === 0 || i === n ? 'ease' : 'smooth', g = (a * i) / n; list.push([i / n, o.clone().applyAxisAngle(new V3(0, 1, 0), (g * Math.PI) / 180).add(c.tgt).toArray(), e]); rl.push([i / n, [rot[0], rot[1] + g, rot[2]], e]); }
  animate(l, 'position', t, d, list);
  if (l.opts.aim === 'free') animate(l, 'rotation', t, d, rl);
};
const spin = (i, deg, ez = 'ease') => (l, t, d, k) => { const r = val(l, 'rotation', t), q = r.slice(); q[i] += deg * k; animate(l, 'rotation', t, d, [[0, r, ez], [1, q, ez]]); };
const numTo = (id, f, ez) => (l, t, d, k) => { const v = val(l, id, t); animate(l, id, t, d, [[0, v, ez], [1, f(v, k), ez]]); };
const shift = (get, ez = 'ease') => (l, t, d, k, st) => { const p = val(l, 'position', t); animate(l, 'position', t, d, [[0, p, ez], [1, add(p, get(l, t, d, k, st)), ez]]); };
const facing = (l, t, st) => { const a = (val(l, 'rotation', t)[1] * Math.PI) / 180 + (l.opts.autoOrient ? st.heading(l, t) : 0); return [Math.sin(a), 0, Math.cos(a)]; };
const headTo = (id, v) => (l, t, d, k) => animate(l, id, t, d, [[0, val(l, id, t)], [1, v * k]]);

const CAMERA = [
  ['Push in', move((c, k) => c.f.clone().multiplyScalar(Math.min(c.dist * 0.45 * k, c.dist * 0.9)))],
  ['Pull out', move((c, k) => c.f.clone().multiplyScalar(-c.dist * 0.6 * k))],
  ['Truck left', move((c, k) => c.r.clone().multiplyScalar(-2.5 * k), true)],
  ['Truck right', move((c, k) => c.r.clone().multiplyScalar(2.5 * k), true)],
  ['Pedestal up', move((c, k) => new V3(0, 1.5 * k, 0), true)],
  ['Pedestal down', move((c, k) => new V3(0, -Math.min(1.5 * k, Math.max(0.1, c.pos.y - 0.2)), 0), true)],
  ['Crane up', move((c, k) => new V3(0, 3.5 * k, 0).addScaledVector(c.f, -1.5 * k))],
  ['Orbit left', orbit(-90)], ['Orbit right', orbit(90)], ['Orbit 360', orbit(360)],
  ['Pan left', spin(1, 35)], ['Pan right', spin(1, -35)], ['Tilt up', spin(0, 22)], ['Tilt down', spin(0, -22)], ['Dutch roll', spin(2, 15)],
  ['Whip pan', (l, t, d, k) => { const r = val(l, 'rotation', t); animate(l, 'rotation', t, Math.min(d, 0.35), [[0, r, 'ease'], [1, [r[0], r[1] - 80 * k, r[2]], 'ease']]); }],
  ['Zoom in', numTo('focal', (v, k) => v * (1 + k))], ['Zoom out', numTo('focal', (v, k) => v / (1 + k))],
  ['Dolly zoom', (l, t, d, k, st) => {
    // Lens scales with distance at each key, so the subject stays the same size.
    const c = camInfo(st, l), f0 = val(l, 'focal', t), n = 8, a = [], b = [], tr = Math.min(0.85, 0.55 * k);
    for (let i = 0; i <= n; i++) { const s = i / n, m = s * s * (3 - 2 * s), w = 1 - tr * m, e = i === 0 || i === n ? 'ease' : 'smooth'; a.push([s, c.pos.clone().sub(c.tgt).multiplyScalar(w).add(c.tgt).toArray(), e]); b.push([s, Math.max(8, f0 * w), e]); }
    animate(l, 'position', t, d, a); animate(l, 'focal', t, d, b);
  }],
  ['Handheld', (l, t, d, k) => setVal(l, 'shake', 60 * k)],
];
const OBJECT = [
  ['Walk forward', shift((l, t, d, k, st) => facing(l, t, st).map((x) => x * 1.35 * d * k), 'linear')],
  ['Run forward', shift((l, t, d, k, st) => facing(l, t, st).map((x) => x * 4.2 * d * k), 'linear')],
  ['Step back', shift((l, t, d, k, st) => facing(l, t, st).map((x) => x * -1 * k))],
  ['Slide left', shift((l, t, d, k) => [-2 * k, 0, 0])], ['Slide right', shift((l, t, d, k) => [2 * k, 0, 0])],
  ['Turn left', spin(1, 90)], ['Turn right', spin(1, -90)], ['Spin 360', spin(1, 360, 'linear')],
  ['Jump', (l, t, d, k) => { const p = val(l, 'position', t), T = Math.min(d, 0.9); animate(l, 'position', t, T, [[0, p, 'linear'], [0.25, add(p, [0, 0.45 * k, 0]), 'smooth'], [0.5, add(p, [0, 0.6 * k, 0]), 'smooth'], [0.75, add(p, [0, 0.45 * k, 0]), 'smooth'], [1, p, 'linear']]); }],
  ['Rise', shift((l, t, d, k) => [0, 1.5 * k, 0])],
  ['Fall over', spin(0, 90, 'easeOut')],
  ['Grow in', (l, t, d) => { const s = val(l, 'scale', t); animate(l, 'scale', t, d, [[0, [0, 0, 0]], [1, s[0] ? s : [100, 100, 100]]]); }],
  ['Fade in', (l, t, d) => animate(l, 'opacity', t, d, [[0, 0], [1, 100]])], ['Fade out', (l, t, d) => animate(l, 'opacity', t, d, [[0, val(l, 'opacity', t)], [1, 0]])],
];
const LIGHT = [
  ['Fade up', (l, t, d) => { const v = val(l, 'intensity', t) || 100; animate(l, 'intensity', t, d, [[0, 0], [1, v]]); }],
  ['Fade down', (l, t, d) => animate(l, 'intensity', t, d, [[0, val(l, 'intensity', t)], [1, 0]])],
  ['Flicker', (l, t, d, k) => { const v = val(l, 'intensity', t) || 100, n = Math.max(2, Math.round((d * S.project.fps) / 2)); let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647); animate(l, 'intensity', t, d, Array.from({ length: n + 1 }, (_, i) => [i / n, i === n || !i ? v : v * (1 - Math.min(1, 0.8 * k) * r()), 'hold'])); }],
  ['Sweep across', (l, t, d, k) => { const p = val(l, 'position', t); animate(l, 'position', t, d, [[0, add(p, [-6 * k, 0, 0])], [1, add(p, [6 * k, 0, 0])]]); }],
  ['Warm up', (l, t, d) => animate(l, 'color', t, d, [[0, val(l, 'color', t)], [1, '#ffb066']])], ['Cool down', (l, t, d) => animate(l, 'color', t, d, [[0, val(l, 'color', t)], [1, '#7fb2ff']])],
];
const ENV = [
  ['Slow motion', (l, t, d, k) => { const v = val(l, 'speed', t), s = Math.max(5, 100 - 75 * k); animate(l, 'speed', t, d, [[0, v], [0.12, s, 'linear'], [0.88, s, 'linear'], [1, v]]); }],
  ['Bullet time', (l, t, d) => { const v = val(l, 'speed', t); animate(l, 'speed', t, d, [[0, v], [0.06, 8, 'linear'], [0.8, 8, 'linear'], [1, v]]); }],
  ['Speed up', (l, t, d, k) => animate(l, 'speed', t, d, [[0, val(l, 'speed', t)], [1, Math.min(400, 200 * k)]])], ['Back to normal', (l, t, d) => animate(l, 'speed', t, d, [[0, val(l, 'speed', t)], [1, 100]])],
  ['Lights down', (l, t, d) => { animate(l, 'ambient', t, d, [[0, val(l, 'ambient', t)], [1, 8]]); animate(l, 'background', t, d, [[0, val(l, 'background', t)], [1, '#1b1d21']]); }],
  ['Lights up', (l, t, d) => { animate(l, 'ambient', t, d, [[0, 8], [1, 55]]); animate(l, 'background', t, d, [[0, '#1b1d21'], [1, '#e9eaec']]); }],
];
// Poses list only what differs from standing straight.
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
export function setPose(l, name, blend) {
  if (l.locked) return toast('This layer is locked. Unlock it in the timeline first.', true);
  const goal = (id) => POSES[name][id] ?? (POSE[id].kind === 'vec3' ? Z : 0), dur = blend ? snapT(Math.min(blend, lastT() - S.t)) : 0;
  if (blend && dur < 1.5 / S.project.fps) return toast('There is no room after the playhead. Move it earlier or make the shot longer.', true);
  if (!blend) { if (val(l, 'sit', S.t)) setVal(l, 'sit', 0); } else if (l.props.sit.keys.length || val(l, 'sit', S.t)) animate(l, 'sit', S.t, dur, [[0, val(l, 'sit', S.t)], [1, 0]]);
  for (const id of Object.keys(POSE)) {
    const g = structuredClone(goal(id)), now = val(l, id, S.t);
    if (!blend) setVal(l, id, g); else if (l.props[id].keys.length || JSON.stringify(now) !== JSON.stringify(g)) animate(l, id, S.t, dur, [[0, structuredClone(now)], [1, g]]);
  }
  edited();
}
const wave = (l, t, d, k) => {
  const n = Math.max(2, Math.round(d / 0.3)), a = val(l, 'armR', t), e = val(l, 'elbowR', t), up = Math.min(0.25, 0.4 / d), A = [[0, a]], E = [[0, e]];
  for (let i = 0; i <= n; i++) { const f = up + (1 - 2 * up) * (i / n), out = i % 2 ? 20 : -20; A.push([f, [150, 32 + out * 0.7 * Math.min(1.5, k), 0], 'smooth']); E.push([f, 22, 'smooth']); }
  animate(l, 'armR', t, d, [...A, [1, a]]); animate(l, 'elbowR', t, d, [...E, [1, e]]);
};

export function presetsFor(l) {
  if (l.type === 'camera') return CAMERA;
  if (l.type === 'light') return LIGHT;
  if (l.type === 'env') return ENV;
  if (l.type === 'person') return [...OBJECT, ['Look left', headTo('headTurn', 60)], ['Look right', headTo('headTurn', -60)], ['Look down', headTo('headTilt', 35)], ['Look ahead', (l2, t, d) => { headTo('headTurn', 0)(l2, t, d, 1); headTo('headTilt', 0)(l2, t, d, 1); }], ...(l.opts.body === 'posable' ? [['Wave', wave]] : [])];
  return l.type === 'null' ? OBJECT.filter(([n]) => !n.startsWith('Fade')) : OBJECT;
}
export function runPreset(stage, l, [name, fn], opts) {
  if (l.locked) return toast('This layer is locked. Unlock it in the timeline first.', true);
  const dur = snapT(Math.min(opts.dur, lastT() - S.t));
  if (name !== 'Handheld' && dur < 1.5 / S.project.fps) return toast('There is no room after the playhead. Move it earlier or make the shot longer.', true);
  fn(l, S.t, dur, opts.amt / 100, stage);
  l.ui.open = true; l.ui.only = null; edited();
}

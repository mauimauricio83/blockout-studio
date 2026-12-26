// Turns the keyframes of the open shot into plain-language direction for a video model.
import * as THREE from 'three';
import { S, val, isLive, activeCamera, layerById, isLayerAim, lastT, outTime, speedAt } from './model.js';

const D = 180 / Math.PI, V3 = THREE.Vector3, join = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
const wrap = (a) => ((((a + 180) % 360) + 360) % 360) - 180, cap = (s) => s[0].toUpperCase() + s.slice(1);
const secs = (t) => `${+t.toFixed(1)}s`;

function look(stage, t) {
  stage.apply(t); const l = stage.programCamera(t); if (!l) return null; const c = stage.cam, n = stage.nodes.get(l.id), e = new THREE.Euler().setFromQuaternion(n.wq, 'YXZ');
  const base = new V3(0, 0, -1).applyQuaternion(n.wq), right = new V3(1, 0, 0).applyQuaternion(n.wq);
  return { l, p: n.wp.clone(), f: base, r: right, yaw: e.y * D, pitch: e.x * D, roll: e.z * D, mm: val(l, 'focal', t), tg: n.target?.clone(), cam: c.clone(), shake: val(l, 'shake', t) };
}
const where = (stage, id) => new V3().setFromMatrixPosition(stage.nodes.get(id).root.matrixWorld);

function cameraMove(stage, t0, t1) {
  const a = look(stage, t0), b = look(stage, t1); if (!a || !b) return null; const T = Math.max(0.1, t1 - t0), out = [], d = b.p.clone().sub(a.p);
  let turn = 0, prev = a, shake = 0, yaw = 0, spin = 0; const N = Math.min(240, Math.max(24, Math.round(T * 12)));
  for (let i = 1; i <= N; i++) { const q = look(stage, t0 + ((t1 - t0) * i) / N) || prev; yaw += wrap(q.yaw - prev.yaw); spin = Math.max(spin, (Math.abs(wrap(q.yaw - prev.yaw)) * N) / T); shake = Math.max(shake, q.shake); if (q.tg && prev.tg) { const u = q.p.clone().sub(q.tg), w = prev.p.clone().sub(prev.tg); turn += wrap((Math.atan2(u.x, u.z) - Math.atan2(w.x, w.z)) * D); } prev = q; }
  const dist = (x) => (x.tg ? x.p.distanceTo(x.tg) : 0), r0 = dist(a), r1 = dist(b), aim = isLayerAim(a.l) ? layerById(a.l.opts.aim)?.name : null;
  const pace = (m, slow, fast) => (m / T < slow ? 'slow ' : m / T > fast ? 'fast ' : ''), zoom = b.mm / a.mm, still = a.tg && b.tg && a.tg.distanceTo(b.tg) < Math.max(1, r0 * 0.35);
  const orbit = Math.abs(turn) > 25 && still && (Math.abs(turn) > 60 || Math.abs(r1 / r0 - 1) < 0.45), closer = r0 && r1 ? r1 / r0 : 1;
  if (still && !orbit && Math.abs(Math.log(closer)) > 0.2 && Math.abs(Math.log(zoom)) > 0.2 && Math.abs(Math.log(zoom / closer)) < 0.2) out.push(`dolly zoom (${closer < 1 ? 'camera moves in while the lens widens' : 'camera moves back while the lens tightens'})`);
  else {
    if (orbit) out.push(`${pace(Math.abs(turn), 15, 60)}orbit to the ${turn > 0 ? 'right' : 'left'} around ${aim || 'the subject'}, about ${Math.round(Math.abs(turn) / 5) * 5} degrees${closer < 0.8 ? ', moving closer' : closer > 1.25 ? ', moving away' : ''}`);
    else {
      const fw = a.f.clone().add(b.f).setY(0).normalize(), rt = new V3(-fw.z, 0, fw.x), x = d.dot(rt), z = d.dot(fw), m = Math.max(0.3, Math.hypot(x, z) * 0.35);
      if (aim && Math.hypot(x, z) > 0.5 && where(stage, a.l.opts.aim).distanceTo((stage.apply(t0), where(stage, a.l.opts.aim))) > 1) out.push(`tracking shot following ${aim}`);
      else { if (Math.abs(z) > m) out.push(`${pace(Math.abs(z), 0.6, 2)}${z > 0 ? 'push in' : 'pull back'}`); if (Math.abs(x) > m) out.push(`${pace(Math.abs(x), 0.6, 2)}truck ${x > 0 ? 'right' : 'left'}`); }
      if (Math.hypot(x, z) < 0.5) { if (Math.abs(yaw) > 6) out.push(`${spin > 130 ? 'whip ' : spin < 20 ? 'slow ' : ''}pan ${yaw > 0 ? 'left' : 'right'}`); if (Math.abs(b.pitch - a.pitch) > 6 && Math.abs(d.y) < 0.3) out.push(`tilt ${b.pitch > a.pitch ? 'up' : 'down'}`); }
    }
    if (Math.abs(d.y) > 0.4) out.push(`camera ${d.y > 0 ? 'rises' : 'lowers'}`);
    if (Math.abs(Math.log(zoom)) > 0.12) out.push(`lens zooms ${zoom > 1 ? 'in' : 'out'} from ${Math.round(a.mm)} mm to ${Math.round(b.mm)} mm`);
  }
  if (Math.abs(wrap(b.roll - a.roll)) > 5) out.push('the horizon tilts');
  const lens = Math.abs(Math.log(zoom)) > 0.12 ? '' : `, ${Math.round(a.mm)} mm lens`;
  return cap(out.length ? join(out) : 'static camera, locked off') + lens + (shake > 8 ? ', subtle handheld shake' : '') + '.';
}
function framing(stage, t) {
  const a = look(stage, t); if (!a) return ''; let best = null;
  for (const l of S.project.layers) {
    if (l.type !== 'person' || !isLive(l, S.project, t)) continue; const n = stage.nodes.get(l.id), foot = where(stage, l.id), head = foot.clone().add(new V3(0, n.height, 0)); if (head.clone().applyMatrix4(a.cam.matrixWorldInverse).z > -0.1) continue;
    const u = foot.project(a.cam), v = head.project(a.cam); if (Math.abs(u.x) > 1.1) continue; const size = Math.abs(v.y - u.y) / 2, k = Math.abs(u.x) - size; if (!best || k < best.k) best = { k, size, l };
  }
  if (!best) return 'Wide view of the scene';
  const s = best.size; return `${s > 2.6 ? 'Close-up' : s > 1.25 ? 'Medium shot' : s > 0.6 ? 'Full shot' : 'Wide shot'} of ${best.l.name}`;
}
const posture = (l, t) => {
  if (l.type === 'person' && val(l, 'sit', t) > 50) return 'sitting'; if (l.type === 'person' && l.opts.body !== 'posable' && (l.props.sit.keys.length || val(l, 'sit', t))) return 'standing';
  if (l.type !== 'person' || l.opts.body !== 'posable') return null; const v = (id) => val(l, id, t), a = v('legL'), b = v('legR'), k = (v('kneeL') + v('kneeR')) / 2, s = (a[0] + b[0]) / 2;
  if (s > 60 && k > 110) return 'crouching'; if (s > 60 && k > 45) return 'sitting'; if (s > 60) return 'sitting on the floor'; if ((k > 60 && Math.max(a[0], b[0]) > 60) || (k > 70 && s < 20)) return 'kneeling'; if (v('torso')[0] > 40) return 'bending forward'; return 'standing';
};
const gesture = (l, t) => {
  if (l.type !== 'person' || l.opts.body !== 'posable') return null; const A = val(l, 'armL', t), B = val(l, 'armR', t), ea = val(l, 'elbowL', t), eb = val(l, 'elbowR', t), up = (x) => Math.max(x[0], x[1]) > 120, fwd = (x, e) => x[0] > 70 && x[0] < 120 && e < 30;
  if (up(A) && up(B)) return 'both arms raised'; if (up(A) || up(B)) return 'one arm raised'; if (fwd(A, ea) && fwd(B, eb)) return 'reaching forward'; if (fwd(A, ea) || fwd(B, eb)) return 'pointing'; if (Math.max(ea, eb) > 120 && Math.max(A[0], B[0]) > 30) return 'a hand at the ear, on the phone'; return null;
};
function subject(stage, l, t0, t1) {
  const at = (t) => { const c = look(stage, t); return { w: where(stage, l.id), c }; }, a = at(t0), b = at(t1), T = Math.max(0.1, t1 - t0), out = [];
  let path = 0, last = a.w, rise = 0, top = 0; const N = Math.min(240, Math.max(24, Math.round(T * 12)));
  for (let i = 1; i <= N; i++) { stage.apply(t0 + ((t1 - t0) * i) / N); const q = where(stage, l.id), g = Math.hypot(q.x - last.x, q.z - last.z); path += g; top = Math.max(top, (g * N) / T); rise = Math.max(rise, q.y - a.w.y); last = q; }
  const person = l.type === 'person', p0 = posture(l, t0), p1 = posture(l, t1), g0 = gesture(l, t0), g1 = gesture(l, t1);
  if (path > 0.35 && a.c && b.c) {
    const d = b.w.clone().sub(a.w), c = a.c, x = d.dot(c.r), f = c.f.clone().setY(0).normalize(), z = d.dot(f), v = top * 0.8, verb = person ? (v > 2.6 || (l.opts.jog && v > 0.8) ? 'runs' : 'walks') : v > 4 ? 'moves quickly' : 'moves';
    const way = Math.hypot(x, z) < 0.35 ? 'around the scene' : Math.abs(x) >= Math.abs(z) ? (x > 0 ? 'from left to right' : 'from right to left') : z > 0 ? 'away from the camera' : 'toward the camera', also = Math.min(Math.abs(x), Math.abs(z)) > 0.45 * Math.max(Math.abs(x), Math.abs(z)) ? (Math.abs(x) >= Math.abs(z) ? (z > 0 ? ', moving into the distance' : ', coming closer') : x > 0 ? ', drifting right' : ', drifting left') : '';
    out.push(`${verb} ${way}${also}`);
  } else if (p0) out.push(p0 === 'standing' && p1 !== p0 ? 'starts standing' : `is ${p0}`);
  if (p1 && p1 !== p0) out.push(p1 === 'standing' ? 'stands up' : `ends up ${p1}`);
  if (g1 && g1 !== g0) out.push(`finishes with ${g1.startsWith('a ') || g1.startsWith('both') || g1.startsWith('one') ? g1 : 'the arm out, ' + g1}`); else if (g1) out.push(g1.startsWith('a ') || g1.startsWith('both') || g1.startsWith('one') ? `has ${g1}` : `is ${g1}`);
  if (rise > 0.3 && Math.abs(b.w.y - a.w.y) < 0.15) out.push('jumps');
  if (person) { const h = val(l, 'headTurn', t1) - val(l, 'headTurn', t0); if (Math.abs(h) > 15) out.push(`turns their head to their ${h > 0 ? 'left' : 'right'}`); }
  if (path <= 0.35) { const r = val(l, 'rotation', t1)[1] - val(l, 'rotation', t0)[1]; if (Math.abs(r) > 25) out.push(`turns ${Math.abs(r) > 300 ? 'all the way around' : r > 0 ? 'to their left'.replace('their', person ? 'their' : 'the') : 'to their right'.replace('their', person ? 'their' : 'the')}`); }
  return out.length ? `${l.name} ${join(out)}.` : person ? `${l.name} stays still.` : null;
}
// only: { cam, a, b, shift } describes one camera's stretch by itself. shift is where it begins in its own video, in seconds.
export function describe(stage, only = null) {
  const p = S.project, end = lastT(), segs = [], step = 1 / p.fps, was = S.t; let id = null;
  if (only) segs.push([only.a, only.b]); else for (let i = 0, n = Math.round(end * p.fps); i <= n; i++) { const c = activeCamera(p, i * step)?.id || null; if (c !== id || !segs.length) { segs.push([i * step, i * step]); id = c; } segs[segs.length - 1][1] = i * step; }
  const o = only ? (t) => outTime(p, t) - outTime(p, only.a) + only.shift : (t) => outTime(p, t), said = new Set(), slow = [];
  for (let i = 0, n = Math.round(end * p.fps); i <= n; i++) { if (only && (i * step < only.a - 1e-6 || i * step > only.b + 1e-6)) continue; const v = speedAt(p, i * step), kind = v < 75 ? 'slow' : v > 135 ? 'fast' : '', q = slow[slow.length - 1]; if (!kind) continue; if (q && q.kind === kind && i * step - q.b < step * 1.5) { q.b = i * step; q.v = kind === 'slow' ? Math.min(q.v, v) : Math.max(q.v, v); } else slow.push({ kind, a: i * step, b: i * step, v }); }
  const pace = slow.filter((q) => o(q.b) - o(q.a) > 0.15).map((q) => `${q.a < (only?.a || 0) + step && q.b > (only?.b ?? end) - step ? 'The whole shot plays' : `From ${secs(o(q.a))} to ${secs(o(q.b + step))} everything plays`} in ${q.kind === 'slow' ? `${q.v < 15 ? 'extreme ' : ''}slow motion` : 'fast motion'}, about ${Math.round(q.v / 5) * 5 || 5}% of normal speed.`).join(' ');
  const text = segs.map(([a, b], i) => {
    const cam = cameraMove(stage, a, b); if (!cam) return null; const head = segs.length > 1 ? `Cut ${i + 1} (${secs(o(a))} to ${secs(o(b + step))}): ` : '';
    const acts = p.layers.filter((l) => ['person', 'shape', 'model'].includes(l.type) && (isLive(l, p, a) || isLive(l, p, b))).map((l) => subject(stage, l, Math.max(a, l.in), Math.min(b, l.out ?? b))).filter(Boolean);
    const talk = (p.lines || []).filter((x) => !said.has(x) && x.text && x.t >= a - 1e-6 && x.t < b + step - 1e-6).map((x) => { said.add(x); return `At ${secs(o(x.t))}, ${x.who || 'someone'} ${/voice-?over/i.test(x.who) ? 'says off screen' : 'says'}${x.how ? `, ${x.how}` : ''}: "${x.text.replace(/"/g, "'")}"`; });
    return `${head}${framing(stage, a)}. ${acts.join(' ')} ${talk.join(' ')} Camera: ${cam}`.replace(/\s+/g, ' ');
  }).filter(Boolean);
  const env = p.layers.find((l) => l.type === 'env'), am = [val(env, 'ambient', only?.a || 0), val(env, 'ambient', only?.b ?? end)], light = am[1] < am[0] - 20 ? 'The lights dim during the shot.' : am[1] > am[0] + 20 ? 'The lights come up during the shot.' : '';
  stage.apply(was); return [...text, pace, light].filter(Boolean).join('\n\n') || 'Add a camera to describe this shot.';
}

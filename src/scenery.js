// Rough scenery from a clip: the points that were tracked for the camera move, turned into walls and blocks that stand where they stood in the clip.
// Pure maths, no app state. The button and its window are in sceneryui.js.
import * as THREE from 'three';
import { axes, ground } from './mocap.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const at = (s, q) => s[Math.round(q * (s.length - 1))], sorted = (a) => [...a].sort((x, y) => x - y);
export const HOW_MANY = { few: [6, 3], normal: [14, 7], many: [30, 14] };

// marks: from placePoints. space: tilt, roll and metres per unit. rows: where the camera is in the scene for every frame. people: [x, z] spots they walk over.
export function buildScenery(marks, { frames, rows, space, eye, right, ahead, people = [], detail = 'normal' }) {
  const world = axes(space.tilt, space.roll, right.clone().normalize(), ahead.clone().normalize()), k = space.metres;
  const cam = rows.map((r) => V(r.position[0] + eye.x, r.position[1], r.position[2] + eye.z)), clear = [...cam.filter((_, i) => i % 6 === 0).map((c) => [c, 0.35, c.y - 0.2, c.y + 0.2]), ...people.map(([x, z]) => [V(x, 0, z), 0.3, 0.1, 1.9])];
  const cr = Math.cos(space.roll), up = V(Math.sin(space.roll), -cr * Math.cos(space.tilt), -cr * Math.sin(space.tilt)), fl = ground(marks.filter((m) => m.X).map((m) => m.X), up), level = fl && fl.d * k > cam[0].y * 0.6 && fl.d * k < cam[0].y * 1.6;
  // Things on the horizon would fade into the haze of the scene, so they are brought in to a ring around the camera, at the size they appear.
  const mid = cam.reduce((s, c) => s.add(c), V()).divideScalar(cam.length), ring = clamp(2.5 * Math.max(...cam.map((c) => c.distanceTo(mid))), 45, 65), horizon = [];
  let pts = marks.map(({ X, a, b, off, beyond, ray }) => {
    const m = (a + b) >> 1; if (!X || Math.hypot(X[0] - frames[m].C[0], X[1] - frames[m].C[1], X[2] - frames[m].C[2]) * k * (1 - 2 * off) > ring) { if (X || beyond * k > ring) horizon.push(world(V(...ray)).normalize()); return null; }
    const C = frames[m].C, p = world(V(X[0] - C[0], X[1] - C[1], X[2] - C[2])).multiplyScalar(k).add(cam[m]), far = p.distanceTo(cam[m]); if (level) p.y = (fl.n.x * X[0] + fl.n.y * X[1] + fl.n.z * X[2] + fl.d) * k;
    return { p, far, s: far * off, from: [cam[a], cam[m], cam[b]] };
  }).filter((q) => q && q.far > 0.3 && q.far < ring * 1.3 && q.s < Math.max(0.5, q.far * 0.12));
  // A point nobody else is near is most likely a slip of the tracker.
  pts = pts.filter((q) => pts.filter((o) => o !== q && o.p.distanceTo(q.p) < 0.4 + q.far * 0.07).length >= 2);
  const low = (q) => q.p.y < Math.max(0.12, q.far * 0.014) + q.s * 0.3, floor = pts.filter(low); let rest = pts.filter((q) => !low(q));
  // The camera saw each point, so nothing stood in between. A box that many of those lines run through is wrong.
  const through = (b, own) => { let n = 0; for (const q of pts) { if (own?.has(q)) continue; for (const c of q.from) if (crosses(b, c, q)) { n++; break; } } return n; };
  const blocked = (b) => clear.some(([c, r, lo, hi]) => { const l = local(b, c); return Math.abs(l.x) < b.w / 2 + r && Math.abs(l.z) < b.d / 2 + r && hi > b.y && lo < b.y + b.h; });
  const boxes = [], make = (list, yaw, flat, deep = 0) => { // one box around these points, or several when one would stand where the camera could see through
    if (list.length < 5) return; const c = Math.cos(yaw), s = Math.sin(yaw), us = sorted(list.map((q) => q.p.x * c - q.p.z * s)), vs = sorted(list.map((q) => q.p.x * s + q.p.z * c)), ys = sorted(list.map((q) => q.p.y)), far = at(sorted(list.map((q) => q.far)), 0.5), e = list.length < 12 ? 0 : 0.03, thin = Math.max(0.2, far * 0.015);
    const N = list.length, more = (N + 1) / (N - 1) / (1 - 2 * e); // the outermost points rarely sit right on the edges
    const span = (a, m, k = more) => { const lo = at(a, e), hi = at(a, 1 - e); return [(lo + hi) / 2, Math.max(m, (hi - lo) * k)]; }; const [u, w] = span(us, thin), [v, d] = flat ? [at(vs, 0.5), thin] : span(vs, thin), y = Math.max(0, at(ys, e)); let top = Math.max(y + thin, at(ys, 1 - e)); top += (top - y) * (more - 1) * 0.5;
    const box = (y0) => ({ x: u * c + v * s, z: -u * s + v * c, y: y0, w, d, h: top - y0, yaw, far, n: list.length, flat }), own = new Set(list), most = Math.max(1, list.length * 0.2); let b = box(y), n = through(b, own);
    // Nothing hangs in the air without a reason: carry it down to the floor unless the camera looked underneath.
    if (y > 0) { const g = box(0); if (y < Math.max(0.5, (top - y) * 0.2) || through(g, own) <= Math.max(most, n)) b = g; } b.on = b.y === 0;
    if (flat && w < 2.5 && w < 2.4 * b.h && b.h < 2.4 * w) { // a crate or a car end shows only its front, so give it some body on the far side
      const e = local(b, list[0].from[1]), t = (e.z > 0 ? -1 : 1) * w * 0.3, g = { ...b, d: w * 0.6, x: b.x + s * t, z: b.z + c * t }; if (through(g, own) <= Math.max(most, n) && !blocked(g)) b = g;
    }
    if (n <= most && !blocked(b) && Math.max(w, d) < Math.max(3, far * 1.6)) { b.seen = (Math.max(w, d) * b.h) / far ** 2; boxes.push(b); return; }
    if (deep > 4) return; const along = w >= d ? (q) => q.p.x * c - q.p.z * s : (q) => q.p.x * s + q.p.z * c, o = [...list].sort((a, b) => along(a) - along(b)); let cut = o.length >> 1, gap = 0; // at the widest gap towards the middle
    for (let i = Math.ceil(o.length * 0.2); i < o.length * 0.8; i++) { const g = along(o[i]) - along(o[i - 1]); if (g > gap) { gap = g; cut = i; } } make(o.slice(0, cut), yaw, flat, deep + 1); make(o.slice(cut), yaw, flat, deep + 1);
  };
  // Walls first: upright planes that many points share.
  let seed = 11, main = null; const rnd = (n) => Math.floor(((seed = (seed * 16807) % 2147483647) / 2147483647) * n);
  for (let round = 0; round < 10 && rest.length > 14; round++) {
    let best = null; for (let i = 0; i < 700; i++) {
      const a = rest[rnd(rest.length)], b = rest[rnd(rest.length)], dx = b.p.x - a.p.x, dz = b.p.z - a.p.z, l = Math.hypot(dx, dz); if (l < 0.5 + a.far * 0.04) continue; const ux = dx / l, uz = dz / l, hits = [];
      for (const q of rest) { const x = q.p.x - a.p.x, z = q.p.z - a.p.z; if (Math.abs(x * uz - z * ux) < 0.06 + q.far * 0.008 + Math.min(q.s, 0.4)) hits.push([x * ux + z * uz, q]); } if (hits.length < 12 || hits.length < (best?.n || 0) * 0.7) continue;
      hits.sort((p, q) => p[0] - q[0]); let s = 0; const runs = []; for (let j = 1; j <= hits.length; j++) if (j === hits.length || hits[j][0] - hits[j - 1][0] > 0.8 + hits[j][1].far * 0.12) { runs.push(hits.slice(s, j)); s = j; }
      for (const r of runs) { if (r.length < 12) continue; const far = r[r.length >> 1][1].far, ys = sorted(r.map((h) => h[1].p.y)), tall = at(ys, 0.95) - at(ys, 0.05), long = r[r.length - 1][0] - r[0][0]; if (long < Math.max(1, far * 0.1) || tall < Math.max(0.35, far * 0.03)) continue; const cells = new Set(r.map((h) => Math.floor(h[0] / (far * 0.06)) + ',' + Math.floor(h[1].p.y / (far * 0.06)))).size; if (cells > (best?.cells || 7)) best = { cells, n: r.length, hits: r.map((h) => h[1]), yaw: Math.atan2(-uz, ux) }; }
    }
    if (!best) break; let yaw = best.yaw; { let mx = 0, mz = 0; for (const q of best.hits) { mx += q.p.x; mz += q.p.z; } mx /= best.n; mz /= best.n; let xx = 0, xz = 0, zz = 0; for (const q of best.hits) { const w = 1 / q.far ** 2, x = q.p.x - mx, z = q.p.z - mz; xx += w * x * x; xz += w * x * z; zz += w * z * z; } yaw = -0.5 * Math.atan2(2 * xz, xx - zz); }
    if (main == null) main = yaw; else { const t = yaw - main, q = Math.round(t / (Math.PI / 2)) * (Math.PI / 2); if (Math.abs(t - q) < 0.12) yaw = main + q; } // walls of one place are mostly square to each other
    const was = boxes.length; make(best.hits, yaw, true); const used = new Set(best.hits); rest = rest.filter((q) => !used.has(q)); if (boxes.length === was) { if (round > 6) break; }
  }
  // What is left, in clumps.
  rest = rest.filter((q) => !boxes.some((b) => { const l = local(b, q.p); return Math.abs(l.x) < b.w / 2 + 0.25 && Math.abs(l.z) < b.d / 2 + 0.25 + q.s && q.p.y < b.y + b.h + 0.3; }));
  const left = new Set(rest); for (const first of rest) { if (!left.delete(first)) continue; const group = [first]; for (let i = 0; i < group.length; i++) for (const q of left) if (Math.hypot(q.p.x - group[i].p.x, q.p.z - group[i].p.z) < 0.3 + q.far * 0.04 && Math.abs(q.p.y - group[i].p.y) < 0.6 + q.far * 0.08) { left.delete(q); group.push(q); } if (group.length >= 6) make(group, main ?? 0, false); }
  // The most noticeable ones, without those that sit inside another.
  boxes.sort((a, b) => b.seen - a.seen); const keep = []; for (const b of boxes) { if (keep.length >= HOW_MANY[detail][0]) break; if (b.seen < 0.0015 || (!b.on && Math.max(b.w, b.d) < Math.max(1.5, b.far * 0.15)) || keep.some((o) => { const l = local(o, V(b.x, 0, b.z)); return Math.abs(l.x) < o.w / 2 && Math.abs(l.z) < o.d / 2 + 0.1 && b.y + b.h < o.y + o.h + 0.3; })) continue; keep.push(b); }
  keep.push(...skyline(horizon, mid, ring).slice(0, HOW_MANY[detail][1]));
  const names = {}; return { floor: floor.length, points: pts.length, boxes: keep.sort((a, b) => a.far - b.far).map((b) => { const long = Math.max(b.w, b.d), kind = b.back ? 'Backdrop' : !b.on ? 'Overhead' : b.h > 2.5 * long ? 'Post' : b.flat && long > 1.2 ? (b.h < 1.4 ? 'Barrier' : 'Wall') : 'Block', r = (v) => Math.round(v * 100) / 100; names[kind] = (names[kind] || 0) + 1; return { name: `${kind} ${names[kind]}`, size: [r(b.w), r(b.h), r(b.d)], pos: [r(b.x), r(b.y), r(b.z)], turn: Math.round(((b.yaw * 180) / Math.PI) * 10) / 10, seen: b.seen, far: b.far, n: b.n }; }) };
}
// Buildings, hills and treetops along the horizon: how high they reach in every direction, as flat pieces of one height each.
function skyline(rays, mid, ring) {
  const STEP = 3, bins = new Map(); for (const d of rays) { const up = d.y / Math.hypot(d.x, d.z); if (up < 0.008 || up > 0.9) continue; const a = Math.floor((Math.atan2(d.x, -d.z) * 180) / Math.PI / STEP); if (!bins.has(a)) bins.set(a, []); bins.get(a).push(up); }
  const tops = [...bins].filter(([, u]) => u.length >= 3).map(([a, u]) => [a, at(sorted(u), 0.9), u.length]).sort((p, q) => p[0] - q[0]), runs = [];
  for (const [a, u, n] of tops) { const r = runs[runs.length - 1], m = r && r.up / r.n; if (r && a - r.to <= 2 && a - r.from < 9 && u / m < 1.2 && m / u < 1.2) { r.to = a; r.up += u; r.n++; r.of += n; } else runs.push({ from: a, to: a, up: u, n: 1, of: n }); }
  return runs.map((r) => { const a = (((r.from + r.to + 1) / 2) * STEP * Math.PI) / 180, w = 2 * ring * Math.tan((((r.to - r.from + 1) * STEP) / 360) * Math.PI), h = mid.y + (ring * r.up) / r.n; return { x: mid.x + Math.sin(a) * ring, z: mid.z - Math.cos(a) * ring, y: 0, w, d: 1, h, yaw: -a, far: ring, n: r.of, on: true, back: true, seen: (w * h) / ring ** 2 }; }).sort((a, b) => b.seen - a.seen);
}
const local = (b, p) => { const x = p.x - b.x, z = p.z - b.z, c = Math.cos(b.yaw), s = Math.sin(b.yaw); return { x: x * c - z * s, z: x * s + z * c }; };
function crosses(b, from, q) { // does the line of sight go in at one side and out at the other, well before the point it was looking at?
  const a = local(b, from), e = local(b, q.p); let t0 = 0, t1 = 1; for (const [o, d, lo, hi] of [[a.x, e.x - a.x, -b.w / 2, b.w / 2], [from.y, q.p.y - from.y, b.y, b.y + b.h], [a.z, e.z - a.z, -b.d / 2, b.d / 2]]) { const m = Math.min(0.15, (hi - lo) * 0.1), l = lo + m, h = hi - m; if (Math.abs(d) < 1e-9) { if (o < l || o > h) return false; continue; } let p = (l - o) / d, r = (h - o) / d; if (p > r) [p, r] = [r, p]; t0 = Math.max(t0, p); t1 = Math.min(t1, r); if (t0 >= t1) return false; }
  return t1 < 1 - Math.max(0.04, (2 * q.s + 0.15) / q.far);
}

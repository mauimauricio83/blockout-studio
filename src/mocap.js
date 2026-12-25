// Motion capture from the reference clip: a pose tracker reads one person, then the result becomes ordinary keyframes.
// This file holds the tracking and the maths. The window that drives it is in mocapui.js.
import * as THREE from 'three';
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import { S, uid, clamp, refAt, evalProp, DEFS, val } from './model.js';
import { fromBase64 } from './assets.js';

const R2D = 180 / Math.PI, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const BONES = [[11, 12], [23, 24], [11, 23], [12, 24], [11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [12, 24], [24, 26], [26, 28], [27, 31], [28, 32], [0, 11], [0, 12]];

// ---- tracker: about 60 MB, so it sits in its own file and loads on first use ----
let kit;
function loadKit() {
  return (kit ||= new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = 'mocap.js'; s.onload = ok; s.onerror = () => { s.remove(); no(new Error('Motion capture needs the file mocap.js in the same folder as this page.')); }; document.head.append(s);
  }).then(() => {
    const k = window.BLOCKOUT_MOCAP; delete window.BLOCKOUT_MOCAP; const url = (d, t) => URL.createObjectURL(fromBase64(d, t));
    return { files: { wasmLoaderPath: url(k.js, 'text/javascript'), wasmBinaryPath: url(k.wasm, 'application/wasm') }, modelUrl: url(k.model, 'application/octet-stream') };
  }).catch((e) => { kit = null; throw e; }));
}

// Watches four corners of the picture, away from the person, for movement of the camera itself.
class Drift {
  constructor() { this.c = document.createElement('canvas'); this.c.width = 96; this.c.height = 54; this.g = this.c.getContext('2d', { willReadFrequently: true }); this.sum = [0, 0, 0, 0].map(() => [0, 0]); this.seen = 0; }
  add(src, box) {
    this.g.drawImage(src, 0, 0, 96, 54); const d = this.g.getImageData(0, 0, 96, 54).data, now = new Float32Array(5184); for (let i = 0; i < 5184; i++) now[i] = (d[i * 4] + 2 * d[i * 4 + 1] + d[i * 4 + 2]) / 4;
    const was = this.was; this.was = now; const pb = this.box; this.box = box; if (!was) return; this.seen++;
    const out = (x, y) => [box, pb].every((b) => !b || x < b[0] * 96 - 4 || x > b[2] * 96 + 4 || y < b[1] * 54 - 4 || y > b[3] * 54 + 4);
    [[4, 4], [50, 4], [4, 28], [50, 28]].forEach(([x0, y0], q) => {
      let best = 1e9, still = 0, at = [0, 0];
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
        let e = 0, n = 0; for (let y = y0; y < y0 + 22; y++) for (let x = x0; x < x0 + 42; x++) if (out(x, y)) { e += Math.abs(now[(y + dy) * 96 + x + dx] - was[y * 96 + x]); n++; }
        if (n < 150) return; e /= n; if (!dx && !dy) still = e; if (e < best) { best = e; at = [dx, dy]; }
      }
      if (still > 2 && best < still * 0.7) { this.sum[q][0] += at[0]; this.sum[q][1] += at[1]; }
    });
  }
  get moving() { return this.sum.filter((s) => Math.hypot(s[0], s[1]) >= 4).length >= 2; }
}

const boxOf = (p) => { let a = 1, b = 1, c = 0, d = 0; for (const q of p) if (q.visibility > 0.4) { a = Math.min(a, q.x); b = Math.min(b, q.y); c = Math.max(c, q.x); d = Math.max(d, q.y); } return [a, b, c, d]; };
const mid = (p, i, j) => [(p[i].x + p[j].x) / 2, (p[i].y + p[j].y) / 2];

// ---- finding and following one person ----
// The tracker often reports only one of two people who are close together. So the first frame is searched in overlapping pieces,
// and from then on the chosen person is read from their own close-up window.
const pt = (p, W, H) => [p.x * W, p.y * H], midp = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
class Finder {
  constructor(lm, c, g) { this.lm = lm; this.c = c; this.g = g; this.k = document.createElement('canvas'); this.k.width = this.k.height = 512; this.kg = this.k.getContext('2d', { willReadFrequently: true }); }
  look([x, y, s], keep) { // a square window of the picture, in pixels
    const { c, kg } = this, z = 512 / s; kg.fillStyle = '#777'; kg.fillRect(0, 0, 512, 512); kg.save(); if (keep) { kg.beginPath(); kg.rect((keep[0] - x) * z, 0, (keep[1] - keep[0]) * z, 512); kg.clip(); } kg.drawImage(c, -x * z, -y * z, c.width * z, c.height * z); kg.restore();
    const o = this.lm.detect(this.k); return o.landmarks.map((l, n) => this.person(l.map((p) => ({ x: (x + p.x * s) / c.width, y: (y + p.y * s) / c.height, visibility: p.visibility })), o.worldLandmarks[n])).filter((p) => p.sure > 0.5);
  }
  person(i, w) {
    const W = this.c.width, H = this.c.height, q = (n) => pt(i[n], W, H), sh = midp(q(11), q(12)), hp = midp(q(23), q(24)), size = Math.max(gap(sh, hp), gap(q(11), q(12)) * 1.2, 8), at = midp(sh, hp);
    const x = clamp(Math.round(at[0] - size * 0.2), 0, W - 2), y = clamp(Math.round(at[1] - size * 0.35), 0, H - 2), n = Math.max(1, Math.round(size * 0.4)), d = this.g.getImageData(x, y, Math.min(n, W - x), Math.min(n, H - y)).data, rgb = [0, 0, 0]; for (let j = 0; j < d.length; j += 4) for (let e = 0; e < 3; e++) rgb[e] += (d[j + e] * 4) / d.length;
    return { i, w, at, sh, hp, size, rgb, b: boxOf(i), sure: (i[11].visibility + i[12].visibility + i[23].visibility + i[24].visibility) / 4, score: i.reduce((s, p) => s + p.visibility, 0) };
  }
  window(p) { const s = clamp(p.size * 4.6, 60, Math.max(this.c.width, this.c.height) * 1.6); return [p.at[0] - s / 2, p.at[1] + p.size * 0.3 - s / 2, s]; }
  everyone() {
    const W = this.c.width, H = this.c.height, m = Math.min(W, H), L = Math.max(W, H), wins = [[(W - L) / 2, (H - L) / 2, L]], out = [];
    for (const [s, n] of [[m, 4], [m * 0.62, 5]]) for (let i = 0; i < n; i++) { const u = i / (n - 1); wins.push(W >= H ? [(W - s) * u, (H - s) * 0.55, s] : [(W - s) / 2, (H - s) * u, s]); }
    const add = (list, p) => { const j = list.findIndex((o) => gap(o.at, p.at) < 0.55 * Math.max(o.size, p.size)); if (j < 0) list.push(p); else if (p.score > list[j].score) list[j] = p; };
    const rough = []; for (const w of wins) for (const p of this.look(w)) add(rough, p);
    for (const r of rough) { const p = this.look(this.window(r)).filter((o) => gap(o.at, r.at) < 0.6 * r.size).sort((a, b) => b.score - a.score)[0]; if (p) add(out, p); } // seen again up close, so not a trick of the crop
    return out.sort((a, b) => a.at[0] - b.at[0]);
  }
  whole(vm, ms) { const o = vm.detectForVideo(this.c, ms); return o.landmarks.map((l, n) => this.person(l, o.worldLandmarks[n])); }
  follow(p, lost, alone) { // p: where the person should be now
    const cost = (o) => (gap(o.sh, p.sh) + gap(o.hp, p.hp)) / 2 / p.size + Math.abs(Math.log(o.size / p.size)) * 0.6 + (gap(o.rgb, p.rgb) + Math.abs(o.rgb[2] - p.rgb[2])) / 400, limit = (alone ? 1.1 : 0.5) + Math.min(lost, 12) * 0.05;
    const best = (l) => l.map((o) => [cost(o), o]).filter((x) => x[0] < limit).sort((a, b) => a[0] - b[0])[0]?.[1];
    return (alone && best(alone)) || best(this.look(this.window(p))) || best(this.look(this.window(p), [p.at[0] - p.size * 0.8, p.at[0] + p.size * 0.8])); // second try with the neighbours covered
  }
}

// Reads every timeline frame the clip covers. Returns one entry per frame: null, or { w: 33 points in metres, i: 33 points in the picture }.
export async function track(blob, { who = 'big', from, to, onFrame, onSearch, choose, signal }) {
  const k = await loadKit(), r = S.project.ref, fps = S.project.fps, frames = [], stopped = () => { if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError'); }; stopped();
  const url = URL.createObjectURL(blob), v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = url; let lm, vm;
  try {
    await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error('The reference clip could not be read.')); });
    const make = (o) => PoseLandmarker.createFromOptions(k.files, { baseOptions: { modelAssetPath: k.modelUrl, delegate: 'CPU' }, ...o });
    lm = await make({ runningMode: 'IMAGE', numPoses: 2, minPoseDetectionConfidence: 0.4, minPosePresenceConfidence: 0.4 });
    const c = document.createElement('canvas'), k1 = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight)); c.width = Math.round(v.videoWidth * k1); c.height = Math.round(v.videoHeight * k1);
    const g = c.getContext('2d', { willReadFrequently: true }), drift = new Drift(), find = new Finder(lm, c, g); let last = null, was = null, lost = 0, people = 0, wait = 0;
    for (let f = from; f <= to; f++) {
      stopped(); const t = refAt({ ...r, loop: false }, f / fps, S.project.duration);
      if (t == null) { frames.push(null); continue; }
      const want = Math.min(t + 0.001, v.duration - 0.001);
      if (Math.abs(v.currentTime - want) > 1e-4) await new Promise((ok, no) => { const w = setTimeout(() => no(new Error('The reference clip stopped responding.')), 8000); v.onseeked = () => { clearTimeout(w); ok(); }; v.currentTime = want; });
      g.drawImage(v, 0, 0, c.width, c.height); let hit = null;
      if (!last) {
        if (wait-- <= 0) {
          onSearch?.(c); await new Promise((ok) => setTimeout(ok, 30)); const all = find.everyone(); wait = 5; people = Math.max(people, all.length);
          if (all.length) hit = all.length > 1 && who === 'ask' && choose ? all[await choose(c, all)] : who === 'left' ? all[0] : who === 'right' ? all[all.length - 1] : [...all].sort((a, b) => b.size - a.size)[0];
          stopped(); if (all.length === 1) { vm = await make({ runningMode: 'VIDEO', numPoses: 1 }); find.whole(vm, 1); } // on their own, the full-picture tracker is steadier
        }
      } else {
        const step = was && !lost ? [last.at[0] - was.at[0], last.at[1] - was.at[1]] : [0, 0], go = (p) => [p[0] + step[0] * 0.8, p[1] + step[1] * 0.8];
        hit = find.follow({ ...last, at: go(last.at), sh: go(last.sh), hp: go(last.hp) }, lost, vm && find.whole(vm, Math.round(((f - from) * 1000) / fps) + 2));
        if (!hit && lost > 5 && lost % 6 === 0) hit = find.everyone().map((o) => [gap(o.at, last.at) / last.size + gap(o.rgb, last.rgb) / 120, o]).filter((x) => x[0] < 2).sort((a, b) => a[0] - b[0])[0]?.[1];
      }
      if (hit) { if (last) { hit.rgb = hit.rgb.map((x, e) => last.rgb[e] * 0.85 + x * 0.15); hit.size = last.size * 0.6 + hit.size * 0.4; } was = lost ? null : last; last = hit; lost = 0; } else lost++;
      const b = last?.b, more = b && people > 1 ? (b[2] - b[0]) * 1.3 : 0; if ((f - from) % 3 === 0) drift.add(c, b && [b[0] - more, b[1], b[2] + more, b[3]]);
      frames.push(hit ? { w: hit.w.map((p, n) => [p.x, p.y, p.z, hit.i[n].visibility]), i: hit.i.map((p) => [p.x, p.y, p.visibility]) } : null);
      onFrame?.(f - from + 1, to - from + 1, c, hit?.i); await new Promise((ok) => setTimeout(ok));
    }
    return { frames, aspect: v.videoWidth / v.videoHeight, moving: drift.moving, many: people > 1 };
  } finally { lm?.close(); vm?.close(); v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); }
}

// ---- maths ----
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
function smooth(rows, sigma) { // Gaussian over frames, per column
  if (sigma < 0.2) return rows; const n = Math.ceil(sigma * 3), w = Array.from({ length: 2 * n + 1 }, (_, i) => Math.exp(-((i - n) ** 2) / (2 * sigma * sigma)));
  return rows.map((row, f) => row.map((_, c) => { let s = 0, k = 0; for (let i = -n; i <= n; i++) { const a = f + i, N = rows.length - 1, m = a < 0 ? [-a, 0] : a > N ? [2 * N - a, N] : null; const q = m ? 2 * rows[m[1]][c] - rows[clamp(m[0], 0, N)][c] : rows[a][c]; s += q * w[i + n]; k += w[i + n]; } return s / k; }));
}
function solve3(M, b) { const m = new THREE.Matrix3().set(...M); return Math.abs(m.determinant()) < 1e-9 ? null : V(...b).applyMatrix3(m.invert()); }
// Where the hips are, seen from the clip's camera, so that the 3D points land on the 2D ones.
function place(w, i, aspect, F) {
  const ax = Math.min(1, aspect), ay = Math.min(1, 1 / aspect), sx = aspect >= 1 ? 1 : ax, sy = aspect >= 1 ? ay : 1; let a = 0, b = 0, c = 0, d = 0, p = 0, q = 0, r = 0;
  for (let k = 11; k < 33; k++) { if (k > 16 && k < 23) continue; const o = i[k][2]; if (o < 0.3) continue; const u = (i[k][0] - 0.5) * sx, v = (i[k][1] - 0.5) * sy, [X, Y, Z] = w[k], e = u * Z - F * X, f = v * Z - F * Y; a += o * F * F; b -= o * F * u; c -= o * F * v; d += o * (u * u + v * v); p += o * F * e; q += o * F * f; r -= o * (u * e + v * f); }
  return a ? solve3([a, 0, b, 0, a, c, b, c, d], [p, q, r]) : null;
}
// Euler angles that stay close to the previous frame, so nothing spins the long way round.
function angles(q, order, prev) {
  const e = new THREE.Euler().setFromQuaternion(q, order), A = [e.x, e.y, e.z].map((x) => x * R2D), near = (v, p) => v - 360 * Math.round((v - p) / 360);
  const B = order === 'XZY' ? [A[0] + 180, A[1] + 180, 180 - A[2]] : [180 - A[0], A[1] + 180, A[2] + 180], P = prev || [0, 0, 0], a = A.map((v, i) => near(v, P[i])), b = B.map((v, i) => near(v, P[i])), D = (x) => x.reduce((s, v, i) => s + Math.abs(v - P[i]), 0);
  return D(b) < D(a) - 1e-6 ? b : a;
}
const basis = (x, y, z) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));

// Turns tracked frames into values for every joint, the heading and the path. Pure maths, no app state.
export function solve(tr, { fps, lens = 28, height = 1.75, aspect = tr.aspect, right = V(1), ahead = V(0, 0, -1), face = 0.5 }) {
  const got = tr.frames.map((f, i) => (f ? i : -1)).filter((i) => i >= 0); if (got.length < Math.max(3, tr.frames.length * 0.3)) throw new Error('No person could be followed through this clip. It works best with one person, full body in view.');
  const first = got[0], last = got[got.length - 1], n = last - first + 1, F = lens / 36;
  const lerpRows = (get) => { const o = []; for (let f = first; f <= last; f++) { if (tr.frames[f]) { o.push(get(tr.frames[f])); continue; } let a = f, b = f; while (!tr.frames[a]) a--; while (!tr.frames[b]) b++; const p = get(tr.frames[a]), q = get(tr.frames[b]), s = (f - a) / (b - a); o.push(p.map((v, i) => v + (q[i] - v) * s)); } return o; };
  const raw = lerpRows((f) => {
    // The tracker sees a crop around the person, so its pose is relative to the line of sight. Turn it back to the camera's own axes.
    let t = place(f.w, f.i, aspect, F), w = f.w; if (t && t.z > 0) { const q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), t.clone().normalize()); w = f.w.map((p) => [...V(p[0], p[1], p[2]).applyQuaternion(q).toArray(), p[3]]); t = place(w, f.i, aspect, F); }
    const o = w.flatMap((p) => p.slice(0, 3)); return [...o, ...(t ? t.toArray() : [NaN, 0, 0])]; });
  for (let i = 0; i < n; i++) if (!Number.isFinite(raw[i][99])) raw[i].splice(99, 3, ...(raw[i - 1] || raw.find((r) => Number.isFinite(r[99])) || Array(102).fill(0)).slice(99, 102));
  const body = smooth(raw.map((r) => r.slice(0, 99)), 0.045 * fps), side = smooth(raw.map((r) => r.slice(99, 101)), 0.06 * fps), deep = smooth(raw.map((r) => [r[101]]), 0.2 * fps);
  const P = (f, k) => V(body[f][k * 3], body[f][k * 3 + 1], body[f][k * 3 + 2]), T = (f) => V(side[f][0], side[f][1], deep[f][0]), all = Array.from({ length: n }, (_, i) => i);
  const near = (f) => { let a = f + first, k = 0; while (!tr.frames[a]) { k = k > 0 ? -k - 1 : -k + 1; a = clamp(f + first + k, first, last); } return tr.frames[a]; };
  // Which frames show the legs. A joint outside the picture is a guess, whatever the tracker says.
  const shows = (f, a, b) => Math.max(...[a, b].map((k) => { const q = near(f), y = q.i[k][1], x = q.i[k][0]; return y > 1.02 || x < -0.02 || x > 1.02 ? 0 : q.w[k][3]; }));
  const seen = smooth(all.map((f) => [shows(f, 25, 26) > 0.4 ? 1 : 0]), 0.12 * fps).map((r) => clamp(r[0], 0, 1)), kneesIn = seen.reduce((a, b) => a + b, 0) / n, toes = all.filter((f) => shows(f, 27, 28) > 0.4), legs = kneesIn > 0.15, feet = legs && toes.length > n * 0.2;
  // Camera tilt: from the slope of the footsteps when the person covers enough depth, otherwise from how upright they stand.
  let tilt = 0; {
    // Measured from the lowest joints in view, on frames where the body is straight and upright (a push-up is straight too).
    const [ka, kb] = feet ? [27, 28] : legs ? [25, 26] : [23, 24], straight = (f) => !legs || [[11, 23, 25, 27], [12, 24, 26, 28]].some(([s, a, b, c]) => P(f, s).sub(P(f, a)).angleTo(P(f, a).sub(P(f, b))) < 0.6 && (!feet || P(f, a).sub(P(f, b)).angleTo(P(f, b).sub(P(f, c))) < 0.6));
    const up = (feet ? toes : all).filter(straight).map((f) => { const u = P(f, 11).add(P(f, 12)).sub(P(f, ka)).sub(P(f, kb)); return Math.abs(u.x) > u.length() * 0.45 || u.y > 0 ? null : Math.atan2(u.z, -u.y); }).filter((v) => v != null);
    if (up.length > n * 0.1) tilt = -median(up);
    const low = (feet ? toes : all).map((f) => [27, 28, 29, 30, 31, 32].map((k) => P(f, k).add(T(f))).sort((a, b) => b.y - a.y)[0]), zs = low.map((p) => p.z), spread = Math.max(...zs) - Math.min(...zs);
    if (feet && spread > 1.5) { const mz = zs.reduce((a, b) => a + b, 0) / zs.length, my = low.reduce((a, p) => a + p.y, 0) / zs.length; let xy = 0, xx = 0; low.forEach((p) => { xy += (p.z - mz) * (p.y - my); xx += (p.z - mz) ** 2; }); const w = clamp((spread - 1.5) / 1.5, 0, 1); tilt = tilt * (1 - w) - Math.atan(xy / xx) * w; }
    tilt = clamp(tilt, -0.7, 0.9);
  }
  let turnBy = null; const ct = Math.cos(tilt), st = Math.sin(tilt), R = right.clone().normalize(), A = ahead.clone().normalize();
  const world = (p) => { const y = p.y * ct + p.z * st, z = p.z * ct - p.y * st; return R.clone().multiplyScalar(p.x).addScaledVector(A, z).setY(-y); };
  const leg = median((feet ? toes : all).map((f) => [[23, 25, 27], [24, 26, 28]].reduce((s, [a, b, c]) => s + P(f, a).distanceTo(P(f, b)) + P(f, b).distanceTo(P(f, c)), 0) / 2)), size = feet && leg > 0.4 ? (height * 0.5) / leg : height / 1.7;
  const headings = () => { const o = []; let was = null; for (let f = 0; f < n; f++) { const p = (k) => world(P(f, k)), a = p(23).sub(p(24)).normalize().add(p(11).sub(p(12)).normalize()); let y = Math.atan2(-a.z, a.x) * R2D; if (was != null) y -= 360 * Math.round((y - was) / 360); o.push((was = y)); } return o; };
  // Someone walking forward faces roughly where they go. The path is measured better than the facing, so lean on it, unless they clearly walk sideways or backwards.
  if (face) {
    const ys = headings(), way = smooth(all.map((f) => { const p = world(T(f)); return [p.x * size, p.z * size]; }), 0.15 * fps); let off = [], ws = [];
    for (let f = 0; f < n; f++) { const a = way[Math.max(0, f - 2)], b = way[Math.min(n - 1, f + 2)], dt = (Math.min(n - 1, f + 2) - Math.max(0, f - 2)) / fps, vx = (b[0] - a[0]) / dt, vz = (b[1] - a[1]) / dt, sp = Math.hypot(vx, vz); let d = Math.atan2(vx, vz) * R2D - ys[f]; d -= 360 * Math.round(d / 360); off.push(d); ws.push(clamp((sp - 0.35) / 0.5, 0, 1)); }
    const g = (rows, s) => smooth(rows, s * fps), num = g(off.map((d, f) => [Math.abs(d) < 75 ? d * ws[f] : 0]), 0.35), den = g(off.map((d, f) => [Math.abs(d) < 75 ? ws[f] : 0]), 0.35), tot = g(off.map(() => [1]), 0.35);
    turnBy = all.map((f) => (num[f][0] / Math.max(0.3, tot[f][0])) * face * clamp(den[f][0], 0, 1));
  }
  const at = world(T(0)).multiplyScalar(size), out = { first, last, legs, tilt: tilt * R2D, size, at: [at.x, at.z], rows: [] }; let pv = {}, yaw = null; const start = world(T(0));
  for (let f = 0; f < n; f++) {
    const spin = turnBy && new THREE.Quaternion().setFromAxisAngle(V(0, 1), turnBy[f] / R2D), p = (k) => { const q = world(P(f, k)); return spin ? q.applyQuaternion(spin) : q; }, m = (a, b) => p(a).add(p(b)).multiplyScalar(0.5), hip = p(23).sub(p(24)), sh = p(11).sub(p(12));
    const across = hip.clone().normalize().add(sh.clone().normalize()).setY(0); let y = Math.atan2(-across.z, across.x) * R2D; if (yaw != null) y -= 360 * Math.round((y - yaw) / 360); yaw = y;
    const root = new THREE.Quaternion().setFromAxisAngle(V(0, 1), y / R2D), inv = root.clone().invert(), L = (v) => v.applyQuaternion(inv), row = { yaw: y };
    const pos = world(T(f)).sub(start).multiplyScalar(size); row.position = [pos.x, 0, pos.z];
    // Torso: the spine gives the lean, the shoulders give the twist.
    const spine = L(m(11, 12).sub(m(23, 24))).normalize(), sx = L(sh.clone()); sx.addScaledVector(spine, -sx.dot(spine)).normalize(); const tq = basis(sx, spine, V().crossVectors(sx, spine));
    const te = pv.torso = angles(tq, 'YXZ', pv.torso); row.torso = [te[0], te[1], -te[2]]; const ti = tq.clone().invert();
    // Head: from the ears to the nose. The nose sits a little below the ears when looking straight ahead.
    const nose = L(p(0).sub(m(7, 8))).applyQuaternion(ti); row.headTurn = clamp(Math.atan2(nose.x, nose.z) * R2D, -85, 85); row.headTilt = clamp(-Math.atan2(nose.y, Math.hypot(nose.x, nose.z)) * R2D, -70, 70);
    const limb = (id, bendId, a, b, c, s, back, inTorso) => {
      const u = L(p(b).sub(p(a))).normalize(), w = L(p(c).sub(p(b))).normalize(); if (inTorso) { u.applyQuaternion(ti); w.applyQuaternion(ti); }
      const bend = u.angleTo(w) * R2D, hinge = w.clone().addScaledVector(u, -w.dot(u)); if (back) hinge.negate();
      // A nearly straight limb says nothing about its twist, so lean on the neutral direction there.
      const rest = V(0, 0, 1).addScaledVector(u, -u.z); if (rest.lengthSq() < 0.05) rest.copy(V(0, back ? -1 : 1, 0)).addScaledVector(u, -(back ? -u.y : u.y)); const sure = clamp((bend - 12) / 25, 0, 1), z = hinge.normalize().multiplyScalar(sure).add(rest.normalize().multiplyScalar(1.001 - sure)); z.addScaledVector(u, -z.dot(u)).normalize();
      const Y = u.clone().negate(), e = pv[id] = angles(basis(V().crossVectors(Y, z), Y, z), 'XZY', pv[id]); row[id] = [-e[0], e[2] * s, e[1] * s]; row[bendId] = clamp(bend, 0, 150);
    };
    limb('armL', 'elbowL', 11, 13, 15, 1, false, true); limb('armR', 'elbowR', 12, 14, 16, -1, false, true);
    if (legs) { limb('legL', 'kneeL', 23, 25, 27, 1, true); limb('legR', 'kneeR', 24, 26, 28, -1, true); }
    out.rows.push(row);
  }
  walkUnseen(out, seen, fps, height);
  // The tracker often reads a level head as looking up. Nobody looks up for a whole clip, so take that much off.
  const up = clamp(median(out.rows.map((r) => r.headTilt)), -30, 0); for (const r of out.rows) r.headTilt = clamp(r.headTilt - up, -60, 60);
  return out;
}

// Where the legs are out of the picture, fill in a walk that matches the speed and carries on from the last step seen.
function walkUnseen(out, seen, fps, height) {
  const R = out.rows, n = R.length, sp = smooth(R.map((r, f) => { const a = R[Math.max(0, f - 1)].position, b = R[Math.min(n - 1, f + 1)].position; return [(Math.hypot(b[0] - a[0], b[2] - a[2]) * fps) / (Math.min(n - 1, f + 1) - Math.max(0, f - 1))]; }), 0.25 * fps).map((r) => r[0]);
  const fill = smooth(R.map((r, f) => [(out.legs ? 1 - seen[f] : 1) * clamp((sp[f] - 0.2) / 0.25, 0, 1) * (Math.abs(r.torso[0]) < 45 ? 1 : 0)]), 0.1 * fps).map((r) => clamp(r[0], 0, 1)); // only for someone upright and on the move
  out.unseen = fill.reduce((a, b) => a + b, 0) / n; if (out.unseen < 0.03 || (!out.legs && out.unseen < 0.5)) return;
  const ph = [0]; for (let f = 1; f < n; f++) { const v = sp[f]; ph.push(ph[f - 1] + ((v / fps) * 2 * Math.PI) / ((1.3 + clamp((v - 1.4) * 0.5, 0, 1.5)) * (height / 1.75))); }
  let off = 0; if (out.legs) { let c = 0, s = 0; const e = seen.findLastIndex((x) => x > 0.9), m = R.reduce((q, r) => q + r.legL[0] - r.legR[0], 0) / n; for (let f = Math.max(0, e - Math.round(1.2 * fps)); f <= e; f++) { const d = R[f].legL[0] - R[f].legR[0] - m; s += d * Math.sin(ph[f]); c += d * Math.cos(ph[f]); } off = Math.atan2(c, s); }
  for (let f = 0; f < n; f++) {
    const k = out.legs ? fill[f] : 1; if (k <= 0) continue; const amp = Math.min(1, sp[f] / 0.9), run = clamp((sp[f] - 2) / 1.6, 0, 1), p = ph[f] + off;
    for (const [id, sx] of [['L', 1], ['R', -1]]) { const leg = [Math.sin(p) * sx * amp * (25 + 20 * run), 0, 0], knee = amp * (6 + Math.max(0, Math.cos(p + (sx < 0 ? Math.PI : 0))) * (38 + 50 * run)), a = R[f]['leg' + id] || leg, b = R[f]['knee' + id] ?? knee; R[f]['leg' + id] = leg.map((v, i) => a[i] + (v - a[i]) * k); R[f]['knee' + id] = b + (knee - b) * k; }
  }
  out.filled = true;
}
// The fewest keys whose curve stays within `tol` of every frame.
export function fit(ts, vs, kind, tol) {
  const n = ts.length, diff = (a, b) => (kind === 'num' ? Math.abs(a - b) : Math.max(...a.map((v, i) => Math.abs(v - b[i])))), keep = new Set([0, n - 1]);
  const keys = () => [...keep].sort((a, b) => a - b).map((i) => ({ id: uid(), t: ts[i], v: vs[i], e: 'smooth' }));
  if (vs.every((v) => diff(v, vs[0]) <= tol * 0.6)) return [{ id: uid(), t: ts[0], v: vs[n >> 1], e: 'smooth' }];
  for (;;) {
    const ks = keys(), prop = { v: vs[0], keys: ks }, at = [...keep].sort((a, b) => a - b); let added = false;
    for (let s = 0; s < at.length - 1; s++) { let worst = tol, w = -1; for (let i = at[s] + 1; i < at[s + 1]; i++) { const d = diff(evalProp(prop, ts[i], kind), vs[i]); if (d > worst) { worst = d; w = i; } } if (w > 0) { keep.add(w); added = true; } }
    if (!added) return ks;
  }
}
export const DETAIL = { light: [9, 0.1], normal: [5, 0.05], full: [1.5, 0.015] };

// Writes the solved motion onto a figure. Keys outside the captured stretch stay where they are.
export function applyMotion(l, m, { from, travel = true, detail = 'normal', keepFacing = false, origin = null }) {
  const fps = S.project.fps, ts = m.rows.map((_, i) => (from + m.first + i) / fps), t0 = ts[0], t1 = ts[ts.length - 1], [ang, dist] = DETAIL[detail], home = origin ? [origin[0] + m.at[0], val(l, 'position', t0)[1], origin[1] + m.at[1]] : [...val(l, 'position', t0)], face = [...val(l, 'rotation', t0)]; let count = 0;
  const put = (id, vs) => { const p = l.props[id], kind = DEFS.person[id].kind, ks = fit(ts, vs, kind, id === 'position' ? dist : ang); if (ks.length === 1 && !p.keys.some((k) => k.t < t0 - 1e-6 || k.t > t1 + 1e-6)) { p.v = ks[0].v; p.keys = []; return; } p.keys = [...p.keys.filter((k) => k.t < t0 - 1e-6 || k.t > t1 + 1e-6), ...ks].sort((a, b) => a.t - b.t); count += ks.length; };
  const turn = keepFacing ? face[1] - m.rows[0].yaw : 0, c = Math.cos(turn / R2D), s = Math.sin(turn / R2D), whole = Math.round((face[1] - m.rows[0].yaw - turn) / 360) * 360;
  for (const id of Object.keys(m.rows[0])) if (id !== 'yaw' && id !== 'position') put(id, m.rows.map((r) => r[id]));
  put('rotation', m.rows.map((r) => [0, r.yaw + turn + whole, 0]));
  if (travel) put('position', m.rows.map(({ position: [x, , z] }) => [home[0] + x * c + z * s, home[1], home[2] - x * s + z * c]));
  l.opts.body = 'posable'; l.opts.gait = false; l.opts.autoOrient = false; return count;
}

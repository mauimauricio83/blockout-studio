// Motion capture from the reference clip: a pose tracker reads one person, then the result becomes ordinary keyframes.
// This file holds the tracking and the maths. The window that drives it is in mocapui.js.
import * as THREE from 'three';
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import { S, uid, clamp, refAt, evalProp, DEFS, POSE, val } from './model.js';
import { fromBase64 } from './assets.js';
import { settings } from './settings.js';
import { PointTracker } from './camtrack.js';
import { Input, BlobSource, ALL_FORMATS, CanvasSink } from 'mediabunny';

const R2D = 180 / Math.PI, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const BONES = [[11, 12], [23, 24], [11, 23], [12, 24], [11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [12, 24], [24, 26], [26, 28], [27, 31], [28, 32], [0, 11], [0, 12]];

// Whether the graphics card does the tracking: several times faster, unless there is none and the browser only imitates one.
let soft = null;
export function gpuTracking(want = settings.tracking, isSoft) { if (want !== 'auto') return want === 'gpu'; if (isSoft !== undefined) soft = isSoft; if (soft === null) { const g = document.createElement('canvas').getContext('webgl2'), e = g?.getExtension('WEBGL_debug_renderer_info'); soft = !g || /swiftshader|llvmpipe|basic render|software/i.test(e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : ''); g?.getExtension('WEBGL_lose_context')?.loseContext(); } return !soft; }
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
  // p: where the person should be now. rivals: the other people, who must not be mistaken for them: when two overlap the tracker often
  // sees only one, so a body that fits somebody else better is never accepted.
  follow(p, lost, alone, rivals = []) {
    const limit = (alone ? 1.1 : 0.5) + Math.min(lost, 12) * 0.05, by = rivals.filter((r) => r.gone < 30);
    const best = (l) => l.map((o) => [unlike(o, p), o]).filter((x) => x[0] < limit && !by.some((r) => unlike(x[1], r) < x[0])).sort((a, b) => a[0] - b[0])[0]?.[1];
    const pool = alone ? [] : this.look(this.window(p)), hit = (alone && best(alone)) || best(alone ? this.look(this.window(p)) : pool); if (hit) return hit;
    let a = p.at[0] - p.size * 0.8, b = p.at[0] + p.size * 0.8; // second try with the neighbours covered
    for (const r of by) if (gap(r.at, p.at) < p.size * 3) { const m = (r.at[0] + p.at[0]) / 2; if (r.at[0] < p.at[0]) { a = Math.max(a, m); b = p.at[0] + p.size * 1.4; } else { b = Math.min(b, m); a = p.at[0] - p.size * 1.4; } }
    return best(this.look(this.window(p), [a, b]));
  }
  // Keeps the people who are not being read up to date, closely while they are near one who is.
  watch(rivals, subs, f) {
    for (const r of rivals) {
      const near = subs.some((p) => gap(r.at, p.at) < 3 * Math.max(r.size, p.size)); if (!near && f % 6) continue;
      const step = r.gone ? [0, 0] : r.step, go = (q) => [q[0] + step[0] * 0.8, q[1] + step[1] * 0.8], now = { ...r, at: go(r.at), sh: go(r.sh), hp: go(r.hp) }, hit = this.follow(now, Math.min(r.gone, 12) + (near ? 0 : 6), null, [...subs.map((p) => ({ ...p, gone: p.gone || 0 })), ...rivals.filter((o) => o !== r)]);
      if (hit) Object.assign(r, hit, { step: near && !r.gone ? [hit.at[0] - r.at[0], hit.at[1] - r.at[1]] : [0, 0], size: r.size * 0.6 + hit.size * 0.4, rgb: hit.rgb.map((x, e) => r.rgb[e] * 0.85 + x * 0.15), gone: 0 }); else r.gone += near ? 1 : 6;
    }
  }
}
const unlike = (o, p) => (gap(o.sh, p.sh) + gap(o.hp, p.hp)) / 2 / p.size + Math.abs(Math.log(o.size / p.size)) * 0.6 + (gap(o.rgb, p.rgb) + Math.abs(o.rgb[2] - p.rgb[2])) / 400;

// Hands out pictures in order, decoding straight through. Jumping a video element to every frame is several times slower on 4K clips.
async function reader(blob, times, w, h) {
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  try { const tr = await input.getPrimaryVideoTrack(); if (!tr || !(await tr.canDecode())) throw 0; const it = new CanvasSink(tr, { width: w, height: h, fit: 'fill', poolSize: 2 }).canvasesAtTimestamps(times); return { next: async () => (await it.next()).value?.canvas || null, close: () => { it.return?.(); input.dispose?.(); } }; } catch { input.dispose?.(); return null; }
}

const openClip = async (blob) => { const url = URL.createObjectURL(blob), v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = url; await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error('The reference clip could not be read.')); }); return { v, close: () => { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); } }; };
const canvasFor = (v) => { const c = document.createElement('canvas'), k = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight)); c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k); return c; };
const seekTo = (v, t) => (Math.abs(v.currentTime - t) < 1e-4 ? Promise.resolve() : new Promise((ok, no) => { const w = setTimeout(() => no(new Error('The reference clip stopped responding.')), 8000); v.onseeked = () => { clearTimeout(w); ok(); }; v.currentTime = t; }));
async function marker(o) { const k = await loadKit(), go = (delegate) => PoseLandmarker.createFromOptions(k.files, { baseOptions: { modelAssetPath: k.modelUrl, delegate }, ...(delegate === 'GPU' && { canvas: new OffscreenCanvas(1, 1) }), ...o }); return gpuTracking() ? go('GPU').catch(() => go('CPU')) : go('CPU'); }
const STILL = { runningMode: 'IMAGE', numPoses: 2, minPoseDetectionConfidence: 0.4, minPosePresenceConfidence: 0.4 };

// Looks at single moments of a clip. picture(t) is quick; people(t) finds everyone in it, from left to right.
export async function spotter(blob) {
  const film = await openClip(blob), { v } = film, c = canvasFor(v), g = c.getContext('2d', { willReadFrequently: true }); let lm = null, off = false, line = Promise.resolve();
  const show = async (t) => { await seekTo(v, clamp(t + 0.001, 0, v.duration - 0.001)); g.drawImage(v, 0, 0, c.width, c.height); const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; o.getContext('2d').drawImage(c, 0, 0); return o; }, next = (f) => (line = line.catch(() => {}).then(() => { if (off) throw new DOMException('Cancelled', 'AbortError'); return f(); }));
  return { get lm() { return lm; }, aspect: v.videoWidth / v.videoHeight, picture: (t) => next(() => show(t)), people: (t) => next(async () => { lm ||= await marker(STILL); const pic = await show(t); await new Promise((ok) => setTimeout(ok)); return { pic, people: new Finder(lm, c, g).everyone() }; }), close: () => { off = true; line.catch(() => {}).then(() => { lm?.close(); film.close(); }); } };
}

// Reads every timeline frame from `from` to `to`, in one go for everything that is wanted, so that all of it fits together.
// people: as found by a spotter at frame `start`. Those with `read` are followed closely; the others are only kept apart from them and out of the background.
// Returns for each one that is read one entry per frame: null, or { w: 33 points in metres, i: 33 points in the picture }. camera: also follows points in the background.
export async function track(blob, { people = [], start, camera = false, from, to, onFrame, signal, lm: shared }) {
  start ??= from; const r = S.project.ref, fps = S.project.fps, stopped = () => { if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError'); }; stopped(); const film = await openClip(blob), { v } = film; let lm, vm, ended;
  try {
    lm = shared || (await marker(STILL)); const c = canvasFor(v), g = c.getContext('2d', { willReadFrequently: true }), drift = new Drift(), find = new Finder(lm, c, g);
    const subs = people.filter((p) => p.read).map((p) => ({ seed: p, last: null, was: null, lost: 0, frames: [] })), rivals = people.filter((p) => !p.read).map((p) => ({ ...p, gone: 0, step: [0, 0] })), alone = people.length === 1 && subs.length === 1;
    if (alone) vm = await marker({ runningMode: 'VIDEO', numPoses: 1 }); // on their own, the full-picture tracker is steadier
    const points = camera ? new PointTracker(v.videoWidth / v.videoHeight) : null, pc = document.createElement('canvas'); let pg, others = [], f0 = 0, early = 0; if (points) { pc.width = points.w; pc.height = points.h; pg = pc.getContext('2d', { willReadFrequently: true }); pg.imageSmoothingQuality = 'high'; }
    const background = (seen) => { if (!points) return; const L = Math.max(c.width, c.height); if ((f0 % 12 === 0 && (people.length !== 1 || !seen.length)) || !f0) others = find.look([(c.width - L) / 2, (c.height - L) / 2, L]).map(({ b: q }) => { const m = (q[2] - q[0]) * 0.15; return [q[0] - m, q[1], q[2] + m, q[3]]; }); pg.drawImage(c, 0, 0, points.w, points.h); points.add(pg.getImageData(0, 0, points.w, points.h).data, [...others, ...(seen.length ? rivals.filter((x) => x.gone < 12).map((x) => x.b) : []), ...seen].map((q) => [q[0], q[1] - (q[3] - q[1]) * 0.06, q[2], q[3]])); f0++; };
    const when = (f) => refAt({ ...r, loop: false }, f / fps, S.project.duration), list = []; for (let f = from; f <= to; f++) { const t = when(f); if (t != null) list.push(Math.min(t + 0.001, v.duration - 0.001)); } let reel = await reader(blob, list, c.width, c.height); ended = () => reel?.close();
    for (let f = from; f <= to; f++) {
      stopped(); const t = when(f), boxes = () => subs.filter((s) => s.last).map((s) => s.last.b); if (t == null) { subs.forEach((s) => s.frames.push(null)); if (f0) background(boxes()); else early++; continue; }
      let pic = null; if (reel) { try { pic = await reel.next(); } catch { pic = null; } if (!pic) { reel.close(); reel = null; } } if (!pic) await seekTo(v, Math.min(t + 0.001, v.duration - 0.001)); g.drawImage(pic || v, 0, 0, c.width, c.height);
      const hits = subs.map(() => null);
      if (f === start) { subs.forEach((s, n) => { hits[n] = { ...s.seed }; }); if (vm) find.whole(vm, 1); } else if (f > start && subs.length) {
        const nows = subs.map((s) => { const step = s.was && !s.lost ? [s.last.at[0] - s.was.at[0], s.last.at[1] - s.was.at[1]] : [0, 0], go = (p) => [p[0] + step[0] * 0.8, p[1] + step[1] * 0.8]; return { ...s.last, at: go(s.last.at), sh: go(s.last.sh), hp: go(s.last.hp), gone: s.lost }; }); find.watch(rivals, nows, f - start);
        subs.forEach((s, n) => {
          const apart = [...rivals, ...subs.map((o, m) => (hits[m] ? { ...nows[m], ...hits[m], size: nows[m].size, rgb: nows[m].rgb, gone: 0 } : nows[m])).filter((_, m) => m !== n)]; let hit = find.follow(nows[n], s.lost, vm && find.whole(vm, Math.round(((f - from) * 1000) / fps) + 2), apart);
          if (!hit && s.lost > 5 && s.lost % 6 === 0) hit = find.everyone().map((o) => [gap(o.at, s.last.at) / s.last.size + gap(o.rgb, s.last.rgb) / 120, o]).filter((x) => x[0] < 2 && !apart.some((o) => o.gone < 30 && gap(o.at, x[1].at) / o.size + gap(o.rgb, x[1].rgb) / 120 < x[0])).sort((a, b) => a[0] - b[0])[0]?.[1];
          const twin = hit ? hits.findIndex((o) => o && gap(o.at, hit.at) < 0.2 * hit.size) : -1; if (twin >= 0) { if (unlike(hit, nows[n]) < unlike(hits[twin], nows[twin])) hits[twin] = null; else hit = null; } hits[n] = hit; // two people never share one body
        });
      }
      subs.forEach((s, n) => { const hit = hits[n]; if (hit) { if (s.last) { hit.rgb = hit.rgb.map((x, e) => s.last.rgb[e] * 0.85 + x * 0.15); hit.size = s.last.size * 0.6 + hit.size * 0.4; } s.was = s.lost ? null : s.last; s.last = hit; s.lost = 0; } else if (s.last) s.lost++; s.frames.push(hit ? { w: hit.w.map((p, k) => [p.x, p.y, p.z, hit.i[k].visibility]), i: hit.i.map((p) => [p.x, p.y, p.visibility]) } : null); });
      const b = subs.length === 1 && subs[0].last?.b, more = b && people.length > 1 ? (b[2] - b[0]) * 1.3 : 0; if ((f - from) % 3 === 0 && subs.length < 2) drift.add(c, b && [b[0] - more, b[1], b[2] + more, b[3]]);
      background(boxes()); onFrame?.(f - from + 1, to - from + 1, c, hits.filter(Boolean).map((x) => x.i), points); await new Promise((ok) => setTimeout(ok));
    }
    const aspect = v.videoWidth / v.videoHeight; return { tracks: subs.map((s) => ({ frames: s.frames, aspect })), points, early, aspect, moving: drift.moving };
  } finally { ended?.(); if (!shared) lm?.close(); vm?.close(); film.close(); }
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
export function solve(tr, { fps, lens = 28, height = 1.75, aspect = tr.aspect, right = V(1), ahead = V(0, 0, -1), face = 0.5, cam = null, limbs = true, space = null }) {
  const got = tr.frames.map((f, i) => (f ? i : -1)).filter((i) => i >= 0); if (got.length < Math.max(3, tr.frames.length * 0.3)) throw new Error('No person could be followed through this clip. It works best with one person, full body in view.');
  const first = got[0], last = got[got.length - 1], n = last - first + 1, F = lens / 36;
  const lerpRows = (get) => { const o = []; for (let f = first; f <= last; f++) { if (tr.frames[f]) { o.push(get(tr.frames[f])); continue; } let a = f, b = f; while (!tr.frames[a]) a--; while (!tr.frames[b]) b++; const p = get(tr.frames[a]), q = get(tr.frames[b]), s = (f - a) / (b - a); o.push(p.map((v, i) => v + (q[i] - v) * s)); } return o; };
  const raw = lerpRows((f) => {
    // The tracker sees a crop around the person, so its pose is relative to the line of sight. Turn it back to the camera's own axes.
    let t = place(f.w, f.i, aspect, F), w = f.w; if (t && t.z > 0) { const q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), t.clone().normalize()); w = f.w.map((p) => [...V(p[0], p[1], p[2]).applyQuaternion(q).toArray(), p[3]]); t = place(w, f.i, aspect, F); }
    const o = w.flatMap((p) => p.slice(0, 3)); return [...o, ...(t ? t.toArray() : [NaN, 0, 0])]; });
  for (let i = 0; i < n; i++) if (!Number.isFinite(raw[i][99])) raw[i].splice(99, 3, ...(raw[i - 1] || raw.find((r) => Number.isFinite(r[99])) || Array(102).fill(0)).slice(99, 102));
  // With a tracked camera, everything is first turned into the axes of the clip's opening frame, so that a pan or a dolly does not end up in the figure.
  const calm = limbs ? 1 : 2.2, deep = smooth(raw.map((r) => [r[101]]), 0.2 * calm * fps), eye = cam && all0(n, (f) => cam.frames[clamp(f + first - (cam.early || 0), 0, cam.frames.length - 1)]);
  const here = raw.map((r, f) => { const z = deep[f][0], k = r[101] > 0.1 ? z / r[101] : 1; return V(r[99] * k, r[100] * k, z); }), turned = eye ? raw.map((r, f) => { const o = []; for (let k = 0; k < 33; k++) o.push(...unturn(eye[f].R, r.slice(k * 3, k * 3 + 3))); return o; }) : raw.map((r) => r.slice(0, 99));
  const body = smooth(turned, 0.045 * calm * fps), spot = eye ? here.map((p, f) => unturn(eye[f].R, p.toArray())) : here.map((p) => p.toArray());
  let path = smooth(spot, 0.06 * calm * fps);
  const P = (f, k) => V(body[f][k * 3], body[f][k * 3 + 1], body[f][k * 3 + 2]), T = (f) => V(...path[f]), all = Array.from({ length: n }, (_, i) => i);
  const near = (f) => { let a = f + first, k = 0; while (!tr.frames[a]) { k = k > 0 ? -k - 1 : -k + 1; a = clamp(f + first + k, first, last); } return tr.frames[a]; };
  // Which frames show the legs. A joint outside the picture is a guess, whatever the tracker says.
  const shows = (f, a, b) => Math.max(...[a, b].map((k) => { const q = near(f), y = q.i[k][1], x = q.i[k][0]; return y > 1.02 || x < -0.02 || x > 1.02 ? 0 : q.w[k][3]; }));
  const seen = smooth(all.map((f) => [shows(f, 25, 26) > 0.4 ? 1 : 0]), 0.12 * fps).map((r) => clamp(r[0], 0, 1)), kneesIn = seen.reduce((a, b) => a + b, 0) / n, toes = all.filter((f) => shows(f, 27, 28) > 0.4), legs = kneesIn > 0.15, feet = legs && toes.length > n * 0.2;
  // Which way is up, for the camera of the opening frame, read from how upright the person stands.
  const [ka, kb] = feet ? [27, 28] : legs ? [25, 26] : [23, 24], straight = (f) => !legs || [[11, 23, 25, 27], [12, 24, 26, 28]].some(([s, a, b, c]) => P(f, s).sub(P(f, a)).angleTo(P(f, a).sub(P(f, b))) < 0.6 && (!feet || P(f, a).sub(P(f, b)).angleTo(P(f, b).sub(P(f, c))) < 0.6));
  let tilt = 0, roll = 0; { const up = (feet ? toes : all).filter(straight).map((f) => { const u = P(f, 11).add(P(f, 12)).sub(P(f, ka)).sub(P(f, kb)); return Math.abs(u.x) > u.length() * 0.45 || u.y > 0 ? null : Math.atan2(u.z, -u.y); }).filter((v) => v != null); if (up.length > n * 0.1) tilt = -median(up); }
  // Running or walking? A slow jog is no faster than a brisk walk, but only runners fold their knees right up with their elbows tucked in. Read before smoothing, which flattens the knee bend.
  let folds; { const J = (f, k) => V(raw[f][k * 3], raw[f][k * 3 + 1], raw[f][k * 3 + 2]), turn = (f, a, b, c) => J(f, b).sub(J(f, a)).angleTo(J(f, c).sub(J(f, b))) * R2D, knees = (feet ? toes : []).flatMap((f) => [[23, 25, 27], [24, 26, 28]].filter((k) => near(f).w[k[1]][3] > 0.5 && near(f).w[k[2]][3] > 0.5).map((k) => turn(f, ...k))).sort((a, b) => a - b), elbows = all.flatMap((f) => [turn(f, 11, 13, 15), turn(f, 12, 14, 16)]);
    folds = knees.length > fps && knees[Math.floor(knees.length * 0.9)] > 77 && median(elbows) > 50; }
  const leg = median((feet ? toes : all).map((f) => [[23, 25, 27], [24, 26, 28]].reduce((s, [a, b, c]) => s + P(f, a).distanceTo(P(f, b)) + P(f, b).distanceTo(P(f, c)), 0) / 2)), size = feet && leg > 0.4 ? (height * 0.5) / leg : height / 1.7;
  // How far the camera travelled in metres. The tracker only knows the shape of the move, so compare it with the floor under the person's feet.
  let floor = null, unit = 0; if (eye && cam.travels && space) unit = space.metres / size; // somebody else in the same clip already settled this
  else if (eye && cam.travels) {
    floor = ground(cam.cloud, V(0, -Math.cos(tilt), -Math.sin(tilt))); const steps = feet ? toes : all, ks = [], held = [];
    if (floor && feet) for (const f of toes) { const R = eye[f].R, q = near(f), low = [27, 28, 29, 30, 31, 32].map((k) => [k, q.i[k][1]]).sort((a, b) => b[1] - a[1])[0][0], x = q.i[low], a = tr.aspect || aspect, d = unturn(R, [((x[0] - 0.5) * (a >= 1 ? 1 : a)) / F, ((x[1] - 0.5) * (a >= 1 ? 1 / a : 1)) / F, 1]), m = floor.n.x * d[0] + floor.n.y * d[1] + floor.n.z * d[2], z = -(floor.n.x * eye[f].C[0] + floor.n.y * eye[f].C[1] + floor.n.z * eye[f].C[2] + floor.d) / m; if (z > 0) { ks.push((raw[f][low * 3 + 2] + deep[f][0]) / z); if (ks.length % 8 === 1) { const hit = V(...d).multiplyScalar(z).add(V(...eye[f].C)); held.push(floor.pts.filter((p) => p.distanceTo(hit) < 0.35 * z).length); } } }
    if (ks.length > steps.length * 0.3) unit = median(ks);
    const [step, stride] = feet ? slide(raw, here, eye, toes, fps) : [0, 0];
    if (floor && feet && (!unit || (step && (unit / step > 3 || step / unit > 3)))) { floor = null; unit = 0; } // a railing or a wall top, not what the feet are on
    if (unit && step && median(held) < 3) unit *= Math.sqrt(clamp(step / unit, 0.6, 1.6)); // no tracked floor near the feet, only further off: let both measures count
    if (!unit && step) unit = folds ? stride : step; // no floor in sight: pick the size at which planted feet stay put
    if (!unit) { floor = null; unit = median(all.map((f) => deep[f][0])) / cam.depth; }
    }
  if (eye && cam.travels) path = smooth(spot.map((p, f) => p.map((v, i) => v + eye[f].C[i] * unit)), 0.06 * calm * fps);
  // Without a floor: things many times further away than the nearest ones lie along the horizon, which tells the tilt better than how someone holds themselves.
  const line = !floor && !space && eye && cam.travels ? skyline(cam.cloud) : null;
  if (space) { tilt = space.tilt; roll = space.roll; }
  else if (line != null && Math.abs(line - tilt) < 0.25) tilt = line * 0.75 + tilt * 0.25;
  else if (floor) { tilt = Math.atan2(-floor.n.z, -floor.n.y); roll = Math.asin(clamp(floor.n.x, -1, 1)); }
  else { // the slope of the footsteps, when the person covers enough depth
    const low = (feet ? toes : all).map((f) => [27, 28, 29, 30, 31, 32].map((k) => P(f, k).add(T(f))).sort((a, b) => b.y - a.y)[0]), zs = low.map((p) => p.z), spread = Math.max(...zs) - Math.min(...zs);
    if (feet && spread > 1.5) { const mz = zs.reduce((a, b) => a + b, 0) / zs.length, my = low.reduce((a, p) => a + p.y, 0) / zs.length; let xy = 0, xx = 0; low.forEach((p) => { xy += (p.z - mz) * (p.y - my); xx += (p.z - mz) ** 2; }); const w = clamp((spread - 1.5) / 1.5, 0, 1); tilt = tilt * (1 - w) - Math.atan(xy / xx) * w; }
  }
  tilt = clamp(tilt, -0.9, 0.9); roll = clamp(roll, -0.5, 0.5);
  let turnBy = null; const ct = Math.cos(tilt), st = Math.sin(tilt), R = right.clone().normalize(), A = ahead.clone().normalize();
  const world = axes(tilt, roll, R, A);
  const headings = () => { const o = []; let was = null; for (let f = 0; f < n; f++) { const p = (k) => world(P(f, k)), a = p(23).sub(p(24)).normalize().add(p(11).sub(p(12)).normalize()); let y = Math.atan2(-a.z, a.x) * R2D; if (was != null) y -= 360 * Math.round((y - was) / 360); o.push((was = y)); } return o; };
  // Someone walking forward faces roughly where they go. The path is measured better than the facing, so lean on it, unless they clearly walk sideways or backwards.
  if (face) {
    const ys = headings(), way = smooth(all.map((f) => { const p = world(T(f)); return [p.x * size, p.z * size]; }), 0.15 * fps); let off = [], ws = [];
    for (let f = 0; f < n; f++) { const a = way[Math.max(0, f - 2)], b = way[Math.min(n - 1, f + 2)], dt = (Math.min(n - 1, f + 2) - Math.max(0, f - 2)) / fps, vx = (b[0] - a[0]) / dt, vz = (b[1] - a[1]) / dt, sp = Math.hypot(vx, vz); let d = Math.atan2(vx, vz) * R2D - ys[f]; d -= 360 * Math.round(d / 360); off.push(d); ws.push(clamp((sp - 0.35) / 0.5, 0, 1)); }
    const g = (rows, s) => smooth(rows, s * fps), num = g(off.map((d, f) => [Math.abs(d) < 75 ? d * ws[f] : 0]), 0.35), den = g(off.map((d, f) => [Math.abs(d) < 75 ? ws[f] : 0]), 0.35), tot = g(off.map(() => [1]), 0.35);
    turnBy = all.map((f) => (num[f][0] / Math.max(0.3, tot[f][0])) * face * clamp(den[f][0], 0, 1));
  }
  const at = world(T(0)).multiplyScalar(size), hipUp = feet ? median(toes.map((f) => -Math.min(...[27, 28, 29, 30, 31, 32].map((k) => world(P(f, k)).y)))) * size : 0, eyeUp = feet ? hipUp - median(toes.map((f) => world(V(...spot[f])).y)) * size : 0, // hips above the feet in the same frame, so that a path drifting up or down does not matter
     out = { first, last, legs, tilt: tilt * R2D, size, at: [at.x, at.z], rows: [], camera: cam && cameraRows(cam, world, unit * size, clamp(eyeUp || 1.5, 0.15, 12)), floor: !!floor, space: { tilt, roll, metres: unit * size } }; let pv = {}, yaw = null; const start = world(T(0));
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
    if (limbs) { limb('armL', 'elbowL', 11, 13, 15, 1, false, true); limb('armR', 'elbowR', 12, 14, 16, -1, false, true); }
    if (legs && limbs) { limb('legL', 'kneeL', 23, 25, 27, 1, true); limb('legR', 'kneeR', 24, 26, 28, -1, true); }
    out.rows.push(row);
  }
  // The scene's floor is flat but the clip's may slope, and small errors add up over a long move. Someone walking keeps their hips at one height, so let the camera rise or sink to match.
  if (cam) {
    const hip = (f) => world(T(f)).y * size, base = feet ? hipUp - clamp(eyeUp || 1.5, 0.15, 12) : height * 0.53 - clamp(eyeUp || 1.5, 0.15, 12), g = (rows, s) => smooth(rows, s * fps);
    const w = out.rows.map((r, f) => { const a = out.rows[Math.max(0, f - 3)].position, b = out.rows[Math.min(n - 1, f + 3)].position, v = (Math.hypot(b[0] - a[0], b[2] - a[2]) * fps) / (Math.min(n - 1, f + 3) - Math.max(0, f - 3)); return clamp((v - 0.35) / 0.4, 0, 1) * (Math.abs(r.torso[0]) < 35 ? 1 : 0); });
    const run = out.rows[n - 1].position, most = Math.max(1.5, Math.hypot(run[0], run[2]) * 0.12);
    const num = g(w.map((x, f) => [x * clamp(base - hip(f), -most, most)]), 0.5), den = g(w.map((x) => [x]), 0.5), lift = num.map((x, f) => x[0] / Math.max(0.25, den[f][0])); out.lift = [Math.min(...lift), Math.max(...lift)];
    out.camera.forEach((r, i) => { r.position[1] = Math.max(0.1, r.position[1] + lift[clamp(i + (cam.early || 0) - first, 0, n - 1)]); });
  }
  // Hips and shoulders swing with every stride. Without the limbs to explain it that reads as wobble, so keep only the slower turns and leans.
  if (!limbs) { const s = smooth(out.rows.map((r) => [r.yaw, ...r.torso]), 0.3 * fps), h = smooth(out.rows.map((r) => [r.headTurn, r.headTilt]), 0.12 * fps); out.rows.forEach((r, f) => { r.yaw = s[f][0]; r.torso = s[f].slice(1); [r.headTurn, r.headTilt] = h[f]; }); }
  { const way = out.rows.reduce((s, r, f) => s + (f ? Math.hypot(r.position[0] - out.rows[f - 1].position[0], r.position[2] - out.rows[f - 1].position[2]) : 0), 0); out.jog = folds && (way / n) * fps > 0.7; } // slow motion makes a run look slow, so the speed only rules out running on the spot
  if (limbs) walkUnseen(out, seen, fps, height);
  // The tracker often reads a level head as looking up. Nobody looks up for a whole clip, so take that much off.
  const up = clamp(median(out.rows.map((r) => r.headTilt)), -30, 0); for (const r of out.rows) r.headTilt = clamp(r.headTilt - up, -60, 60);
  return out;
}

const all0 = (n, get) => Array.from({ length: n }, (_, f) => get(f)), unturn = (R, x) => [R[0] * x[0] + R[3] * x[1] + R[6] * x[2], R[1] * x[0] + R[4] * x[1] + R[7] * x[2], R[2] * x[0] + R[5] * x[1] + R[8] * x[2]];
// From the axes of the clip's opening frame (x right, y down, z in) to the floor of the scene.
export function axes(tilt, roll, R, A) {
  const up = V(Math.sin(roll), -Math.cos(roll) * Math.cos(tilt), -Math.cos(roll) * Math.sin(tilt)), f = V(0, 0, 1).addScaledVector(up, -up.z).normalize(), r = V().crossVectors(f, up);
  return (p) => R.clone().multiplyScalar(p.dot(r)).addScaledVector(A, p.dot(f)).setY(p.dot(up));
}
// The floor among the tracked points: the lowest plane roughly at right angles to `up` that many of them share.
export function ground(cloud, up) {
  // Distances are judged against each point's own, never the whole scene: buildings on the horizon must not blur the pavement.
  const far = cloud.map((p) => Math.hypot(...p)).sort((a, b) => a - b)[Math.floor(cloud.length * 0.1)] * 12, pts = cloud.map((p) => V(...p)).filter((p) => p.z > 0 && p.length() < far && p.dot(up) < 0.05 * p.length()); if (pts.length < 25) return null;
  const near = (n, d, tol) => pts.filter((p) => Math.abs(n.dot(p) + d) < tol * p.length()); let best = null, tol;
  for (tol of [0.006, 0.014]) {
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), pick = () => pts[Math.floor(rnd() * pts.length)]; best = null;
    for (let i = 0; i < 1200; i++) { const a = pick(), b = pick(), c = pick(), n = V().crossVectors(V().subVectors(b, a), V().subVectors(c, a)); if (n.lengthSq() < 1e-24) continue; n.normalize(); if (n.dot(up) < 0) n.negate(); if (n.dot(up) < 0.93) continue; const d = -n.dot(a); if (d <= 0) continue; const k = near(n, d, tol).length, under = pts.filter((p) => n.dot(p) + d < -0.03 * p.length()).length, s = k - 0.7 * under; if (!best || s > best.s) best = { n, d, k, s }; } // reflections in water lie under the floor, so points below it only count against it in part
    if (best && best.k > pts.length * 0.3) break;
  }
  if (!best || best.k < Math.max(18, pts.length * 0.08) || best.s <= 0) return null;
  for (let i = 0; i < 4; i++) { // least squares on the points it holds, along the current normal
    const q = near(best.n, best.d, tol), m = q.reduce((s, p) => s.add(p), V()).divideScalar(q.length), e1 = V(1).addScaledVector(best.n, -best.n.x).normalize(), e2 = V().crossVectors(best.n, e1); let aa = 0, ab = 0, bb = 0, ah = 0, bh = 0;
    for (const p of q) { const r = p.clone().sub(m), a = r.dot(e1), b = r.dot(e2), h = r.dot(best.n), w = 1 / (p.lengthSq() + 1e-6); aa += w * a * a; ab += w * a * b; bb += w * b * b; ah += w * a * h; bh += w * b * h; } const D = aa * bb - ab * ab; if (Math.abs(D) < 1e-12) break; const n = best.n.clone().addScaledVector(e1, -(ah * bb - bh * ab) / D).addScaledVector(e2, -(aa * bh - ab * ah) / D).normalize(); if (n.dot(up) < 0.9) break; best.n = n; best.d = -n.dot(m);
  }
  best.pts = near(best.n, best.d, tol); return best;
}
function skyline(cloud) {
  const z = cloud.map((p) => p[2]).filter((v) => v > 0).sort((a, b) => a - b), far = cloud.filter((p) => p[2] > z[Math.floor(z.length * 0.1)] * 40); return far.length > 40 && far.length > z.length * 0.15 ? -Math.atan(median(far.map((p) => p[1] / p[2]))) : null;
}
// The size of the camera move, from planted feet: the lower foot stays put on the ground for a good part of every step, so the camera's own movement
// is what shifts it. Only the shift across the line of sight counts, because depth is the tracker's weakest guess. A swinging foot always suggests a smaller size, and slips suggest a larger one; the middle of the range came closest on clips with a known move.
function slide(raw, here, eye, toes, fps) {
  const g = Math.max(2, Math.round(fps * 0.1)), foot = (f, a, b) => unturn(eye[f].R, [0, 1, 2].map((i) => (raw[f][a * 3 + i] + raw[f][b * 3 + i]) / 2 + here[f].getComponent(i))), low = (f, a, b) => (raw[f][a * 3 + 1] + raw[f][b * 3 + 1]) / 2, est = []; let across = 0, along = 0;
  for (const f of toes) { if (f < g) continue; const k = [[29, 31], [30, 32]].sort((p, q) => low(f, ...q) + low(f - g, ...q) - low(f, ...p) - low(f - g, ...p))[0], p = V(...foot(f, ...k)), v = p.clone().sub(V(...foot(f - g, ...k))), c = V(...eye[f].C).sub(V(...eye[f - g].C)), d = p.normalize(); along += c.dot(d) ** 2; for (const u of [v, c]) u.addScaledVector(d, -u.dot(d)); across += c.lengthSq(); est.push([-v.dot(c), c.lengthSq()]); }
  if (est.length < fps || across < along) return [0, 0]; const floor = (across / est.length) * 0.2, s = est.filter((e) => e[1] > floor).map((e) => e[0] / e[1]).sort((a, b) => a - b), q = (x) => s[Math.floor(x * (s.length - 1))]; if (s.length < fps || !(q(0.5) > 0)) return [0, 0];
  return [q(0.5), q(0.7)]; // the second is for runners, who have a foot on the ground for much less of the time
}
function cameraRows(cam, world, scale, up) {
  let was = null; return cam.frames.map(({ R, C }) => { const z = world(V(...unturn(R, [0, 0, -1]))), y = world(V(...unturn(R, [0, -1, 0]))), x = V().crossVectors(y, z), e = (was = angles(basis(x, y, z), 'YXZ', was)), p = world(V(...C)).multiplyScalar(scale); return { position: [p.x, p.y + up, p.z], rotation: [...e] }; });
}
// The camera on its own, with nobody to measure by. The floor gives the size if it can be seen: the camera is taken to be `up` metres above it.
export function solveCameraOnly(cam, { up = 1.5, away = 5, right = V(1), ahead = V(0, 0, -1) }) {
  const f = cam.travels ? ground(cam.cloud, V(0, -1, 0)) : null, tilt = f ? Math.atan2(-f.n.z, -f.n.y) : 0, roll = f ? Math.asin(clamp(f.n.x, -1, 1)) : 0; const metres = !cam.travels ? 0 : f && f.d > 0 ? up / f.d : away / cam.depth; return { floor: !!f, space: { tilt, roll, metres }, camera: cameraRows(cam, axes(tilt, roll, right, ahead), metres, up) };
}
// How much the camera really moves: degrees turned, and whether it travels.
export function moves(cam) { const c = cam.frames, turn = Math.max(...c.map(({ R }) => Math.acos(clamp((R[0] + R[4] + R[8] - 1) / 2, -1, 1)) * R2D)); return { turn, still: !cam.travels && turn < 0.6 }; }

// Writes the camera move onto a camera. It keeps where the camera stands; height, direction and lens come from the clip.
export function applyCamera(l, rows, { from, early = 0, lens, eye, smoothing = 0.35, detail = 'normal' }) {
  const fps = S.project.fps, ts = rows.map((_, i) => (from + early + i) / fps), t0 = ts[0], t1 = ts[ts.length - 1], k = { light: 2, normal: 1, full: 0.4 }[detail] * (smoothing > 0.1 ? 1 : 0.5), P = smooth(rows.map((r) => r.position), smoothing * fps), R = smooth(rows.map((r) => r.rotation), smoothing * fps); let count = 0;
  const put = (id, vs, tol) => { const p = l.props[id], out = p.keys.filter((x) => x.t < t0 - 1e-6 || x.t > t1 + 1e-6), ks = fit(ts, vs, 'vec3', tol); if (ks.length === 1 && !out.length) { p.v = ks[0].v; p.keys = []; return; } p.keys = [...out, ...ks].sort((a, b) => a.t - b.t); count += ks.length; };
  l.opts.aim = 'free'; l.parent = null; put('position', P.map((p) => [eye.x + p[0], p[1], eye.z + p[2]]), 0.03 * k); put('rotation', R, 0.4 * k); l.props.focal.v = Math.round(lens * 10) / 10; l.props.focal.keys = l.props.focal.keys.filter((x) => x.t < t0 - 1e-6 || x.t > t1 + 1e-6); l.props.shake.v = 0; l.props.shake.keys = []; return count;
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
export function applyMotion(l, m, { from, travel = true, detail = 'normal', keepFacing = false, origin = null, limbs = true }) {
  const fps = S.project.fps, ts = m.rows.map((_, i) => (from + m.first + i) / fps), t0 = ts[0], t1 = ts[ts.length - 1], [ang, dist] = DETAIL[detail], home = origin ? [origin[0] + m.at[0], val(l, 'position', t0)[1], origin[1] + m.at[1]] : [...val(l, 'position', t0)], face = [...val(l, 'rotation', t0)]; let count = 0;
  const put = (id, vs) => { const p = l.props[id], kind = DEFS.person[id].kind, ks = fit(ts, vs, kind, id === 'position' ? dist : ang); if (ks.length === 1 && !p.keys.some((k) => k.t < t0 - 1e-6 || k.t > t1 + 1e-6)) { p.v = ks[0].v; p.keys = []; return; } p.keys = [...p.keys.filter((k) => k.t < t0 - 1e-6 || k.t > t1 + 1e-6), ...ks].sort((a, b) => a.t - b.t); count += ks.length; };
  const turn = keepFacing ? face[1] - m.rows[0].yaw : 0, c = Math.cos(turn / R2D), s = Math.sin(turn / R2D), whole = Math.round((face[1] - m.rows[0].yaw - turn) / 360) * 360;
  for (const id of Object.keys(m.rows[0])) if (id !== 'yaw' && id !== 'position') put(id, m.rows.map((r) => r[id]));
  if (!limbs) for (const id in POSE) if (id !== 'torso') put(id, m.rows.map(() => (POSE[id].kind === 'vec3' ? [0, 0, 0] : 0)));
  put('rotation', m.rows.map((r) => [0, r.yaw + turn + whole, 0]));
  if (travel) put('position', m.rows.map(({ position: [x, , z] }) => [home[0] + x * c + z * s, home[1], home[2] - x * s + z * c]));
  l.opts.body = 'posable'; l.opts.gait = !limbs; l.opts.jog = !limbs && !!m.jog; l.opts.autoOrient = false; return count;
}

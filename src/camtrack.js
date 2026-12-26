// Camera tracking: follows fixed points in the background of the clip, then finds the camera move that explains how they shift.
// Camera axes here: x right, y down, z into the picture. A pose turns a point X into camera space as R·X + t. The first frame is the origin.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), med = (a) => { const s = Float64Array.from(a).sort(); return s.length ? s[s.length >> 1] : 0; };

// ---- following points from frame to frame ----
const half = ({ d, w, h }) => { const W = w >> 1, H = h >> 1, o = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * 2 * w + x * 2; o[y * W + x] = (d[i] + d[i + 1] + d[i + w] + d[i + w + 1]) / 4; } return { d: o, w: W, h: H }; };
const at = ({ d, w }, x, y) => { const i = x | 0, j = y | 0, a = x - i, b = y - j, k = j * w + i; return (d[k] * (1 - a) + d[k + 1] * a) * (1 - b) + (d[k + w] * (1 - a) + d[k + w + 1] * a) * b; };
const HW = 7, N = (2 * HW + 1) ** 2, IT = new Float32Array(N), GX = new Float32Array(N), GY = new Float32Array(N);
function flow(A, B, x, y, gx, gy) { // pyramidal Lucas-Kanade; returns the new place or null
  let dx = (gx - x) / 2 ** (A.length - 1), dy = (gy - y) / 2 ** (A.length - 1), err = 0;
  for (let l = A.length - 1; l >= 0; l--) {
    const a = A[l], b = B[l], px = (x + 0.5) / 2 ** l - 0.5, py = (y + 0.5) / 2 ** l - 0.5, ok = (u, v) => u > HW + 1 && v > HW + 1 && u < a.w - HW - 3 && v < a.h - HW - 3;
    if (!ok(px, py)) { if (l) { dx *= 2; dy *= 2; continue; } return null; }
    let xx = 0, xy = 0, yy = 0, n = 0; for (let j = -HW; j <= HW; j++) for (let i = -HW; i <= HW; i++, n++) { const u = px + i, v = py + j, g = (at(a, u + 1, v) - at(a, u - 1, v)) / 2, e = (at(a, u, v + 1) - at(a, u, v - 1)) / 2; IT[n] = at(a, u, v); GX[n] = g; GY[n] = e; xx += g * g; xy += g * e; yy += e * e; }
    const det = xx * yy - xy * xy; if (det < 1e-3 * N) return null;
    for (let it = 0; it < 12; it++) {
      if (!ok(px + dx, py + dy)) { if (l) break; return null; }
      let bx = 0, by = 0; err = 0; n = 0; for (let j = -HW; j <= HW; j++) for (let i = -HW; i <= HW; i++, n++) { const e = IT[n] - at(b, px + dx + i, py + dy + j); bx += e * GX[n]; by += e * GY[n]; err += Math.abs(e); }
      const ux = (yy * bx - xy * by) / det, uy = (xx * by - xy * bx) / det; dx += ux; dy += uy; if (ux * ux + uy * uy < 1e-4) break;
    }
    if (l) { dx *= 2; dy *= 2; }
  }
  return err / N < 14 ? [x + dx, y + dy, err / N] : null;
}
export class PointTracker {
  constructor(aspect) { this.w = aspect >= 1 ? 640 : Math.round(640 * aspect); this.h = aspect >= 1 ? Math.round(640 / aspect) : 640; this.w &= ~3; this.h &= ~3; this.live = []; this.tracks = []; this.n = 0; }
  // rgba: a w×h picture. boxes: people, as [x0, y0, x1, y1] from 0 to 1.
  add(rgba, boxes = []) {
    const { w, h } = this, d = new Float32Array(w * h); for (let i = 0; i < d.length; i++) d[i] = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
    const s = new Float32Array(w * h); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; s[i] = (4 * d[i] + 2 * (d[i - 1] + d[i + 1] + d[i - w] + d[i + w]) + d[i - w - 1] + d[i - w + 1] + d[i + w - 1] + d[i + w + 1]) / 16; }
    const P = [{ d: s, w, h }]; while (P.length < 4) P.push(half(P[P.length - 1]));
    const inside = (x, y) => boxes.some((b) => { const m = 0.12 * (b[2] - b[0]) + 0.01; return x / w > b[0] - m && x / w < b[2] + m && y / h > b[1] - m && y / h < b[3] + m; }), f = this.n++;
    if (this.was) {
      const sh = this.shift || [0, 0], moves = [], keep = [], old = this.live.filter((t) => t.v && t.p.length > 3).map((t) => ({ q: t.p[t.p.length - 1], v: t.v }));
      for (const t of this.live) {
        // Near things move quite differently from far ones, and railings or windows look alike all along. So a point is first looked for where its own
        // movement leads, and a new one where its neighbours went; the movement of the picture as a whole comes last.
        const p = t.p[t.p.length - 1], tries = t.v ? [t.v, sh] : [...old.map((o) => [Math.hypot(o.q[0] - p[0], (o.q[1] - p[1]) * 2), o.v]).sort((a, b) => a[0] - b[0]).slice(0, 3).filter((o) => o[0] < 120).map((o) => o[1]), sh]; let q = null;
        for (const g of tries) {
          const a = flow(this.was, P, p[0], p[1], p[0] + g[0], p[1] + g[1]); if (!a || inside(a[0], a[1]) || (q && a[2] >= q[2])) continue;
          const r = flow(P, this.was, a[0], a[1], a[0] - g[0], a[1] - g[1]); if (!r || Math.hypot(r[0] - p[0], r[1] - p[1]) > 0.7) continue; // must also lead back
          q = a; if (t.v) break;
        }
        if (!q) continue; t.v = [q[0] - p[0], q[1] - p[1]]; t.p.push([q[0], q[1]]); keep.push(t); moves.push(t.v);
      }
      this.live = keep; if (moves.length > 8) this.shift = [med(moves.map((m) => m[0])), med(moves.map((m) => m[1]))];
    }
    this.was = P; if (f % 3 === 0) this.seed(P[0], inside, f);
  }
  seed(I, inside, f) { // new corners wherever a patch of the picture has too few
    const { w, h } = this, C = 40, per = 2, nx = Math.floor(w / C), ny = Math.floor(h / C), have = new Uint8Array(nx * ny); for (const t of this.live) { const p = t.p[t.p.length - 1]; have[Math.min(ny - 1, (p[1] / C) | 0) * nx + Math.min(nx - 1, (p[0] / C) | 0)]++; }
    for (let cy = 0; cy < ny; cy++) for (let cx = 0; cx < nx; cx++) for (let k = have[cy * nx + cx]; k < per; k++) {
      let best = 60, bx = 0, by = 0;
      for (let y = Math.max(14, cy * C); y < Math.min(h - 14, cy * C + C); y += 2) for (let x = Math.max(14, cx * C); x < Math.min(w - 14, cx * C + C); x += 2) {
        let a = 0, b = 0, c = 0; for (let j = -4; j <= 4; j += 2) for (let i = -4; i <= 4; i += 2) { const q = (y + j) * w + x + i, g = (I.d[q + 1] - I.d[q - 1]) / 2, e = (I.d[q + w] - I.d[q - w]) / 2; a += g * g; b += g * e; c += e * e; }
        const s = (a + c) / 2 - Math.sqrt(((a - c) / 2) ** 2 + b * b); if (s > best && !inside(x, y) && !this.live.some((t) => { const p = t.p[t.p.length - 1]; return Math.abs(p[0] - x) + Math.abs(p[1] - y) < 14; })) { best = s; bx = x; by = y; }
      }
      if (!bx) break; const t = { f, p: [[bx, by]] }; this.live.push(t); this.tracks.push(t);
    }
  }
}

// ---- small matrix helpers ----
const mul = (A, B) => { const o = new Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c]; return o; };
const app = (R, x) => [R[0] * x[0] + R[1] * x[1] + R[2] * x[2], R[3] * x[0] + R[4] * x[1] + R[5] * x[2], R[6] * x[0] + R[7] * x[1] + R[8] * x[2]], back = (R, x) => [R[0] * x[0] + R[3] * x[1] + R[6] * x[2], R[1] * x[0] + R[4] * x[1] + R[7] * x[2], R[2] * x[0] + R[5] * x[1] + R[8] * x[2]];
const rot = (w) => { const a = Math.hypot(...w); if (a < 1e-12) return [1, 0, 0, 0, 1, 0, 0, 0, 1]; const [x, y, z] = w.map((v) => v / a), c = Math.cos(a), s = Math.sin(a), k = 1 - c; return [c + x * x * k, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, c + y * y * k, y * z * k - x * s, z * x * k - y * s, z * y * k + x * s, c + z * z * k]; };
function chol(A, b, n) { // solves A·x = b in place, A symmetric positive
  for (let i = 0; i < n; i++) { for (let j = 0; j <= i; j++) { let s = A[i * n + j]; for (let k = 0; k < j; k++) s -= A[i * n + k] * A[j * n + k]; if (i === j) { if (s <= 0) return false; A[i * n + i] = Math.sqrt(s); } else A[i * n + j] = s / A[j * n + j]; } }
  for (let i = 0; i < n; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= A[i * n + k] * b[k]; b[i] = s / A[i * n + i]; }
  for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let k = i + 1; k < n; k++) s -= A[k * n + i] * b[k]; b[i] = s / A[i * n + i]; } return true;
}
let CUT = 1.5; // pixels; beyond this a point counts less and less
const loosely = (cut, fn) => { const was = CUT; CUT = cut; try { return fn(); } finally { CUT = was; } };
// Moves cameras and points together until the points land where they were seen.
// cams: [{R, t}], pts: [{X, o: [[cam, u, v]]}], both changed in place. The first `fixed` cameras stay put.
function adjust(cams, pts, F, { fixed = 1, turnOnly = false, rounds = 12, still = 0, gaps = null, glide = 0 } = {}) {
  const D = turnOnly ? 3 : 6, n = (cams.length - fixed) * D; let lam = 1e-3;
  // glide: a camera tends to keep going the way it was. Far too weak to matter while near points are in view; it decides when there are none.
  const v2 = glide && !turnOnly && cams.length > 4 ? pace2(cams) : 0, bent = (c) => [0, 1, 2].map((i) => cams[c + 1].t[i] - 2 * cams[c].t[i] + cams[c - 1].t[i]), sq = (a) => a[0] ** 2 + a[1] ** 2 + a[2] ** 2;
  const cost = () => { let e = 0; for (const p of pts) for (const [c, u, v] of p.o) { const Y = app(cams[c].R, p.X), z = Y[2] + cams[c].t[2]; if (z < 0.02) { e += 20; continue; } const a = (F * (Y[0] + cams[c].t[0])) / z - u, b = (F * (Y[1] + cams[c].t[1])) / z - v; e += Math.log(1 + (a * a + b * b) / (CUT * CUT)); } if (still) for (let c = 1; c < cams.length; c++) { const a = centre(cams[c]), b = centre(cams[c - 1]); e += (still * ((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2)) / (gaps?.[c] || 1); } if (v2) for (let c = 1; c < cams.length - 1; c++) e += glide * Math.log(1 + sq(bent(c)) / v2); return e; };
  let now = cost();
  for (let it = 0; it < rounds; it++) {
    const S0 = new Float64Array(n * n), g0 = new Float64Array(n), Vs = [];
    for (const p of pts) {
      const V = [0, 0, 0, 0, 0, 0], gp = [0, 0, 0], W = [];
      for (const [c, u, v] of p.o) {
        const { R, t } = cams[c], Y = app(R, p.X), x = Y[0] + t[0], y = Y[1] + t[1], z = Y[2] + t[2]; if (z < 0.02) continue; const iz = 1 / z, a = F * x * iz - u, b = F * y * iz - v, w = 1 / (CUT * CUT + a * a + b * b);
        const ju = [F * iz, 0, -F * x * iz * iz], jv = [0, F * iz, -F * y * iz * iz], pu = back(R, ju), pv = back(R, jv);
        for (let i = 0, k = 0; i < 3; i++) { gp[i] -= w * (pu[i] * a + pv[i] * b); for (let j = i; j < 3; j++, k++) V[k] += w * (pu[i] * pu[j] + pv[i] * pv[j]); }
        const q = (c - fixed) * D; if (q < 0) continue; const cu = [Y[1] * ju[2] - Y[2] * ju[1], Y[2] * ju[0] - Y[0] * ju[2], Y[0] * ju[1] - Y[1] * ju[0], ...ju], cv = [Y[1] * jv[2] - Y[2] * jv[1], Y[2] * jv[0] - Y[0] * jv[2], Y[0] * jv[1] - Y[1] * jv[0], ...jv], w3 = new Float64Array(D * 3);
        for (let i = 0; i < D; i++) { g0[q + i] -= w * (cu[i] * a + cv[i] * b); for (let j = 0; j < D; j++) S0[(q + i) * n + q + j] += w * (cu[i] * cu[j] + cv[i] * cv[j]); for (let j = 0; j < 3; j++) w3[i * 3 + j] = w * (cu[i] * pu[j] + cv[i] * pv[j]); } W.push([q, w3]);
      }
      Vs.push([V, gp, W]);
    }
    if (still && !turnOnly) for (let c = 1; c < cams.length; c++) { const k = still / (gaps?.[c] || 1), d = sub3(cams[c].t, cams[c - 1].t), a = (c - fixed) * D + 3, b = a - D; for (let i = 0; i < 3; i++) { if (a >= 3) { S0[(a + i) * n + a + i] += k; g0[a + i] -= k * d[i]; } if (b >= 3) { S0[(b + i) * n + b + i] += k; g0[b + i] += k * d[i]; S0[(a + i) * n + b + i] -= k; S0[(b + i) * n + a + i] -= k; } } }
    if (v2) for (let c = 1; c < cams.length - 1; c++) { const d = bent(c), k = glide / (v2 + sq(d)), J = [[c - 1, 1], [c, -2], [c + 1, 1]].filter((x) => x[0] >= fixed); for (const [a, x] of J) for (let i = 0; i < 3; i++) { const r = (a - fixed) * D + 3 + i; g0[r] -= k * x * d[i]; for (const [b, y] of J) S0[r * n + (b - fixed) * D + 3 + i] += k * x * y; } }
    let ok = false;
    for (let tries = 0; tries < 6 && !ok; tries++) {
      const S = S0.slice(), g = g0.slice(), L = 1 + lam, inv = []; for (let i = 0; i < n; i++) S[i * n + i] = S[i * n + i] * L + 1e-9;
      for (const [V, gp, W] of Vs) {
        const a = V[0] * L + 1e-9, b = V[1], c = V[2], d = V[3] * L + 1e-9, e = V[4], f = V[5] * L + 1e-9, A = d * f - e * e, B = c * e - b * f, C = b * e - c * d, det = a * A + b * B + c * C; if (!(det > 1e-24)) { inv.push(null); continue; }
        const I = [A, B, C, B, a * f - c * c, b * c - a * e, C, b * c - a * e, a * d - b * b].map((x) => x / det); inv.push(I);
        const WI = W.map(([q, w]) => { const o = new Float64Array(D * 3); for (let i = 0; i < D; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = w[i * 3] * I[j] + w[i * 3 + 1] * I[3 + j] + w[i * 3 + 2] * I[6 + j]; return [q, o]; });
        for (const [q, o] of WI) { for (let i = 0; i < D; i++) g[q + i] -= o[i * 3] * gp[0] + o[i * 3 + 1] * gp[1] + o[i * 3 + 2] * gp[2]; for (const [r, w] of W) if (r <= q) for (let i = 0; i < D; i++) for (let j = 0; j < D; j++) S[(q + i) * n + r + j] -= o[i * 3] * w[j * 3] + o[i * 3 + 1] * w[j * 3 + 1] + o[i * 3 + 2] * w[j * 3 + 2]; }
      }
      if (n && !chol(S, g, n)) { lam *= 10; continue; }
      const oc = cams.map((c) => ({ R: c.R, t: c.t })), op = pts.map((p) => p.X);
      for (let c = fixed; c < cams.length; c++) { const q = (c - fixed) * D; cams[c].R = mul(rot([g[q], g[q + 1], g[q + 2]]), cams[c].R); if (!turnOnly) cams[c].t = [cams[c].t[0] + g[q + 3], cams[c].t[1] + g[q + 4], cams[c].t[2] + g[q + 5]]; }
      pts.forEach((p, i) => { const I = inv[i]; if (!I) return; const [, gp, W] = Vs[i], r = [...gp]; for (const [q, w] of W) for (let a = 0; a < D; a++) for (let j = 0; j < 3; j++) r[j] -= w[a * 3 + j] * g[q + a]; const s = app(I, r); p.X = [p.X[0] + s[0], p.X[1] + s[1], p.X[2] + s[2]]; });
      const next = cost(); if (next < now) { ok = true; lam = Math.max(1e-7, lam / 5); if (now - next < 1e-5 * now) it = rounds; now = next; } else { cams.forEach((c, i) => Object.assign(c, oc[i])); pts.forEach((p, i) => { p.X = op[i]; }); lam = Math.max(lam, 1e-6) * 8; }
    }
    if (!ok) break;
  }
  return now;
}
const pace2 = (cams) => Math.max(1e-12, med(cams.slice(1).map((c, i) => (c.t[0] - cams[i].t[0]) ** 2 + (c.t[1] - cams[i].t[1]) ** 2 + (c.t[2] - cams[i].t[2]) ** 2)));
const GLIDE = 0.3, sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], centre = (c) => back(c.R, c.t).map((v) => -v);
const miss = (c, X, u, v, F) => { const Y = app(c.R, X), z = Y[2] + c.t[2]; return z < 0.02 ? 99 : Math.hypot((F * (Y[0] + c.t[0])) / z - u, (F * (Y[1] + c.t[1])) / z - v); };

// Works out the camera for every frame from the tracks. lens: millimetres on full frame.
export function solveCamera(T, opt) { const j = prepare(T, opt); let best = null; for (let i = 0; i < j.starts; i++) { const b = j.start(i); if (!best || b.c < best.c) best = b; } return j.finish(best); }
// The same in steps. Nearly all the time goes into the starts, and they do not depend on each other, so several processor cores can share them (see campool.js).
export function prepare(T, { lens = 28, fps = 24, light = false } = {}) {
  const F = (lens / 36) * Math.max(T.w, T.h), cx = T.w / 2 - 0.5, cy = T.h / 2 - 0.5, n = T.n, step = Math.max(1, Math.round(fps / (light ? 4 : 6)), light ? Math.ceil(n / 60) : 1), K = []; for (let f = 0; f < n; f += step) K.push(f); if (K[K.length - 1] !== n - 1) K.push(n - 1);
  const seen = (t, f) => { const p = t.p[f - t.f]; return p && f >= t.f ? [p[0] - cx, p[1] - cy] : null; };
  let all = T.tracks.map((t) => ({ t, o: K.map((f, k) => { const p = seen(t, f); return p && [k, ...p]; }).filter(Boolean) })).filter((p) => p.o.length >= 3);
  const most = light ? 450 : 1100; if (all.length > most) { const g = all.length / most; all = all.filter((_, i) => Math.floor(i / g) !== Math.floor((i - 1) / g)); } // an even share, in the order they appeared
  const unit = (R, t, o, z) => back(R, sub3([(o[1] / F) * z, (o[2] / F) * z, z], t)), I = () => ({ R: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0] });
  const rate = (cams, pts) => med(pts.flatMap((p) => p.o.map(([k, u, v]) => miss(cams[k], p.X, u, v, F))));
  const grow = (turnOnly, first, cams, live) => { // adds one key frame at a time
    for (let k = first; k < K.length; k++) {
      const a = cams[k - 1], b = cams[k - 2], c = { R: a.R, t: b && !turnOnly ? a.t.map((v, i) => 2 * v - b.t[i]) : a.t }, here = live.filter((p) => p.o.some((o) => o[0] === k)).map((p) => ({ X: p.X, o: [[0, ...p.o.find((o) => o[0] === k).slice(1)]] }));
      if (here.length >= 6) pose([c], here, F, turnOnly, !turnOnly && k > 4 ? { t: c.t, k: GLIDE / pace2(cams.slice(-9)) } : null); cams.push(c);
      const depth = med(here.map((p) => app(c.R, p.X)[2] + c.t[2])) || 1;
      for (const p of all) if (!p.X && p.o[0][0] <= k && p.o[p.o.length - 1][0] >= k && p.o.filter((o) => o[0] <= k).length >= (turnOnly ? 1 : 3)) {
        const o = p.o.filter((q) => q[0] <= k), m = o[0]; p.X = unit(cams[m[0]].R, cams[m[0]].t, m, turnOnly ? 1 : depth); if (!turnOnly) { const one = { X: p.X, o }; adjust(cams, [one], F, { fixed: cams.length, rounds: 10 }); if (med(o.map((q) => miss(cams[q[0]], one.X, q[1], q[2], F))) > 3) { p.X = null; continue; } p.X = one.X; } live.push(p);
      }
      if (k % (turnOnly ? 8 : 4) === 0 || k === K.length - 1) refine(turnOnly, cams, live, k === K.length - 1 ? 25 : 6);
    }
  };
  const refine = (turnOnly, cams, live, rounds) => {
    const view = live.map((p) => ({ p, X: p.X, o: p.o.filter((o) => o[0] < cams.length && !p.bad?.has(o[0])) })).filter((p) => p.o.length >= 2);
    adjust(cams, view, F, { turnOnly, rounds, still: turnOnly ? 0 : STILL, glide: GLIDE }); for (const v of view) { v.p.X = v.X; v.p.bad = new Set(v.p.o.filter((o) => o[0] < cams.length && miss(cams[o[0]], v.X, o[1], o[2], F) > 5).map((o) => o[0])); }
  };
  // 1. Can turning alone explain it? A tripod pan gives no depth, so this is tried first.
  const tc = [I()], tp = []; for (const p of all) p.X = null; for (const p of all) if (p.o[0][0] === 0) { p.X = unit(tc[0].R, tc[0].t, p.o[0], 1); tp.push(p); }
  grow(true, 1, tc, tp); const turnErr = rate(tc, tp);
  // 2. Turning and travelling. Starts from a stretch with enough change of viewpoint.
  let m = Math.min(K.length, 4); const need = turnErr > 0.35;
  if (need) {
    const spread = (k) => { const c = [I(), I()], s = all.filter((p) => p.o[0][0] === 0 && p.o.some((o) => o[0] === k)).map((p) => ({ X: unit(I().R, [0, 0, 0], p.o[0], 1), o: [[0, ...p.o.find((o) => o[0] === k).slice(1)]] })); if (s.length < 12) return -1; pose([c[1]], s, F, true); return med(s.map((p) => miss(c[1], p.X, p.o[0][1], p.o[0][2], F))); };
    while (m < K.length) { const s = spread(m - 1); if (s < 0) { m = Math.max(4, m - 1); break; } if (s > 3) break; m++; }
  }
  // Several starting guesses, each solved loosely at first and then tighter, so that a poor start does not throw good points away.
  const flat = () => 1, floor = (v) => clamp(1 / (1 + (2.2 * v) / T.h), 0.4, 1.6); // nearer towards the bottom of the picture
  const tries = [flat, floor].flatMap((near) => [[0, 0, 0], [0, 0, -0.15], [0, 0, 0.15], [0.15, 0, 0], [-0.15, 0, 0], [0, 0.15, 0], [0, -0.15, 0]].map((guess) => [near, guess]));
  const start = (i) => {
    const [near, guess] = tries[i];
    const cams = [], live = []; for (const p of all) { p.X = null; p.bad = null; } for (let k = 0; k < m; k++) cams.push({ R: tc[k].R, t: guess.map((v) => (v * k) / (m - 1)) });
    for (const p of all) { const o = p.o.filter((q) => q[0] < m); if (o.length < 3) continue; p.X = unit(cams[o[0][0]].R, [0, 0, 0], o[0], near(o[0][2])); live.push(p); }
    const view = live.map((p) => ({ p, X: p.X, o: p.o.filter((o) => o[0] < m) })); for (const cut of [20, 6]) loosely(cut, () => adjust(cams, view, F, { rounds: 25, still: STILL / 10 })); const c = adjust(cams, view, F, { rounds: 25, still: STILL }); for (const v of view) v.p.X = v.X;
    const no = new Map(all.map((p, k) => [p, k])); return { c, cams: cams.map((x) => ({ ...x })), live: live.map((p) => [no.get(p), p.X]) };
  };
  const finish = (best) => {
  if (best) {
    const cams = best.cams, live = []; for (const p of all) { p.X = null; p.bad = null; } for (const [k, X] of best.live) { const p = all[k]; p.X = X; live.push(p); }
    refine(false, cams, live, 10); grow(false, m, cams, live); if (mend(cams, live, K)) refine(false, cams, live, 15); best = { cams, live, err: rate(cams, live) };
  }
  // Keep the simpler answer unless travelling explains clearly more.
  const travels = !!best && best.err < turnErr * 0.7 && turnErr - best.err > 0.25, cams = travels ? best.cams : tc, pts = travels ? best.live : tp;
  // 3. The frames in between.
  const out = []; for (let k = 0, f = 0; f < n; f++) { while (k < K.length - 2 && K[k + 1] <= f) k++; const s = (f - K[k]) / (K[k + 1] - K[k] || 1), c = { R: cams[s < 0.5 ? k : k + 1].R, t: cams[k].t.map((v, i) => v + (cams[k + 1].t[i] - v) * s) }; if (s > 0 && s < 1) { const here = pts.map((p) => { const q = seen(p.t, f); return q && !p.bad?.has(k) && !p.bad?.has(k + 1) && { X: p.X, o: [[0, ...q]] }; }).filter(Boolean); if (here.length >= 8) pose([c], here, F, !travels); } out.push(c); }
  const z = travels ? med(pts.filter((p) => p.o[0][0] === 0).map((p) => p.X[2])) : 1;
  return { frames: out.map((c) => ({ R: c.R, C: centre(c) })), travels, turnErr, err: travels ? best.err : turnErr, points: pts.length, depth: z, cloud: travels ? pts.filter((p) => p.o.length >= 4).map((p) => p.X) : [], enough: med(K.map((_, k) => all.filter((p) => p.o.some((o) => o[0] === k)).length)) >= 15 };
  };
  return { starts: need ? tries.length : 0, start, finish };
}
// When everything nearby is hidden for a moment (a lamp post sweeping past), only far-off points link what comes before with what comes after. Those say how the
// camera turned but not how far it went, so the size of the move may jump there. Find such weak spots and let the camera carry on at the speed it had.
function mend(cams, live, K) {
  const n = K.length, C = cams.map(centre), len = (a) => Math.hypot(...a), wide = (X, i, j) => { const u = sub3(X, C[i]), v = sub3(X, C[j]); return Math.acos(clamp((u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (len(u) * len(v)), -1, 1)); };
  const link = K.map(() => 0); for (const p of live) { const o = p.o.map((q) => q[0]).filter((k) => !p.bad?.has(k)); for (let i = 1; i < o.length - 1; i++) if (Math.min(wide(p.X, o[0], o[i]), wide(p.X, o[i], o[o.length - 1])) > 0.017) link[o[i]]++; }
  const step = (k) => sub3(C[k + 1], C[k]).map((v) => v / (K[k + 1] - K[k])), pace = (a, b) => med(Array.from({ length: b - a }, (_, i) => len(step(a + i)))), usual = pace(0, n - 1); let done = false;
  for (let a = 4; a < n - 5; a++) {
    if (link[a] > 4) continue; let b = a; while (b < n - 5 && link[b + 1] <= 4) b++; if (link.slice(a, b + 1).every((x) => x > 2) || b - a > 8) { a = b; continue; }
    const from = Math.max(0, a - 2), to = Math.min(n - 1, b + 2), v1 = pace(Math.max(0, from - 8), from), v2 = pace(to, Math.min(n - 1, to + 8)), s = v1 / v2; a = b; if (!(Math.min(v1, v2) > usual * 0.1) || Math.abs(Math.log(s)) < 0.25 || s > 12 || s < 1 / 12) continue;
    const mean = (x, y) => [0, 1, 2].map((i) => (C[y][i] - C[x][i]) / (K[y] - K[x])), d1 = mean(Math.max(0, from - 8), from), d2 = mean(to, Math.min(n - 1, to + 8)).map((v) => v * s), was = C[to], now = [...C]; // straight on through the gap, then the rest at the matching size
    for (let k = from + 1; k <= to; k++) { const w = (k - from - 0.5) / (to - from); now[k] = now[k - 1].map((v, i) => v + (d1[i] * (1 - w) + d2[i] * w) * (K[k] - K[k - 1])); }
    const fit = (X) => sub3(X, was).map((v, i) => now[to][i] + v * s); for (let k = to + 1; k < n; k++) now[k] = fit(C[k]);
    for (const p of live) { const m = p.o.filter((o) => o[0] >= from).length; if (m > p.o.length / 2) p.X = fit(p.X); p.bad = null; }
    for (let k = from + 1; k < n; k++) { C[k] = now[k]; cams[k].t = app(cams[k].R, now[k]).map((v) => -v); } done = true;
  }
  return done;
}
const STILL = 0.02;
function pose(c, here, F, turnOnly, near = null) { // one camera against known points
  const D = turnOnly ? 3 : 6; let lam = 1e-4; const cost = () => here.reduce((s, p) => { const e = miss(c[0], p.X, p.o[0][1], p.o[0][2], F); return s + Math.log(1 + (e * e) / (CUT * CUT)); }, near ? near.k * sub3(c[0].t, near.t).reduce((s, v) => s + v * v, 0) : 0); let now = cost();
  for (let it = 0; it < 25; it++) {
    const A = new Float64Array(D * D), g = new Float64Array(D); for (const p of here) { const Y = app(c[0].R, p.X), t = c[0].t, x = Y[0] + t[0], y = Y[1] + t[1], z = Y[2] + t[2]; if (z < 0.02) continue; const iz = 1 / z, a = F * x * iz - p.o[0][1], b = F * y * iz - p.o[0][2], w = 1 / (CUT * CUT + a * a + b * b), ju = [F * iz, 0, -F * x * iz * iz], jv = [0, F * iz, -F * y * iz * iz], cu = [Y[1] * ju[2] - Y[2] * ju[1], Y[2] * ju[0] - Y[0] * ju[2], Y[0] * ju[1] - Y[1] * ju[0], ...ju], cv = [Y[1] * jv[2] - Y[2] * jv[1], Y[2] * jv[0] - Y[0] * jv[2], Y[0] * jv[1] - Y[1] * jv[0], ...jv]; for (let i = 0; i < D; i++) { g[i] -= w * (cu[i] * a + cv[i] * b); for (let j = 0; j < D; j++) A[i * D + j] += w * (cu[i] * cu[j] + cv[i] * cv[j]); } }
    if (near) for (let i = 3; i < 6; i++) { A[i * D + i] += near.k; g[i] -= near.k * (c[0].t[i - 3] - near.t[i - 3]); }
    for (let i = 0; i < D; i++) A[i * D + i] = A[i * D + i] * (1 + lam) + 1e-9; if (!chol(A, g, D)) return; const R = c[0].R, t = c[0].t; c[0].R = mul(rot([g[0], g[1], g[2]]), R); if (!turnOnly) c[0].t = [t[0] + g[3], t[1] + g[4], t[2] + g[5]];
    const next = cost(); if (next < now) { const d = now - next; now = next; lam = Math.max(1e-7, lam / 5); if (d < 1e-6 * now) break; } else { c[0].R = R; c[0].t = t; lam *= 10; if (lam > 1e3) break; }
  }
}
// Finds the lens as well: the wrong one leaves the points not quite fitting whenever the camera turns.
// Where every lens fits (a straight move without turning), stays at `usual`.
// solve: how one solve is done, by default right here.
export async function solveAnyLens(T, { fps = 24, usual = 28, tick = async () => {}, solve = async (o) => { await tick(); return solveCamera(T, o); } } = {}) {
  const tried = new Map(), test = async (L) => { if (!tried.has(L)) { tried.set(L, null); tried.set(L, (await solve({ lens: L, fps, light: true })).err); } };
  await Promise.all([18, 28, 42, 65, 100].map(test));
  const list = () => [...tried].sort((a, b) => a[0] - b[0]), low = () => list().reduce((a, b) => (b[1] < a[1] ? b : a));
  for (let i = 0; i < 2; i++) { const l = list(), k = l.findIndex((x) => x[0] === low()[0]), at = l[k][0]; await Promise.all([l[k - 1], l[k + 1]].filter(Boolean).map((o) => test(Math.round(Math.sqrt(at * o[0]) * 10) / 10))); }
  const [best, e] = low(), pick = tried.get(usual) <= e * 1.2 + 0.02 ? usual : best; await tick(); return { ...(await solve({ lens: pick, fps })), lens: pick, sure: pick !== usual || Math.min(tried.get(18), tried.get(65)) > e * 1.5 + 0.03, tried: list() };
}
// Every tracked point placed in space with the finished camera, also those the camera itself was not worked out from.
// Each comes with the frames it was seen in and `off`: how far its distance may be wrong, as a share of it. Points that hardly shift however far the camera goes come as `beyond`: at least that far off, in the direction `ray`.
export function placePoints(T, { frames, lens }) {
  const F = (lens / 36) * Math.max(T.w, T.h), cx = T.w / 2 - 0.5, cy = T.h / 2 - 0.5, out = [];
  for (const { f, p } of T.tracks) {
    const n = Math.min(p.length, frames.length - f); if (n < 5) continue; const m = Math.min(12, n), o = [], cams = []; let A = [0, 0, 0, 0, 0, 0], b = [0, 0, 0]; const rays = [];
    for (let i = 0; i < m; i++) { const j = Math.round((i * (n - 1)) / (m - 1)), { R, C } = frames[f + j], u = p[j][0] - cx, v = p[j][1] - cy, l = Math.hypot(u, v, F), d = back(R, [u / l, v / l, F / l]); cams.push({ R, t: app(R, C).map((x) => -x) }); o.push([i, u, v]); rays.push([d, C]); const M = [1 - d[0] * d[0], -d[0] * d[1], -d[0] * d[2], 1 - d[1] * d[1], -d[1] * d[2], 1 - d[2] * d[2]]; M.forEach((x, k) => { A[k] += x; }); b[0] += M[0] * C[0] + M[1] * C[1] + M[2] * C[2]; b[1] += M[1] * C[0] + M[3] * C[1] + M[4] * C[2]; b[2] += M[2] * C[0] + M[4] * C[1] + M[5] * C[2]; }
    const S = [A[0], A[1], A[2], A[1], A[3], A[4], A[2], A[4], A[5]]; if (!chol(S, b, 3)) continue; const one = { X: b, o }; if (rays.some(([d, C]) => { const v = sub3(b, C); return v[0] * d[0] + v[1] * d[1] + v[2] * d[2] <= 0; })) continue; adjust(cams, [one], F, { fixed: cams.length, rounds: 8 });
    if (med(o.map((q) => miss(cams[q[0]], one.X, q[1], q[2], F))) > 1.2) continue; let wide = 0; for (const [, C] of rays) { const u = sub3(one.X, rays[0][1]), v = sub3(one.X, C); wide = Math.max(wide, Math.acos(clamp((u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (Math.hypot(...u) * Math.hypot(...v)), -1, 1))); }
    const shift = Math.max(...rays.map(([, C]) => Math.hypot(...sub3(C, rays[0][1])))), last = { a: f, b: f + n - 1, ray: rays[m >> 1][0] };
    out.push(wide < 0.012 ? { ...last, beyond: shift / (wide + 0.7 / F) } : { ...last, X: one.X, off: 0.7 / F / wide });
  }
  return out;
}

// Walking and running, from measured people.
// WALK is averaged from 24 adults at eight treadmill speeds (Fukuchi, Fukuchi & Duarte 2018, PeerJ 6:e4640),
// RUN from 28 runners at 2.5, 3.5 and 4.5 m/s (Fukuchi, Fukuchi & Duarte 2017, PeerJ 5:e3298).
// Curves are Fourier series over one step cycle that starts when the foot lands: [mean, cos 1..n, sin 1..n].
// WALK rows are the constant, linear and square terms in speed. Speeds are divided by sqrt(gravity × leg length).
const WALK = {
  thigh: [[-0.9,9.6,1.2,-0.7,0.8,0.1,-0.0,-3.7,-5.5,0.3,0.1,-0.3,0.1],[20.6,28.4,-17.7,0.8,-3.3,-2.3,0.3,2.4,10.5,5.7,-0.3,2.2,0.2],[-20.1,-10.3,14.6,-1.8,2.0,2.6,-0.4,-1.9,-3.6,-6.1,-0.6,-2.8,-0.9]],
  knee: [[7.3,2.4,-6.8,-1.0,3.0,0.2,0.1,-15.8,-5.1,5.1,0.7,-0.6,0.5],[48.5,-10.8,-37.1,-3.2,-14.9,-5.1,-0.1,-26.4,26.2,1.6,0.3,6.6,0.3],[-37.0,10.2,34.1,2.3,11.7,5.8,0.3,27.0,-8.8,-5.5,-2.4,-7.2,-1.9]],
  foot: [[-1.7,1.5,7.4,0.5,-4.8,1.0,0.7,5.8,-0.1,-7.4,-0.3,2.0,-2.0],[-37.9,38.3,36.5,-14.3,26.8,2.7,-4.8,65.2,-35.5,6.8,7.5,-17.6,7.7],[25.2,-2.9,-43.7,16.5,-20.3,-6.1,7.7,-56.9,18.0,3.1,-13.0,19.1,-6.1]],
  hips: [[-0.0,-0.0007,-0.0013,-0.0004,-0.0003,0.0007,-0.001,0.0004,-0.004],[0.0,0.0034,-0.0241,0.0014,-0.0032,0.004,-0.0184,-0.0021,0.0057],[-0.0,-0.0022,0.0007,-0.0026,0.006,-0.0064,-0.0255,0.0015,0.0049]],
  duty: [0.299,-0.404,0.707], stride: [2.471,0.573],
};
const RUN = [
  { v: 0.832, thigh: [21.3,18.7,-5.3,-2.2,0.2,-0.2,0.1,-10.5,1.4,0.9,-0.1,-0.1,0.0], knee: [44.0,-10.5,-17.6,-3.6,-0.9,-0.6,0.0,-25.0,16.8,1.2,0.9,0.1,-0.0], ankle: [0.4,11.1,-9.4,-1.1,0.8,-0.4,0.2,6.8,2.5,-3.3,-0.6,-0.4,-0.4], duty: 0.356 },
  { v: 1.165, thigh: [23.4,23.0,-5.9,-2.7,-0.0,-0.4,0.0,-16.3,2.1,1.7,-0.8,0.0,-0.0], knee: [49.3,-15.2,-16.2,-5.0,-1.0,-0.9,-0.1,-32.1,20.5,1.3,0.4,0.6,-0.2], ankle: [-2.6,13.4,-8.4,-2.9,1.8,-0.3,0.0,5.4,4.6,-4.1,-2.1,0.4,-0.8], duty: 0.317 },
  { v: 1.498, thigh: [25.0,26.6,-6.2,-3.1,-0.5,-0.5,-0.0,-21.1,2.2,2.2,-1.5,0.2,-0.0], knee: [54.0,-19.0,-14.4,-6.2,-1.2,-0.6,-0.2,-36.9,21.9,1.4,-0.4,1.0,-0.2], ankle: [-4.4,14.8,-7.9,-4.0,1.5,0.6,-0.4,4.1,5.3,-4.2,-3.4,0.7,-0.5], duty: 0.302 },
];

const TAU = Math.PI * 2, RAD = Math.PI / 180, N = 48;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, k) => a + (b - a) * k, soft = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const wave = (c, p) => { const n = (c.length - 1) / 2; let y = c[0]; for (let k = 1; k <= n; k++) y += c[k] * Math.cos(TAU * k * p) + c[n + k] * Math.sin(TAU * k * p); return y; };
const quad = (M, v) => M[0].map((_, i) => M[0][i] + M[1][i] * v + M[2][i] * v * v);

export const WALKS = { natural: 'Natural', confident: 'Confident', tired: 'Tired', sneak: 'Sneaking', march: 'Marching', limp: 'Limping' };
// stride: length, drop: hips lower (of height), lean and head: degrees, arm: swing, elbow: extra bend, lift: foot higher (of height), sway: hips
const STYLE = {
  natural: {},
  confident: { stride: 1.1, lean: -3, head: -4, arm: 1.45, sway: 1.5 },
  tired: { stride: 0.78, drop: 0.018, lean: 13, head: 16, arm: 0.45, sway: 1.3, clear: 0.45 },
  sneak: { stride: 0.82, drop: 0.075, lean: 24, head: -14, arm: 0.35, elbow: 62, lift: 0.05, sway: 0.6, flat: 0.75 },
  march: { stride: 0.95, lean: -3, head: -2, arm: 1.9, elbow: -8, lift: 0.2, sway: 0.3, flat: 0.6 },
  limp: { stride: 0.8, drop: 0.008, lean: 6, head: 6, arm: 0.6, sway: 1.6, limp: 0.12 },
};
const DEF = { stride: 1, drop: 0, lean: 0, head: 0, arm: 1, elbow: 0, lift: 0, sway: 1, flat: 0, limp: 0, clear: 1 };

// Body sizes as parts of height, shared with the figure in stage.js. The ankle sits above the sole; heel and toe are measured from it.
export const BODY = { thigh: 0.245, shin: 0.21, ankle: 0.045, heel: 0.041, toe: 0.116, hip: 0.057 };
const LEG = BODY.thigh + BODY.shin + BODY.ankle, REACH = (BODY.thigh + BODY.shin) * 0.994;
export const froude = (H) => Math.sqrt(9.81 * LEG * H);

// Where the ankle is while the foot rolls from heel to toe without slipping. f: toe up, radians.
function roll(f) {
  const { ankle: a, heel: b, toe: c } = BODY, s = Math.sin(f), k = Math.cos(f);
  return f > 0 ? [-b + b * k - a * s, b * s + a * k] : [c - c * k - a * s, -c * s + a * k];
}
const runAt = (v) => { // between the measured speeds, and a little beyond them
  const x = clamp(v, 0.6, 2), i = x < RUN[1].v ? 0 : 1, a = RUN[i], b = RUN[i + 1], k = (x - a.v) / (b.v - a.v), m = (n) => a[n].map((q, j) => mix(q, b[n][j], k));
  return { thigh: m('thigh'), knee: m('knee'), ankle: m('ankle'), duty: clamp(mix(a.duty, b.duty, k), 0.22, 0.5) };
};
const tables = new Map();
// One full cycle at a speed: how long the foot stays down, how it rolls, how it swings through, and how high the hips are.
function table(v, run) {
  const q = Math.round(clamp(v, 0.04, 3.4) * 50), key = run ? -q : q; let T = tables.get(key); if (T) return T; v = q / 50;
  let thigh, knee, foot, duty, stride, hips;
  if (run) {
    const r = runAt(v), tilt = 14; duty = r.duty; stride = v < 1.5 ? 2.505 * v ** 0.827 : 2.505 * 1.5 ** 0.827 + 0.95 * (v - 1.5); duty = Math.min(duty, 1.05 / stride);
    thigh = (p) => wave(r.thigh, p) - tilt; knee = (p) => wave(r.knee, p) - 4; let zero = 0; const raw = (p) => thigh(p) - knee(p) + wave(r.ankle, p);
    for (let i = 0; i < 5; i++) zero += raw(duty * (0.3 + i * 0.06)) / 5; foot = (p) => raw(p) - zero;
    hips = (p) => -0.048 * Math.cos(2 * TAU * (p - duty / 2)) * LEG;
  } else {
    const x = clamp(v, 0.13, 0.78), a = quad(WALK.thigh, x), b = quad(WALK.knee, x), c = quad(WALK.foot, x), d = quad(WALK.hips, x), small = Math.min(1, v / 0.13);
    duty = WALK.duty[0] * x * x + WALK.duty[1] * x + WALK.duty[2]; stride = WALK.stride[0] * v ** WALK.stride[1];
    thigh = (p) => wave(a, p) * small; knee = (p) => wave(b, p) * small; foot = (p) => wave(c, p) * small; hips = (p) => wave(d, p) * LEG * small;
  }
  stride *= LEG;
  const at = (p) => { const h = thigh(p) * RAD, s = h - knee(p) * RAD; return [BODY.thigh * Math.sin(h) + BODY.shin * Math.sin(s), BODY.thigh * Math.cos(h) + BODY.shin * Math.cos(s)]; };
  let mean = 0, c = 0; const n = 24;
  for (let i = 0; i <= n; i++) { const p = (duty * i) / n, [x, y] = at(p), r = roll(foot(p) * RAD); mean += (y + r[1] - hips(p)) / (n + 1); c += (x - r[0] + stride * (p - duty / 2)) / (n + 1); }
  T = { duty, stride, c, down: [], pitch: [], go: [], high: [], hips: [] };
  let top = mean; // the hips may never be further from a planted ankle than the leg is long
  for (let i = 0; i <= n; i++) { const p = (duty * i) / n, r = roll(foot(p) * RAD), x = c - stride * (p - duty / 2) + r[0]; top = Math.min(top, r[1] + Math.sqrt(Math.max(0.01, REACH * REACH - x * x - 0.0004)) - hips(p)); }
  top = Math.max(top, mean - 0.03);
  const s0 = at(duty), s1 = at(1), X = (p) => at(p)[0] + stride * p, x0 = X(duty), x1 = X(1), r0 = roll(foot(duty) * RAD)[1], r1 = roll(foot(1) * RAD)[1], hy = (p) => top + hips(p) - at(p)[1];
  for (let i = 0; i <= N; i++) {
    const u = i / N, p = duty + (1 - duty) * u, f = foot(p); T.down.push(foot(duty * u)); T.pitch.push(f); T.go.push((X(p) - x0) / (x1 - x0 || 1));
    T.high.push(Math.max(hy(p) - mix(hy(duty), hy(1), u) + mix(r0, r1, u), roll(f * RAD)[1] + 0.006 * Math.sin(Math.PI * u))); T.hips.push(top + hips(u + duty / 2));
  }
  T.hips[N] = T.hips[0]; tables.set(key, T); return T;
}
const pick = (A, u) => { const f = clamp(u, 0, 1) * N, i = Math.min(N - 1, Math.floor(f)); return A[i] + (A[i + 1] - A[i]) * (f - i); };
// Walking and running tables for a speed, and how much of each. People change to a run at about 2.2 m/s.
function gaitAt(v, jog) { const run = Math.max(soft((v - 0.68) / 0.18), jog ? 1 : 0); return { run, a: run < 1 ? table(v, false) : null, b: run > 0 ? table(v, true) : null }; }
const both = (g, f) => (!g.b ? f(g.a) : !g.a ? f(g.b) : mix(f(g.a), f(g.b), g.run));

// Follows the path once and turns distance into steps, so a stride always covers the ground it should.
// Every stop is reached with one foot under the body, and the feet never slide on the way.
// at(t) gives the position, yaw(t) the facing in radians without travel direction.
export function track(at, yaw, a, b, { height: H, jog, auto, style, open, seed }) {
  const h = 1 / 30, n = Math.max(1, Math.min(40000, Math.ceil((b - a) / h))), F = froude(H), st = { ...DEF, ...STYLE[style] }, P = [], v = new Float32Array(n + 1), dir = new Float32Array(n + 1), ph = new Float32Array(n + 1);
  for (let i = 0; i <= n; i++) P.push(at(Math.min(b, a + i * h)));
  const raw = new Float32Array(n + 1); let last = null;
  for (let i = 0; i < n; i++) raw[i] = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][2] - P[i][2]) / h; raw[n] = raw[n - 1];
  for (let i = 0; i <= n; i++) { const p = P[Math.max(0, i - 1)], q = P[Math.min(n, i + 1)], dx = q[0] - p[0], dz = q[2] - p[2]; if (Math.hypot(dx, dz) > 0.002) { const d = Math.atan2(dx, dz); if (last === null) dir.fill(d, 0, i); last = last === null ? d : last + Math.atan2(Math.sin(d - last), Math.cos(d - last)); } dir[i] = last ?? 0; }
  // Speed, smoothed over a quarter second; outside an open end the person was already moving.
  const W = [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6].map((k) => [k, Math.exp(-k * k / 12)]);
  const sm = (i) => { let s = 0, w = 0; for (const [k, g] of W) { const j = i + k; s += g * (j < 0 ? (open[0] ? raw[0] : 0) : j >= n ? (open[1] ? raw[n] : 0) : raw[j]); w += g; } return s / w; };
  for (let i = 0; i <= n; i++) v[i] = sm(i);
  const face = new Float32Array(n + 1); for (let i = 0; i <= n; i++) face[i] = (auto ? dir[i] : 0) + yaw(Math.min(b, a + i * h));
  const step = (i) => { const d = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][2] - P[i][2]); if (d < 1e-6) return 0; const c = Math.cos(dir[i] - face[i]), x = Math.max(v[i], raw[i] * 0.5) / F, g = gaitAt(x, jog); return ((c < -0.3 ? -1 : 1) * d) / (both(g, (T) => T.stride) * st.stride * H); };
  let p = seed < 0.5 ? 0 : 0.5, i = 0; const slope = new Uint8Array(n + 1);
  while (i < n) {
    if (raw[i] < 0.02) { ph[i + 1] = p; i++; continue; }
    let j = i, sum = 0, way = 0, up = 0, down = 0, steep = 0; const S = [];
    while (j < n && raw[j] >= 0.02 && (!S.length || !S[S.length - 1] || Math.sign(step(j) || 1) === Math.sign(S[S.length - 1]))) { const s = step(j), dy = P[j + 1][1] - P[j][1]; S.push(s); sum += s; way += raw[j] * h; dy > 0 ? up += dy : down -= dy; steep = Math.max(steep, Math.abs(dy) / Math.max(1e-4, raw[j] * h)); j++; if (S.length > 1 && Math.sign(s) !== Math.sign(S[0]) && s) { S.pop(); sum -= s; j--; break; } }
    const o0 = i === 0 && open[0], o1 = j === n && open[1], T = Math.abs(sum); let k = 1;
    if (!o0 && !o1) k = way < 0.12 * H || !T ? 0 : Math.max(0.5, Math.round(T * 2) / 2) / T;
    else if (o0) p = o1 ? seed * 7.3 % 1 : p - sum;
    ph[i] = p; for (let q = i; q < j; q++) ph[q + 1] = p += S[q - i] * k;
    if (up + down > 0.01 && Math.min(up, down) < 0.02 && steep < 0.9) slope.fill(1, i, j + 1); // a ramp or stairs: planted feet keep their own height
    if (!o1) p = Math.round(p * 2) / 2;
    i = Math.max(j, i + 1);
  }
  const get = (A, x) => { const f = clamp((x - a) / h, 0, n), q = Math.min(n - 1, Math.floor(f)); return A[q] + (A[q + 1] - A[q]) * (f - q); };
  const dirAt = (A, i0) => Math.sign(A[Math.min(n, i0 + 1)] - A[i0]) || 0;
  // Where the body was, or will be, when its step count reaches x. Searches outward from sample i0.
  function when(x, i0) {
    let q = i0, s = Math.sign(x - ph[i0]) * (dirAt(ph, i0) || dirAt(ph, Math.max(0, i0 - 1)) || 1); if (!s) return i0;
    for (let g = 0; g < 400; g++) { const r = q + s; if (r < 0 || r > n) break; if ((ph[q] - x) * (ph[r] - x) <= 0 && ph[q] !== ph[r]) return q + s * ((x - ph[q]) / (ph[r] - ph[q])); q = r; }
    return null;
  }
  const spot = (f) => { const q = Math.min(n - 1, Math.floor(f)), k = f - q; return [0, 1, 2].map((c) => mix(P[q][c], P[q + 1][c], k)).concat(mix(face[q], face[q + 1], k)); };
  return { at(t) {
    const x = get(v, t) / F, here = clamp((t - a) / h, 0, n), i0 = Math.min(n - 1, Math.floor(here)), amp = soft(get(v, t) / (0.14 * F)); if (amp < 0.001) return null;
    const g = gaitAt(Math.max(x, 0.04), jog), now = spot(here), psi = get(ph, t), len = both(g, (T) => T.stride) * st.stride * H, c0 = both(g, (T) => T.c) * H;
    const w = Math.cos(get(dir, t) - now[3]), base = both(g, (T) => T.duty), cy = Math.cos(now[3]), sy = Math.sin(now[3]), hill = slope[i0], back = w < -0.3 ? -1 : 1;
    const land = (m) => { // the flat footprint of step m, seen from the body now
      let f = when(m, i0), p; if (f === null) { const d = (m - psi) * back * len, e = get(dir, t); p = [now[0] + Math.sin(e) * d, now[1], now[2] + Math.cos(e) * d, now[3]]; } else p = spot(f); return p; };
    const print = (p, side) => { const lx = side * BODY.hip * 0.72 * H, X = p[0] + lx * Math.cos(p[3]) + c0 * Math.sin(p[3]) - now[0], Z = p[2] - lx * Math.sin(p[3]) + c0 * Math.cos(p[3]) - now[2]; return [X * cy - Z * sy, hill ? p[1] - now[1] : 0, X * sy + Z * cy]; };
    const feet = [1, -1].map((side) => {
      const off = side > 0 ? 0.5 : 0, s = psi + off, duty = clamp(base + st.limp * side, 0.2, 0.8), m = Math.round(s), e = s - m; let pitch, pos;
      if (Math.abs(e) <= duty / 2) { pitch = both(g, (T) => pick(T.down, e / duty + 0.5)) * (1 - st.flat * 0.6); const r = roll(pitch * RAD); pos = print(land(m - off), side); pos[2] += r[0] * H; pos[1] += r[1] * H; return { side, pos, pitch, e, planted: true }; }
      const m0 = e > 0 ? m : m - 1, u = clamp((s - m0 - duty / 2) / (1 - duty), 0, 1), A = print(land(m0 - off), side), B = print(land(m0 + 1 - off), side), end = (q) => roll(both(g, (T) => T.pitch[q]) * (1 - st.flat * 0.6) * RAD);
      const k = both(g, (T) => pick(T.go, u)), a0 = end(0), a1 = end(N), hump = Math.sin(Math.PI * u) ** 1.3; pitch = both(g, (T) => pick(T.pitch, u)) * (1 - st.flat * 0.6);
      const raw = both(g, (T) => pick(T.high, u)), flat = roll(pitch * RAD)[1];
      pos = [mix(A[0], B[0], soft(u)), mix(A[1], B[1], soft(u * 1.4)) + ((st.flat ? Math.max(flat, mix(a0[1], a1[1], u)) + (raw - flat) * 0.5 : flat + Math.max(0, raw - flat) * st.clear) + st.lift * hump) * H, mix(A[2] + a0[0] * H, B[2] + a1[0] * H, k)];
      return { side, pos, pitch, e, planted: false };
    });
    const right = psi - Math.floor(psi), pR = right + base / 2, sway = st.sway * (1 - g.run * 0.7), limp = st.limp ? st.limp * 0.12 * Math.cos(TAU * right) : 0;
    const hx = -Math.cos(TAU * right) * 0.011 * sway * H, list = -Math.cos(TAU * (right + 0.1)) * 3.6 * sway, turn = Math.cos(TAU * pR) * mix(4.5, 7.5, g.run) * w;
    let y = (both(g, (T) => pick(T.hips, right)) - st.drop + limp) * H; const give = 0.006 * H;
    for (const f of feet) { // the hips give a little when a leg would otherwise be too short for its step
      const jx = f.side * BODY.hip * H, cl = Math.cos(list * RAD), dx = f.pos[0] - hx - jx * Math.cos(turn * RAD) * cl, dz = f.pos[2] + jx * Math.sin(turn * RAD), top = f.pos[1] - jx * Math.sin(list * RAD) + Math.sqrt(Math.max(0.02 * H * H, (REACH * H) ** 2 - dx * dx - dz * dz)), e = y - top;
      if (e > -give) y -= e > give ? e : ((e + give) ** 2) / (4 * give);
    }
    return { amp, run: g.run, feet, style: st, speed: x, x: hx, y, list, yaw: turn, beat: Math.cos(TAU * pR) * w };
  } };
}

// Hip swing, sideways angle and knee bend that put the ankle on a point. Offsets are from the hip joint, in the hips' own frame.
export function solveLeg([x, y, z], H) {
  const a = BODY.thigh * H, b = BODY.shin * H, d = clamp(Math.hypot(x, y, z), Math.abs(a - b) + 0.02 * H, (a + b) * 0.9995);
  const knee = Math.PI - Math.acos(clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1)), down = a + b * Math.cos(knee), back = b * Math.sin(knee), k = d / (Math.hypot(x, y, z) || 1);
  const out = Math.asin(clamp((x * k) / down, -0.9, 0.9)), swing = Math.atan2(z, -y) + Math.atan2(back, down * Math.cos(out));
  return { swing: swing / RAD, out: out / RAD, knee: knee / RAD };
}

// Named easing curves for the gap between two keyframes. Written from Robert Penner's published easing equations.
const { pow, sqrt, sin, cos, PI } = Math;
const drop = (s) => { // a ball coming to rest; the other directions mirror it
  const n = 7.5625, d = 2.75; if (s < 1 / d) return n * s * s; if (s < 2 / d) return n * (s -= 1.5 / d) * s + 0.75; if (s < 2.5 / d) return n * (s -= 2.25 / d) * s + 0.9375; return n * (s -= 2.625 / d) * s + 0.984375;
};
const IN = {
  sine: (s) => 1 - cos((s * PI) / 2), quad: (s) => s * s, cubic: (s) => s ** 3, quart: (s) => s ** 4, quint: (s) => s ** 5,
  expo: (s) => (pow(2, 10 * (s - 1)) - 1 / 1024) / (1 - 1 / 1024), circ: (s) => 1 - sqrt(Math.max(0, 1 - s * s)),
  back: (s, k) => s * s * ((1.70158 * k + 1) * s - 1.70158 * k), bounce: (s) => 1 - drop(1 - s),
  elastic: (s) => (s <= 0 ? 0 : s >= 1 ? 1 : -pow(2, 10 * (s - 1)) * sin(((s - 1.075) * 2 * PI) / 0.3)),
};
export const CURVES = { sine: 'Sine', quad: 'Quad', cubic: 'Cubic', quart: 'Quart', quint: 'Quint', expo: 'Expo', circ: 'Circ', back: 'Back', bounce: 'Bounce', elastic: 'Elastic' };
export const WAYS = { both: 'In and out', in: 'In', out: 'Out' };
export const curveName = (f) => `${CURVES[f.c]}, ${WAYS[f.d].toLowerCase()}${f.a !== 100 ? `, ${Math.round(f.a)}%` : ''}`;
// How far along the move is (0 to 1, or beyond for back and elastic) when s of the time has passed.
export function ease({ c, d, a = 100 }, s) {
  const k = a / 100, go = (x) => IN[c](x, k), y = d === 'in' ? go(s) : d === 'out' ? 1 - go(1 - s) : s < 0.5 ? go(2 * s) / 2 : 1 - go(2 - 2 * s) / 2;
  return c === 'back' ? y : s + (y - s) * k;
}
export const validFx = (f) => (f && CURVES[f.c] && WAYS[f.d] ? { c: f.c, d: f.d, a: Math.min(c200(f.c), Math.max(0, Number.isFinite(+f.a) ? +f.a : 100)) } : null);
const c200 = (c) => (c === 'back' ? 300 : c === 'elastic' ? 200 : 100);
export const flip = (f) => f && { ...f, d: f.d === 'in' ? 'out' : f.d === 'out' ? 'in' : 'both' };

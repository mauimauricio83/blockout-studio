// Shares a camera solve between processor cores. The answer is the same as from solveCamera on its own, only sooner.
import { solveCamera, solveAnyLens } from './camtrack.js';
import { settings } from './settings.js';
export const cores = (want = +settings.cores || 0) => { const all = navigator.hardwareConcurrency || 4; return Math.max(1, Math.min(want || Math.max(2, Math.round(all * 0.75)), all, 24)); };
/* global __CAMWORKER__ */
export async function solveShared(points, { fps, lens = 'auto', tick = async () => {}, onStep }) {
  const T = { w: points.w, h: points.h, n: points.n, tracks: points.tracks.map((t) => ({ f: t.f, p: t.p })) }, n = cores();
  const alone = async () => (lens === 'auto' ? solveAnyLens(T, { fps, tick }) : (await tick(), { ...solveCamera(T, { lens: +lens, fps }), lens: +lens })); if (n < 2) return alone();
  let pool = [], url; try { url = URL.createObjectURL(new Blob([__CAMWORKER__], { type: 'text/javascript' })); pool = Array.from({ length: n }, () => new Worker(url)); } catch { pool.forEach((w) => w.terminate()); return alone(); }
  const free = [...pool], queue = [], open = new Map(); let id = 0, done = 0, all = 0, broken = null, halt; const stopped = new Promise((_, no) => { halt = no; }); stopped.catch(() => {});
  const next = () => { while (free.length && queue.length) { const j = queue.shift(), w = free.pop(); open.set(j.msg.id, { ...j, w }); w.postMessage(j.msg); } };
  const ask = (msg) => new Promise((ok, no) => { queue.push({ msg: { ...msg, id: ++id }, ok, no }); all++; next(); });
  for (const w of pool) { w.onmessage = ({ data: d }) => { const j = open.get(d.id); open.delete(d.id); free.push(w); done++; onStep?.(done, all); d.error ? j.no(new Error(d.error)) : j.ok(d.out); next(); }; w.onerror = (e) => { broken = e; halt(new Error('A background thread stopped.')); }; w.postMessage({ T }); }
  const solve = async (opt) => { const starts = await ask({ op: 'count', opt }), tries = await Promise.all(Array.from({ length: starts }, (_, i) => ask({ op: 'start', opt, i }))); let best = null; for (const b of tries) if (!best || b.c < best.c) best = b; return ask({ op: 'finish', opt, best }); };
  const watch = setInterval(() => tick().catch(halt), 250); // so that Cancel works at once
  try { return await Promise.race([stopped, lens === 'auto' ? solveAnyLens(T, { fps, tick, solve }) : solve({ lens: +lens, fps }).then((r) => ({ ...r, lens: +lens }))]); } catch (e) { if (broken) return alone(); throw e; } finally { clearInterval(watch); pool.forEach((w) => w.terminate()); URL.revokeObjectURL(url); }
}

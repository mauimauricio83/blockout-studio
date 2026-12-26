// Runs in a background thread: one start, or the end, of a camera solve. See campool.js.
import { prepare } from './camtrack.js';
let T; const jobs = new Map();
onmessage = ({ data: d }) => {
  if (d.T) { T = d.T; return; }
  try { const key = JSON.stringify(d.opt); let j = jobs.get(key); if (!j) jobs.set(key, j = prepare(T, d.opt)); postMessage({ id: d.id, out: d.op === 'count' ? j.starts : d.op === 'start' ? j.start(d.i) : j.finish(d.best) }); } catch (e) { postMessage({ id: d.id, error: e.message }); }
};

// Cuts in the reference clip. The clip is read once; after that its parts can become cameras in one shot, or shots of their own, and each part is captured by itself.
import { S, refEnd, edited, emit, uid, makeLayer, cuts, val, defsOf, emptyProject, addShot, eachShot, openShot, layerById } from './model.js';
import { h, select, dialog, toast } from './dom.js';
import { getAsset } from './assets.js';
import { readCuts, clipStills } from './compare.js';

const found = new Map(), busy = new Map(); // by asset: cut times in clip seconds, and scans that are still running
const EASE = 0.001; // the clip is read this much after the start of a frame
// Looks for cuts, once for each clip. Edits made by hand are kept in the project (ref.cuts).
export function clipCuts(r, { onProgress, signal } = {}) {
  if (r.cuts) return Promise.resolve(r.cuts); const keep = (c) => { found.set(r.asset, c); share(r.asset); return c; };
  if (found.has(r.asset)) return Promise.resolve(keep(found.get(r.asset)));
  let job = busy.get(r.asset);
  if (!job) { job = { ac: new AbortController(), ears: new Set() }; busy.set(r.asset, job); job.done = (async () => { const a = await getAsset(r.asset); if (!a) return null; return keep((await readCuts(a.blob, null, (x) => job.ears.forEach((f) => f(x)), job.ac.signal)).cuts); })().finally(() => busy.delete(r.asset)); }
  if (onProgress) job.ears.add(onProgress);
  return new Promise((ok, no) => { signal?.addEventListener('abort', () => no(new DOMException('Cancelled', 'AbortError'))); job.done.then(ok, () => ok(null)); }).finally(() => job.ears.delete(onProgress));
}
export function share(asset) { const c = found.get(asset); if (c) eachShot((d) => { if (d.ref?.asset === asset && !d.ref.cuts) d.ref.cuts = [...c]; }); }
export const scanning = (r) => busy.has(r?.asset);

const frameAt = (p, r, c) => Math.ceil((r.in + (c - EASE - r.trim) / r.speed) * p.fps - 1e-6); // the first timeline frame that shows the clip at c
export const cutTimes = (r) => (r.cuts || []).filter((c) => c > r.trim + 0.02 && c < r.dur - 0.02);
// The stretches between cuts that lie on the timeline of this shot: [{ from, end }] in frames, both included.
export function clipParts(p, r = p.ref) {
  const from = Math.max(0, Math.ceil(r.in * p.fps - 1e-6)), end = Math.min(Math.ceil(refEnd({ ...r, loop: false }, p.duration) * p.fps - 1e-6), Math.ceil(p.duration * p.fps - 1e-6)) - 1;
  const at = [...new Set(cutTimes(r).map((c) => frameAt(p, r, c)))].filter((f) => f > from && f <= end).sort((a, b) => a - b), s = [from, ...at];
  return s.map((f, i) => ({ from: f, end: (at[i] ?? end + 1) - 1 }));
}
// Gives every part its own camera. Cameras that already begin at a cut are left alone. Returns the new ones.
export function splitCameras(p, parts) {
  const made = [], f = p.fps;
  for (const { from } of parts) {
    const t = from / f, s = cuts(p).find((x) => t >= x.a - 1e-6 && t < x.b - 1e-6); if (!s || Math.abs(s.a - t) < 0.5 / f) { if (s && !s.cam) add(s, t); continue; } add(s, t);
  }
  function add(s, t) {
    const used = new Set(p.layers.map((l) => l.name)); let n = p.layers.filter((l) => l.type === 'camera').length + 1; while (used.has(`Camera ${n}`)) n++;
    const l = makeLayer('camera', { name: `Camera ${n}` }), was = s.cam; if (was) { l.opts = { ...was.opts }; l.parent = was.parent; for (const id in l.props) l.props[id].v = structuredClone(val(was, id, t)); }
    l.in = t; l.out = s.b < p.duration - 1e-6 ? s.b : null; p.layers.unshift(l); made.push(l);
  }
  return made;
}
export function cutClip(t) { // adds a cut at a time of the clip, by hand
  const r = S.project.ref; r.cuts = [...(r.cuts || []).filter((c) => Math.abs(c - t) > 0.02), t].sort((a, b) => a - b); edited();
}
export function joinClip(c) { const r = S.project.ref; r.cuts = r.cuts.filter((x) => x !== c); edited(); }

export function partsDialog() {
  emit('stop'); const p = S.project, r = p.ref; if (!r) return toast('Open a reference clip first.', true);
  const ac = new AbortController(), list = h('div', { class: 'parts' }), note = h('p', { class: 'hint' }, 'Looking for cuts in the clip…'), bar = h('progress', { max: 1, value: 0 }), pics = new Map(); let how = 'cams', blob = null;
  const go = h('button', { class: 'pri', disabled: true, onclick: () => { d.close(); how === 'cams' ? intoCameras() : intoShots(); } }, 'Split');
  const form = h('div', { class: 'form' }, h('label', { class: 'f' }, h('span', {}, 'Make'), select([['cams', 'One shot, with a camera for each part'], ['shots', 'A separate shot for each part']], how, (v) => { how = v; }, 'Make')));
  const show = async () => {
    const cs = cutTimes(r), s = [r.trim, ...cs]; bar.hidden = true; go.disabled = !cs.length; form.hidden = !cs.length;
    note.textContent = cs.length ? `${cs.length === 1 ? '1 cut' : `${cs.length} cuts`}, so ${s.length} parts. Join two parts if something was taken for a cut. To add a cut, close this window, move the playhead, and right-click the reference clip in the timeline.` : 'No cuts found. Fades and other soft transitions are not detected: to add a cut, close this window, move the playhead, and right-click the reference clip in the timeline.';
    list.replaceChildren(...s.map((a, i) => { const b = s[i + 1] ?? r.dur, im = h('canvas', { width: 160, height: 90 }), k = a.toFixed(3); if (pics.has(k)) im.getContext('2d').drawImage(pics.get(k), 0, 0); return h('div', { class: 'part', 'data-k': k }, im, h('b', {}, `Part ${i + 1}`), h('small', {}, `${a.toFixed(2)} to ${b.toFixed(2)} s`), i ? h('button', { onclick: () => { joinClip(cs[i - 1]); show(); } }, 'Join to previous') : ''); }));
    const need = s.filter((a) => !pics.has(a.toFixed(3))); if (!need.length || !blob) return;
    try { await clipStills(blob, need.map((a) => a + 0.06), 160, 90, (i, c) => { const k = need[i].toFixed(3), x = document.createElement('canvas'); x.width = 160; x.height = 90; x.getContext('2d').drawImage(c, 0, 0); pics.set(k, x); list.querySelector(`[data-k="${k}"] canvas`)?.getContext('2d').drawImage(x, 0, 0); }); } catch { /* the list works without pictures */ }
  };
  const d = dialog('Cuts in the reference clip', [note, bar, list, form], [h('button', { onclick: () => d.close() }, 'Close'), go]); d.classList.add('wide'); d.addEventListener('close', () => ac.abort());
  (async () => { try { blob = (await getAsset(r.asset))?.blob; const c = await clipCuts(r, { onProgress: (x) => { bar.value = x; }, signal: ac.signal }); if (!c) { bar.hidden = true; note.textContent = 'This clip cannot be searched for cuts. Add them by hand: move the playhead and right-click the reference clip in the timeline.'; return; } await show(); emit('values'); } catch (e) { if (e.name !== 'AbortError') note.textContent = e.message; } })();
  return d;
}
export function intoCameras() {
  const p = S.project, r = p.ref, need = r.in + (r.dur - r.trim) / r.speed, all = Math.max(1, Math.floor(need * p.fps + 1e-3)) / p.fps; r.loop = false; r.out = null; let longer = false; if (all > p.duration + 0.5 / p.fps) { longer = true; emit('duration', all); }
  const parts = clipParts(p), made = splitCameras(p, parts); edited(); emit('time');
  toast(`${parts.length} parts, each with its own camera.${longer ? ` The shot is now ${p.duration.toFixed(1)} s, as long as the clip.` : ''} Capture motion can now read each part by itself.${made.length ? '' : ' The cameras were already there.'}`);
}
export function intoShots() {
  const p = S.project, r = p.ref, s = [r.trim, ...cutTimes(r)], name = r.name.replace(/\.[^.]+$/, '').slice(0, 24), env = p.layers.find((l) => l.type === 'env'), first = p.cur + 1;
  s.forEach((a, i) => {
    const b = s[i + 1] ?? r.dur, n = Math.max(1, Math.ceil(((b - a - EASE * 1.5) / r.speed) * p.fps)), layers = emptyProject().layers.map((l) => { if (l.type === 'env') return structuredClone(env); return { ...l, id: uid() }; }), e = layers.find((l) => l.type === 'env'); for (const id in e.props) { e.props[id].v = structuredClone(val(env, id, 0)); e.props[id].keys = []; }
    addShot({ duration: n / p.fps, markers: [], lines: [], layers, ref: { ...r, in: 0, out: null, trim: a, loop: false, cuts: [...(r.cuts || [])] } }, `${name} ${i + 1}`);
  });
  openShot(first); emit('fit'); edited(); toast(`${s.length} shots added, one for each part. Capture motion can read them all in one go.`);
}
// Shots that show the same clip. After a split the first shot still has the whole clip; it is left out, or everything would be read twice.
export function sameClipShots(p) {
  const all = [], single = []; eachShot((d, i) => { if (d.ref?.asset !== p.ref.asset) return; all.push(i); if (clipParts({ ...d, fps: p.fps }, d.ref).length < 2) single.push(i); });
  return (single.length > 1 ? single : all).sort((a, b) => a - b);
}

// ---- one figure over several parts ----
// Every part has its own space, so at a cut the figure jumps instead of travelling.
const moving = (l) => Object.keys(l.props).filter((id) => !['color', 'opacity', 'scale', 'sit'].includes(id) && defsOf(l)[id]);
export function sealPart(l, { from, end }, start) {
  const f = S.project.fps, a = from / f, b = end / f, t0 = start / f;
  for (const id of moving(l)) {
    const q = l.props[id]; q.keys = q.keys.filter((k) => k.t < a - 1e-6 || k.t > b + 1e-6 || k.t >= t0 - 1e-6); const inside = q.keys.filter((k) => k.t >= a - 1e-6 && k.t <= b + 1e-6);
    if (!inside.length) { if (!q.keys.length) q.keys.push({ id: uid(), t: a, v: structuredClone(q.v), e: 'hold' }); continue; }
    const last = inside[inside.length - 1]; if (inside.length > 1) inside[0].e = 'linear'; last.e = 'hold';
    if (inside[0].t > a + 1e-6) q.keys.push({ id: uid(), t: a, v: structuredClone(inside[0].v), e: 'hold' });
    q.keys.sort((x, y) => x.t - y.t);
  }
}
export function tidyParts(l) { for (const id of moving(l)) { const q = l.props[id], one = JSON.stringify(q.keys[0]?.v); if (q.keys.length && q.keys.every((k) => JSON.stringify(k.v) === one)) { q.v = q.keys[0].v; q.keys = []; } } }
export const byName = (name) => S.project.layers.find((l) => l.type === 'person' && l.name === name);

// Compares a finished render with the blockout: finds the render's cuts and checks them against the planned ones. Nothing is stored in the project.
import { Input, BlobSource, ALL_FORMATS, CanvasSink, EncodedPacketSink, Output, Mp4OutputFormat, BufferTarget, StreamTarget, CanvasSource, EncodedAudioPacketSource } from 'mediabunny';
import { S, cuts, outTime, sceneTime, outDur, clamp } from './model.js';
import { h, dialog, toast, askSave, safeName } from './dom.js';
import { frameCount, RATES } from './export.js';

const W = 64, H = 36;
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1] || 0; };
// How different two small pictures are: 0 the same, about 1 unrelated. Half is where things are, half is which colours there are.
function differ(a, b) {
  let d = 0, c = 0; for (let i = 0; i < a.px.length; i++) d += Math.abs(a.px[i] - b.px[i]); for (let i = 0; i < a.hist.length; i++) c += Math.abs(a.hist[i] - b.hist[i]);
  return (d / a.px.length / 80 + c / (2 * W * H)) / 2;
}
function small(g, src) {
  g.drawImage(src, 0, 0, W, H); const d = g.getImageData(0, 0, W, H).data, px = new Float32Array(W * H), hist = new Float32Array(216);
  for (let i = 0, j = 0; i < d.length; i += 4, j++) { px[j] = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11; hist[((d[i] * 6) >> 8) * 36 + ((d[i + 1] * 6) >> 8) * 6 + ((d[i + 2] * 6) >> 8)]++; } return { px, hist };
}
// How alike the outlines are, whatever the brightness: lightning lights up the same picture, a cut does not.
function alike(a, b) {
  let ab = 0, aa = 0, bb = 0; for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; for (const s of [1, W]) { const u = a.px[i + s] - a.px[i - s], v = b.px[i + s] - b.px[i - s]; ab += u * v; aa += u * u; bb += v * v; } }
  return ab / Math.sqrt(aa * bb + 1);
}
// A cut is one step that is much bigger than the steps around it. Fast moves and flashes change over several frames or come straight back.
export function findCuts(pics) {
  const d = pics.map((p, i) => (i ? differ(p, pics[i - 1]) : 0)), out = [];
  for (let i = 1; i < d.length; i++) {
    const near = [...d.slice(Math.max(1, i - 6), i), ...d.slice(i + 1, i + 7)], base = med(near), top = Math.max(0, ...near.filter((_, j, a) => Math.abs(j - Math.min(i - 1, 6)) > 0)); if (d[i] < 0.16 || d[i] < base * 3 + 0.05 || d[i] < top * 0.7) continue;
    if (alike(pics[i], pics[i - 1]) > 0.75) continue;
    const flash = i + 2 < pics.length && Math.min(differ(pics[i - 1], pics[i + 1]), differ(pics[i - 1], pics[i + 2])) < d[i] * 0.4, back = i > 2 && Math.min(differ(pics[i], pics[i - 2]), differ(pics[i], pics[i - 3])) < d[i] * 0.4;
    if (!flash && !back) out.push({ i, d: d[i] });
  }
  return out.filter((c, j) => !out.some((q, k) => k !== j && Math.abs(q.i - c.i) < 4 && (q.d > c.d || (q.d === c.d && k < j)))).map((c) => c.i);
}
// Pairs planned cuts with found ones, nearest first. Times in seconds.
export function matchCuts(plan, found, fps) {
  const pairs = plan.flatMap((p, i) => found.map((f, j) => ({ i, j, d: Math.abs(f - p) }))).filter((x) => x.d <= 0.75).sort((a, b) => a.d - b.d), P = new Map(), F = new Set();
  for (const x of pairs) if (!P.has(x.i) && !F.has(x.j)) { P.set(x.i, x.j); F.add(x.j); }
  return [...plan.map((t, i) => { const j = P.get(i), f = j == null ? null : found[j], n = f == null ? null : Math.round((f - t) * fps); return { t, found: f, off: n, state: f == null ? 'missing' : Math.abs(n) <= 1 ? 'ok' : 'off' }; }), ...found.filter((_, j) => !F.has(j)).map((t) => ({ t, found: t, off: null, state: 'extra' }))].sort((a, b) => a.t - b.t);
}
export const plannedCuts = (p) => cuts(p).slice(1).map((s) => Math.ceil(outTime(p, s.a) * p.fps - 0.001) / p.fps); // the first frame of each new camera
export const cutText = (c) => { const n = Math.abs(c.off || 0); return { ok: 'Matches', off: `${n} frames ${c.off > 0 ? 'late' : 'early'}`, missing: 'No cut here in the render', extra: 'Cut that is not in the blockout' }[c.state]; };

async function openVideo(blob) {
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS }), tr = await input.getPrimaryVideoTrack().catch(() => null);
  if (!tr || !(await tr.canDecode())) { input.dispose?.(); throw new Error('This video cannot be read. Use an MP4 or WebM file.'); }
  return { input, tr, dur: await tr.computeDuration() };
}
// fps: how often to look. Without it every frame of the clip is read, and the times are those of its own frames.
export async function readCuts(blob, fps, onProgress, signal) {
  const v = await openVideo(blob), own = !fps; if (own) fps = Math.min(60, Math.max(5, (await v.tr.computePacketStats(120).catch(() => null))?.averagePacketRate || 30)); const when = [], c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true }), n = Math.max(1, Math.round(v.dur * fps)), pics = []; let last = null;
  try {
    const it = new CanvasSink(v.tr, { width: W * 4, height: H * 4, fit: 'fill', poolSize: 2 }).canvasesAtTimestamps(Array.from({ length: n }, (_, i) => (i + 0.5) / fps));
    for await (const q of it) { if (signal?.aborted) throw new DOMException('Stopped', 'AbortError'); last = q ? small(g, q.canvas) : last; when.push(own && q ? q.timestamp : pics.length / fps); pics.push(last || { px: new Float32Array(W * H), hist: new Float32Array(216) }); if (pics.length % 12 === 0) onProgress?.(pics.length / n); }
  } finally { v.input.dispose?.(); }
  return { dur: v.dur, cuts: findCuts(pics).map((i) => when[i]) };
}
export async function clipStills(blob, times, w, H, each) { // small pictures from a clip, letterboxed
  const v = await openVideo(blob); try { let i = 0; for await (const q of new CanvasSink(v.tr, { width: w, height: H, fit: 'contain', poolSize: 1 }).canvasesAtTimestamps(times.map((t) => Math.min(t, v.dur - 0.01)))) { if (q) each(i, q.canvas); i++; } } finally { v.input.dispose?.(); }
}

// Blockout on the left, render on the right, with the render's own sound.
async function sideBySide(stage, blob, to, onProgress, signal) {
  const p = S.project, { fps } = p, h2 = Math.min(540, p.height), w1 = Math.round((h2 * p.width) / p.height / 2) * 2, v = await openVideo(blob), w2 = Math.round((h2 * v.tr.displayWidth) / v.tr.displayHeight / 2) * 2, n = Math.max(frameCount(p), Math.ceil(v.dur * fps - 0.01));
  const cv = document.createElement('canvas'); cv.width = w1 + w2; cv.height = h2; const g = cv.getContext('2d', { alpha: false }), one = document.createElement('canvas'); one.width = w1; one.height = h2; const og = one.getContext('2d', { alpha: false });
  const stream = to.handle && (await to.handle.createWritable()), target = stream ? new StreamTarget(stream, { chunked: true }) : new BufferTarget(), out = new Output({ format: new Mp4OutputFormat({ fastStart: stream ? false : 'in-memory' }), target }), src = new CanvasSource(cv, { codec: 'avc', bitrate: RATES.standard, keyFrameInterval: 1 }); out.addVideoTrack(src, { frameRate: fps });
  const at = await v.input.getPrimaryAudioTrack().catch(() => null), codec = at?.codec, ok = codec && new Mp4OutputFormat().getSupportedAudioCodecs().includes(codec), snd = ok ? new EncodedAudioPacketSource(codec) : null; if (snd) out.addAudioTrack(snd);
  try {
    await out.start(); const sound = snd && (async () => { const meta = { decoderConfig: await at.getDecoderConfig() }; for await (const k of new EncodedPacketSink(at).packets()) { if (signal?.aborted) break; if (k.timestamp >= 0) await snd.add(k, meta); } snd.close(); })();
    const it = new CanvasSink(v.tr, { width: w2, height: h2, fit: 'fill', poolSize: 2 }).canvasesAtTimestamps(Array.from({ length: n }, (_, i) => Math.min((i + 0.5) / fps, v.dur - 0.01))); let i = 0;
    for await (const q of it) { if (signal?.aborted) throw new DOMException('Stopped', 'AbortError'); stage.renderFrame(sceneTime(p, Math.min(i, frameCount(p) - 1) / fps), og, w1, h2, 'full'); g.drawImage(one, 0, 0); if (q) g.drawImage(q.canvas, w1, 0); await src.add(i / fps, 1 / fps); if (++i % 6 === 0) { onProgress(i / n); await new Promise((r) => setTimeout(r)); } }
    src.close(); await sound; await out.finalize();
  } catch (e) { if (out.state !== 'finalized') await out.cancel().catch(() => {}); throw e; } finally { v.input.dispose?.(); }
  if (!stream) await to.write(new Blob([target.buffer], { type: 'video/mp4' })); return !!at && !snd;
}

export async function compareDialog(stage, file) {
  const p = S.project, D = outDur(p), stop = new AbortController(), url = URL.createObjectURL(file), v = h('video', { src: url, playsinline: true, preload: 'auto', 'aria-label': 'Render' }), cv = h('canvas', { width: 640, height: Math.round((640 * p.height) / p.width), 'aria-label': 'Blockout' }), g = cv.getContext('2d', { alpha: false });
  const bar = h('div', { class: 'cbar' }), list = h('div', { class: 'clist' }), note = h('p', { class: 'hint' }, 'Looking for cuts in the render…'), clock = h('span', { class: 'ctime' }), prog = h('progress', { max: 1, value: 0 }); let T = D, t = 0, live = true, busy = false;
  const draw = () => { clock.textContent = `${t.toFixed(2)} s`; head.style.left = `${(t / T) * 100}%`; stage.renderFrame(sceneTime(p, clamp(Math.floor(t * p.fps + 0.01) / p.fps, 0, D - 1 / p.fps)), g, cv.width, cv.height, 'full'); };
  const go = (x) => { t = clamp(x, 0, T); v.currentTime = Math.min(t + 0.5 / p.fps, Math.max(0, (v.duration || T) - 0.01)); draw(); }, play = h('button', { onclick: () => { if (v.paused) { if (t > T - 0.1) go(0); v.play().catch(() => {}); } else v.pause(); } }, 'Play'), head = h('i', { class: 'chead' });
  v.onplay = () => { play.textContent = 'Pause'; }; v.onpause = () => { play.textContent = 'Play'; };
  const tick = () => { if (!live) return; if (!v.paused && !busy) { t = Math.min(T, v.currentTime); draw(); } requestAnimationFrame(tick); };
  bar.onpointerdown = (e) => { v.pause(); const f = (x) => { const r = bar.getBoundingClientRect(); go(clamp((x.clientX - r.left) / r.width, 0, 1) * T); }; f(e); const up = () => { removeEventListener('pointermove', f); removeEventListener('pointerup', up); }; addEventListener('pointermove', f); addEventListener('pointerup', up); };
  const step = (n) => h('button', { 'aria-label': n > 0 ? 'Next frame' : 'Previous frame', onclick: () => { v.pause(); go((Math.round(t * p.fps) + n) / p.fps); } }, n > 0 ? '›' : '‹'), save = h('button', { class: 'pri', onclick: async () => {
    v.pause(); const to = await askSave(`${safeName(p.name)} side by side.mp4`, 'mp4'); if (!to) return; busy = true; save.disabled = play.disabled = true; prog.hidden = false;
    try { const mute = await sideBySide(stage, file, to, (x) => { prog.value = x; }, stop.signal); toast(`Saved ${to.name}.${mute ? ' The sound of this render could not be copied.' : ''}`); } catch (e) { if (e.name !== 'AbortError') toast('Could not save. ' + e.message, true); } busy = false; save.disabled = play.disabled = false; prog.hidden = true; if (live) draw();
  } }, 'Save side by side…');
  const d = dialog('Compare with a render', h('div', { class: 'cmp' }, h('div', { class: 'cpair' }, h('figure', {}, cv, h('figcaption', {}, 'Blockout')), h('figure', {}, v, h('figcaption', {}, file.name))), h('div', { class: 'cctl' }, step(-1), play, step(1), clock, bar), prog, note, list), [h('span', { class: 'grow' }), h('button', { onclick: () => d.close() }, 'Close'), save]);
  d.classList.add('wide', 'cmpd'); d.addEventListener('close', () => { live = false; stop.abort(); v.pause(); v.removeAttribute('src'); URL.revokeObjectURL(url); stage.apply(S.t); }); bar.append(head); draw(); tick();
  try {
    const r = await readCuts(file, p.fps, (x) => { prog.value = x; }, stop.signal), rows = matchCuts(plannedCuts(p), r.cuts, p.fps), gap = r.dur - D; T = Math.max(D, r.dur); prog.hidden = true; const bad = rows.filter((c) => c.state !== 'ok').length;
    note.textContent = [!rows.length ? 'No cuts in the blockout, and none found in the render.' : !bad ? `All ${rows.length === 1 ? 'cuts match: 1 cut' : `${rows.length} cuts match`}.` : `${bad} of ${rows.length} cuts ${bad === 1 ? 'needs' : 'need'} a look.`, Math.abs(gap) > 1.5 / p.fps ? `The render is ${Math.abs(gap).toFixed(2)} s ${gap > 0 ? 'longer' : 'shorter'} than the blockout.` : ''].filter(Boolean).join(' ');
    bar.append(...rows.map((c) => h('b', { class: 'cc ' + c.state, style: `left:${(c.t / T) * 100}%`, title: cutText(c) }))); list.replaceChildren(...rows.map((c) => h('button', { class: c.state, onclick: () => { v.pause(); go(c.found != null && c.state === 'off' ? Math.min(c.t, c.found) : c.t); } }, h('b', {}, `${c.t.toFixed(2)} s`), cutText(c)))); draw(); d.result = rows;
  } catch (e) { prog.hidden = true; if (e.name !== 'AbortError') note.textContent = e.message; d.result = []; }
  return d;
}

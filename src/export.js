// Frame-by-frame H.264 MP4 export through WebCodecs. Never real time, so no dropped frames.
import { Output, Mp4OutputFormat, BufferTarget, StreamTarget, CanvasSource, AudioBufferSource, canEncodeVideo, canEncodeAudio } from 'mediabunny';
import { S, outDur, sceneTime, outTime, cuts } from './model.js';
import { modelsReady } from './models3d.js';
import { settings } from './settings.js';
import { mixer, planOf } from './sound.js';

export const frameCount = (p, shot = p) => Math.max(1, Math.ceil(outDur(shot) * p.fps - 1e-6)); // frames in the finished video, after any speed change
export const RATES = { draft: 4e6, standard: 10e6, high: 20e6 };

// One clip for each camera of the shot, in frames of the finished video. Heads and tails are extra frames before and after the part that is used.
// min: shortest clip in seconds. step: frame counts of the form step × n + 1. fill: 'move' lets the action carry on past the cut, 'still' holds the first and last picture.
export function cameraClips(p, { head = 0, tail = 0, min = 0, step = 0, fill = 'move' } = {}) {
  const N = frameCount(p), at = (t) => Math.min(N, Math.ceil(outTime(p, t) * p.fps - 0.001)), segs = cuts(p), seen = new Map(); let n = 0;
  return segs.map((s, i) => {
    const a = at(s.a), b = i === segs.length - 1 ? N : at(s.b); if (!s.cam || b <= a) return null; n++;
    let h = Math.max(0, Math.round(head * p.fps)), t = Math.max(0, Math.round(tail * p.fps)), need = Math.max(0, Math.ceil(min * p.fps - 1e-6) - (b - a + h + t));
    if (step) need += (step - ((b - a + h + t + need - 1) % step)) % step;
    if (fill === 'move') { const H = Math.max(0, a - h), T = Math.max(0, N - b - t), x = Math.min(H, Math.max(need >> 1, need - T)), y = Math.min(T, need - x); h += x; t += y; need -= x + y; } // first where there is action to show
    h += need >> 1; t += need - (need >> 1); const lo = fill === 'move' ? 0 : a, hi = fill === 'move' ? N - 1 : b - 1, k = (seen.get(s.cam.id) || 0) + 1; seen.set(s.cam.id, k);
    return { n, k: k - 1, cam: s.cam.id, name: s.cam.name + (k > 1 ? ` (${k})` : ''), a, b, head: h, tail: t, sa: s.a, sb: sceneTime(p, (b - 1) / p.fps), frames: Array.from({ length: b - a + h + t }, (_, j) => ({ f: Math.min(hi, Math.max(lo, a - h + j)), cam: s.cam.id })) };
  }).filter(Boolean);
}

// Which piece of the sound belongs to which piece of the video.
export function soundPlan({ from = 0, to = frameCount(S.project), frames = null } = {}) { const p = S.project, cur = p.cur, own = p.audio; const at = p.shots.map((x) => x.data?.audio || []); return planOf(frames || Array.from({ length: to - from }, (_, i) => ({ f: from + i })), p.fps, (x) => (x.shot && x.shot.i !== cur ? at[x.shot.i] : own)); }
// A driver can say yes and still fail to start, so each choice first has to encode two real frames of this size. What worked is remembered.
const worked = new Map();
async function tryEncoder({ width, height, bitrate, fps }, hardwareAcceleration) {
  const cv = document.createElement('canvas'); cv.width = width; cv.height = height; cv.getContext('2d', { alpha: false }).fillRect(0, 0, width, height);
  const out = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() }), src = new CanvasSource(cv, { codec: 'avc', bitrate, keyFrameInterval: 1, hardwareAcceleration }); out.addVideoTrack(src, { frameRate: fps });
  let timer; const late = new Promise((_, no) => { timer = setTimeout(() => no(new Error('The video encoder did not answer.')), 10000); });
  try { await Promise.race([(async () => { await out.start(); for (let i = 0; i < 2; i++) await src.add(i / fps, 1 / fps); await out.finalize(); })(), late]); return true; } catch (e) { console.warn(`Video encoding with ${hardwareAcceleration} does not work here: ${e.message}`); out.cancel().catch(() => {}); return false; } finally { clearTimeout(timer); }
}
async function encoder(o) {
  const first = settings.encoder === 'auto' ? 'prefer-hardware' : settings.encoder, key = [first, o.width, o.height, o.bitrate, o.fps].join(); if (worked.has(key)) return worked.get(key);
  for (const hardwareAcceleration of new Set([first, 'no-preference', 'prefer-software'])) if ((await canEncodeVideo('avc', { width: o.width, height: o.height, bitrate: o.bitrate, hardwareAcceleration })) && (await tryEncoder(o, hardwareAcceleration))) { worked.set(key, hardwareAcceleration); return hardwareAcceleration; }
  return null;
}
// frames: [{ f, cam, shot }] for anything other than a plain stretch of the open shot. open(shot) is called when the next shot begins.
export async function exportMp4(stage, { from = 0, to = frameCount(S.project), frames = null, open = null, bitrate = RATES.standard, handle = null, pass = 'full', depth = null, sound = true, onProgress, signal }) {
  const p = S.project, { width, height, fps } = p;
  const mix = sound ? mixer(soundPlan({ from, to, frames })) : { total: 0 }, hw = 'VideoEncoder' in window && (await encoder({ width, height, bitrate, fps })); if (!hw) throw new Error('H.264 video could not be encoded here. Update the graphics driver, or open the app in a current version of Chrome or Edge.');
  await modelsReady(p.layers.filter((l) => l.type === 'model' && l.opts.asset).map((l) => l.opts.asset));
  stage.sync();
  const total = frames ? frames.length : to - from; if (pass === 'depth' && frames && !frames[0].shot) { stage.only = frames[0].cam || null; const fs = frames.map((x) => x.f), r = stage.autoDepth(sceneTime(p, Math.min(...fs) / fps), sceneTime(p, Math.max(...fs) / fps)); stage.setDepthRange(r.near, r.far); } else if (pass === 'depth' && !frames) { const r = depth || stage.autoDepth(sceneTime(p, from / fps), sceneTime(p, (to - 1) / fps)); stage.setDepthRange(r.near, r.far); }
  const cv = document.createElement('canvas'); cv.width = width; cv.height = height;
  const g = cv.getContext('2d', { alpha: false });
  const stream = handle && (await handle.createWritable());
  const target = stream ? new StreamTarget(stream, { chunked: true }) : new BufferTarget();
  const out = new Output({ format: new Mp4OutputFormat({ fastStart: stream ? false : 'in-memory' }), target });
  const src = new CanvasSource(cv, { codec: 'avc', bitrate, keyFrameInterval: 1, hardwareAcceleration: hw });
  out.addVideoTrack(src, { frameRate: fps }); let snd = null, heard = 0;
  if (mix.total) { const codec = (await canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: 48000, bitrate: 192000 })) ? 'aac' : 'opus'; snd = new AudioBufferSource({ codec, bitrate: 192000 }); out.addAudioTrack(snd); }
  try {
    await out.start();
    let beat = performance.now(), shot = null;
    for (let i = 0; i < total; i++) {
      const x = frames?.[i], f = x ? x.f : from + i; if (x?.shot && x.shot !== shot) { await open(x.shot.i); shot = x.shot; if (pass === 'depth') { const r = stage.autoDepth(); stage.setDepthRange(r.near, r.far); } } stage.only = x?.cam || null;
      if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError');
      if (snd && i / fps >= heard) { const b = Math.min(total / fps, heard + 10); await snd.add(await mix.piece(heard, b)); heard = b; }
      stage.renderFrame(sceneTime(p, f / fps), g, width, height, pass);
      await src.add(i / fps, 1 / fps);
      if (performance.now() - beat > 60) { onProgress?.(i + 1, total, cv); await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); }); beat = performance.now(); }
    }
    await out.finalize(); onProgress?.(total, total, cv);
  } catch (e) { if (out.state !== 'finalized') await out.cancel().catch(() => {}); throw e; } finally { stage.only = null; }
  return stream ? null : new Blob([target.buffer], { type: 'video/mp4' });
}

// Frame-by-frame H.264 MP4 export through WebCodecs. Never real time, so no dropped frames.
import { Output, Mp4OutputFormat, BufferTarget, StreamTarget, CanvasSource, canEncodeVideo } from 'mediabunny';
import { S, outDur, sceneTime } from './model.js';
import { modelsReady } from './models3d.js';

export const frameCount = (p, shot = p) => Math.max(1, Math.ceil(outDur(shot) * p.fps - 1e-6)); // frames in the finished video, after any speed change
export const RATES = { draft: 4e6, standard: 10e6, high: 20e6 };

export async function exportMp4(stage, { from = 0, to = frameCount(S.project), bitrate = RATES.standard, handle = null, pass = 'full', depth = null, onProgress, signal }) {
  const p = S.project, { width, height, fps } = p;
  if (!('VideoEncoder' in window) || !(await canEncodeVideo('avc', { width, height, bitrate }))) throw new Error('This browser cannot encode H.264 video. Open the app in a current version of Chrome or Edge.');
  await modelsReady(p.layers.filter((l) => l.type === 'model' && l.opts.asset).map((l) => l.opts.asset));
  stage.sync();
  if (pass === 'depth') { const r = depth || stage.autoDepth(sceneTime(p, from / fps), sceneTime(p, (to - 1) / fps)); stage.setDepthRange(r.near, r.far); }
  const cv = document.createElement('canvas'); cv.width = width; cv.height = height;
  const g = cv.getContext('2d', { alpha: false });
  const stream = handle && (await handle.createWritable());
  const target = stream ? new StreamTarget(stream, { chunked: true }) : new BufferTarget();
  const out = new Output({ format: new Mp4OutputFormat({ fastStart: stream ? false : 'in-memory' }), target });
  const src = new CanvasSource(cv, { codec: 'avc', bitrate, keyFrameInterval: 1 });
  out.addVideoTrack(src, { frameRate: fps });
  try {
    await out.start();
    let beat = performance.now();
    for (let f = from; f < to; f++) {
      if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError');
      stage.renderFrame(sceneTime(p, f / fps), g, width, height, pass);
      await src.add((f - from) / fps, 1 / fps);
      if (performance.now() - beat > 60) { onProgress?.(f - from + 1, to - from, cv); await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); }); beat = performance.now(); }
    }
    await out.finalize(); onProgress?.(to - from, to - from, cv);
  } catch (e) { if (out.state !== 'finalized') await out.cancel().catch(() => {}); throw e; }
  return stream ? null : new Blob([target.buffer], { type: 'video/mp4' });
}

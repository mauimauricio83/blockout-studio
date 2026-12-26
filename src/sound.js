// Sound of the shots: decoding, playing along with the timeline, mixing for export, and recording.
// Sound clips are placed in seconds of the finished video, so a speed change in the scene never bends them.
import { S, outTime, outDur, clamp, eachShot } from './model.js';
import { getAsset } from './assets.js';
import { settings } from './settings.js';

const RATE = 48000; let ctx = null; const bufs = new Map();
const live = () => (ctx ||= new AudioContext({ sampleRate: RATE }));
export function buffer(asset) { // decoded sound of a file; also the sound of a video. Null when there is none.
  if (!bufs.has(asset)) bufs.set(asset, (async () => { const a = await getAsset(asset); if (!a) { bufs.delete(asset); return null; } try { return await live().decodeAudioData(await a.blob.arrayBuffer()); } catch { return null; } })()); return bufs.get(asset);
}
export function forgetSounds(keep) { for (const k of bufs.keys()) if (!keep.has(k)) bufs.delete(k); }
export async function peaks(asset) { // loudest value in each 1/100 second
  const b = await buffer(asset); if (!b) return null; if (b.peaks) return b.peaks; const n = Math.ceil(b.duration * 100), out = new Float32Array(n), step = b.sampleRate / 100;
  for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) { let m = out[i]; for (let j = Math.floor(i * step), e = Math.min(d.length, Math.floor((i + 1) * step)); j < e; j += 2) { const v = Math.abs(d[j]); if (v > m) m = v; } out[i] = m; } } return (b.peaks = out);
}
// final: what goes into files. Guide tracks are only heard in the app, and soloing one must not silence the export.
export const audible = (tracks, final = false) => { const list = final ? tracks.filter((t) => !t.guide) : tracks, solo = list.some((t) => t.solo); return list.filter((t) => t.clips.length && !t.mute && (!solo || t.solo)); };
export const hasSound = (d = S.project, final = false) => audible(d.audio || [], final).length > 0;
export const anySound = () => { let y = false; eachShot((d) => { y ||= hasSound(d, true); }); return y; };
export const guides = () => { let n = 0; eachShot((d) => { n += (d.audio || []).filter((t) => t.guide && t.clips.length).length; }); return n; };
// How loud a clip is where it is loud, turned into the volume that brings it to an even level without clipping.
export async function evenOut(c) {
  const b = await buffer(c.asset); if (!b) return null; const r = b.sampleRate, a = Math.floor(c.trim * r), z = Math.min(b.length, Math.floor((c.trim + c.len) * r)), step = Math.floor(r * 0.1), d = Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i)), blocks = []; let top = 0;
  for (let i = a; i < z; i += step) { let e = 0, n = 0; for (const x of d) for (let j = i; j < Math.min(z, i + step); j++) { e += x[j] * x[j]; n++; top = Math.max(top, Math.abs(x[j])); } blocks.push(e / n); }
  const most = Math.max(...blocks), loud = blocks.filter((e) => e > most * 0.01 && e > 1e-7); if (!loud.length) return null; const rms = Math.sqrt(loud.reduce((s, e) => s + e, 0) / loud.length); return clamp(Math.round(Math.min(0.1 / rms, 0.97 / top) * 100), 1, 400);
}
const shaped = (c) => c.lowCut > 0 || c.highCut > 0 || c.bass || c.treble || c.room > 0, TAIL = 2; // seconds that an echo rings on
let echo = null; function room() { // the echo of a room: noise that dies away. The same every time, so that exports repeat exactly.
  if (echo) return echo; const n = Math.round(RATE * 1.6); echo = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: RATE }); let seed = 11; for (let c = 0; c < 2; c++) { const d = echo.getChannelData(c); let low = 0; for (let i = 0; i < n; i++) { seed = (seed * 16807) % 2147483647; low += ((seed / 1073741823.5 - 1) - low) * 0.35; d[i] = low * Math.exp((-6.9 * i) / n) * Math.min(1, i / 400); } } return echo;
}
function balance(g, pan, to) { // turns one side down and leaves the other as it is
  if (!pan) return to; const a = g.createGain(), s = g.createChannelSplitter(2), m = g.createChannelMerger(2), l = g.createGain(), r = g.createGain(); a.channelCount = 2; a.channelCountMode = 'explicit'; l.gain.value = Math.min(1, 1 - pan / 100); r.gain.value = Math.min(1, 1 + pan / 100); a.connect(s); s.connect(l, 0); s.connect(r, 1); l.connect(m, 0, 0); r.connect(m, 0, 1); m.connect(to); return a;
}
function tone(g, c, to) {
  let end = balance(g, c.pan, to); const filt = (type, frequency, gain = 0) => { const f = g.createBiquadFilter(); f.type = type; f.frequency.value = frequency; f.gain.value = gain; f.connect(end); end = f; };
  if (c.room > 0) { const a = g.createGain(), dry = g.createGain(), wet = g.createGain(), v = g.createConvolver(); v.buffer = room(); dry.gain.value = 1 - c.room / 200; wet.gain.value = (c.room / 100) * 1.2; a.connect(dry); dry.connect(end); a.connect(v); v.connect(wet); wet.connect(end); end = a; }
  if (c.bass) filt('lowshelf', 200, c.bass); if (c.treble) filt('highshelf', 3500, c.treble); if (c.lowCut > 0) { filt('highpass', c.lowCut); filt('highpass', c.lowCut); } if (c.highCut > 0) { filt('lowpass', Math.min(c.highCut, RATE / 2 - 1)); filt('lowpass', Math.min(c.highCut, RATE / 2 - 1)); } return end;
}
const level = (c, x) => { const a = c.fi > 0 ? clamp(x / c.fi, 0, 1) : 1, b = c.fo > 0 ? clamp((c.len - x) / c.fo, 0, 1) : 1; return Math.min(a, b) * (c.gain / 100); }; // x: seconds into the clip
// Puts everything between two times of the shot onto an audio graph. at: when `from` sounds, on the graph's own clock.
function schedule(g, dest, tracks, from, to, at, get, final) {
  const made = []; for (const t of audible(tracks, final)) { const out = balance(g, t.pan, dest); for (const c of t.clips) {
    const a = Math.max(from, c.t), b = Math.min(to, c.t + c.len); if (b - a < 1e-4) continue; const buf = get(c.asset); if (!buf) continue; const n = g.createBufferSource(), v = g.createGain(), T = (x) => Math.max(0, at + x - from); n.buffer = buf; n.connect(v); v.connect(tone(g, c, out));
    v.gain.setValueAtTime(level(c, a - c.t) * (t.gain / 100), T(a)); for (const x of [c.fi, c.len - c.fo, c.len].map((x) => c.t + x).filter((x) => x > a + 1e-6 && x <= b + 1e-6).sort((x, y) => x - y)) v.gain.linearRampToValueAtTime(level(c, x - c.t) * (t.gain / 100), T(x));
    n.start(T(a), c.trim + a - c.t, b - a); made.push(n);
  } } return made;
}

// ---- playing along ----
let run = null, serial = 0;
export function startSound(from) { // from: seconds of the finished video
  stopSound(); const p = S.project; if (!hasSound(p)) return; const id = ++serial, t0 = performance.now(), g = live(); run = { id, nodes: [] }; g.resume();
  Promise.all([...new Set(audible(p.audio).flatMap((t) => t.clips.map((c) => c.asset)))].map(async (a) => [a, await buffer(a)])).then((list) => { if (run?.id !== id) return; const m = new Map(list), now = from + (performance.now() - t0) / 1000 + 0.02; run.nodes = schedule(g, g.destination, p.audio, now, outDur(p), g.currentTime + 0.02, (a) => m.get(a)); });
}
export function stopSound() { if (!run) return; for (const n of run.nodes) try { n.stop(); } catch { /* not started yet */ } run = null; }
export const resound = () => { if (S.playing) startSound(outTime(S.project, S.t)); };
export function warm() { for (const t of S.project.audio) for (const c of t.clips) buffer(c.asset); } // decode ahead, so that Play starts at once

// ---- mixing ----
// plan: [{ at, len, from, tracks }] in seconds: which piece of which shot sounds when in the file. Mixed a piece at a time, so length does not matter.
export function mixer(plan) {
  const total = plan.length ? Math.max(...plan.map((x) => x.at + x.len)) : 0, clips = plan.flatMap((x) => audible(x.tracks, true).flatMap((t) => t.clips)), lead = clips.some(shaped) ? TAIL : 0; let m = null;
  return { total, async piece(a, b) {
    if (!m) m = new Map(await Promise.all([...new Set(clips.map((c) => c.asset))].map(async (k) => [k, await buffer(k)])));
    const a0 = Math.max(0, a - lead), g = new OfflineAudioContext(2, Math.max(1, Math.round((b - a0) * RATE)), RATE); for (const x of plan) { const u = Math.max(a0, x.at), v = Math.min(b, x.at + x.len); if (v > u) schedule(g, g.destination, x.tracks, x.from + u - x.at, x.from + v - x.at, u - a0, (k) => m.get(k), true); } const r = await g.startRendering(), skip = Math.round((a - a0) * RATE); if (!skip) return r;
    const o = new AudioBuffer({ length: r.length - skip, numberOfChannels: 2, sampleRate: RATE }); for (let c = 0; c < 2; c++) o.copyToChannel(r.getChannelData(c).subarray(skip), c); return o; // echoes carry over from the piece before
  } };
}
// Frames of a video to a plan. Where the picture stands still, there is silence.
export function planOf(frames, fps, tracksFor) {
  const out = []; for (const [i, x] of frames.entries()) { const was = frames[i - 1], r = out[out.length - 1], tr = tracksFor(x); if (r && was && x.f === was.f + 1 && x.shot === was.shot && r.tracks === tr) { r.n++; continue; } if (was && x.f === was.f && x.shot === was.shot) continue; const next = frames[i + 1]; if (next && next.f === x.f && next.shot === x.shot) continue; out.push({ at: i / fps, from: x.f / fps, n: 1, tracks: tr }); }
  return out.map((r) => ({ ...r, len: r.n / fps })).filter((r) => audible(r.tracks || [], true).length);
}
export function wav(b) { // 16-bit WAV of an AudioBuffer
  const n = b.length, ch = b.numberOfChannels, v = new DataView(new ArrayBuffer(44 + n * ch * 2)), str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0))), d = Array.from({ length: ch }, (_, c) => b.getChannelData(c));
  str(0, 'RIFF'); v.setUint32(4, 36 + n * ch * 2, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true); v.setUint32(24, b.sampleRate, true); v.setUint32(28, b.sampleRate * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * ch * 2, true);
  for (let i = 0, o = 44; i < n; i++) for (let c = 0; c < ch; c++, o += 2) v.setInt16(o, Math.round(clamp(d[c][i], -1, 1) * 32767), true); return new Blob([v.buffer], { type: 'audio/wav' });
}
export async function mixWav(plan, total) { const m = mixer(plan); return wav(await m.piece(0, total)); }

// ---- recording ----
export async function microphones() { try { return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput' && d.deviceId !== 'communications'); } catch { return []; } }
export async function openMic(onLevel) {
  const want = settings.mic, get = (id) => navigator.mediaDevices.getUserMedia({ audio: { ...(id && { deviceId: { exact: id } }), echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); let st;
  try { st = await get(want).catch((e) => { if (want && e.name === 'OverconstrainedError') return get(''); throw e; }); } catch (e) { throw new Error(e.name === 'NotFoundError' ? 'No microphone was found. Connect one and try again.' : e.name === 'NotAllowedError' ? 'The microphone is blocked. Allow desktop apps to use it in the privacy settings of this computer.' : `The microphone could not be opened. ${e.message}`); }
  const g = live(); await g.resume(); const src = g.createMediaStreamSource(st), an = g.createAnalyser(); an.fftSize = 1024; src.connect(an); const d = new Float32Array(1024), beat = setInterval(() => { an.getFloatTimeDomainData(d); let m = 0; for (const x of d) m = Math.max(m, Math.abs(x)); onLevel?.(m); }, 60); let rec = null, bits = [];
  return {
    start: () => new Promise((ok, no) => { bits = []; rec = new MediaRecorder(st, { audioBitsPerSecond: 256000 }); rec.ondataavailable = (e) => bits.push(e.data); rec.onerror = (e) => no(e.error || new Error('Recording failed.')); rec.onstart = () => ok(); rec.start(); }),
    // Returns the recording as a WAV file, without the delay that sound card and microphone add.
    stop: async () => { await new Promise((ok) => { rec.onstop = ok; rec.stop(); }); const b = await g.decodeAudioData(await new Blob(bits, { type: rec.mimeType }).arrayBuffer()), lag = Math.min(0.4, (g.outputLatency || 0) + (st.getAudioTracks()[0]?.getSettings().latency || 0)), skip = Math.min(b.length - 1, Math.round(lag * b.sampleRate)), out = g.createBuffer(b.numberOfChannels, b.length - skip, b.sampleRate); for (let c = 0; c < b.numberOfChannels; c++) out.copyToChannel(b.getChannelData(c).subarray(skip), c); return { blob: wav(out), dur: out.duration }; },
    close: () => { clearInterval(beat); src.disconnect(); st.getTracks().forEach((t) => t.stop()); },
  };
}
export async function beep(high) { const g = live(); await g.resume(); const o = g.createOscillator(), v = g.createGain(); o.frequency.value = high ? 1320 : 880; v.gain.setValueAtTime(0.15, g.currentTime); v.gain.exponentialRampToValueAtTime(0.001, g.currentTime + 0.12); o.connect(v); v.connect(g.destination); o.start(); o.stop(g.currentTime + 0.13); }

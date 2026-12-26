// The sound workspace: the picture flattened into one strip, and below it the sound tracks.
import { S, uid, clamp, edited, emit, setTime, outTime, sceneTime, outDur, addToBin, cuts, lastT } from './model.js';
import { h, drag, menu, numField, pickFiles, toast } from './dom.js';
import { peaks, openMic, beep } from './sound.js';
import { importFiles, ACCEPT } from './bin.js';
import { putAsset } from './assets.js';
import { settings } from './settings.js';

const COLORS = ['#5fa8a0', '#a08fd0', '#c9a55c', '#7fa9dc', '#cf8f7a', '#93b77f'], newTrack = (n) => ({ id: uid(), name: `Track ${n}`, gain: 100, pan: 0, guide: false, mute: false, solo: false, clips: [] });
export class Desk {
  constructor(host, io) {
    this.host = host; this.io = io; this.t0 = 0; this.pps = 0; this.sel = null; this.arm = null; this.up = []; this.rec = null; this.pics = [];
    this.ruler = h('canvas', { class: 'ruler', 'aria-label': 'Time ruler' }); this.strip = h('canvas', { class: 'strip', 'aria-label': 'Picture' }); this.rows = h('div', { class: 'rows' }); this.head = h('div', { class: 'phead' }); this.bar = h('i'); this.hs = h('div', { class: 'hs' }, this.bar);
    host.append(h('div', { class: 'thead' }, h('div', { class: 'tl' }, h('span', { class: 'cap' }, 'Seconds of the finished video')), this.ruler), h('div', { class: 'tfix' }, h('div', { class: 'trow srow' }, h('div', { class: 'tl' }, h('span', { class: 'fixn' }, 'Picture')), h('div', { class: 'tr' }, this.strip))), h('div', { class: 'tscroll' }, this.rows), h('div', { class: 'pover' }, this.head), h('div', { class: 'tfoot' }, h('div', { class: 'tl' }), this.hs));
    const seek = (e) => { emit('stop'); const go = (ev) => this.go(this.at(ev.clientX)); go(e); drag(e, go); }; this.ruler.addEventListener('pointerdown', seek); this.strip.addEventListener('pointerdown', seek);
    this.hs.addEventListener('pointerdown', (e) => { const a = this.t0, w = this.hs.clientWidth; drag(e, (_, dx) => { this.t0 = a + (dx / w) * this.span(); this.layout(); }); });
    host.addEventListener('wheel', (e) => { if (e.ctrlKey || e.metaKey || e.altKey) { e.preventDefault(); this.zoom(Math.exp(-e.deltaY * 0.0015), e.clientX); } else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) { e.preventDefault(); this.t0 += (e.deltaX || e.deltaY) / this.pps; this.layout(); } }, { passive: false });
    new ResizeObserver(() => this.layout()).observe(host);
  }
  get on() { return !this.host.hidden; }
  get tracks() { return S.project.audio; }
  get width() { return Math.max(50, this.ruler.clientWidth); }
  dur() { return outDur(S.project); }
  span() { return this.dur() * 1.03; }
  minPps() { return (this.width - 14) / this.span(); }
  x(t) { return 7 + (t - this.t0) * this.pps; }
  at(cx) { return this.t0 + (cx - this.ruler.getBoundingClientRect().left - 7) / this.pps; }
  now() { return outTime(S.project, S.t); }
  go(o) { setTime(sceneTime(S.project, clamp(o, 0, this.dur()))); }
  zoom(k, cx) { const c = cx ?? this.ruler.getBoundingClientRect().left + this.x(this.now()), t = this.at(c); this.pps = clamp(this.pps * k, this.minPps(), 800); this.t0 += t - this.at(c); this.layout(); }
  fit() { this.pps = 0; this.t0 = 0; this.layout(); }
  find(id = this.sel) { for (const t of this.tracks) for (const c of t.clips) if (c.id === id) return { t, c }; return null; }

  addTrack(name) { const t = newTrack(this.tracks.length + 1); if (name) t.name = name; this.tracks.push(t); return t; }
  // Puts a sound (or the sound of a clip) on a track. Without a track it goes on the first one with room.
  place(item, t = this.now(), track = null) {
    const c = { id: uid(), asset: item.asset, name: item.name, dur: item.dur, t: Math.max(0, t), trim: 0, len: item.dur, gain: 100, pan: 0, fi: 0, fo: 0, bass: 0, treble: 0, lowCut: 0, highCut: 0, room: 0 }, free = (k) => !k.clips.some((x) => x.t < c.t + c.len - 1e-3 && c.t < x.t + x.len - 1e-3); track ||= this.tracks.find(free) || this.addTrack(); track.clips.push(c); track.clips.sort((a, b) => a.t - b.t); this.sel = c.id; return c;
  }
  async bring(files, t, track) { const list = await importFiles(files); let at = t ?? this.now(); for (const x of list) { if (!x.dur || x.kind === 'image') { toast(`${x.name} has no sound. It is in the bin.`, true); continue; } const c = this.place(x, at, track); at = c.t + c.len; } if (list.length) edited(); }
  async pick() { const f = await pickFiles(`${ACCEPT.audio},${ACCEPT.video}`, true); if (f.length) this.bring(f); }

  build() {
    if (!this.on) return; this.up = []; this.views = []; if (this.sel && !this.find()) this.sel = null; if (!this.tracks.some((t) => t.id === this.arm)) this.arm = this.tracks[0]?.id || null;
    this.rows.replaceChildren(...this.tracks.map((t, i) => this.row(t, i)), this.tracks.length ? '' : h('div', { class: 'empty' }, 'No sound yet. Import sounds, drag them here from the bin, or record your voice while the shot plays. Everything on these tracks is heard on playback and goes into the exported video, except tracks marked as guide.')); this.layout(); this.redraw();
  }
  row(t, i) {
    const b = (key, l, title) => h('button', { class: 'eb sq' + (t[key] ? ' on' : ''), title, 'aria-label': `${title}: ${t.name}`, 'aria-pressed': t[key], onclick: () => { t[key] = !t[key]; edited(); } }, l), nm = h('span', { class: 'nm', title: 'Click for its settings, double-click to rename', onclick: (e) => { if (e.detail < 2) { this.arm = t.id; this.sel = null; this.build(); this.io.props(true); } }, ondblclick: () => this.rename(t, nm) }, t.name), tr = h('div', { class: 'tr' }), arm = h('button', { class: 'eb sq rec' + (this.arm === t.id ? ' on' : ''), title: 'Record onto this track', 'aria-label': `Record onto ${t.name}`, 'aria-pressed': this.arm === t.id, onclick: () => { this.arm = t.id; this.build(); } }, '●');
    for (const c of t.clips) { const el = h('div', { class: 'bar aud' + (this.sel === c.id ? ' sel' : '') + (t.mute ? ' mute' : '') + (t.guide ? ' guide' : ''), style: `--c:${COLORS[i % COLORS.length]}`, title: `${c.name}. Drag to move, drag its ends to trim.`, 'data-id': c.id }, h('canvas'), h('span', {}, c.name), h('u', { class: 'ha' }), h('u', { class: 'hb' })); el.addEventListener('pointerdown', (e) => { if (!e.button) this.drag(e, t, c); }); el.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); this.select(c.id); this.menu(e, t, c); }); tr.append(el); this.views.push({ c, el, cv: el.firstChild }); }
    tr.addEventListener('pointerdown', (e) => { if (e.target === tr && !e.button) { this.select(null); emit('stop'); this.go(this.at(e.clientX)); } });
    return h('div', { class: 'trow arow2' + (this.arm === t.id ? ' armed' : ''), 'data-track': t.id }, h('div', { class: 'tl' }, arm, b('guide', 'G', 'Guide only: heard here, left out of exports'), b('mute', 'M', 'Mute'), b('solo', 'S', 'Hear only this track'), nm, numField({ get: () => t.gain, set: (v) => { t.gain = v; }, done: edited, step: 0.5, min: 0, max: 400, unit: '%', label: `Volume of ${t.name}` }, this.up), h('button', { class: 'ib', title: 'Remove track', 'aria-label': `Remove ${t.name}`, onclick: () => { S.project.audio = this.tracks.filter((x) => x !== t); edited(); } }, '✕')), tr);
  }
  rename(t, el) { const i = h('input', { class: 'txt', value: t.name, 'aria-label': 'Track name' }); el.replaceChildren(i); i.focus(); i.select(); let done = false; const f = (ok) => { if (done) return; done = true; if (ok && i.value.trim()) t.name = i.value.trim(); edited(); this.build(); }; i.addEventListener('blur', () => f(true)); i.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') f(true); if (e.key === 'Escape') f(false); }); }
  select(id) { this.sel = id; this.views.forEach((v) => v.el.classList.toggle('sel', v.c.id === id)); this.io.props(!!id); }
  menu(e, t, c) {
    const o = this.now(), inside = o > c.t + 0.02 && o < c.t + c.len - 0.02;
    menu(e.clientX, e.clientY, [{ label: 'Split at playhead', disabled: !inside, run: () => this.split() }, { label: 'Start at playhead', run: () => { c.t = o; edited(); } }, { label: 'Duplicate', key: 'Ctrl+D', run: () => this.double() }, '-', { label: 'Delete', key: 'Del', run: () => this.del() }]);
  }
  split() { const f = this.find(), o = this.now(); if (!f || o <= f.c.t + 0.02 || o >= f.c.t + f.c.len - 0.02) return toast('Select a sound and put the playhead inside it to split it.'); const { t, c } = f, d = { ...c, id: uid(), t: o, trim: c.trim + o - c.t, len: c.t + c.len - o, fi: 0 }; c.len = o - c.t; c.fo = 0; t.clips.splice(t.clips.indexOf(c) + 1, 0, d); this.sel = d.id; edited(); }
  double() { const f = this.find(); if (!f) return; const d = { ...f.c, id: uid(), t: f.c.t + f.c.len }; f.t.clips.push(d); this.sel = d.id; edited(); }
  del() { const f = this.find(); if (!f) return false; f.t.clips = f.t.clips.filter((c) => c !== f.c); this.sel = null; edited(); return true; }
  key(e, k, c) { if (k === 'delete' || k === 'backspace') this.del(); else if (c && k === 'd') e.shiftKey ? this.split() : this.double(); else if (k === 'escape') this.select(null); else return ['a', 'p', 'r', 's', 't', 'u', 'f9', '[', ']', 'v', 'c', 'j', 'k', 'f'].includes(k) && !(c && k === 's'); return true; }
  snap(v, but) { const near = [0, this.now(), this.dur(), ...cuts(S.project).map((s) => outTime(S.project, s.a)), ...this.tracks.flatMap((t) => t.clips.filter((c) => c !== but).flatMap((c) => [c.t, c.t + c.len]))].reduce((b, x) => (Math.abs(x - v) < Math.abs(b - v) ? x : b), 1e9); return Math.abs(near - v) * this.pps < 7 ? near : v; }
  drag(e, t, c) {
    e.stopPropagation(); this.select(c.id); const side = e.target.classList.contains('ha') ? 'in' : e.target.classList.contains('hb') ? 'out' : 'move', a = { ...c }; let home = t;
    drag(e, (m, dx) => {
      const d = dx / this.pps; if (side === 'in') { const v = clamp(this.snap(a.t + d, c), Math.max(0, a.t - a.trim), a.t + a.len - 0.02); c.t = v; c.trim = a.trim + v - a.t; c.len = a.len - (v - a.t); } else if (side === 'out') c.len = clamp(this.snap(a.t + a.len + d, c) - a.t, 0.02, a.dur - a.trim); else {
        const s = this.snap(a.t + d, c), z = this.snap(a.t + a.len + d, c) - a.len; c.t = Math.max(0, s !== a.t + d ? s : z);
        const r = document.elementFromPoint(m.clientX, m.clientY)?.closest('.arow2'), to = r && this.tracks.find((x) => x.id === r.dataset.track); if (to && to !== home) { home.clips = home.clips.filter((x) => x !== c); to.clips.push(c); home = to; const v = this.views.find((x) => x.c === c); r.querySelector('.tr').append(v.el); }
      } this.layout(); this.io.vals();
    }, (_, mv) => { if (mv) { home.clips.sort((x, y) => x.t - y.t); edited(); } });
  }

  layout() {
    if (!this.on || !S.project || !this.host.clientWidth) return; const w = this.width; if (!this.pps || this.pps < this.minPps()) this.pps = this.minPps(); const vis = (w - 14) / this.pps; this.t0 = clamp(this.t0, 0, Math.max(0, this.span() - vis)); this.bar.style.left = (this.t0 / this.span()) * 100 + '%'; this.bar.style.width = Math.min(100, (vis / this.span()) * 100) + '%';
    this.drawRuler(); this.drawStrip(); for (const v of this.views || []) this.clip(v); this.time();
  }
  clip({ c, el, cv }) {
    const a = this.x(c.t), w = Math.max(3, c.len * this.pps), W = this.width; el.style.left = a + 'px'; el.style.width = w + 'px'; const from = Math.max(0, -a), to = Math.min(w, W - a); if (to <= from) return; cv.style.left = from + 'px'; const d = devicePixelRatio || 1, n = Math.ceil(to - from), H = 44; const W2 = Math.round(n * d), job = (cv.job = {}); cv.width = W2; cv.height = H * d; cv.style.width = n + 'px'; const g = cv.getContext('2d'); g.scale(d, d);
    peaks(c.asset).then((p) => {
      if (cv.job !== job) return; g.clearRect(0, 0, n, H); if (!p) { g.fillStyle = '#0008'; g.fillText('No sound in this file, or the file is missing', 16, 36); return; } g.fillStyle = '#0009'; for (let i = 0; i < n; i++) { const s = c.trim + (from + i) / this.pps, e = s + 1 / this.pps; let m = 0; for (let j = Math.floor(s * 100); j <= Math.floor(e * 100); j++) m = Math.max(m, p[j] || 0); const x = s - c.trim, f = Math.min(c.fi ? clamp(x / c.fi, 0, 1) : 1, c.fo ? clamp((c.len - x) / c.fo, 0, 1) : 1) * (c.gain / 100), q = Math.min(1, m * f) ** 0.7 * 15; g.fillRect(i, 28 - q, 1, Math.max(0.6, q * 2)); }
      g.strokeStyle = '#fffb'; g.beginPath(); if (c.fi) { g.moveTo(-from, H); g.lineTo(c.fi * this.pps - from, 13); } if (c.fo) { g.moveTo((c.len - c.fo) * this.pps - from, 13); g.lineTo(w - from, H); } g.stroke();
    });
  }
  drawRuler() {
    const c = this.ruler, d = devicePixelRatio || 1, w = this.width, H = c.clientHeight, g = c.getContext('2d'); c.width = w * d; c.height = H * d; g.scale(d, d); g.fillStyle = '#262626'; g.fillRect(0, 0, w, H); g.fillStyle = '#3a3a3a'; g.fillRect(this.x(0), H - 4, this.dur() * this.pps, 4);
    const st = [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600].find((s) => s * this.pps >= 62) || 1200; g.font = '10px "Segoe UI", sans-serif'; g.fillStyle = '#b8b8b8'; g.strokeStyle = '#9a9a9a'; g.beginPath(); for (let i = Math.floor(this.t0 / st); i * st <= this.t0 + w / this.pps; i++) { const t = i * st, x = Math.round(this.x(t)) + 0.5; if (t < 0) continue; g.moveTo(x, H - 15); g.lineTo(x, H - 4); g.fillText(st < 1 ? `${+t.toFixed(2)}s` : t >= 60 ? `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}` : `${Math.round(t)}s`, x + 3, 11); } g.stroke();
  }
  // The picture as one strip of small frames.
  redraw() { const p = S.project, key = JSON.stringify([p.layers, p.lines, p.width, p.height, p.duration, p.cur, p.id]); if (key === this.shown) return; this.shown = key; this.pics = []; clearTimeout(this.soon); this.soon = setTimeout(() => this.drawStrip(), 60); }
  drawStrip() {
    const c = this.strip, d = devicePixelRatio || 1, w = this.width, H = 52, p = S.project, g = c.getContext('2d'), tw = Math.max(24, Math.round((H * p.width) / p.height)); c.width = w * d; c.height = H * d; g.scale(d, d); g.fillStyle = '#1a1a1a'; g.fillRect(0, 0, w, H); const D = this.dur(), end = this.x(D);
    g.save(); g.beginPath(); g.rect(this.x(0), 0, end - this.x(0), H); g.clip(); let made = 0, more = false; const at = tw / this.pps;
    for (let i = Math.max(0, Math.floor(this.t0 / at)); this.x(i * at) < Math.min(w, end); i++) { const o = i * at, key = o.toFixed(2); let q = this.pics[key]; if (!q) { if (S.playing || made > 5) { more = true; continue; } q = this.pics[key] = document.createElement('canvas'); q.width = tw * 2; q.height = H * 2; this.io.stage.renderFrame(sceneTime(p, Math.min(o + at * 0.1, D - 0.5 / p.fps)), q.getContext('2d', { alpha: false }), q.width, q.height, 'clean'); made++; } g.drawImage(q, this.x(o), 0, tw, H); }
    g.restore(); if (made) emit('redraw'); if (more && !S.playing) { clearTimeout(this.soon); this.soon = setTimeout(() => this.drawStrip(), 30); }
    for (const s of cuts(p).slice(1)) { const x = Math.round(this.x(outTime(p, s.a))); g.fillStyle = '#111'; g.fillRect(x - 3, 0, 6, H); g.fillStyle = '#fff'; g.fillRect(x - 1, 0, 2, H); }
  }
  time() { if (!this.on) return; const x = this.x(this.now()); if (S.playing && (x > this.width - 6 || x < 0)) { const was = this.t0; this.t0 = this.now(); if (!this.busy) { this.busy = true; this.layout(); this.busy = false; } if (this.t0 !== was) return; } this.head.style.display = x < -2 || x > this.width + 2 ? 'none' : ''; this.head.style.transform = `translateX(${x}px)`; }

  // ---- recording ----
  async record(btn) {
    if (this.rec) return this.rec.finish(); const track = this.tracks.find((t) => t.id === this.arm) || this.addTrack('Voice'), lamp = h('i', { class: 'meter' }, h('b')), box = h('div', { class: 'recbox', role: 'status' }, h('span', {}, 'Opening the microphone…'), lamp); document.body.append(box); const say = (s) => { box.firstChild.textContent = s; }; let mic = null, over = false, halt = () => {}; emit('stop'); const home = S.slot, shot = S.project.cur;
    this.rec = { finish: () => { over = true; halt(); } }; btn.classList.add('on'); btn.textContent = '■ Stop';
    try {
      mic = await openMic((m) => { lamp.firstChild.style.width = Math.min(100, Math.sqrt(m) * 100) + '%'; lamp.classList.toggle('hot', m > 0.97); });
      if (S.t >= lastT() - 1e-6) setTime(0); for (let i = settings.count; i > 0 && !over; i--) { say(`Recording starts in ${i}…`); beep(i === 1); await new Promise((r) => { const w = setTimeout(r, 1000); halt = () => { clearTimeout(w); r(); }; }); } if (over) return;
      const from = this.now(); await mic.start(); say(`Recording onto ${track.name}. Wear headphones so that other sounds are not recorded again.`); await new Promise((ok) => { halt = ok; this.io.play(ok); }); emit('stop'); const r = await mic.stop(); if (S.slot !== home || S.project.cur !== shot) throw new Error('The shot was closed while recording.'); if (r.dur < 0.15) return;
      const now = new Date(), name = `Recording ${now.getHours()}.${String(now.getMinutes()).padStart(2, '0')}.${String(now.getSeconds()).padStart(2, '0')}.wav`, asset = await putAsset(new File([r.blob], name, { type: 'audio/wav' }), name, 'audio'), item = addToBin({ asset, name, kind: 'audio', use: 'recording', dur: r.dur }); if (!this.tracks.includes(track)) this.tracks.push(track); this.place(item, from, track); edited(); toast(`${name} is on ${track.name}, and in the bin.`);
    } catch (e) { emit('stop'); toast(e.message, true); } finally { mic?.close(); box.remove(); this.rec = null; btn.classList.remove('on'); btn.textContent = '● Record'; this.build(); }
  }
}

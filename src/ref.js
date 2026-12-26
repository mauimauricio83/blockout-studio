// Reference panel: a guide clip that follows the timeline, finished takes on the cuts, and pinned start and end frames. Nothing here is ever part of an export.
import { S, refAt, refEnd, edited, emit, clamp, commit, speedAt, takeAt, takeTime, pinAt, spanOf, binOf } from './model.js';
import { h, numField, check, toast, select, pickFiles } from './dom.js';
import { getAsset } from './assets.js';
import { clipCuts, cutTimes, scanning, share, partsDialog } from './parts.js';
import { importFiles, useAsClip, placeTake, pinFrame, versions, spotName, findFile, ACCEPT } from './bin.js';

const NEW = '+';
const load = (url) => new Promise((ok, no) => { const v = document.createElement('video'); v.preload = 'auto'; v.playsInline = true; v.src = url; v.onloadeddata = () => (v.videoWidth ? ok(v) : no(new Error('This file has sound but no video.'))); v.onerror = () => no(new Error('This clip cannot be played here.')); });
export class Reference {
  constructor(host) {
    this.host = host; this.up = []; this.pool = new Map(); this.takes = true; this.key = '';
    this.top = h('div', { class: 'rtop' }); this.screen = h('div', { class: 'rscreen' }); this.ctl = h('div', { class: 'rctl' }); host.append(this.top, this.screen, this.ctl);
  }
  get clip() { return S.project.ref; }
  get video() { return this.pool.get(this.cur?.x.asset)?.v || null; }
  get missing() { return this.pool.get(this.cur?.x.asset)?.state === 'missing'; }
  async use(file) {
    const [item] = await importFiles([file]); if (!item) return; if (item.kind !== 'video') return toast('This file has sound but no video. It is in the bin.', true);
    this.choose(item); toast(`${file.name} is now your reference clip.`);
  }
  choose(item) { useAsClip(item); const r = S.project.ref; edited(); if (r.dur <= 300 && !r.cuts) this.scan(r, S.slot); return r; }
  // Looks for cuts in the background, so that they are known before anything is captured.
  async scan(r, slot) {
    const job = clipCuts(r); if (this.cutb) this.cutb.textContent = 'Looking for cuts…'; const c = await job.catch(() => null); if (S.slot !== slot || this.clip?.asset !== r.asset) return; share(r.asset); commit(); this.build(); emit('values'); const n = cutTimes(this.clip).length;
    if (c && n && !document.querySelector('dialog')) toast(`Found ${n === 1 ? '1 cut' : `${n} cuts`} in ${r.name}. Choose “${n === 1 ? '1 cut' : `${n} cuts`}…” below the clip to split it into its parts.`);
  }
  drop(id) { const e = this.pool.get(id); if (!e) return; this.pool.delete(id); if (e.v) { e.v.pause(); e.v.removeAttribute('src'); e.v.load(); e.v.remove(); } e.img?.remove(); if (e.url) URL.revokeObjectURL(e.url); }
  async fetch(id, kind) {
    const e = { id, kind, state: 'loading', want: null, busy: false }; this.pool.set(id, e); const a = await getAsset(id); let el = null;
    if (a) { e.url = URL.createObjectURL(a.blob); try { if (kind === 'image') { el = new Image(); el.src = e.url; await el.decode(); } else el = await load(e.url); } catch { el = null; } }
    if (this.pool.get(id) !== e) { if (e.url) URL.revokeObjectURL(e.url); return; } e.state = el ? 'ok' : 'missing'; if (kind === 'image') e.img = el; else e.v = el;
    if (e.v) e.v.addEventListener('seeked', () => { e.busy = false; if (e.want != null && Math.abs(e.want - e.v.currentTime) > 0.002 && e.v.paused) this.seek(e, e.want); emit('redraw'); });
    this.build(); this.time(); emit('redraw');
  }
  sync() { // after any project change: load the files this shot needs, then refresh the controls
    const p = S.project, need = new Map([...(p.ref ? [[p.ref.asset, 'video']] : []), ...p.takes.map((x) => [x.asset, 'video']), ...p.frames.map((x) => [x.asset, 'image'])]);
    for (const id of [...this.pool.keys()]) if (!need.has(id)) this.drop(id); for (const [id, kind] of need) if (!this.pool.has(id)) this.fetch(id, kind);
    if (p.ref) share(p.ref.asset); this.cur = this.pick(); this.build(); this.time(); emit('redraw');
  }
  relinked(id) { if (this.pool.has(id)) { this.drop(id); this.sync(); } }
  // What belongs to the playhead: a pinned frame, else the take on this cut, else the reference clip.
  pick() {
    const p = S.project, t = S.t; if (this.takes) { const f = !S.playing && pinAt(p, t); if (f) return { what: 'frame', x: f, at: 0 }; const k = takeAt(p, t); if (k) return { what: 'take', x: k, at: takeTime(p, k, t) }; }
    return p.ref ? { what: 'clip', x: p.ref, at: refAt(p.ref, t, p.duration) } : null;
  }
  async another(what, x) {
    const [f] = await pickFiles(what === 'frame' ? ACCEPT.image : ACCEPT.video); if (!f) return this.build(); const [item] = await importFiles([f]); if (!item) return this.build(); this.change(what, x, item);
  }
  change(what, x, item) {
    if (what === 'clip') return void this.choose(item); if (item.kind !== (what === 'frame' ? 'image' : 'video')) return toast('This file is of another kind. It is in the bin.', true);
    const s = x.cam ? spanOf(S.project, x) : null; if (what === 'take') placeTake(item, s); else pinFrame(item, x.slot, s, x.t); edited();
  }
  build() {
    const p = S.project, c = this.cur, e = c && this.pool.get(c.x.asset), x = c?.x; this.up = []; this.key = c ? c.what + (x.id || '') + x.asset : ''; this.cutb = null; const extra = p.takes.length + p.frames.length;
    const all = p.bin.filter((b) => b.kind === (c?.what === 'frame' ? 'image' : 'video')), mine = c?.what === 'take' ? versions(x.cam ? { cam: { id: x.cam }, k: x.k } : null) : [], rest = all.filter((b) => !mine.includes(b));
    const opts = [...mine.map((b, i) => [b.asset, `Version ${i + 1}: ${b.name}`]), ...rest.map((b) => [b.asset, b.name]), [NEW, c?.what === 'frame' ? 'Another picture…' : 'Another file…']];
    const chooser = c && select(opts, x.asset, (v) => (v === NEW ? this.another(c.what, x) : this.change(c.what, x, p.bin.find((b) => b.asset === v))), 'File shown here');
    this.top.replaceChildren(c ? h('span', { class: 'rwhat' }, c.what === 'clip' ? 'Reference clip' : c.what === 'take' ? `Take, ${spotName(x)}` : x.slot === 'at' ? 'Pinned frame' : `${x.slot === 'start' ? 'Start' : 'End'} frame, ${spotName(x)}`) : '', chooser || '', extra && p.ref ? check('Takes', this.takes, (v) => { this.takes = v; this.cur = this.pick(); this.build(); this.time(); emit('redraw'); }) : ''); this.top.hidden = !c;
    if (!c || e?.state !== 'ok') {
      const lost = e?.state === 'missing', later = !c && extra;
      this.screen.replaceChildren(h('div', { class: 'empty' }, h('p', {}, later ? 'No take or frame at this time.' : !c ? 'Play a video alongside the timeline to match its timing and staging, or lay finished takes over their cuts. Nothing here is ever exported.' : lost ? `${x.name} is not stored on this computer. Choose the file again to reconnect it.` : 'Loading…'), !c && !later && h('button', { class: 'pri', onclick: () => this.another('clip') }, 'Open video clip…'), lost && h('button', { onclick: () => findFile(binOf(x.asset)) }, 'Find file…')));
      this.ctl.replaceChildren(c ? this.buttons(c, lost) : ''); return;
    }
    const el = e.v || e.img; if (el.parentNode !== this.screen) this.screen.replaceChildren(el, this.off = h('span', { class: 'roff' }, 'Outside the clip'));
    const n = (label, get, set, o) => h('div', { class: 'row' }, h('span', { class: 'rl' }, label), h('span', { class: 'vals' }, numField({ get, set: (v) => { set(v); emit('refvals'); }, done: edited, label, ...o }, this.up)));
    const s = h('input', { type: 'range', min: 5, max: 100, step: 'any', value: String(x.opacity), 'aria-label': 'Overlay opacity', oninput: () => { x.opacity = +s.value; emit('redraw'); }, onchange: commit }), vid = c.what !== 'frame';
    this.ctl.replaceChildren(h('div', { class: 'rgrid' },
      c.what === 'clip' && n('Starts at', () => x.in, (v) => { const d = v - x.in; x.in = v; if (x.out != null) x.out += d; }, { step: 0.02, dec: 2, min: 0, max: 7200, unit: 's' }),
      vid && n('Skip first', () => x.trim, (v) => { x.trim = v; }, { step: 0.02, dec: 2, min: 0, max: Math.max(0, x.dur - 0.1), unit: 's' }),
      vid && n('Speed', () => x.speed * 100, (v) => { x.speed = v / 100; }, { step: 0.5, dec: 0, min: 10, max: 400, unit: '%' }),
      c.what === 'clip' && check('Loop', x.loop, (v) => { x.loop = v; edited(); }), vid && check('Sound', x.sound, (v) => { x.sound = v; edited(); }), check('Overlay', x.overlay, (v) => { x.overlay = v; edited(); })),
    x.overlay ? h('div', { class: 'row' }, h('span', { class: 'rl' }, 'Overlay strength'), s) : '', this.buttons(c));
  }
  buttons(c, lost) {
    const p = S.project, r = c.x; if (c.what === 'take') return h('div', { class: 'row rbtn' }, !lost && h('button', { title: 'Read movement from this take, or time the blockout to it', onclick: () => { const b = binOf(r.asset); this.takes = false; this.choose(b); } }, 'Use as reference clip'), h('button', { title: 'Stays in the bin', onclick: () => { p.takes = p.takes.filter((x) => x !== r); edited(); } }, 'Take off'));
    if (c.what === 'frame') return h('div', { class: 'row rbtn' }, h('button', { title: 'Stays in the bin', onclick: () => { p.frames = p.frames.filter((x) => x !== r); edited(); } }, 'Unpin'));
    const n = r.cuts ? cutTimes(r).length : 0; this.cutb = !lost && h('button', { title: 'Split a clip with several shots into its parts', onclick: () => partsDialog() }, scanning(r) ? 'Looking for cuts…' : n ? `${n === 1 ? '1 cut' : `${n} cuts`}…` : 'Find cuts…');
    return h('div', { class: 'row rbtn' }, this.cutb, !lost && h('button', { title: 'Make the shot exactly as long as this clip', onclick: () => { const D = p.duration = Math.max(1 / p.fps, Math.round((r.in + (r.dur - r.trim) / r.speed) * p.fps) / p.fps); r.out = null; emit('duration', D); } }, 'Match shot length'), !lost && h('button', { class: 'pri', title: 'Read people, the camera move and the environment from this clip', onclick: () => emit('mocap') }, 'Capture motion…'), h('button', { title: 'Stays in the bin', onclick: () => { p.refs = [r, ...p.refs.filter((x) => x.asset !== r.asset)]; p.ref = null; edited(); } }, 'Remove'));
  }
  seek(e, t) { e.want = t; if (e.busy) return; if (Math.abs(e.v.currentTime - t) < 0.002) return; e.busy = true; e.v.currentTime = t; }
  time() { // keep the picture on the playhead
    const c = this.cur = this.pick(), key = c ? c.what + (c.x.id || '') + c.x.asset : ''; if (key !== this.key) this.build(); const e = c && this.pool.get(c.x.asset);
    for (const o of this.pool.values()) if (o !== e && o.v && !o.v.paused) { o.v.pause(); o.busy = false; } if (!e || e.state !== 'ok') { this.live = false; return; }
    const t = c.at; this.live = t != null; const el = e.v || e.img; if (this.off) { this.off.hidden = this.live; el.style.opacity = this.live ? 1 : 0.15; } if (!e.v) return; const v = e.v, r = c.x;
    if (S.playing && this.live) {
      v.muted = !r.sound; v.playbackRate = clamp(c.what === 'take' ? r.speed : (r.speed * speedAt(S.project, S.t)) / 100, 0.0625, 8);
      if (v.paused) { e.busy = false; if (Math.abs(v.currentTime - t) > 0.03) v.currentTime = t; v.play().catch(() => {}); } else if (Math.abs(v.currentTime - t) > 0.12) v.currentTime = t;
    } else { if (!v.paused) { v.pause(); e.busy = false; } if (this.live) this.seek(e, t + 0.001); }
  }
  draw(g, r) { // over the shot view only
    const c = this.cur, e = c && this.pool.get(c.x.asset); if (!this.host.clientHeight || !c?.x.overlay || !this.live || e?.state !== 'ok' || (e.v && e.v.readyState < 2)) return; const el = e.v || e.img, W = el.videoWidth || el.naturalWidth, H0 = el.videoHeight || el.naturalHeight;
    const k = Math.min(r.w / W, r.h / H0), w = W * k, H = H0 * k; g.globalAlpha = c.x.opacity / 100; g.drawImage(el, r.x + (r.w - w) / 2, r.y + (r.h - H) / 2, w, H); g.globalAlpha = 1;
  }
}
export { refEnd };

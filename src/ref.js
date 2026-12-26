// Reference clip: a guide video that follows the timeline. It is never part of an export.
import { S, refAt, refEnd, edited, emit, clamp, commit, speedAt } from './model.js';
import { h, icon, numField, check, toast } from './dom.js';
import { putAsset, getAsset } from './assets.js';

const load = (url) => new Promise((ok, no) => {
  const v = document.createElement('video'); v.preload = 'auto'; v.playsInline = true; v.src = url;
  v.onloadeddata = () => (v.videoWidth ? ok(v) : no(new Error('This file has sound but no video.')));
  v.onerror = () => no(new Error('This clip cannot be played here. Convert it to an H.264 MP4 and try again.'));
});
export class Reference {
  constructor(host, pickFile) {
    this.host = host; this.pickFile = pickFile; this.video = null; this.id = null; this.missing = false; this.up = [];
    this.screen = h('div', { class: 'rscreen' }); this.ctl = h('div', { class: 'rctl' }); host.append(this.screen, this.ctl);
  }
  get clip() { return S.project.ref; }
  async use(file) {
    const home = S.slot; let v; const url = URL.createObjectURL(file);
    try { v = await load(url); } catch (e) { URL.revokeObjectURL(url); return toast(e.message, true); }
    if (!Number.isFinite(v.duration)) { v.currentTime = 1e7; await new Promise((r) => { v.ondurationchange = r; setTimeout(r, 3000); }); } // clips without a stored length
    if (!(v.duration > 0) || !Number.isFinite(v.duration)) { URL.revokeObjectURL(url); return toast('The length of this clip could not be read. Convert it to an H.264 MP4 and try again.', true); }
    const asset = await putAsset(file, file.name, 'video'), old = (S.slot !== home && emit('gotab', home), this.clip); if (S.slot !== home) return URL.revokeObjectURL(url); // its project was closed while the clip loaded
    this.attach(v, asset, url);
    S.project.ref = { asset, name: file.name, dur: v.duration, in: old?.in ?? 0, out: null, trim: 0, speed: 1, loop: false, sound: old?.sound ?? true, overlay: old?.overlay ?? false, opacity: old?.opacity ?? 50 };
    edited(); toast(`${file.name} is now your reference clip.`);
  }
  attach(v, id, url) {
    if (this.video) { this.video.pause(); this.video.removeAttribute('src'); this.video.load(); URL.revokeObjectURL(this.url); this.video.remove(); }
    this.video = v; this.id = id; this.url = url; this.want = null; this.busy = false; this.missing = false;
    if (v) v.addEventListener('seeked', () => { this.busy = false; if (this.want != null && Math.abs(this.want - v.currentTime) > 0.002 && v.paused) this.seek(this.want); emit('redraw'); });
  }
  async sync() { // after any project change: load the clip this shot needs, then refresh the controls
    const r = this.clip;
    if ((r?.asset || null) !== this.id && this.loading !== (r?.asset || null)) {
      const id = this.loading = r?.asset || null; this.attach(null, null, null); this.missing = false;
      if (id) {
        const a = await getAsset(id); let v = null, url;
        if (a) { url = URL.createObjectURL(a.blob); try { v = await load(url); } catch { /* shown as missing */ } }
        if (this.loading !== id) return; // another shot was opened meanwhile
        if (v) this.attach(v, id, url); else { this.id = id; this.missing = true; }
      }
      this.loading = undefined;
    }
    this.build(); this.time(); emit('redraw');
  }
  build() {
    const r = this.clip; this.up = [];
    if (!r || this.missing || !this.video) {
      const open = h('button', { class: r ? '' : 'pri', onclick: this.pickFile }, r ? 'Find the clip…' : 'Open video clip…');
      this.screen.replaceChildren(h('div', { class: 'empty' }, h('p', {}, !r ? 'Play a video alongside the timeline to match its timing and staging. It is never exported.' : this.missing ? `${r.name} is not stored on this computer. Choose the file again to reconnect it.` : 'Loading clip…'), (!r || this.missing) && open)); this.ctl.replaceChildren(r ? this.removeRow() : ''); return;
    }
    if (this.video.parentNode !== this.screen) this.screen.replaceChildren(this.video, this.off = h('span', { class: 'roff' }, 'Outside the clip'));
    const n = (label, get, set, o) => h('div', { class: 'row' }, h('span', { class: 'rl' }, label), h('span', { class: 'vals' }, numField({ get, set: (v) => { set(v); emit('refvals'); }, done: edited, label, ...o }, this.up)));
    const s = h('input', { type: 'range', min: 5, max: 100, step: 'any', value: String(r.opacity), 'aria-label': 'Overlay opacity', oninput: () => { r.opacity = +s.value; emit('redraw'); }, onchange: commit });
    this.ctl.replaceChildren(
      h('div', { class: 'rgrid' },
        n('Starts at', () => r.in, (v) => { const d = v - r.in; r.in = v; if (r.out != null) r.out += d; }, { step: 0.02, dec: 2, min: 0, max: 7200, unit: 's' }),
        n('Skip first', () => r.trim, (v) => { r.trim = v; }, { step: 0.02, dec: 2, min: 0, max: Math.max(0, r.dur - 0.1), unit: 's' }),
        n('Speed', () => r.speed * 100, (v) => { r.speed = v / 100; }, { step: 0.5, dec: 0, min: 10, max: 400, unit: '%' }),
        check('Loop', r.loop, (v) => { r.loop = v; edited(); }), check('Sound', r.sound, (v) => { r.sound = v; edited(); }),
        check('Overlay', r.overlay, (v) => { r.overlay = v; edited(); })),
      r.overlay ? h('div', { class: 'row' }, h('span', { class: 'rl' }, 'Overlay strength'), s) : '', this.removeRow());
  }
  removeRow() {
    const r = this.clip;
    return h('div', { class: 'row rbtn' }, !this.missing && h('button', { title: 'Make the shot exactly as long as this clip', onclick: () => { const D = S.project.duration = Math.max(1 / S.project.fps, Math.round((r.in + (r.dur - r.trim) / r.speed) * S.project.fps) / S.project.fps); r.out = null; emit('duration', D); } }, 'Match shot length'), !this.missing && h('button', { title: 'Turn the movement in this clip into keyframes', onclick: () => emit('mocap') }, 'Capture motion…'), !this.missing && h('button', { title: 'Build rough walls and blocks from the background of this clip', onclick: () => emit('scenery') }, 'Capture scenery…'), !this.missing && h('button', { onclick: this.pickFile }, 'Replace…'), h('button', { onclick: () => { S.project.ref = null; edited(); } }, 'Remove'));
  }
  seek(t) { const v = this.video; this.want = t; if (this.busy) return; if (Math.abs(v.currentTime - t) < 0.002) return; this.busy = true; v.currentTime = t; }
  time() { // keep the clip on the playhead
    const v = this.video, r = this.clip; if (!v || !r || this.missing) return;
    const t = refAt(r, S.t, S.project.duration); this.live = t != null; if (this.off) { this.off.hidden = this.live; v.style.opacity = this.live ? 1 : 0.15; }
    if (S.playing && this.live) {
      v.muted = !r.sound; v.playbackRate = clamp((r.speed * speedAt(S.project, S.t)) / 100, 0.0625, 8);
      if (v.paused) { this.busy = false; if (Math.abs(v.currentTime - t) > 0.03) v.currentTime = t; v.play().catch(() => {}); } else if (Math.abs(v.currentTime - t) > 0.12) v.currentTime = t;
    } else { if (!v.paused) { v.pause(); this.busy = false; } if (this.live) this.seek(t + 0.001); }
  }
  draw(g, r) { // over the program monitor only
    const c = this.clip, v = this.video; if (!c?.overlay || !v || !this.live || v.readyState < 2) return;
    const k = Math.min(r.w / v.videoWidth, r.h / v.videoHeight), w = v.videoWidth * k, H = v.videoHeight * k; g.globalAlpha = c.opacity / 100; g.drawImage(v, r.x + (r.w - w) / 2, r.y + (r.h - H) / 2, w, H); g.globalAlpha = 1;
  }
}

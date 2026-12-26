// Timeline of the scene: layers, bars and keyframes, with rows for the reference clip, takes, frames, cuts, dialogue and markers.
import { S, EASES, defsOf, visibleProps, layerOut, selected, setSel, setTime, snapT, emit, commit, edited, clamp, sortKeys, uid, frameOf, lastT, addKey, val, refEnd, refAt, cuts, lineIssue, outTime, layerById, stretches, sameSpot, frameTime } from './model.js';
import { curveName } from './curves.js';
import { thumb, versions } from './bin.js';
import { lineDialog } from './dialogue.js';
import { cutTimes, cutClip, joinClip, partsDialog } from './parts.js';
import { h, icon, drag, menu } from './dom.js';
import { watch, keyNav, valueFields } from './controls.js';
import { parentSelect } from './panel.js';

const COLORS = { camera: '#c9a0dc', light: '#e0a94a', person: '#6fa8dc', shape: '#93b77f', model: '#5fb3a1', text: '#d98880', null: '#cf6a63', env: '#8f959e' };
export const timecode = (t, fps = S.project.fps) => { const f = Math.round(t * fps), r = Math.round(fps), s = Math.floor(f / r); const z = (n) => String(n).padStart(2, '0'); return `${z(Math.floor(s / 60))}:${z(s % 60)}:${z(f % r)}`; };

export class Timeline {
  constructor(host) {
    this.host = host; this.t0 = 0; this.pps = 0; this.up = []; this.tracks = [];
    this.ruler = h('canvas', { class: 'ruler', 'aria-label': 'Time ruler' });
    this.rows = h('div', { class: 'rows' });
    this.scroll = h('div', { class: 'tscroll' }, this.rows);
    this.head = h('div', { class: 'phead' }); this.lines = h('div'); this.lay = h('div', { class: 'pover' }, this.lines, this.head); this.fixed = h('div', { class: 'tfix' });
    this.bar = h('i'); this.hs = h('div', { class: 'hs' }, this.bar);
    host.append(h('div', { class: 'thead' }, h('div', { class: 'tl' }, h('span', { class: 'cap c1' }, 'Layer'), h('span', { class: 'cap c2' }, 'Parent')), this.ruler), this.fixed, this.scroll, this.lay, h('div', { class: 'tfoot' }, h('div', { class: 'tl' }), this.hs));
    this.ruler.addEventListener('pointerdown', (e) => { emit('stop'); const go = (ev) => setTime(this.at(ev.clientX)); go(e); drag(e, go); });
    this.hs.addEventListener('pointerdown', (e) => { const a = this.t0, w = this.hs.clientWidth; drag(e, (_, dx) => { this.t0 = a + (dx / w) * this.span(); this.layout(); }); });
    host.addEventListener('wheel', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) { e.preventDefault(); this.zoom(Math.exp(-e.deltaY * 0.0015), e.clientX); } else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) { e.preventDefault(); this.t0 += (e.deltaX || e.deltaY) / this.pps; this.layout(); }
    }, { passive: false });
    new ResizeObserver(() => this.layout()).observe(host);
  }
  get width() { return Math.max(50, this.ruler.clientWidth); }
  span() { return S.project.duration * 1.03; }
  minPps() { return (this.width - 14) / this.span(); }
  x(t) { return 7 + (t - this.t0) * this.pps; }
  at(cx) { return this.t0 + (cx - this.ruler.getBoundingClientRect().left - 7) / this.pps; }
  zoom(k, cx) { const c = cx ?? this.ruler.getBoundingClientRect().left + this.x(S.t), t = this.at(c); this.pps = clamp(this.pps * k, this.minPps(), S.project.fps * 40); this.t0 += t - this.at(c); this.layout(); }
  fit() { this.pps = 0; this.t0 = 0; this.layout(); }

  build() {
    this.up = []; this.tracks = []; const out = [], p = S.project;
    p.layers.forEach((l, i) => {
      out.push(this.layerRow(l, i));
      if (l.ui.open) for (const id of this.shown(l)) out.push(this.propRow(l, id));
    });
    this.rows.replaceChildren(...out); this.guides(); this.layout();
    if (S.sel[0] !== this.lastSel) { this.lastSel = S.sel[0]; this.rows.querySelector('.lrow.sel')?.scrollIntoView({ block: 'nearest' }); }
  }
  // Rows pinned under the ruler: markers and the reference clip.
  guides() {
    const p = S.project, r = p.ref, out = []; this.mtrack = this.rbar = null;
    const row = (name, kid, cls) => { const track = h('div', { class: 'tr' }, kid); out.push(h('div', { class: 'trow ' + cls }, h('div', { class: 'tl' }, h('span', { class: 'fixn' }, name)), track)); return track; };
    if (r) { this.rbar = h('div', { class: 'bar rbar', title: 'Reference clip. Drag to move it, drag its ends to trim.' }, h('u', { class: 'ha' }), h('span', {}, r.name), h('u', { class: 'hb' })); this.rbar.addEventListener('pointerdown', (e) => { if (!e.button) this.dragRef(e); }); this.rbar.addEventListener('contextmenu', (e) => { e.preventDefault(); this.refMenu(e); }); row('Reference clip', this.rbar, 'rrow'); }
    this.ctrack = p.layers.filter((l) => l.type === 'camera').length > 1 ? row('Cuts', null, 'crow') : null;
    this.ktrack = p.takes.length ? row('Takes', null, 'krow') : null; this.itrack = p.frames.length ? row('Frames', null, 'irow') : null;
    this.dtrack = p.lines.length ? row('Dialogue', null, 'drow') : null;
    if (p.markers.length) this.mtrack = row('Markers', null, 'mrow');
    this.fixed.replaceChildren(...out);
  }
  refMenu(e) {
    const r = S.project.ref, at = refAt({ ...r, loop: false }, S.t, S.project.duration), near = cutTimes(r).map((c) => [Math.abs(r.in + (c - r.trim) / r.speed - S.t), c]).sort((a, b) => a[0] - b[0])[0], hit = near && near[0] < 1.6 / S.project.fps;
    menu(e.clientX, e.clientY, [{ label: 'The clip cuts here, at the playhead', disabled: at == null || hit || at < r.trim + 0.03, run: () => cutClip(at) }, { label: 'Remove the cut at the playhead', disabled: !hit, run: () => joinClip(near[1]) }, '-', { label: 'Split the clip at its cuts…', run: () => partsDialog() }]);
  }
  refCuts() { // white lines on the clip where it cuts
    const r = S.project.ref, end = refEnd(r, S.project.duration); this.rbar.querySelectorAll('.rcut').forEach((x) => x.remove());
    for (const c of cutTimes(r)) { const t = r.in + (c - r.trim) / r.speed; if (t < end) this.rbar.append(h('i', { class: 'rcut', style: `left:${(t - r.in) * this.pps}px`, title: 'The clip cuts here' })); }
  }
  dragRef(e) {
    const r = S.project.ref, D = S.project.duration, side = e.target.classList.contains('ha') ? 'in' : e.target.classList.contains('hb') ? 'out' : 'move', min = 1 / S.project.fps, a = { ...r }, end = refEnd(r, 1e9);
    drag(e, (_, dx) => {
      const d = snapT(dx / this.pps);
      if (side === 'move') { r.in = Math.max(0, this.snap(a.in + d)); if (a.out != null) r.out = a.out + r.in - a.in; } else if (side === 'in') { r.in = clamp(this.snap(a.in + d), Math.max(0, a.in - a.trim / a.speed), Math.min(end, D) - min); r.trim = clamp(a.trim + (r.in - a.in) * a.speed, 0, a.dur - 0.05); } else { const b = clamp(this.snap(Math.min(end, D) + d), a.in + min, D); r.out = b >= Math.min(D, a.loop ? D : a.in + (a.dur - a.trim) / a.speed) - 1e-6 ? null : b; }
      emit('refvals');
    }, (_, mv) => mv && edited());
  }
  // One block per live camera. Dragging the edge between two blocks moves the cut.
  cutRow() {
    const p = S.project, w = this.width, list = cuts(p); let n = 0;
    this.ctrack.replaceChildren(...list.flatMap((s, i) => {
      const a = this.x(s.a), b = this.x(s.b), out = []; if (b > -4 && a < w + 4) {
        out.push(h('button', { class: 'cut' + (s.cam ? '' : ' none') + (s.cam && S.sel.includes(s.cam.id) ? ' on' : '') + (i % 2 ? ' odd' : ''), style: `left:${a}px;width:${Math.max(2, b - a)}px`, title: s.cam ? `${s.cam.name}, ${timecode(s.a)} to ${timecode(s.b)}. Right-click for takes and frames.` : 'No camera is live here', onclick: () => { emit('stop'); if (S.t < s.a || S.t >= s.b) setTime(s.a); if (s.cam) setSel([s.cam.id]); }, oncontextmenu: (e) => { e.preventDefault(); emit('cutmenu', { e, s: s.cam && stretches(p).find((q) => q.a === s.a) }); } }, s.cam ? `${++n}  ${s.cam.name}` : 'No camera'));
      }
      if (i) out.push(h('i', { class: 'cutedge', style: `left:${a}px`, title: 'Drag to move this cut', onpointerdown: (e) => { if (!e.button) this.dragCut(e, list[i - 1], s); } })); return out;
    }));
  }
  // The finished take on each cut, and the pictures pinned to its start and end.
  takeRow() {
    const p = S.project, w = this.width, whole = p.takes.find((x) => !x.cam), all = stretches(p), list = all.length ? all : [{ a: 0, b: p.duration, n: 1 }];
    this.ktrack.replaceChildren(...list.map((s, i) => {
      const a = this.x(s.a), b = this.x(s.b), own = s.cam && p.takes.find((x) => x.cam && sameSpot(x, s)), x = own || whole; if (b < -4 || a > w + 4) return null; const v = x ? versions(own ? s : null).findIndex((y) => y.asset === x.asset) + 1 : 0;
      return h('button', { class: 'cut take' + (x ? '' : ' none') + (i % 2 ? ' odd' : ''), style: `left:${a}px;width:${Math.max(2, b - a)}px`, title: x ? `${x.name}. Click for other versions.` : 'No take on this cut yet. Click to add one.', onclick: (e) => { emit('stop'); if (S.t < s.a || S.t >= s.b) setTime(s.a); emit('takemenu', { e, s: own || !whole ? (s.cam ? s : null) : null }); } }, x ? `${v ? `v${v}  ` : ''}${x.name}` : '+ Take');
    }).filter(Boolean));
  }
  frameRow() {
    const p = S.project; this.itrack.replaceChildren(...p.frames.map((x) => {
      const t = frameTime(p, x); if (t == null) return null; const end = x.slot === 'end', b = h('button', { class: 'pin' + (end ? ' end' : ''), style: `left:${this.x(end ? t + 1 / p.fps : t)}px`, title: `${x.slot === 'start' ? 'Start frame' : end ? 'End frame' : 'Pinned frame'}: ${x.name}`, onclick: () => { emit('stop'); setTime(t); }, oncontextmenu: (e) => { e.preventDefault(); menu(e.clientX, e.clientY, [{ label: 'Go to this frame', run: () => setTime(t) }, { label: 'Unpin', run: () => { p.frames = p.frames.filter((y) => y !== x); edited(); } }]); } }); thumb(x.asset, 'image').then((u) => { if (u) b.style.backgroundImage = `url(${u})`; else b.textContent = '?'; }); return b;
    }).filter(Boolean));
  }
  dragCut(e, left, right) {
    e.stopPropagation(); emit('stop'); const T = right.a, near = (t) => t != null && Math.abs(t - T) < 0.51 / S.project.fps, f = 1 / S.project.fps, L = S.project.layers.filter((l) => l.type === 'camera' && l.visible && (l === left.cam || l === right.cam)), ends = L.filter((l) => near(l.out)), starts = L.filter((l) => near(l.in));
    if ([...ends, ...starts].some((l) => l.locked)) return;
    drag(e, (_, dx) => { const t = clamp(this.snap(T + dx / this.pps), left.a + f, right.b - f); ends.forEach((l) => { l.out = t; }); starts.forEach((l) => { l.in = t; }); S.t = t; emit('time'); emit('values'); }, (_, mv) => mv && edited());
  }
  lineRow() {
    const p = S.project, w = this.width;
    this.dtrack.replaceChildren(...p.lines.map((x) => {
      const a = this.x(x.t), b = this.x(Math.min(x.out, p.duration)); if (b < -4 || a > w + 4) return null; const bad = lineIssue(p, x);
      const el = h('div', { class: 'bar say' + (bad ? ' bad' : ''), tabindex: 0, role: 'button', style: `left:${a}px;width:${Math.max(4, b - a)}px`, title: `${x.who}: "${x.text}"${bad ? '\n' + bad : ''}\nDouble-click to edit.` }, h('u', { class: 'ha' }), h('span', {}, `${bad ? '⚠ ' : ''}${x.who}: ${x.text}`), h('u', { class: 'hb' }));
      el.addEventListener('pointerdown', (e) => { if (!e.button) this.dragLine(e, x); }); el.addEventListener('dblclick', () => lineDialog(x)); el.addEventListener('keydown', (e) => { if (e.key === 'Enter') lineDialog(x); });
      el.addEventListener('contextmenu', (e) => { e.preventDefault(); menu(e.clientX, e.clientY, [{ label: 'Edit line…', run: () => lineDialog(x) }, { label: 'Delete line', run: () => { p.lines = p.lines.filter((y) => y !== x); edited(); } }]); }); return el;
    }).filter(Boolean));
  }
  dragLine(e, x) {
    const side = e.target.classList.contains('ha') ? 'in' : e.target.classList.contains('hb') ? 'out' : 'move', a = x.t, b = x.out, D = S.project.duration, f = 1 / S.project.fps;
    drag(e, (_, dx) => { const d = dx / this.pps; if (side === 'in') x.t = clamp(this.snap(a + d), 0, b - f); else if (side === 'out') x.out = clamp(this.snap(b + d), a + f, D); else { x.t = clamp(this.snap(a + d), 0, Math.max(0, D - f)); x.out = x.t + (b - a); } emit('values'); }, (_, mv) => { if (mv) { S.project.lines.sort((p, q) => p.t - q.t); edited(); } });
  }
  // Pull a time onto a nearby marker.
  snap(t) { const m = S.project.markers.reduce((b, x) => (Math.abs(x.t - t) < Math.abs((b?.t ?? 1e9) - t) ? x : b), null); return m && Math.abs(m.t - t) * this.pps < 8 ? m.t : snapT(t); }
  marker(m, x) {
    const b = h('button', { class: 'mark', style: `left:${x}px`, title: `${m.name || 'Marker'} at ${timecode(m.t)}. Double-click to rename.`, 'aria-label': `Marker ${m.name} at ${timecode(m.t)}` }, h('i'), h('span', {}, m.name));
    b.addEventListener('pointerdown', (e) => { if (e.button || e.target.tagName === 'INPUT') return; e.stopPropagation(); const t = m.t; drag(e, (_, dx) => { m.t = clamp(snapT(t + dx / this.pps), 0, lastT()); emit('values'); }, (_, mv) => { if (mv) { S.project.markers.sort((a, c) => a.t - c.t); edited(); } else { emit('stop'); setTime(m.t); } }); });
    b.addEventListener('dblclick', () => this.renameMarker(m, b));
    b.addEventListener('contextmenu', (e) => { e.preventDefault(); menu(e.clientX, e.clientY, [{ label: 'Rename', run: () => this.renameMarker(m, b) }, { label: 'Delete marker', run: () => { S.project.markers = S.project.markers.filter((y) => y !== m); edited(); } }, '-', { label: 'Delete all markers', run: () => { S.project.markers = []; edited(); } }]); });
    return b;
  }
  renameMarker(m, b) {
    const i = h('input', { class: 'txt', value: m.name, 'aria-label': 'Marker name' }); let done = false; const f = (ok) => { if (done) return; done = true; if (ok) m.name = i.value.trim(); edited(); };
    const at = this.mtrack && [...this.mtrack.children].find((x) => x === b) || b; at.replaceChildren(h('i'), i); i.focus(); i.select(); i.addEventListener('blur', () => f(true)); i.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') f(true); if (e.key === 'Escape') f(false); });
  }
  shown(l) { const v = visibleProps(l), o = l.ui.only; return !o ? v : o === 'keyed' ? v.filter((id) => l.props[id].keys.length) : v.filter((id) => o.includes(id)); }
  layerRow(l, i) {
    const on = S.sel.includes(l.id), env = l.type === 'env';
    const tog = (key, ic, title) => h('button', { class: 'ib sw' + (l[key] ? ' on' : ''), title, 'aria-label': `${title}: ${l.name}`, 'aria-pressed': l[key], onclick: () => { l[key] = !l[key]; edited(); } }, ic);
    const nm = h('span', { class: 'nm', ondblclick: () => this.rename(l, nm) }, l.name);
    const left = h('div', { class: 'tl' },
      env ? h('span', { class: 'sw3' }) : h('span', { class: 'sw3' }, tog('visible', icon('eye', 13), 'Visible'), tog('solo', h('b', { class: 'dot' }), 'Solo'), tog('locked', icon('lock', 12), 'Lock')),
      h('button', { class: 'ib tw' + (l.ui.open ? ' open' : ''), 'aria-label': `Show properties of ${l.name}`, 'aria-expanded': l.ui.open, onclick: () => { l.ui.open = !l.ui.open; l.ui.only = null; edited(); } }, icon('twirl', 10)),
      h('i', { class: 'chip', style: `background:${COLORS[l.type]}` }), h('span', { class: 'ix' }, i + 1), nm, !env && h('span', { class: 'par' }, parentSelect(l)));
    const track = h('div', { class: 'tr' }), row = h('div', { class: 'trow lrow' + (on ? ' sel' : ''), 'data-layer': l.id }, left, track);
    left.addEventListener('pointerdown', (e) => { if (e.button || e.target.closest('button,select,input')) return; this.pickLayer(l, e); this.reorder(l, e); });
    row.addEventListener('contextmenu', (e) => { e.preventDefault(); if (!S.sel.includes(l.id)) setSel([l.id]); emit('layermenu', e); });
    const bar = env ? null : h('div', { class: 'bar', style: `--c:${COLORS[l.type]}` }, h('u', { class: 'ha' }), h('u', { class: 'hb' }));
    if (bar) { track.append(bar); bar.addEventListener('pointerdown', (e) => { if (e.button) return; this.pickLayer(l, e); if (!l.locked) this.dragBar(l, e); }); }
    track.addEventListener('pointerdown', (e) => { if (e.target === track && !e.button) this.marquee(e); });
    this.tracks.push({ l, track, bar }); return row;
  }
  propRow(l, id) {
    const track = h('div', { class: 'tr' });
    track.addEventListener('pointerdown', (e) => { if (e.target === track && !e.button) this.marquee(e); });
    track.addEventListener('dblclick', (e) => { if (e.target === track && !l.locked && l.props[id].keys.length) { const t = clamp(snapT(this.at(e.clientX)), 0, lastT()); addKey(l, id, t, val(l, id, t)); setTime(t); edited(); } });
    this.tracks.push({ l, id, track });
    return h('div', { class: 'trow prow' }, h('div', { class: 'tl' }, keyNav(l, id, this.up), watch(l, id, this.up), h('span', { class: 'pn' }, defsOf(l)[id].label), valueFields(l, id, this.up)), track);
  }
  rename(l, el) {
    const i = h('input', { class: 'txt', value: l.name, 'aria-label': 'Layer name' }); el.replaceChildren(i); i.focus(); i.select(); let done = false;
    const f = (ok) => { if (done) return; done = true; if (ok && i.value.trim()) l.name = i.value.trim(); edited(); };
    i.addEventListener('blur', () => f(true)); i.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') f(true); if (e.key === 'Escape') f(false); });
  }
  pickLayer(l, e) {
    const L = S.project.layers, multi = e.ctrlKey || e.metaKey;
    if (e.shiftKey && S.sel.length) { const a = L.findIndex((x) => x.id === S.sel[0]), b = L.indexOf(l); return setSel([S.sel[0], ...L.slice(Math.min(a, b), Math.max(a, b) + 1).map((x) => x.id).filter((x) => x !== S.sel[0])]); }
    if (multi) return setSel(S.sel.includes(l.id) ? S.sel.filter((x) => x !== l.id) : [...S.sel, l.id]);
    if (!S.sel.includes(l.id) || S.sel.length > 1 || S.selKeys.size) setSel([l.id]);
  }
  reorder(l, e) {
    if (l.type === 'env') return; let to = null;
    drag(e, (m) => {
      this.rows.querySelectorAll('.drop').forEach((x) => x.classList.remove('drop')); to = null;
      const r = document.elementFromPoint(m.clientX, m.clientY)?.closest('.lrow'); if (r && r.dataset.layer !== l.id) { to = r.dataset.layer; r.classList.add('drop'); }
    }, () => { if (!to) return; const L = S.project.layers, a = L.indexOf(l); L.splice(a, 1); L.splice(L.findIndex((x) => x.id === to), 0, l); edited(); });
  }
  dragBar(l, e) {
    const side = e.target.classList.contains('ha') ? 'in' : e.target.classList.contains('hb') ? 'out' : 'move', D = S.project.duration, min = 1 / S.project.fps;
    const list = side === 'move' ? selected().filter((x) => x.type !== 'env' && !x.locked) : [l];
    const was = list.map((x) => ({ x, a: x.in, b: layerOut(x, S.project), full: x.out == null, keys: Object.values(x.props).flatMap((p) => p.keys.map((k) => [k, k.t])) }));
    drag(e, (_, dx) => {
      let d = snapT(dx / this.pps); const e0 = side === 'out' ? was[0].b : was[0].a, near = this.snap(e0 + d); if (Math.abs(near - e0 - d) > 1e-6) d = near - e0;
      for (const w of was) {
        if (side === 'in') w.x.in = clamp(w.a + d, 0, w.b - min);
        else if (side === 'out') { const b = clamp(w.b + d, w.a + min, D); w.x.out = b >= D - 1e-6 ? null : b; } else { w.x.in = Math.max(0, w.a + d); w.x.out = w.full && d >= 0 ? null : Math.max(w.x.in + min, w.b + d); for (const [k, t] of w.keys) k.t = snapT(t + d); }
      }
      emit('values');
    }, (_, mv) => mv && edited());
  }
  // ---- layout ----
  layout() {
    if (!S.project || !this.host.clientWidth) return;
    const w = this.width; if (!this.pps || this.pps < this.minPps()) this.pps = this.minPps();
    const vis = (w - 14) / this.pps; this.t0 = clamp(this.t0, 0, Math.max(0, this.span() - vis));
    this.bar.style.left = (this.t0 / this.span()) * 100 + '%'; this.bar.style.width = Math.min(100, (vis / this.span()) * 100) + '%';
    this.drawRuler(); this.keys(); this.time();
  }
  drawRuler() {
    const c = this.ruler, d = devicePixelRatio || 1, w = this.width, H = c.clientHeight, g = c.getContext('2d'), fps = S.project.fps;
    c.width = w * d; c.height = H * d; g.scale(d, d); g.fillStyle = '#262626'; g.fillRect(0, 0, w, H);
    const end = this.x(S.project.duration); g.fillStyle = '#3a3a3a'; g.fillRect(this.x(0), H - 4, end - this.x(0), 4);
    const steps = [1 / fps, 2 / fps, 5 / fps, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600], st = steps.find((s) => s * this.pps >= 62) || 1200, sub = steps.find((s) => s * this.pps >= 7 && s < st) || st;
    g.font = '10px "Segoe UI", sans-serif'; g.textAlign = 'left'; g.strokeStyle = '#6b6b6b'; g.beginPath();
    for (let i = Math.floor(this.t0 / sub); i * sub <= this.t0 + w / this.pps; i++) { const x = Math.round(this.x(i * sub)) + 0.5; g.moveTo(x, H - 9); g.lineTo(x, H - 4); }
    g.stroke(); g.fillStyle = '#b8b8b8'; g.beginPath();
    for (let i = Math.floor(this.t0 / st); i * st <= this.t0 + w / this.pps; i++) { const t = i * st, x = Math.round(this.x(t)) + 0.5; g.moveTo(x, H - 15); g.lineTo(x, H - 4); g.fillText(st >= 1 ? (t >= 60 ? `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}` : `${Math.round(t)}s`) : timecode(t).slice(3), x + 3, 11); }
    g.strokeStyle = '#9a9a9a'; g.stroke();
  }
  keys() {
    const w = this.width, ms = S.project.markers.map((m) => [m, this.x(m.t)]).filter(([, x]) => x > -4 && x < w + 4);
    this.lines.replaceChildren(...ms.map(([, x]) => h('i', { class: 'mline', style: `left:${x}px` })));
    if (this.mtrack && !this.mtrack.querySelector('input')) this.mtrack.replaceChildren(...ms.map(([m, x]) => this.marker(m, x)));
    if (this.ctrack) this.cutRow(); if (this.dtrack) this.lineRow(); if (this.ktrack) this.takeRow(); if (this.itrack) this.frameRow();
    if (this.rbar && S.project.ref) { const r = S.project.ref, a = this.x(r.in), b = this.x(refEnd(r, S.project.duration)); this.rbar.style.left = a + 'px'; this.rbar.style.width = Math.max(3, b - a) + 'px'; this.refCuts(); }
    for (const { l, id, track, bar } of this.tracks) {
      track.querySelectorAll('.key,.mini').forEach((x) => x.remove());
      if (bar) { const a = this.x(l.in), b = this.x(Math.min(layerOut(l, S.project), S.project.duration)); bar.style.left = a + 'px'; bar.style.width = Math.max(3, b - a) + 'px'; }
      const frag = document.createDocumentFragment();
      if (!id) {
        const seen = new Set();
        if (!l.ui.open) for (const p of Object.values(l.props)) for (const k of p.keys) { const f = frameOf(k.t), x = this.x(k.t); if (seen.has(f) || x < -8 || x > w + 8) continue; seen.add(f); frag.append(h('i', { class: 'mini', style: `left:${x}px` })); }
      } else for (const k of l.props[id].keys) {
        const x = this.x(k.t); if (x < -8 || x > w + 8) continue;
        frag.append(h('button', { class: `key k-${k.fx ? 'fx' : k.e}` + (S.selKeys.has(k.id) ? ' on' : ''), style: `left:${x}px`, 'aria-label': `${defsOf(l)[id].label} keyframe at ${timecode(k.t)}`, title: `${timecode(k.t)}  ${k.fx ? curveName(k.fx) + ' until the next keyframe' : EASES.find((q) => q[0] === k.e)[1]}`, onpointerdown: (e) => this.keyDown(e, l, id, k), oncontextmenu: (e) => { e.preventDefault(); e.stopPropagation(); if (!S.selKeys.has(k.id)) { S.selKeys = new Set([k.id]); this.keys(); } this.keyMenu(e); }, ondblclick: () => setTime(k.t) }, h('i')));
      }
      track.append(frag);
    }
  }
  time() { const x = this.x(S.t); this.head.style.display = x < -2 || x > this.width + 2 ? 'none' : ''; this.head.style.transform = `translateX(${x}px)`; }
  refresh() { this.up.forEach((f) => f()); this.keys(); }

  // ---- keyframes ----
  all() { const o = []; for (const l of S.project.layers) for (const id in l.props) for (const k of l.props[id].keys) o.push({ l, id, k }); return o; }
  picked() { return this.all().filter((x) => S.selKeys.has(x.k.id) && !x.l.locked); }
  keyDown(e, l, id, k) {
    if (e.button) return; e.stopPropagation(); emit('stop');
    if (e.shiftKey || e.ctrlKey || e.metaKey) { S.selKeys.has(k.id) ? S.selKeys.delete(k.id) : S.selKeys.add(k.id); } else if (!S.selKeys.has(k.id)) S.selKeys = new Set([k.id]);
    if (!S.sel.includes(l.id)) { S.sel = [l.id]; emit('structure'); } else { this.keys(); emit('redraw'); }
    if (l.locked) return;
    const list = this.picked().map((x) => ({ ...x, t: x.k.t })), lo = Math.min(...list.map((x) => x.t));
    drag(e, (m, dx) => { let d = Math.max(-lo, dx / this.pps); if (m.shiftKey) { const near = k0 + d; if (Math.abs(near - S.t) * this.pps < 12) d = S.t - k0; } else { const q = this.snap(k0 + d); if (Math.abs(q - snapT(k0 + d)) > 1e-6) d = q - k0; } for (const x of list) x.k.t = snapT(x.t + d); for (const x of list) sortKeys(x.l.props[x.id]); emit('values'); }, (_, mv) => { if (!mv) return; for (const x of list) { const p = x.l.props[x.id]; p.keys = p.keys.filter((y) => y === x.k || S.selKeys.has(y.id) || frameOf(y.t) !== frameOf(x.k.t)); } edited(); });
    const k0 = k.t;
  }
  marquee(e) {
    const add = e.shiftKey || e.ctrlKey || e.metaKey, was = add ? new Set(S.selKeys) : new Set(), box = h('div', { class: 'marq' }); document.body.append(box);
    drag(e, (m) => {
      const a = { l: Math.min(e.clientX, m.clientX), r: Math.max(e.clientX, m.clientX), t: Math.min(e.clientY, m.clientY), b: Math.max(e.clientY, m.clientY) };
      box.style.cssText = `left:${a.l}px;top:${a.t}px;width:${a.r - a.l}px;height:${a.b - a.t}px`; S.selKeys = new Set(was);
      for (const { l, id, track } of this.tracks) { if (!id) continue; const r = track.getBoundingClientRect(), y = r.top + r.height / 2; if (y < a.t || y > a.b) continue; for (const k of l.props[id].keys) { const x = r.left + this.x(k.t); if (x >= a.l && x <= a.r) S.selKeys.add(k.id); } }
      this.keys(); emit('keysel');
    }, (_, mv) => { box.remove(); if (!mv && !add && S.selKeys.size) { S.selKeys.clear(); this.keys(); emit('keysel'); } });
  }
  keyMenu(e) { menu(e.clientX, e.clientY, [...EASES.map(([id, n]) => ({ label: n, key: id === 'ease' ? 'F9' : '', run: () => this.ease(id) })), { label: 'More curves…', run: () => emit('assist') }, '-', { label: 'Copy', key: 'Ctrl+C', run: () => this.copy() }, { label: 'Delete', key: 'Del', run: () => this.del() }]); }
  ease(id) { const p = this.picked(); if (!p.length) return false; p.forEach((x) => { x.k.e = id; delete x.k.fx; }); edited(); return true; }
  del() {
    const p = this.picked(); if (!p.length) return false;
    for (const { l, id, k } of p) { const q = l.props[id]; if (q.keys.length === 1) q.v = k.v; q.keys = q.keys.filter((x) => x !== k); } S.selKeys.clear(); edited(); return true;
  }
  copy() { const p = this.picked(); if (!p.length) return false; const t = Math.min(...p.map((x) => x.k.t)); this.clip = p.map((x) => ({ layer: x.l.id, type: x.l.type, id: x.id, dt: x.k.t - t, v: structuredClone(x.k.v), e: x.k.e, fx: x.k.fx })); return true; }
  paste() {
    if (!this.clip) return false; const src = new Set(this.clip.map((c) => c.layer)), dst = selected().filter((l) => !l.locked); S.selKeys.clear();
    for (const c of this.clip) for (const l of src.size === 1 && dst.length ? dst : S.project.layers.filter((x) => x.id === c.layer && !x.locked)) { if (!l.props[c.id]) continue; const k = addKey(l, c.id, S.t + c.dt, structuredClone(c.v), c.e); if (c.fx) k.fx = { ...c.fx }; else delete k.fx; S.selKeys.add(k.id); }
    edited(); return true;
  }
}

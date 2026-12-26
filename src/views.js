// Program monitor and 3D views: drawing, overlays, picking and direct manipulation.
import * as THREE from 'three';
import { S, val, setVal, visibleProps, activeCamera, isLive, isLayerAim, layerById, selected, setSel, emit, commit, edited, clamp } from './model.js';
import { drag, h } from './dom.js';
import { Stage } from './stage.js';

const V3 = THREE.Vector3;
const AX = [['x', '#ff5a52', new V3(1, 0, 0)], ['y', '#6fd35c', new V3(0, 1, 0)], ['z', '#4f9bff', new V3(0, 0, 1)]];
const ORTHO = {
  top: { label: 'Top', back: new V3(0, 1, 0), up: new V3(0, 0, -1), right: new V3(1, 0, 0) },
  front: { label: 'Front', back: new V3(0, 0, 1), up: new V3(0, 1, 0), right: new V3(1, 0, 0) },
  back: { label: 'Back', back: new V3(0, 0, -1), up: new V3(0, 1, 0), right: new V3(-1, 0, 0) },
  right: { label: 'Right side', back: new V3(1, 0, 0), up: new V3(0, 1, 0), right: new V3(0, 0, -1) },
  left: { label: 'Left side', back: new V3(-1, 0, 0), up: new V3(0, 1, 0), right: new V3(0, 0, 1) },
};
export const VIEW_MODES = [...Object.entries(ORTHO).map(([k, v]) => [k, v.label]), ['persp', 'Perspective']];

export class View {
  constructor(stage, host, mode) {
    this.stage = stage; this.host = host; this.mode = mode; this.program = mode === 'program';
    this.cv = h('canvas', { class: 'view', tabindex: 0, 'aria-label': this.program ? 'Program monitor' : '3D view' }); host.append(this.cv);
    this.ctx = this.cv.getContext('2d');
    this.center = new V3(0, 0.9, 0); this.scale = 34;
    this.orbit = { th: 0.7, ph: 1.05, r: 16, c: new V3(0, 0.8, 0) };
    this.ocam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1000);
    this.pcam = new THREE.PerspectiveCamera(40, 1, 0.05, 800);
    this.handles = []; this.hover = null;
    this.cv.addEventListener('pointerdown', (e) => this.down(e));
    this.cv.addEventListener('pointermove', (e) => this.move(e));
    this.cv.addEventListener('pointerleave', () => { if (this.hover) { this.hover = null; emit('redraw'); } });
    this.cv.addEventListener('wheel', (e) => this.wheel(e), { passive: false });
    this.cv.addEventListener('contextmenu', (e) => e.preventDefault());
    new ResizeObserver(() => emit('redraw')).observe(host);
  }
  setMode(m) { this.mode = m; emit('redraw'); }
  get ortho() { return ORTHO[this.mode]; }

  layout() {
    const w = this.host.clientWidth, hh = this.host.clientHeight, dpr = Math.min(2, devicePixelRatio || 1);
    this.w = w; this.h = hh; this.dpr = dpr;
    const W = Math.round(w * dpr), H = Math.round(hh * dpr);
    if (this.cv.width !== W || this.cv.height !== H) { this.cv.width = W; this.cv.height = H; }
    if (this.program) {
      const p = S.project, k = Math.min((w - 16) / p.width, (hh - 16) / p.height);
      this.rect = { w: p.width * k, h: p.height * k }; this.rect.x = (w - this.rect.w) / 2; this.rect.y = (hh - this.rect.h) / 2;
    } else this.rect = { x: 0, y: 0, w, h: hh };
  }
  camera() {
    const r = this.rect;
    if (this.program) return this.stage.cam;
    if (this.ortho) {
      const o = this.ortho, c = this.ocam, a = r.w / 2 / this.scale, b = r.h / 2 / this.scale;
      Object.assign(c, { left: -a, right: a, top: b, bottom: -b }); c.up.copy(o.up);
      c.position.copy(this.center).addScaledVector(o.back, 300); c.lookAt(this.center); c.updateProjectionMatrix(); c.updateMatrixWorld(); return c;
    }
    const o = this.orbit, c = this.pcam; c.aspect = r.w / r.h;
    c.position.set(Math.sin(o.ph) * Math.sin(o.th), Math.cos(o.ph), Math.sin(o.ph) * Math.cos(o.th)).multiplyScalar(o.r).add(o.c);
    c.up.set(0, 1, 0); c.lookAt(o.c); c.updateProjectionMatrix(); c.updateMatrixWorld(); return c;
  }

  // ---- projection ----
  toScreen(v) {
    const p = v.clone().applyMatrix4(this.C.matrixWorldInverse);
    if (!this.C.isOrthographicCamera && p.z > -this.C.near) return null;
    p.applyMatrix4(this.C.projectionMatrix); const r = this.rect;
    return { x: r.x + ((p.x + 1) / 2) * r.w, y: r.y + ((1 - p.y) / 2) * r.h };
  }
  line3(a, b) {
    const g = this.ctx, m = this.C.matrixWorldInverse; let p = a.clone().applyMatrix4(m), q = b.clone().applyMatrix4(m);
    if (!this.C.isOrthographicCamera) {
      const n = -0.06; if (p.z > n && q.z > n) return;
      if (p.z > n) p.lerp(q, (p.z - n) / (p.z - q.z)); else if (q.z > n) q.lerp(p, (q.z - n) / (q.z - p.z));
    }
    const r = this.rect, s = (v) => { v.applyMatrix4(this.C.projectionMatrix); return [r.x + ((v.x + 1) / 2) * r.w, r.y + ((1 - v.y) / 2) * r.h]; };
    g.moveTo(...s(p)); g.lineTo(...s(q));
  }
  ndc(x, y) { const r = this.rect; return new THREE.Vector2(((x - r.x) / r.w) * 2 - 1, 1 - ((y - r.y) / r.h) * 2); }
  rayAt(x, y) { const rc = new THREE.Raycaster(); rc.setFromCamera(this.ndc(x, y), this.C); return rc.ray; }
  // Point under the cursor on the drag plane through `o`: view plane for ortho views, floor plane for perspective.
  onPlane(x, y, o, vertical) {
    const n = this.ortho ? this.ortho.back : vertical ? this.C.getWorldDirection(new V3()).setY(0).normalize() : new V3(0, 1, 0);
    return this.rayAt(x, y).intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(n, o), new V3());
  }

  // ---- drawing ----
  draw() {
    this.layout(); if (this.w < 4 || this.h < 4) return;
    const g = this.ctx, d = this.dpr, r = this.rect;
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
    g.fillStyle = this.program ? '#191919' : '#34363a'; g.fillRect(0, 0, this.cv.width, this.cv.height);
    this.C = this.camera(); this.handles = [];
    if (this.program) {
      const p = S.project; g.imageSmoothingQuality = 'high';
      this.live = this.stage.programCamera(S.t); this.C.updateMatrixWorld();
      this.stage.draw(this.C, p.width, p.height, g, r.x * d, r.y * d, r.w * d, r.h * d, 'final', S.pass);
      g.setTransform(d, 0, 0, d, 0, 0); this.over?.(g, r);
      if (!this.live) this.note('No live camera at this time. Add a camera or extend one.');
      if (S.guides) this.guides();
      if (!S.playing) { g.save(); g.beginPath(); g.rect(r.x, r.y, r.w, r.h); g.clip(); this.overlay(); g.restore(); }
      return;
    }
    g.setTransform(d, 0, 0, d, 0, 0);
    if (this.ortho) this.grid2d();
    this.stage.draw(this.C, r.w * d, r.h * d, (g.setTransform(1, 0, 0, 1, 0, 0), g), 0, 0, this.cv.width, this.cv.height, this.ortho ? 'ortho' : 'persp');
    g.setTransform(d, 0, 0, d, 0, 0);
    this.overlay();
  }
  note(t) {
    const g = this.ctx, r = this.rect; g.font = '13px "Segoe UI", sans-serif'; g.textAlign = 'center';
    const w = g.measureText(t).width + 24; g.fillStyle = 'rgba(20,20,20,.82)'; g.fillRect(r.x + r.w / 2 - w / 2, r.y + r.h - 44, w, 28); g.fillStyle = '#fff'; g.fillText(t, r.x + r.w / 2, r.y + r.h - 25);
  }
  guides() {
    const g = this.ctx, r = this.rect; g.strokeStyle = 'rgba(0,200,255,.6)'; g.lineWidth = 1; g.beginPath();
    for (const k of [1 / 3, 2 / 3]) { g.moveTo(r.x + r.w * k, r.y); g.lineTo(r.x + r.w * k, r.y + r.h); g.moveTo(r.x, r.y + r.h * k); g.lineTo(r.x + r.w, r.y + r.h * k); }
    g.rect(r.x + r.w * 0.05, r.y + r.h * 0.05, r.w * 0.9, r.h * 0.9); g.stroke();
  }
  grid2d() {
    const g = this.ctx, o = this.ortho, s = this.scale, step = s > 22 ? 1 : s > 5 ? 5 : 20;
    const cx = this.center.dot(o.right), cy = this.center.dot(o.up), X = (u) => this.w / 2 + (u - cx) * s, Y = (v) => this.h / 2 - (v - cy) * s;
    const a = this.w / 2 / s, b = this.h / 2 / s;
    const line = (major) => {
      g.beginPath(); const st = major ? step * 5 : step;
      for (let u = Math.ceil((cx - a) / st) * st; u <= cx + a; u += st) { g.moveTo(Math.round(X(u)) + 0.5, 0); g.lineTo(Math.round(X(u)) + 0.5, this.h); }
      for (let v = Math.ceil((cy - b) / st) * st; v <= cy + b; v += st) { g.moveTo(0, Math.round(Y(v)) + 0.5); g.lineTo(this.w, Math.round(Y(v)) + 0.5); }
      g.strokeStyle = major ? '#4d5056' : '#3e4045'; g.lineWidth = 1; g.stroke();
    };
    line(false); line(true);
    g.strokeStyle = '#7a7f88'; g.beginPath(); g.moveTo(X(0), 0); g.lineTo(X(0), this.h); g.moveTo(0, Y(0)); g.lineTo(this.w, Y(0)); g.stroke();
  }
  overlay() {
    const g = this.ctx, st = this.stage, p = S.project, sel = selected(), t = S.t;
    g.lineJoin = 'round';
    if (!this.program) {
      const env = p.layers.find((l) => l.type === 'env').opts;
      if (this.ortho && (env.set === 'room' || env.set === 'wall')) {
        const W = env.set === 'room' ? env.width / 2 : 40, D = env.depth / 2, c = [[-W, -D], [W, -D], [W, D], [-W, D]].map(([x, z]) => [new V3(x, 0, z), new V3(x, env.height, z)]);
        g.beginPath(); for (let i = 0; i < 4; i++) { if (env.set === 'wall' && i) break; const a = c[i], b = c[(i + 1) % 4]; this.line3(a[0], b[0]); this.line3(a[1], b[1]); this.line3(a[0], a[1]); this.line3(b[0], b[1]); }
        g.strokeStyle = '#9aa1ac'; g.lineWidth = 1.5; g.stroke();
      }
    }
    for (const l of sel) if (l.props.position?.keys.length > 1) this.path(l);
    if (!this.program) for (const l of p.layers) {
      const n = st.nodes.get(l.id); if (!n || !l.visible) continue;
      const on = S.sel.includes(l.id), live = isLive(l, p, t);
      if (l.type === 'camera') this.drawCam(l, n, on, live);
      else if (l.type === 'light') this.drawLight(l, n, on);
      else if (l.type === 'null') { const s = this.toScreen(new V3().setFromMatrixPosition(n.root.matrixWorld)); if (s) { g.strokeStyle = on ? '#ffd24a' : '#ff6a62'; g.lineWidth = 1.5; g.strokeRect(s.x - 7, s.y - 7, 14, 14); this.handles.push({ kind: 'body', layer: l, ...s, r: 10 }); this.tag(l.name, s, on); } }
      else if (this.ortho && live && (on || !l.opts.scenery)) { const s = this.toScreen(new V3().setFromMatrixPosition(n.root.matrixWorld)); if (s) this.tag(l.name, s, on, 12); }
    }
    for (const l of sel) if (l.type !== 'env') this.gizmo(l);
  }
  tag(text, s, on, dy = 20) {
    const g = this.ctx; g.font = (on ? '600 ' : '') + '11px "Segoe UI", sans-serif'; g.textAlign = 'center';
    g.lineWidth = 3; g.strokeStyle = 'rgba(30,31,34,.85)'; g.strokeText(text, s.x, s.y + dy); g.fillStyle = on ? '#ffd24a' : '#e4e6ea'; g.fillText(text, s.x, s.y + dy);
  }
  drawCam(l, n, on, live) {
    const g = this.ctx, s = this.toScreen(n.wp); if (!s) return;
    const asp = S.project.width / S.project.height, f = Math.tan((Stage.vfov(val(l, 'focal', S.t), asp) * Math.PI) / 360);
    const tgt = n.target, L = on && tgt ? clamp(n.wp.distanceTo(tgt), 0.8, 40) : 2.2;
    const c = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([x, y]) => new V3(x * f * asp * L, y * f * L, -L).applyQuaternion(n.wq).add(n.wp));
    g.beginPath(); c.forEach((q, i) => { this.line3(n.wp, q); this.line3(q, c[(i + 1) % 4]); });
    g.strokeStyle = on ? '#ffd24a' : live ? 'rgba(120,190,255,.85)' : 'rgba(160,165,172,.5)'; g.lineWidth = on ? 1.5 : 1; g.stroke();
    g.fillStyle = on ? '#ffd24a' : live ? '#78beff' : '#9aa0a8'; g.beginPath(); g.arc(s.x, s.y, 6, 0, 7); g.fill(); g.fillStyle = '#222'; g.beginPath(); g.arc(s.x, s.y, 2.5, 0, 7); g.fill();
    this.handles.push({ kind: 'body', layer: l, ...s, r: 11 }); this.tag(l.name, s, on);
  }
  drawLight(l, n, on) {
    const g = this.ctx, s = this.toScreen(n.wp); if (!s) return;
    g.strokeStyle = g.fillStyle = on ? '#ffd24a' : '#ffb44d'; g.lineWidth = 1.5; g.beginPath(); g.arc(s.x, s.y, 5, 0, 7); g.fill(); g.beginPath();
    for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; g.moveTo(s.x + Math.cos(a) * 8, s.y + Math.sin(a) * 8); g.lineTo(s.x + Math.cos(a) * 11, s.y + Math.sin(a) * 11); } g.stroke();
    if (on && n.target) {
      g.setLineDash([5, 4]); g.lineWidth = 1; g.beginPath(); this.line3(n.wp, n.target);
      if (l.opts.kind === 'spot') { const d = n.target.clone().sub(n.wp), q = new THREE.Quaternion().setFromUnitVectors(new V3(0, 0, -1), d.clone().normalize()), R = Math.tan((val(l, 'cone', S.t) * Math.PI) / 360) * d.length(); for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) this.line3(n.wp, new V3(x * R, y * R, -d.length()).applyQuaternion(q).add(n.wp)); }
      g.stroke(); g.setLineDash([]);
    }
    this.handles.push({ kind: 'body', layer: l, ...s, r: 12 }); this.tag(l.name, s, on, 24);
  }
  path(l) {
    if (this.program && activeCamera(S.project, S.t) === l) return;
    const g = this.ctx, ks = l.props.position.keys, m = this.stage.nodes.get(l.id).root.parent.matrixWorld, n = Math.min(600, Math.round((ks[ks.length - 1].t - ks[0].t) * S.project.fps));
    const at = (t) => new V3(...val(l, 'position', t)).applyMatrix4(m), pts = [];
    for (let i = 0; i <= n; i++) pts.push(at(ks[0].t + ((ks[ks.length - 1].t - ks[0].t) * i) / Math.max(1, n)));
    g.beginPath(); for (let i = 0; i < pts.length - 1; i++) this.line3(pts[i], pts[i + 1]);
    g.strokeStyle = this.program ? 'rgba(20,90,200,.65)' : 'rgba(255,210,74,.65)'; g.lineWidth = 1.2; g.stroke(); g.fillStyle = g.strokeStyle;
    for (const q of pts) { const s = this.toScreen(q); if (s) g.fillRect(s.x - 1.2, s.y - 1.2, 2.4, 2.4); }
    for (const k of ks) { const w = new V3(...k.v).applyMatrix4(m), s = this.toScreen(w); if (!s) continue; const on = S.selKeys.has(k.id); g.fillStyle = on ? '#2d9bf0' : '#fff'; g.strokeStyle = '#222'; g.lineWidth = 1; g.fillRect(s.x - 4, s.y - 4, 8, 8); g.strokeRect(s.x - 4, s.y - 4, 8, 8); this.handles.push({ kind: 'key', layer: l, key: k, origin: w, ...s, r: 7 }); }
  }
  gizmo(l) {
    const n = this.stage.nodes.get(l.id); if (!n) return;
    const isCam = l.type === 'camera'; if (this.program && isCam) return;
    const g = this.ctx, o = isCam || l.type === 'light' ? n.wp.clone() : new V3().setFromMatrixPosition(n.root.matrixWorld);
    if (visibleProps(l).includes('poi') && n.target) {
      const s = this.toScreen(n.target);
      if (s) { g.beginPath(); g.moveTo(s.x, s.y - 8); g.lineTo(s.x + 8, s.y); g.lineTo(s.x, s.y + 8); g.lineTo(s.x - 8, s.y); g.closePath(); g.fillStyle = this.hot('poi', l) ? '#fff' : '#ff7ad1'; g.fill(); g.strokeStyle = '#30202b'; g.lineWidth = 1.5; g.stroke(); this.handles.push({ kind: 'poi', layer: l, origin: n.target.clone(), ...s, r: 11, top: 1 }); }
    }
    const s = this.toScreen(o); if (!s || l.locked) return;
    const eps = Math.max(0.01, this.C.isOrthographicCamera ? 0.5 : this.C.position.distanceTo(o) * 0.02);
    const ax = AX.map(([id, color, v]) => { const q = this.toScreen(o.clone().addScaledVector(v, eps)); return q && { id, color, v, dx: (q.x - s.x) / eps, dy: (q.y - s.y) / eps }; }).filter(Boolean);
    const max = Math.max(...ax.map((a) => Math.hypot(a.dx, a.dy)));
    for (const a of ax) {
      const m = Math.hypot(a.dx, a.dy); if (m < max * 0.12) continue;
      const len = 26 + 40 * (m / max), ex = s.x + (a.dx / m) * len, ey = s.y + (a.dy / m) * len, hot = this.hot('axis', l, a.id);
      g.strokeStyle = g.fillStyle = hot ? '#fff' : a.color; g.lineWidth = hot ? 3.5 : 2.5; g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(ex, ey); g.stroke();
      const an = Math.atan2(a.dy, a.dx); g.beginPath(); g.moveTo(ex + Math.cos(an) * 10, ey + Math.sin(an) * 10); g.lineTo(ex + Math.cos(an + 2.2) * 6, ey + Math.sin(an + 2.2) * 6); g.lineTo(ex + Math.cos(an - 2.2) * 6, ey + Math.sin(an - 2.2) * 6); g.fill();
      this.handles.push({ kind: 'axis', id: a.id, axis: a, layer: l, x: ex, y: ey, x0: s.x, y0: s.y, r: 9, origin: o, top: 1 });
    }
    if (this.mode === 'top' && l.props.rotation && !(isCam && l.opts.aim !== 'free')) {
      const q = isCam ? n.wq : n.root.getWorldQuaternion(new THREE.Quaternion()), f = new V3(0, 0, isCam ? -1 : 1).applyQuaternion(q), a = Math.atan2(f.z, f.x), R = 46, x = s.x + Math.cos(a) * R, y = s.y + Math.sin(a) * R;
      g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1; g.beginPath(); g.arc(s.x, s.y, R, 0, 7); g.stroke();
      g.fillStyle = this.hot('rot', l) ? '#fff' : '#ffd24a'; g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill();
      this.handles.push({ kind: 'rot', layer: l, x, y, cx: s.x, cy: s.y, r: 10, top: 2 });
    }
    g.fillStyle = this.hot('body', l) ? '#fff' : '#ffd24a'; g.strokeStyle = '#222'; g.lineWidth = 1; g.fillRect(s.x - 5, s.y - 5, 10, 10); g.strokeRect(s.x - 5, s.y - 5, 10, 10);
    this.handles.push({ kind: 'body', layer: l, ...s, r: 8, origin: o, top: 3 });
  }
  hot(kind, l, id) { const v = this.hover; return v && v.kind === kind && v.layer === l && (!id || v.id === id); }

  // ---- input ----
  pos(e) { const b = this.cv.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; }
  hit(x, y) {
    let best = null, bd = 1e9;
    for (const q of this.handles) {
      let d = Math.hypot(q.x - x, q.y - y);
      if (q.kind === 'axis') { const vx = q.x - q.x0, vy = q.y - q.y0, L = vx * vx + vy * vy, k = clamp(((x - q.x0) * vx + (y - q.y0) * vy) / L, this.ortho ? 0.3 : 0.8, 1.15); d = Math.min(d, Math.hypot(x - q.x0 - vx * k, y - q.y0 - vy * k) + 2); }
      const w = d - (q.top || 0) * 2; if (d <= q.r && w < bd) { bd = w; best = q; }
    }
    return best;
  }
  move(e) {
    if (e.buttons || S.playing) return;
    const q = S.tool === 'camera' && this.program ? null : this.hit(...this.pos(e)), a = this.hover;
    this.cv.style.cursor = this.program && S.tool === 'camera' ? 'move' : q ? (q.kind === 'rot' ? 'grab' : 'pointer') : 'default';
    if (q?.kind !== a?.kind || q?.layer !== a?.layer || q?.id !== a?.id) { this.hover = q; emit('redraw'); } else this.hover = q;
  }
  down(e) {
    this.cv.focus({ preventScroll: true }); if (S.playing) emit('stop');
    const [x, y] = this.pos(e);
    if (this.program && S.tool === 'camera') return this.camTool(e);
    if (e.button === 1 || e.button === 2 || e.altKey) { if (!this.program) this.nav(e); return; }
    const q = this.hit(x, y);
    if (q) { if (q.kind === 'body' && !S.sel.includes(q.layer.id)) this.choose(q.layer, e); return q.layer.locked ? null : this.start(q, e, x, y); }
    const inR = x >= this.rect.x && x <= this.rect.x + this.rect.w && y >= this.rect.y && y <= this.rect.y + this.rect.h;
    const pk = inR && this.stage.pick(this.C, this.ndc(x, y));
    if (pk) { const l = layerById(pk.object.userData.layer); if (!S.sel.includes(l.id) || e.shiftKey) this.choose(l, e); return this.start({ kind: 'body', layer: l, origin: pk.point }, e, x, y); }
    if (!this.program) this.nav(e, true); else if (S.sel.length) setSel([]);
  }
  choose(l, e) { setSel(e.shiftKey || e.ctrlKey || e.metaKey ? (S.sel.includes(l.id) ? S.sel.filter((i) => i !== l.id) : [l.id, ...S.sel]) : [l.id]); }
  toLocal(l, d) { const m = new THREE.Matrix3().setFromMatrix4(this.stage.nodes.get(l.id).root.parent.matrixWorld).invert(); return d.clone().applyMatrix3(m); }
  start(q, e, x, y) {
    const l = q.layer, id = q.kind === 'poi' ? 'poi' : 'position', o = q.origin || new V3().setFromMatrixPosition(this.stage.nodes.get(l.id).root.matrixWorld);
    if (q.kind === 'key') { S.selKeys = new Set([q.key.id]); emit('keysel'); }
    if (q.kind === 'rot') {
      const r0 = val(l, 'rotation', S.t).slice(), a0 = Math.atan2(y - q.cy, x - q.cx);
      return drag(e, (m) => { const [mx, my] = this.pos(m); let r = r0[1] - ((Math.atan2(my - q.cy, mx - q.cx) - a0) * 180) / Math.PI; r = r0[1] + ((((r - r0[1] + 180) % 360) + 360) % 360) - 180; if (m.ctrlKey || m.shiftKey) r = Math.round(r / 15) * 15; setVal(l, 'rotation', [r0[0], r, r0[2]]); emit('values'); }, (_, mv) => mv && edited());
    }
    const group = q.kind === 'key' || q.kind === 'poi' ? [l] : selected().filter((s) => !s.locked && s.props.position && !this.parentSelected(s));
    const v0 = new Map(group.map((s) => [s, (q.kind === 'key' ? q.key.v : val(s, id, S.t)).slice()])), poi0 = val0(l, 'poi');
    const p0 = q.kind === 'axis' ? null : this.onPlane(x, y, o, e.shiftKey);
    let vert = e.shiftKey, base = p0, off = new V3();
    drag(e, (m, dx, dy) => {
      const [mx, my] = this.pos(m); let d;
      if (q.kind === 'axis') { const a = q.axis, k = Math.hypot(a.dx, a.dy); d = a.v.clone().multiplyScalar(((dx * a.dx) / k + (dy * a.dy) / k) / k); } else {
        if (!this.ortho && m.shiftKey !== vert) { vert = m.shiftKey; off = this.lastD || off; base = this.onPlane(mx, my, o, vert); }
        const p = this.onPlane(mx, my, o, vert); if (!p || !base || (!this.ortho && p.distanceTo(this.C.position) > 150)) return;
        d = p.sub(base); if (!this.ortho && vert) { d.x = d.z = 0; } d.add(off);
      }
      this.lastD = d.clone();
      for (const s of group) {
        const ld = this.toLocal(s, d), v = v0.get(s).map((c, i) => c + ld.getComponent(i)).map((c, i) => ((m.ctrlKey || m.metaKey) && Math.abs(ld.getComponent(i)) > 1e-4 ? Math.round(c * 4) / 4 : c));
        if (q.kind === 'key') q.key.v = v; else setVal(s, id, v);
        if (s === l && q.kind !== 'key' && id === 'position' && l.type === 'camera' && m.shiftKey && this.ortho && poi0 && l.opts.aim === 'poi') setVal(l, 'poi', poi0.map((c, i) => c + ld.getComponent(i)));
      }
      emit('values');
    }, (_, mv) => { this.lastD = null; if (mv) edited(); });
    function val0(a, i) { return a.props[i] ? val(a, i, S.t).slice?.() : null; }
  }
  parentSelected(l) { let p = l.parent; while (p) { if (S.sel.includes(p)) return true; p = layerById(p)?.parent; } return false; }
  nav(e, empty) {
    const c0 = this.center.clone(), o0 = { ...this.orbit, c: this.orbit.c.clone() };
    const pan = !!this.ortho || e.button === 1 || e.button === 2 || e.shiftKey;
    drag(e, (m, dx, dy) => {
      if (this.ortho) this.center.copy(c0).addScaledVector(this.ortho.right, -dx / this.scale).addScaledVector(this.ortho.up, dy / this.scale);
      else if (pan) { const k = this.orbit.r * 0.0016, r = new V3().setFromMatrixColumn(this.C.matrixWorld, 0), u = new V3().setFromMatrixColumn(this.C.matrixWorld, 1); this.orbit.c.copy(o0.c).addScaledVector(r, -dx * k).addScaledVector(u, dy * k); } else { this.orbit.th = o0.th - dx * 0.007; this.orbit.ph = clamp(o0.ph - dy * 0.007, 0.05, 1.56); }
      emit('redraw');
    }, (_, mv) => { if (!mv && empty && S.sel.length) setSel([]); });
  }
  wheel(e) {
    e.preventDefault(); const k = Math.exp(-e.deltaY * 0.0012);
    if (this.program) { if (S.tool === 'camera') this.camWheel(e, k); return; }
    if (this.ortho) {
      const [x, y] = this.pos(e), a = this.scale, b = clamp(a * k, 1.5, 600), u = (x - this.w / 2) * (1 / a - 1 / b), v = -(y - this.h / 2) * (1 / a - 1 / b);
      this.center.addScaledVector(this.ortho.right, u).addScaledVector(this.ortho.up, v); this.scale = b;
    } else this.orbit.r = clamp(this.orbit.r / k, 0.8, 200);
    emit('redraw');
  }
  fit() {
    const b = new THREE.Box3(), list = S.sel.length ? selected() : S.project.layers.filter((l) => l.type !== 'light');
    for (const l of list) { const n = this.stage.nodes.get(l.id); if (!n) continue; if (n.wp) b.expandByPoint(n.wp); else b.expandByObject(n.body); for (const k of l.props.position?.keys || []) b.expandByPoint(new V3(...k.v).applyMatrix4(n.root.parent.matrixWorld)); if (n.target) b.expandByPoint(n.target); }
    if (b.isEmpty()) return;
    const c = b.getCenter(new V3()), s = b.getSize(new V3()); this.layout();
    if (this.ortho) { const o = this.ortho, abs = (v) => Math.abs(s.dot(new V3(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)))); this.center.copy(c); this.scale = clamp(Math.min((this.w - 90) / Math.max(1, abs(o.right)), (this.h - 80) / Math.max(1, abs(o.up))), 2, 200); } else { this.orbit.c.copy(c); this.orbit.r = Math.max(3, s.length() * 1.25); }
    emit('redraw');
  }

  // ---- camera tool (program monitor) ----
  camTool(e) {
    const l = activeCamera(S.project, S.t); if (!l || l.locked) return;
    if (!S.sel.includes(l.id)) setSel([l.id]);
    const n = this.stage.nodes.get(l.id), p0 = n.wp.clone(), t0 = n.target?.clone(), r0 = val(l, 'rotation', S.t).slice(), q = n.wq.clone(), poi0 = l.props.poi ? val(l, 'poi', S.t).slice() : null;
    const right = new V3(1, 0, 0).applyQuaternion(q), up = new V3(0, 1, 0).applyQuaternion(q), fwd = new V3(0, 0, -1).applyQuaternion(q), inv = n.root.parent.matrixWorld.clone().invert();
    const setPos = (w) => setVal(l, 'position', w.clone().applyMatrix4(inv).toArray());
    const mode = e.button === 2 ? 'dolly' : e.button === 1 || e.shiftKey ? 'truck' : t0 ? 'orbit' : 'look';
    drag(e, (_, dx, dy) => {
      if (mode === 'look') setVal(l, 'rotation', [clamp(r0[0] + dy * 0.12, -89, 89), r0[1] + dx * 0.12, r0[2]]);
      else if (mode === 'orbit') { const s = new THREE.Spherical().setFromVector3(p0.clone().sub(t0)); s.theta -= dx * 0.006; s.phi = clamp(s.phi - dy * 0.006, 0.03, 3.1); setPos(new V3().setFromSpherical(s).add(t0)); } else if (mode === 'truck') {
        const k = (t0 ? p0.distanceTo(t0) : 5) * 0.0016, d = right.clone().multiplyScalar(-dx * k).addScaledVector(up, dy * k); setPos(p0.clone().add(d));
        if (l.opts.aim === 'poi') { const ld = this.toLocal(l, d); setVal(l, 'poi', poi0.map((c, i) => c + ld.getComponent(i))); }
      } else if (t0) setPos(p0.clone().sub(t0).multiplyScalar(Math.exp(dy * 0.006)).add(t0)); else setPos(p0.clone().addScaledVector(fwd, -dy * 0.02));
      emit('values');
    }, (_, mv) => mv && edited());
  }
  camWheel(e, k) {
    const l = activeCamera(S.project, S.t); if (!l || l.locked) return;
    const n = this.stage.nodes.get(l.id);
    if (e.altKey) setVal(l, 'focal', val(l, 'focal', S.t) * k);
    else { const w = n.target ? n.wp.clone().sub(n.target).multiplyScalar(1 / k).add(n.target) : n.wp.clone().addScaledVector(new V3(0, 0, -1).applyQuaternion(n.wq), Math.log(k) * 5); setVal(l, 'position', w.applyMatrix4(n.root.parent.matrixWorld.clone().invert()).toArray()); }
    emit('values'); clearTimeout(this.wt); this.wt = setTimeout(edited, 350);
  }
}

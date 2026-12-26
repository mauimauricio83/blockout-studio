// Three.js scene built from the project; evaluates every layer at a time and renders to 2D canvases.
import * as THREE from 'three';
import { val, isLive, activeCamera, isLayerAim, layerById, evalProp, lastT, sceneTime, outTime, S } from './model.js';
import { modelFor, copyModel } from './models3d.js';
import { LIBRARY } from './library.js';
import { track, solveLeg, BODY } from './gait.js';

const V3 = THREE.Vector3, D = Math.PI / 180;
const GRID = /* glsl */`
float gridLine(vec2 p, vec2 dd, float lw){
  vec2 dw = clamp(vec2(lw), dd, vec2(0.5)); vec2 aa = dd * 1.5;
  vec2 g = 1.0 - abs(fract(p) * 2.0 - 1.0);
  vec2 r = smoothstep(dw + aa, dw - aa, g) * clamp(lw / dw, 0.0, 1.0);
  r = mix(r, vec2(lw), clamp(dd * 2.0 - 1.0, 0.0, 1.0));
  return mix(r.x, 1.0, r.y);
}
vec2 pickPlane(vec3 p, vec3 n){ vec3 a = abs(n); return a.y > a.x && a.y > a.z ? p.xz : (a.x > a.z ? p.zy : p.xy); }`;

function gridMaterial(mat, world) {
  const u = { gStrength: { value: 0.6 }, gSize: { value: 1 }, gColor: { value: new THREE.Color('#5b6068') } };
  mat.userData.u = u;
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 gP; varying vec3 gN;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n gP = ${world ? '(modelMatrix * vec4(position,1.0)).xyz' : 'position'}; gN = ${world ? 'mat3(modelMatrix) * normal' : 'normal'};`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 gP; varying vec3 gN; uniform float gStrength; uniform float gSize; uniform vec3 gColor;${GRID}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 q = gP / gSize; vec3 fw = fwidth(q); vec2 p = pickPlane(q, gN); vec2 f = pickPlane(fw, gN);
        float m = max(gridLine(p, f, 0.022) * 0.55, gridLine(p / 5.0, f / 5.0, 0.012));
        diffuseColor.rgb = mix(diffuseColor.rgb, gColor, m * gStrength); }`);
  };
  mat.customProgramCacheKey = () => 'grid' + world;
  return mat;
}

function textCanvas(text, pill) {
  const lines = String(text).split('\n').slice(0, 4), c = document.createElement('canvas'), g = c.getContext('2d');
  const font = '700 120px "Segoe UI", Arial, sans-serif';
  g.font = font;
  const w = Math.max(60, ...lines.map((l) => g.measureText(l).width)), pad = pill ? 56 : 10;
  c.width = Math.min(4096, Math.ceil(w + pad * 2)); c.height = lines.length * 136 + (pill ? 44 : 10);
  g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (pill) {
    g.fillStyle = '#ffffff'; g.strokeStyle = '#33373d'; g.lineWidth = 8;
    g.beginPath(); g.roundRect(5, 5, c.width - 10, c.height - 10, 44); g.fill(); g.stroke();
  }
  g.fillStyle = pill ? '#1d2025' : '#ffffff';
  lines.forEach((l, i) => g.fillText(l, c.width / 2, c.height / 2 + (i - (lines.length - 1) / 2) * 136 + 6, c.width - pad));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return { tex, aspect: c.width / c.height };
}

function rampGeo(w, h, d) {
  const s = new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(d / 2, h)]);
  return new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false }).translate(0, -h / 2, -w / 2).rotateY(Math.PI / 2);
}
function stairsGeo(w, h, d) {
  const n = Math.max(2, Math.round(h / 0.2)), pts = [new THREE.Vector2(-d / 2, 0)];
  for (let i = 0; i < n; i++) pts.push(new THREE.Vector2(-d / 2 + (d * i) / n, (h * (i + 1)) / n), new THREE.Vector2(-d / 2 + (d * (i + 1)) / n, (h * (i + 1)) / n));
  pts.push(new THREE.Vector2(d / 2, 0));
  return new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: w, bevelEnabled: false }).translate(0, -h / 2, -w / 2).rotateY(Math.PI / 2);
}
// Library objects: every part scaled with the object, so a stretched table keeps its shape.
function partGeo(k, w, h, d) {
  if (k === 's') return new THREE.SphereGeometry(0.5, 24, 14).scale(w, h, d);
  if (k === 'c') return new THREE.CylinderGeometry(0.5, 0.5, 1, 24).scale(w, h, d);
  if (k === 'k') return new THREE.ConeGeometry(0.5, 1, 24).scale(w, h, d);
  if (k === 'x') return new THREE.CylinderGeometry(0.5, 0.5, 1, 24).rotateZ(Math.PI / 2).scale(w, h, d);
  if (k === 'z') return new THREE.CylinderGeometry(0.5, 0.5, 1, 24).rotateX(Math.PI / 2).scale(w, h, d);
  if (k === 'o') { const r = h / 2, t = w / 2; return new THREE.TorusGeometry(r - t, t, 8, 28).rotateY(Math.PI / 2).scale(1, 1, d / h); }
  if (k === 'r') return new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-w / 2, -h / 2), new THREE.Vector2(w / 2, -h / 2), new THREE.Vector2(0, h / 2)]), { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2);
  if (k === 'a') { const s = new THREE.Shape(), r = w * 0.35, y = Math.max(-h / 2, h / 2 - w * 0.15 - r); s.moveTo(-w / 2, -h / 2); s.lineTo(-r, -h / 2); s.lineTo(-r, y); s.absarc(0, y, r, Math.PI, 0, true); s.lineTo(r, -h / 2); s.lineTo(w / 2, -h / 2); s.lineTo(w / 2, h / 2); s.lineTo(-w / 2, h / 2); return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 20 }).translate(0, 0, -d / 2); }
  return new THREE.BoxGeometry(w, h, d);
}
function libraryParts(kind, [w, h, d]) {
  const { size, parts } = LIBRARY[kind], q = [w / size[0], h / size[1], d / size[2]];
  return parts.map(([k, x, y, z, pw, ph, pd, tint = 1, rx = 0, ry = 0, rz = 0]) => {
    const g = partGeo(k, pw, ph, pd); if (rx) g.rotateX(rx * D); if (rz) g.rotateZ(rz * D); if (ry) g.rotateY(ry * D);
    g.translate(x, y - size[1] / 2, z).scale(...q); return [g, tint];
  });
}
function shapeGeo(kind, [w, h, d]) {
  if (kind === 'sphere') return new THREE.SphereGeometry(0.5, 40, 24).scale(w, h, d);
  if (kind === 'cylinder') return new THREE.CylinderGeometry(0.5, 0.5, 1, 40).scale(w, h, d);
  if (kind === 'cone') return new THREE.ConeGeometry(0.5, 1, 40).scale(w, h, d);
  if (kind === 'ramp') return rampGeo(w, h, d);
  if (kind === 'stairs') return stairsGeo(w, h, d);
  return new THREE.BoxGeometry(w, h, d);
}

// Depth pass: white is near, black is far, spaced like the inverse-depth maps video models are trained on.
const depthRange = { dNear: { value: 1 }, dFar: { value: 30 } };
const depthMats = [THREE.FrontSide, THREE.BackSide, THREE.DoubleSide].map((side) => {
  const m = new THREE.MeshBasicMaterial({ side, fog: false });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, depthRange);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float dZ;').replace('#include <project_vertex>', '#include <project_vertex>\ndZ = -mvPosition.z;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float dZ; uniform float dNear; uniform float dFar;')
      .replace('#include <colorspace_fragment>', 'gl_FragColor = vec4(vec3(clamp((1.0 / max(dZ, 0.001) - 1.0 / dFar) / (1.0 / dNear - 1.0 / dFar), 0.0, 1.0)), 1.0);');
  };
  m.customProgramCacheKey = () => 'depth';
  return m;
});
const BLACK = new THREE.Color(0);

const sits = (l) => l.props.sit.keys.length > 0 || l.props.sit.v > 0; // a block only gets knees when it needs them

export class Stage {
  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    const r = this.renderer;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.NoToneMapping; r.setPixelRatio(1); r.setScissorTest(true); r.autoClear = true;
    r.info.autoReset = true;
    this.size = [0, 0];
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog('#fff', 30, 90);
    this.bg = new THREE.Color();
    this.nodes = new Map();
    this.hemi = new THREE.AmbientLight('#fff', 1); this.scene.add(this.hemi);
    this.set = new THREE.Group(); this.scene.add(this.set);
    this.cam = new THREE.PerspectiveCamera(40, 16 / 9, 0.05, 600);
    this.floorMat = gridMaterial(new THREE.MeshLambertMaterial({ side: THREE.FrontSide }), true);
    this.wallMat = gridMaterial(new THREE.MeshLambertMaterial({ side: THREE.BackSide }), true);
    this.backMat = gridMaterial(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), true);
    this.ray = new THREE.Raycaster();
  }

  // ---- building ----
  sig(l) { return JSON.stringify([l.type, l.opts.shape, l.opts.size, l.opts.pivot, l.opts.height, l.opts.label, l.opts.labelMode, l.opts.labelSize, l.opts.text, l.opts.kind, l.opts.grid, l.opts.body, l.opts.asset, l.opts.fit, l.opts.flat, l.type === 'person' && l.opts.body === 'block' && sits(l), l.type === 'model' && modelFor(l.opts.asset).state, this.edges]); }
  sync() {
    const p = S.project, env = p.layers.find((l) => l.type === 'env');
    this.edges = env.opts.edges;
    const live = new Set(p.layers.map((l) => l.id));
    for (const [id, n] of this.nodes) if (!live.has(id)) this.drop(id, n);
    for (const l of p.layers) {
      if (l.type === 'env') continue;
      const sg = this.sig(l), n = this.nodes.get(l.id);
      if (!n) this.nodes.set(l.id, this.make(l, sg));
      else if (n.sig !== sg) this.remake(l, n, sg);
    }
    for (const l of p.layers) {
      if (l.type === 'env') continue;
      const n = this.nodes.get(l.id), par = (l.parent && this.nodes.get(l.parent)?.root) || this.scene;
      if (n.root.parent !== par) par.add(n.root);
    }
    const o = env.opts, es = JSON.stringify([o.set, o.width, o.depth, o.height]);
    if (es !== this.envSig) {
      this.envSig = es;
      this.set.traverse((x) => x.geometry?.dispose()); this.set.clear();
      const mesh = (g, m) => { const x = new THREE.Mesh(g, m); x.receiveShadow = true; this.set.add(x); return x; };
      const room = o.set === 'room';
      if (o.set !== 'none') mesh(new THREE.PlaneGeometry(room ? o.width : 600, room ? o.depth : 600).rotateX(-Math.PI / 2), this.floorMat);
      if (o.set === 'wall') mesh(new THREE.PlaneGeometry(600, o.height).translate(0, o.height / 2, -o.depth / 2), this.backMat);
      if (room) {
        const g = new THREE.BoxGeometry(o.width, o.height, o.depth).translate(0, o.height / 2, 0);
        const none = new THREE.MeshBasicMaterial({ visible: false });
        mesh(g, [this.wallMat, this.wallMat, none, none, this.wallMat, this.wallMat]);
      }
    }
  }
  drop(id, n) {
    for (const c of [...n.root.children]) if (c !== n.body) this.scene.add(c);
    n.root.removeFromParent(); this.freeBody(n);
    if (n.light) { n.light.removeFromParent(); n.light.target?.removeFromParent(); n.light.dispose(); }
    this.nodes.delete(id);
  }
  freeBody(n) {
    n.body.traverse((x) => { if (!x.userData.shared) x.geometry?.dispose?.(); for (const m of [].concat(x.material || [])) { if (!x.userData.shared) m.map?.dispose(); m.dispose(); } });
    n.body.removeFromParent();
  }
  remake(l, n, sg) {
    const kids = n.root.children.filter((c) => c !== n.body), old = n.root;
    this.freeBody(n);
    if (n.light) { n.light.removeFromParent(); n.light.target?.removeFromParent(); n.light.dispose(); }
    const m = this.make(l, sg); kids.forEach((c) => m.root.add(c));
    old.removeFromParent(); this.nodes.set(l.id, m);
  }
  make(l, sig) {
    const root = new THREE.Group(), body = new THREE.Group();
    root.rotation.order = 'YXZ'; root.add(body); this.scene.add(root);
    const n = { sig, root, body, mats: [], own: [], inks: [], lines: [], type: l.type };
    const solid = (geo, parent = body, tint = 1) => {
      const m = gridMaterial(new THREE.MeshLambertMaterial(), false);
      m.userData.tint = tint; m.userData.u.gStrength.value = l.opts.grid ? 0.7 : 0; m.userData.u.gSize.value = 0.25;
      m.polygonOffset = true; m.polygonOffsetFactor = 1; m.polygonOffsetUnits = 1;
      const x = new THREE.Mesh(geo, m); x.castShadow = x.receiveShadow = true; x.userData.layer = l.id;
      parent.add(x); n.mats.push(m);
      if (this.edges) {
        const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), new THREE.LineBasicMaterial({ color: '#1c1f24', transparent: true, opacity: 0.55 }));
        x.add(e); n.lines.push(e.material);
      }
      return x;
    };
    const decal = (text, w, h, place, scale) => {
      const { tex, aspect } = textCanvas(text, false);
      const ph = Math.min(h, w / aspect) * scale;
      const m = new THREE.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      n.inks.push(m);
      for (const f of place) { const x = new THREE.Mesh(new THREE.PlaneGeometry(ph * aspect, ph), m); f(x); x.renderOrder = 1; (x.userData.parent || body).add(x); }
    };
    const pill = (text, y, scale) => {
      const { tex, aspect } = textCanvas(text, true), h = 0.32 * scale;
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, fog: false }));
      s.scale.set(h * aspect, h, 1); s.position.y = y + h * 0.75; s.userData.pill = [h * aspect, h, y];
      s.userData.layer = l.id; body.add(s); n.pill = s;
    };
    const o = l.opts, ls = (o.labelSize || 100) / 100;
    if (l.type === 'person' && o.body === 'posable') {
      // Jointed figure. The hips drop or rise so the lowest point of the pose always rests on the floor.
      const H = o.height, thigh = H * BODY.thigh, shin = H * (BODY.shin + BODY.ankle), up = H * 0.165, low = H * 0.175, tw = H * 0.22, th = H * 0.33, td = H * 0.13, hd = H * 0.15, lim = H * 0.075;
      const group = (parent, x, y, z = 0, order = 'XZY') => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.order = order; parent.add(g); return g; };
      const box = (w, h, d, y, parent, tint, z = 0) => solid(new THREE.BoxGeometry(w, h, d).translate(0, y, z), parent, tint);
      const hips = group(body, 0, thigh + shin), torso = group(hips, 0, 0, 0, 'YXZ'), j = { hips, torso };
      box(tw, th, td, th / 2, torso, 1);
      n.head = group(torso, 0, th + H * 0.015, 0, 'YXZ');
      box(hd, hd, hd, hd / 2, n.head, 1.12); box(hd * 0.26, hd * 0.26, hd * 0.3, hd * 0.45, n.head, 0.7, hd * 0.65);
      for (const [k, sx] of [['L', 1], ['R', -1]]) {
        const a = j['arm' + k] = group(torso, sx * (tw / 2 + lim * 0.42), th - lim * 0.45); box(lim * 0.8, up, lim * 0.85, -up / 2 + lim * 0.3, a, 0.86);
        const e = j['elbow' + k] = group(a, 0, -up + lim * 0.3); box(lim * 0.72, low, lim * 0.75, -low / 2, e, 1.05);
        const g = j['leg' + k] = group(hips, sx * tw * 0.26, 0); box(lim * 1.15, thigh, lim * 1.25, -thigh / 2, g, 0.82);
        const c = j['knee' + k] = group(g, 0, -thigh); const sh = H * BODY.shin, f = j['ankle' + k] = group(c, 0, -sh); box(lim, sh, lim * 1.05, -sh / 2, c, 0.74); box(lim * 1.05, lim * 0.6, lim * 2.1, -lim * 0.3, f, 0.6, lim * 0.5);
      }
      n.joints = j; n.dims = { thigh, shin, lim }; n.height = H;
      if (o.label && o.labelMode === 'surface') decal(o.label, tw * 0.92, th * 0.5, [(x) => { x.position.set(0, th * 0.6, td / 2 + 0.003); x.userData.parent = torso; }, (x) => { x.position.set(0, th * 0.6, -td / 2 - 0.003); x.rotation.y = Math.PI; x.userData.parent = torso; }], ls);
      if (o.label && o.labelMode === 'float') { pill(o.label, H, ls); }
    } else if (l.type === 'model') {
      const got = modelFor(o.asset);
      if (got.state !== 'ready') { solid(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)); n.height = 1; pill(got.state === 'loading' ? 'Loading…' : 'Missing model', 1, 0.8); } else {
        const k = o.fit > 0 ? o.fit / Math.max(...got.size) : 1, g = copyModel(got); g.scale.setScalar(k); body.add(g); n.height = got.size[1] * k;
        g.traverse((x) => {
          if (!x.isMesh) return; x.userData.shared = true; x.userData.layer = l.id; x.castShadow = x.receiveShadow = true;
          if (o.flat) { const m = gridMaterial(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), false); m.userData.tint = 1; m.userData.u.gStrength.value = o.grid ? 0.7 : 0; m.userData.u.gSize.value = 0.25; m.polygonOffset = true; m.polygonOffsetFactor = 1; m.polygonOffsetUnits = 1; x.material = m; n.mats.push(m); } else { const list = [].concat(x.material).map((m) => { const c = m.clone(); c.userData = { base: m.opacity, tr: m.transparent }; n.own.push(c); return c; }); x.material = Array.isArray(x.material) ? list : list[0]; }
          if (this.edges && got.tris < 60000 && !x.isSkinnedMesh) { const e = new THREE.LineSegments(new THREE.EdgesGeometry(x.geometry, 30), new THREE.LineBasicMaterial({ color: '#1c1f24', transparent: true, opacity: 0.55 })); n.lines.push(e.material); (n.wires ||= []).push([x, e]); }
        });
        for (const [x, e] of n.wires || []) x.add(e);
        if (o.label && o.labelMode !== 'none') pill(o.label, n.height, ls);
      }
    } else if (l.type === 'person') {
      const H = o.height, bw = H * 0.27, bd = H * 0.15, bh = H * 0.82, hd = H * 0.15;
      let base = body, off = 0;
      if (sits(l)) { // three blocks in place of one: body, thighs, shins
        const shin = H * 0.3, thigh = H * 0.22, td = H * 0.12, hip = new THREE.Group(), leg = new THREE.Group(), knee = new THREE.Group(); off = shin + thigh; hip.position.y = off; body.add(hip); hip.add(leg); knee.position.y = -thigh; leg.add(knee); base = hip;
        solid(new THREE.BoxGeometry(bw, bh - off, bd).translate(0, (bh - off) / 2, 0), hip); solid(new THREE.BoxGeometry(bw * 0.94, thigh, td).translate(0, -thigh / 2, 0), leg, 0.86); solid(new THREE.BoxGeometry(bw * 0.88, shin, td * 0.9).translate(0, -shin / 2, 0), knee, 0.76); n.sit = { hip, leg, knee, thigh, shin };
      } else solid(new THREE.BoxGeometry(bw, bh, bd).translate(0, bh / 2, 0));
      n.head = new THREE.Group(); n.head.position.y = bh + H * 0.015 - off; n.head.rotation.order = 'YXZ'; base.add(n.head);
      solid(new THREE.BoxGeometry(hd, hd, hd).translate(0, hd / 2, 0), n.head, 1.12);
      solid(new THREE.BoxGeometry(hd * 0.26, hd * 0.26, hd * 0.3).translate(0, hd * 0.45, hd * 0.65), n.head, 0.7);
      n.height = H;
      if (o.label && o.labelMode === 'surface') decal(o.label, bw * 0.9, bh * 0.25, [(x) => { x.position.set(0, bh * 0.78 - off, bd / 2 + 0.003); x.userData.parent = base; }, (x) => { x.position.set(0, bh * 0.78 - off, -bd / 2 - 0.003); x.rotation.y = Math.PI; x.userData.parent = base; }], ls);
      if (o.label && o.labelMode === 'float') pill(o.label, H, ls);
    } else if (l.type === 'shape') {
      const [w, h, d] = o.size, y0 = o.pivot === 'center' ? 0 : h / 2;
      if (LIBRARY[o.shape]) for (const [g, tint] of libraryParts(o.shape, o.size)) solid(g.translate(0, y0, 0), body, tint); else solid(shapeGeo(o.shape, o.size).translate(0, y0, 0));
      n.height = o.pivot === 'center' ? 0 : h;
      if (o.label && o.labelMode === 'surface' && (o.shape === 'box' || o.shape === 'card')) {
        const e = 0.004, k = 0.8;
        const faces = [(x) => x.position.set(0, y0, d / 2 + e), (x) => { x.position.set(0, y0, -d / 2 - e); x.rotation.y = Math.PI; }];
        decal(o.label, w * k, h * k * 0.6, faces, ls);
        if (o.shape === 'box') {
          decal(o.label, d * k, h * k * 0.6, [(x) => { x.position.set(w / 2 + e, y0, 0); x.rotation.y = Math.PI / 2; }, (x) => { x.position.set(-w / 2 - e, y0, 0); x.rotation.y = -Math.PI / 2; }], ls);
          decal(o.label, w * k, d * k * 0.6, [(x) => { x.position.set(0, y0 + h / 2 + e, 0); x.rotation.x = -Math.PI / 2; }], ls);
        }
      } else if (o.label && o.labelMode !== 'none') pill(o.label, y0 + h / 2, ls);
    } else if (l.type === 'text') {
      const { tex, aspect } = textCanvas(o.text || ' ', false), h = o.height * String(o.text).split('\n').length;
      const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.02 }); m.userData.tint = 1; n.mats.push(m);
      for (const r of [0, Math.PI]) { const x = new THREE.Mesh(new THREE.PlaneGeometry(h * aspect, h), m); x.rotation.y = r; x.userData.layer = l.id; body.add(x); }
    } else if (l.type === 'light') {
      const k = o.kind;
      const L = k === 'sun' ? new THREE.DirectionalLight() : k === 'spot' ? new THREE.SpotLight() : new THREE.PointLight();
      if (k !== 'point') this.scene.add(L.target);
      L.shadow.mapSize.set(k === 'point' ? 1024 : 2048, k === 'point' ? 1024 : 2048);
      L.shadow.bias = -0.0004; L.shadow.normalBias = 0.03; L.shadow.radius = 3;
      if (k === 'sun') { Object.assign(L.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 0.5, far: 90 }); L.shadow.camera.updateProjectionMatrix(); }
      this.scene.add(L); n.light = L;
    }
    return n;
  }

  // ---- evaluation ----
  apply(t) {
    const p = S.project;
    for (const l of p.layers) {
      const live = isLive(l, p, t);
      if (l.type === 'env') { this.applyEnv(l, t); continue; }
      const n = this.nodes.get(l.id); if (!n) continue;
      n.body.visible = live;
      n.root.position.fromArray(val(l, 'position', t));
      if (l.type === 'camera' || l.type === 'light') continue;
      const r = val(l, 'rotation', t), s = val(l, 'scale', t);
      n.root.rotation.set(r[0] * D, r[1] * D + (l.opts.autoOrient ? this.heading(l, t) : 0), r[2] * D);
      n.root.scale.set(...s.map((x) => (Math.abs(x) < 0.01 ? 0.0001 : x / 100)));
      if (n.head) n.head.rotation.set(val(l, 'headTilt', t) * D, val(l, 'headTurn', t) * D, 0);
      if (n.joints) this.pose(l, n, t);
      if (n.sit) { const a = (val(l, 'sit', t) / 100) * 84 * D, q = n.sit; q.leg.rotation.x = -a; q.knee.rotation.x = a; q.hip.position.y = q.shin + q.thigh * Math.cos(a); }
      if (n.mats.length || n.own.length) {
        const c = new THREE.Color(val(l, 'color', t)), op = val(l, 'opacity', t) / 100;
        const lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
        for (const m of n.mats) { m.color.copy(c).multiplyScalar(m.userData.tint); m.opacity = op; const tr = op < 0.999 || l.type === 'text'; if (m.transparent !== tr) { m.transparent = tr; m.needsUpdate = true; } }
        for (const m of n.inks) { m.color.set(lum > 0.36 ? '#15171a' : '#ffffff'); m.opacity = op; }
        for (const m of n.lines) m.opacity = 0.55 * op;
        for (const m of n.own) { m.opacity = m.userData.base * op; const tr = m.userData.tr || op < 0.999; if (m.transparent !== tr) { m.transparent = tr; m.needsUpdate = true; } }
        n.op = op;
        if (n.pill) n.pill.material.opacity = op;
        if (op <= 0.001) n.body.visible = false;
        n.body.traverse((x) => { if (x.isMesh && x.userData.layer) x.castShadow = op > 0.5 && l.type !== 'text'; });
      }
    }
    this.scene.updateMatrixWorld(true);
    const q = new THREE.Quaternion(), m4 = new THREE.Matrix4(), e = new THREE.Euler(0, 0, 0, 'YXZ');
    for (const l of p.layers) {
      if (l.type !== 'camera' && l.type !== 'light') continue;
      const n = this.nodes.get(l.id), par = n.root.parent;
      n.root.updateWorldMatrix(true, false);
      const wp = new V3().setFromMatrixPosition(n.root.matrixWorld), pq = par.getWorldQuaternion(new THREE.Quaternion());
      n.wp = wp; n.target = this.target(l, t);
      if (l.type === 'camera') {
        const r = val(l, 'rotation', t); e.set(r[0] * D, r[1] * D, r[2] * D); q.setFromEuler(e);
        const w = new THREE.Quaternion();
        if (n.target) { m4.lookAt(wp, n.target, new V3(0, 1, 0)); w.setFromRotationMatrix(m4); } else w.copy(pq);
        n.wq = w.multiply(q);
        n.root.quaternion.copy(pq.clone().invert().multiply(n.wq));
        const ps = par.getWorldScale(new V3()); n.root.scale.set(1 / ps.x, 1 / ps.y, 1 / ps.z);
      } else {
        const live = isLive(l, p, t), L = n.light, I = val(l, 'intensity', t) / 100, k = l.opts.kind;
        L.color.set(val(l, 'color', t));
        L.intensity = live ? I * Math.PI * (k === 'sun' ? 1 : 16) : 0;
        L.castShadow = !!l.opts.shadow;
        const tg = n.target || new V3();
        if (k === 'sun') { const dir = wp.clone().sub(tg); if (dir.lengthSq() < 1e-6) dir.set(0, 1, 0); L.target.position.copy(tg); L.position.copy(tg).add(dir.setLength(40)); } else L.position.copy(wp);
        if (k === 'spot') { L.target.position.copy(tg); L.angle = (val(l, 'cone', t) / 2) * D; L.penumbra = val(l, 'feather', t) / 100; }
      }
    }
    this.scene.updateMatrixWorld(true);
  }
  // Joint angles, plus the automatic walk or run while the figure travels.
  pose(l, n, t) {
    const j = n.joints, v = (id) => val(l, id, t), H = n.height, w = l.opts.gait ? this.stride(l, t) : null, T = v('torso'), sides = [['L', 1], ['R', -1]], { lim } = n.dims, seat = v('sit') / 100;
    const rest = sides.map(([k]) => Math.min(1, (Math.abs(v('leg' + k)[0]) + seat * 90) / 60)), m = w ? w.amp * (1 - Math.max(...rest)) : 0, st = w?.style, run = w ? w.run : 0, on = w ? w.amp : 0;
    const hy = w ? w.yaw * m * D : 0, hz = w ? w.list * m * D : 0; j.hips.rotation.set(0, hy, hz); j.hips.position.x = w ? w.x * m : 0;
    j.torso.rotation.set((T[0] + on * (run * 9 + (st?.lean || 0) + Math.min(4, (w?.speed || 0) * 4) * (1 - run))) * D, T[1] * D - hy * 1.8, -T[2] * D - hz * 1.15);
    if (n.head && w) { n.head.rotation.y += hy * 0.8; n.head.rotation.x += on * (st.head - run * 6) * D; }
    let low = Infinity;
    sides.forEach(([k, sx], i) => {
      const A = v('arm' + k), G = v('leg' + k), K = v('knee' + k) + seat * 88, free = Math.max(0, 1 - Math.abs(A[0]) / 50 - Math.abs(A[1]) / 60) * on;
      const beat = w ? w.beat * sx : 0, reach = w ? (run * 32 + (1 - run) * Math.min(20, 8 + 26 * w.speed)) * st.arm : 0; // each arm swings with the opposite leg
      j['arm' + k].rotation.set(-(A[0] + seat * 28 + free * (beat * reach - run * 14 + (1 - run) * 2)) * D, A[2] * sx * D, (A[1] + free * 3) * sx * D);
      j['elbow' + k].rotation.x = -Math.max(0, v('elbow' + k) + seat * 45 + free * (run * 82 + (1 - run) * 14 + st?.elbow + beat * (6 + run * 14) || 0)) * D;
      let g = null;
      if (w && m > 0) { // the hip joint moves with the pelvis; the ankle stays where the step puts it
        const f = w.feet[i], jx = sx * H * BODY.hip, c = Math.cos(hz), s = Math.sin(hz), cy = Math.cos(hy), sy = Math.sin(hy), dx = f.pos[0] - w.x, dy = f.pos[1] - w.y, x = dx * c + dy * s, y = -dx * s + dy * c;
        g = solveLeg([x * cy - f.pos[2] * sy - jx, y, x * sy + f.pos[2] * cy], H); g.foot = -f.pitch - g.knee + g.swing;
      }
      const swing = G[0] + seat * 88 + (g ? g.swing * m : 0), out = G[1] * sx + (g ? g.out * m : 0), knee = K + (g ? g.knee * m : 0), foot = g ? g.foot * m : 0;
      j['leg' + k].rotation.set(-swing * D, G[2] * sx * D, out * D); j['knee' + k].rotation.x = knee * D; j['ankle' + k].rotation.x = foot * D;
      const co = Math.cos(out * D), ky = -H * BODY.thigh * Math.cos(swing * D) * co, an = (knee - swing) * D, fa = an + foot * D;
      const sole = ky - (H * BODY.shin * Math.cos(an) + lim * 0.6 * Math.cos(fa) + Math.max(lim * 1.55 * Math.sin(fa), -lim * 0.55 * Math.sin(fa))) * co; // toe or heel, whichever is lower
      low = Math.min(low, (ky - lim * 0.55) * (1 - m) + sole * m, sole);
    });
    low = Math.min(low, m > 0.99 ? Infinity : -lim * 0.6);
    j.hips.position.y = m > 0 ? Math.max(-low * (1 - m) + w.y * m, m < 0.98 ? -low : 0) : -low;
  }
  // Steps for the whole path, worked out once per set of position keys.
  stride(l, t) {
    const pr = l.props.position; if (pr.keys.length < 2) return null;
    const o = l.opts, a = pr.keys[0].t, b = pr.keys[pr.keys.length - 1].t, ends = [a <= l.in + 0.02, b >= lastT() - 0.02 || (l.out != null && b >= l.out - 0.05)], key = JSON.stringify([pr.keys, o.height, o.autoOrient, o.jog, o.walk, ends, l.props.rotation]);
    let c = (this.steps ||= new Map()).get(l.id);
    if (c?.key !== key) {
      let seed = 0; for (const x of l.id) seed = (seed * 31 + x.charCodeAt(0)) % 997;
      // A Hold keyframe with a different place after it is a jump. Nobody walks it, so each side has its own steps; without a pause in between the walk is already going.
      const runs = [[pr.keys[0]]]; pr.keys.slice(1).forEach((k, i) => { const p = pr.keys[i]; if (p.e === 'hold' && Math.hypot(k.v[0] - p.v[0], k.v[2] - p.v[2]) > 0.02) runs.push([k]); else runs[runs.length - 1].push(k); });
      const near = (p, q) => q[0].t - p[p.length - 1].t < 1.6 / S.project.fps;
      c = { key, runs: runs.map((r, i) => {
        const a = r[0].t, b = r[r.length - 1].t, open = [i ? near(runs[i - 1], r) : ends[0], i < runs.length - 1 ? near(r, runs[i + 1]) : ends[1]], fit = runs.length > 1 ? (x) => Math.min(b, Math.max(a, x)) : (x) => x; if (r.length < 2) return { a, b, open, at: () => null };
        return { a, b, open, ...track((x) => evalProp(pr, fit(x), 'vec3'), (x) => evalProp(l.props.rotation, fit(x), 'vec3')[1] * D, a - (open[0] ? 0 : 0.4), b + (open[1] ? 0 : 0.4), { height: o.height, jog: o.jog, auto: o.autoOrient, style: o.walk, open, seed: seed / 997 }) };
      }) }; this.steps.set(l.id, c);
    }
    let r = c.runs[0]; for (const x of c.runs) if (t >= x.a - 1e-6) r = x;
    return (t < r.a - 0.4 && !r.open[0]) || (t > r.b + 0.4 && !r.open[1]) ? null : r.at(t);
  }
  target(l, t) {
    if (l.type === 'light' && l.opts.kind === 'point') return null;
    if (l.opts.aim === 'free') return null;
    if (isLayerAim(l)) {
      const n = this.nodes.get(l.opts.aim); if (!n) return new V3(...val(l, 'poi', t));
      return new V3(0, l.opts.aimHeight ?? 0, 0).add(new V3().setFromMatrixPosition(n.root.matrixWorld));
    }
    return new V3(...val(l, 'poi', t)).applyMatrix4(this.nodes.get(l.id).root.parent.matrixWorld);
  }
  // Direction of travel; when paused between moves, holds the last heading (or looks ahead to the first).
  heading(l, t) {
    const prop = l.props.position; if (prop.keys.length < 2) return 0;
    const a = prop.keys[0].t, b = prop.keys[prop.keys.length - 1].t, h = 1 / 48;
    const at = (x) => { const p = val(l, 'position', x - h), q = val(l, 'position', x + h), dx = q[0] - p[0], dz = q[2] - p[2]; return Math.hypot(dx, dz) > 0.0012 ? Math.atan2(dx, dz) : null; };
    const c = Math.min(b, Math.max(a, t));
    for (let x = c; x >= a - h; x -= h) { const r = at(x); if (r !== null) return r; }
    for (let x = c; x <= b + h; x += h) { const r = at(x); if (r !== null) return r; }
    return 0;
  }
  applyEnv(l, t) {
    this.bg.set(val(l, 'background', t)); this.scene.fog.color.copy(this.bg);
    this.ambient = [val(l, 'ambientColor', t), (val(l, 'ambient', t) / 100) * Math.PI];
    const f = val(l, 'floor', t), g = val(l, 'grid', t) / 100;
    for (const m of [this.floorMat, this.wallMat, this.backMat]) { m.color.set(f); m.userData.u.gStrength.value = g; m.userData.u.gSize.value = l.opts.gridSize; m.userData.u.gColor.value.set(l.opts.gridColor); }
  }
  // Configure the program camera at time t. Returns null when no camera layer is live.
  programCamera(t) {
    const p = S.project, l = (this.only && layerById(this.only)) || activeCamera(p, t), c = this.cam; // only: one camera for an export, also outside its own time
    c.aspect = p.width / p.height;
    if (!l) { c.position.set(0, 1.6, 8); c.quaternion.identity(); this.lens(c, 35); c.updateMatrixWorld(); return null; }
    const n = this.nodes.get(l.id);
    c.position.copy(n.wp); c.quaternion.copy(n.wq);
    const sh = val(l, 'shake', t) / 100;
    if (sh > 0) {
      const s = t * (l.opts.shakeSpeed || 1), w = (a, b, d, o) => Math.sin(s * a + o) * 0.5 + Math.sin(s * b + o * 2.3) * 0.32 + Math.sin(s * d + o * 4.1) * 0.18;
      const e = new THREE.Euler(w(2.1, 4.7, 9.3, 0.4) * 0.012 * sh, w(1.7, 3.9, 8.1, 1.9) * 0.014 * sh, w(1.3, 3.1, 6.7, 3.2) * 0.009 * sh, 'YXZ');
      c.quaternion.multiply(new THREE.Quaternion().setFromEuler(e));
      c.position.add(new V3(w(1.1, 2.9, 6.1, 5) * 0.03 * sh, w(1.9, 3.7, 7.3, 2.2) * 0.03 * sh, 0).applyQuaternion(c.quaternion));
    }
    this.lens(c, val(l, 'focal', t)); c.updateMatrixWorld();
    return l;
  }
  lens(c, mm) { c.fov = Stage.vfov(mm, c.aspect); c.updateProjectionMatrix(); }
  static vfov(mm, aspect) { const h = aspect >= 1 ? 36 / aspect : 36; return (2 * Math.atan(h / 2 / mm)) / D; }

  // A small picture of one shape, for the library.
  thumb(kind, w, h) {
    const o = LIBRARY[kind]?.size || { box: [1, 1, 1], card: [1.6, 1, 0.05], ramp: [1, 0.7, 1.3], stairs: [1, 0.9, 1.3] }[kind] || [1, 1.1, 1], scene = new THREE.Scene(), g = new THREE.Group(), made = [];
    for (const [geo, tint] of LIBRARY[kind] ? libraryParts(kind, o) : [[shapeGeo(kind, o), 1]]) {
      const m = new THREE.MeshLambertMaterial({ color: new THREE.Color('#b9bec6').multiplyScalar(tint), polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }), e = new THREE.EdgesGeometry(geo, 30), lm = new THREE.LineBasicMaterial({ color: '#1c1f24' });
      g.add(new THREE.Mesh(geo, m), new THREE.LineSegments(e, lm)); made.push(geo, m, e, lm);
    }
    const sun = new THREE.DirectionalLight('#fff', 2.2); sun.position.set(3, 5, 4); scene.add(g, sun, new THREE.AmbientLight('#fff', 1.6));
    const r = Math.hypot(...o) / 2, cam = new THREE.PerspectiveCamera(24, w / h, r * 0.1, r * 30); cam.position.set(0.62, 0.42, 1).setLength((r / Math.sin(12 * D)) * 0.96); cam.lookAt(0, 0, 0);
    const c = document.createElement('canvas'); c.width = w * 2; c.height = h * 2; this.ensure(w * 2, h * 2); const R = this.renderer; R.setViewport(0, 0, w * 2, h * 2); R.setScissor(0, 0, w * 2, h * 2); R.setClearColor(0, 0); R.render(scene, cam);
    c.getContext('2d').drawImage(R.domElement, 0, this.size[1] - h * 2, w * 2, h * 2, 0, 0, w * 2, h * 2); made.forEach((x) => x.dispose()); return c.toDataURL();
  }

  // ---- rendering ----
  ensure(w, h) { if (w > this.size[0] || h > this.size[1]) { this.size = [Math.max(w, this.size[0]), Math.max(h, this.size[1])]; this.renderer.setSize(...this.size, false); } }
  draw(camera, w, h, ctx, dx, dy, dw, dh, mode = 'final', pass = 'full') {
    w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
    this.ensure(w, h);
    const r = this.renderer, final = mode === 'final', fog = this.scene.fog, f = [fog.near, fog.far];
    r.setViewport(0, 0, w, h); r.setScissor(0, 0, w, h);
    this.scene.background = mode === 'ortho' ? null : this.bg;
    this.set.visible = mode !== 'ortho';
    if (!final) { fog.near = 1e5; fog.far = 1e6; }
    this.hemi.color.set(final ? this.ambient[0] : '#ffffff'); this.hemi.intensity = final ? this.ambient[1] : Math.max(this.ambient[1], 2.1);
    r.setClearColor(0, 0);
    const undo = pass === 'full' ? null : this.strip(pass);
    r.render(this.scene, camera);
    undo?.();
    ctx.drawImage(r.domElement, 0, this.size[1] - h, w, h, dx, dy, dw, dh);
    [fog.near, fog.far] = f; this.set.visible = true;
  }
  renderFrame(t, ctx, w, h, pass = 'full') { this.apply(t); this.programCamera(t); this.draw(this.cam, w, h, ctx, 0, 0, w, h, 'final', pass); }
  // Temporarily remove labels and grids (clean), or turn everything into depth. Returns a function that puts it all back.
  strip(pass) {
    const back = [], set = (o, k, v) => { const was = o[k]; o[k] = v; back.push(() => { o[k] = was; }); };
    if (pass === 'clean') {
      for (const m of [this.floorMat, this.wallMat, this.backMat]) set(m.userData.u.gStrength, 'value', 0);
      for (const n of this.nodes.values()) { n.inks.forEach((m) => set(m, 'visible', false)); if (n.pill) set(n.pill, 'visible', false); n.mats.forEach((m) => m.userData.u && set(m.userData.u.gStrength, 'value', 0)); }
    } else {
      const text = new Set(); for (const n of this.nodes.values()) { n.inks.forEach((m) => text.add(m)); if (n.type === 'text' || (n.op ?? 1) < 0.5) set(n.body, 'visible', false); }
      this.scene.traverse((x) => {
        if (x.isSprite || x.isLineSegments) return set(x, 'visible', false);
        if (!x.isMesh) return;
        const swap = (m) => (m.visible === false ? m : depthMats[m.side]);
        if (text.has(x.material)) set(x, 'visible', false); else set(x, 'material', Array.isArray(x.material) ? x.material.map(swap) : swap(x.material));
      });
      set(this.scene, 'background', BLACK); set(this.renderer.shadowMap, 'autoUpdate', false);
    }
    return () => back.reverse().forEach((f) => f());
  }
  // One near/far range for the whole shot, so the depth video never flickers.
  setDepthRange(near, far) { depthRange.dNear.value = near; depthRange.dFar.value = Math.max(far, near + 0.1); }
  autoDepth(from = 0, to = lastT()) {
    let lo = Infinity, hi = 0; const b = new THREE.Box3(), v = new V3(), f = new THREE.Frustum(), N = 24;
    for (let i = 0; i <= N; i++) {
      const p = S.project, t = sceneTime(p, outTime(p, from) + ((outTime(p, to) - outTime(p, from)) * i) / N); this.apply(t); this.programCamera(t); const c = this.cam;
      f.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
      for (const n of this.nodes.values()) {
        if (n.light || n.type === 'camera' || n.type === 'null' || n.type === 'text' || !n.body.visible) continue;
        b.makeEmpty(); n.body.traverse((x) => { if (x.isMesh && x.userData.layer) { if (!x.geometry.boundingBox) x.geometry.computeBoundingBox(); b.union(x.geometry.boundingBox.clone().applyMatrix4(x.matrixWorld)); } });
        if (b.isEmpty() || !f.intersectsBox(b)) continue;
        for (let k = 0; k < 8; k++) { v.set(k & 1 ? b.max.x : b.min.x, k & 2 ? b.max.y : b.min.y, k & 4 ? b.max.z : b.min.z).applyMatrix4(c.matrixWorldInverse); lo = Math.min(lo, Math.max(0.2, -v.z)); hi = Math.max(hi, -v.z); }
      }
    }
    if (!(hi > 0)) { lo = 2; hi = 20; }
    const r = { near: +Math.max(0.2, lo * 0.85).toFixed(2), far: +Math.max(lo + 3, hi * 1.8).toFixed(1) }; this.apply(S.t); return r;
  }
  pick(camera, ndc) {
    this.ray.setFromCamera(ndc, camera);
    const objs = [];
    for (const [id, n] of this.nodes) { const l = layerById(id); if (l && !l.locked && n.body.visible) n.body.traverse((x) => x.isMesh && x.userData.layer && objs.push(x)); }
    return this.ray.intersectObjects(objs, false)[0] || null;
  }
}

import { LIBRARY } from './library.js';
import { libraryDialog } from './libui.js';
import { S, on, emit, emptyProject, demoProject, validateProject, loadProject, makeLayer, setTime, setSel, setVal, selected, commit, edited, undo, uid, PALETTE, SHAPES, lastT, snapT, val, activeCamera, layerById, layerOut, clamp, visibleProps, addKey, openShot, eachShot, addShot, cloneShot, evalProp, isLive, refAt, outTime, sceneTime, outDur, warped, cuts, sayTime, lineIssue, TARGETS, targetIssues, fitTarget, DEFS, FRAMES, frameName, stretches, stretchAt, sameSpot, spanOf, frameTime, takeAt, takeTime, addToBin, binOf, amend } from './model.js';
import { Stage } from './stage.js';
import { View, VIEW_MODES } from './views.js';
import { Panel } from './panel.js';
import { Timeline, timecode } from './timeline.js';
import { h, icon, menu, dialog, toast, askSave, askFolder, pickFiles, kb, MAC, safeName, select, drag, numField, check } from './dom.js';
import { exportMp4, frameCount, RATES, cameraClips, soundPlan } from './export.js';
import { Bin, importFiles, useAsClip, placeTake, pinFrame, versions, kindOf, relink, isMissing, ACCEPT } from './bin.js';
import { Desk } from './desk.js';
import { SoundPanel } from './soundpanel.js';
import { startSound, stopSound, resound, warm, forgetSounds, hasSound, anySound, guides, evenOut, mixWav, planOf, mixer, buffer } from './sound.js';
import { settingsDialog } from './setui.js';
import { projectWizard } from './wizard.js';
import { zip, unzip } from './zip.js';
import { clipCuts, clipParts, partsDialog, intoCameras, intoShots } from './parts.js';
import { Reference } from './ref.js';
import { describe } from './prompt.js';
import { captureDialog, capture } from './capture.js';
import * as mocap from './mocap.js';
import { putAsset, getAsset, tidyAssets, toBase64, fromBase64 } from './assets.js';
import { Tabs } from './tabs.js';
import { settings, saveSettings } from './settings.js';
import { solveShared, cores } from './campool.js';
import { Assistant } from './assist.js';
import { CURVES } from './curves.js';
import { compareDialog, readCuts, matchCuts, plannedCuts } from './compare.js';
import { lineDialog, lineIssues } from './dialogue.js';
import { parseModel, keepModel, forgetModel, modelsReady } from './models3d.js';

const $ = (id) => document.getElementById(id);
let stage;
try { stage = new Stage(); } catch { document.body.replaceChildren(h('p', { class: 'fatal' }, 'Blockout Studio needs WebGL. Turn on hardware acceleration in your browser, or open this file in Chrome or Edge.')); throw new Error('WebGL unavailable'); }
const panel = new Panel($('fx'), stage), tl = new Timeline($('tl'));
const program = new View(stage, $('prog'), 'program');
const views = [new View(stage, $('v0'), 'top'), new View(stage, $('v1'), 'right')];
views[1].center.set(0, 1.4, 0);
const ref = new Reference($('ref')); on('relinked', (id) => ref.relinked(id)); const desk = new Desk($('snd'), { stage, play: (done) => play(done), vals: () => { dirty.vals = true; }, props: (show) => { dirty.build = true; if (show && $('fx').hidden) showLeft('fx'); } }); const spanel = new SoundPanel($('fx'), desk);
const freshProject = () => { const p = emptyProject(), [w, h2] = String(settings.size).split('x').map(Number); return Object.assign(p, { width: w || 1280, height: h2 || 720, fps: settings.fps, duration: settings.length, target: TARGETS[settings.target] ? settings.target : 'none' }); };
program.over = (g, r) => ref.draw(g, r);

// ---- render loop ----
const dirty = { build: true, vals: false, sync: true, draw: true };
let exporting = false, clock = 0, tStart = 0;
on('structure', () => { dirty.build = dirty.sync = dirty.draw = true; });
on('values', () => { dirty.vals = dirty.draw = true; });
on('opts', () => { dirty.sync = dirty.vals = dirty.draw = true; });
on('time', () => { dirty.draw = dirty.time = true; });
on('redraw', () => { dirty.draw = true; });
on('keysel', () => { dirty.draw = true; });
on('project', () => { tl.fit(); desk.fit(); syncTop(); const p = S.project; showRef(!!(p.ref || p.takes.length || p.frames.length)); });
on('structure', () => { ref.sync(); shotTabs(); bin.build(); desk.build(); warm(); });
on('time', () => { ref.time(); desk.time(); });
on('refvals', () => { ref.time(); ref.up.forEach((f) => f()); tl.keys(); dirty.draw = true; });
on('duration', (D) => setLength(D)); on('fit', () => { tl.fit(); desk.fit(); });
on('history', () => { $('undo').disabled = S.histAt <= 0; $('redo').disabled = S.histAt >= S.hist.length - 1; syncTop(); resound(); if (desk.on) desk.redraw(); });
on('stop', () => stop());
function syncTop() { const p = S.project; if (document.activeElement !== $('pname')) $('pname').value = p.name; const bad = targetIssues(p); $('spec').classList.toggle('warn', !!bad.length); $('spec').title = bad.length ? bad.join('\n') : 'Shot settings'; $('spec').textContent = `${bad.length ? '⚠ ' : ''}${frameName(p)}  ${p.width}×${p.height}  ${p.fps} fps  ${+p.duration.toFixed(2)} s${warped(p) ? ` → ${outDur(p).toFixed(1)} s` : ''}`; document.title = p.name + ' - Blockout Studio'; }
function flush() {
  if (dirty.sync) stage.sync();
  if (dirty.draw || dirty.build) stage.apply(S.t);
  const left = desk.on ? spanel : panel; if (dirty.build) { left.build(); tl.build(); } else if (dirty.vals) { left.refresh(); tl.refresh(); } else if (dirty.time) { left.refresh(); tl.up.forEach((f) => f()); }
  if (dirty.time) tl.time();
  if (dirty.draw || dirty.build) { program.draw(); for (const v of views) if (v.host.clientHeight) v.draw(); $('tc').textContent = timecode(S.t); { const p = S.project; $('fr').textContent = `frame ${Math.round(S.t * p.fps)} of ${Math.max(1, Math.ceil(p.duration * p.fps - 1e-6))}${warped(p) ? `, ${outTime(p, S.t).toFixed(1)} s on screen` : ''}`; } }
  dirty.build = dirty.vals = dirty.sync = dirty.draw = dirty.time = false;
}
function loop(now) {
  requestAnimationFrame(loop); if (exporting) return;
  if (S.playing) {
    const p = S.project, w = warped(p); let t = tStart + (now - clock) / 1000; const D = frameCount(p) / p.fps; // seconds as the viewer sees them
    if (t >= D) { if (S.loop && !whenDone) { t %= D; tStart = t; clock = now; S.t = 0; ref.time(); startSound(t); } else { setTime(lastT()); return stop(); } }
    const o = Math.floor(t * p.fps + 1e-6) / p.fps, f = w ? Math.min(lastT(), sceneTime(p, o)) : o; if (Math.abs(f - S.t) > 1e-6) { S.t = f; emit('time'); const x = tl.x(f); if (x > tl.width - 6 || x < 0) { tl.t0 = f; tl.layout(); } }
  }
  if (dirty.build || dirty.draw || dirty.vals || dirty.sync || dirty.time) flush();
}
let whenDone = null; // set while recording: plays once, then calls this
function play(done) { if (S.playing) return stop(); whenDone = typeof done === 'function' ? done : null; if (S.t >= lastT() - 1e-6) setTime(0); S.playing = true; clock = performance.now(); tStart = outTime(S.project, S.t); $('play').replaceChildren(icon('pause', 16)); $('play').setAttribute('aria-label', 'Pause'); startSound(tStart); ref.time(); emit('redraw'); }
function stop() { if (!S.playing) return; S.playing = false; $('play').replaceChildren(icon('play', 16)); $('play').setAttribute('aria-label', 'Play'); stopSound(); ref.time(); emit('redraw'); const f = whenDone; whenDone = null; f?.(); }

// ---- adding and editing layers ----
const unique = (n) => { const used = new Set(S.project.layers.map((l) => l.name)); if (!used.has(n)) return n; let i = 2; while (used.has(`${n} ${i}`)) i++; return `${n} ${i}`; };
function add(kind, extra) {
  const L = S.project.layers, count = (t) => L.filter((l) => l.type === t).length, c = activeCamera(S.project, S.t), aim = (c && stage.nodes.get(c.id)?.target) || { x: 0, z: 0 };
  const n = count('person') + count('shape') + count('model') + count('text'), pos = [Math.round(aim.x * 2) / 2 + ((n % 5) - 2) * 0.9, 0, Math.round(aim.z * 2) / 2 + (Math.floor(n / 5) % 3) * 0.9];
  let l;
  if (kind === 'camera') {
    const i = count('camera') + 1; l = makeLayer('camera', { name: unique('Camera ' + i) });
    if (c) { const w = stage.nodes.get(c.id).wp; l.props.position.v = [w.x + 1.5, w.y, w.z]; l.props.poi.v = [aim.x || 0, aim.y || 1.1, aim.z || 0]; if (S.t > 0) l.in = S.t; toast(`${l.name} is live from ${timecode(l.in)}. Drag the edges in the Cuts row to move the cut.`); }
  } else if (kind === 'person') { const nm = unique('Person ' + (count('person') + 1)); l = makeLayer('person', { name: nm, label: nm.toUpperCase(), pos, color: PALETTE[count('person') % PALETTE.length] }); } else if (kind in SHAPES) { const nm = unique(SHAPES[kind]); l = makeLayer(kind, { name: nm, label: ['ramp', 'stairs'].includes(kind) ? '' : nm.toUpperCase(), pos, color: '#b4b8be' }); const big = LIBRARY[kind] && Math.max(...LIBRARY[kind].size); if (big && big < 1.3) l.opts.labelSize = Math.max(20, Math.round(big * 60)); if (big && big < 0.25) l.opts.labelMode = 'none'; } else if (kind === 'model') { l = makeLayer('model', { ...extra, name: unique(extra.file.replace(/\.glb$/i, '') || '3D model'), pos, color: '#b4b8be' }); l.opts.fit = extra.fit; } else if (kind === 'text') l = makeLayer('text', { name: unique('Text'), pos: [pos[0], 1.2, pos[2]] });
  else l = makeLayer(kind, { name: unique({ sun: 'Sun', spot: 'Spot light', point: 'Point light', null: 'Helper' }[kind]) });
  const at = S.sel.length ? L.findIndex((x) => x.id === S.sel[0]) : 0;
  L.splice(kind === 'camera' ? 0 : clamp(at, 0, L.length - 1), 0, l);
  S.sel = [l.id]; S.selKeys.clear(); edited();
}
const freshKeys = (l) => { for (const p of Object.values(l.props)) for (const k of p.keys) k.id = uid(); return l; };
function duplicate(list = selected()) {
  const ids = [], map = new Map(), made = [];
  for (const l of list) { if (l.type === 'env') continue; const c = freshKeys(structuredClone(l)); c.id = uid(); map.set(l.id, c.id); c.name = unique(l.name); const src = layerById(l.id); S.project.layers.splice(src ? S.project.layers.indexOf(src) : 0, 0, c); ids.push(c.id); made.push(c); }
  for (const c of made) { if (map.has(c.parent)) c.parent = map.get(c.parent); else if (c.parent && !layerById(c.parent)) c.parent = null; if (map.has(c.opts.aim)) c.opts.aim = map.get(c.opts.aim); }
  if (ids.length) { S.sel = ids; S.selKeys.clear(); edited(); }
}
function remove() {
  const gone = new Set(selected().filter((l) => l.type !== 'env' && !l.locked).map((l) => l.id)); if (!gone.size) return;
  for (const l of S.project.layers) if (l.opts.scenery && !l.locked && gone.has(l.parent) && layerById(l.parent)?.opts.scenery) gone.add(l.id); // captured scenery goes as a whole
  for (const l of S.project.layers) {
    if (gone.has(l.parent)) l.parent = null;
    if (gone.has(l.opts.aim)) { const g = stage.nodes.get(l.id)?.target; if (g && l.props.poi) { l.props.poi.keys = []; l.props.poi.v = g.toArray(); } l.opts.aim = 'poi'; }
  }
  S.project.layers = S.project.layers.filter((l) => !gone.has(l.id)); S.sel = []; S.selKeys.clear(); edited();
}
function split() {
  const made = [];
  for (const l of selected()) { if (l.type === 'env' || S.t <= l.in + 1e-6 || S.t >= layerOut(l, S.project) - 1e-6) continue; const c = freshKeys(structuredClone(l)); c.id = uid(); c.name = unique(l.name); c.in = S.t; l.out = S.t; S.project.layers.splice(S.project.layers.indexOf(l), 0, c); made.push(c.id); }
  if (made.length) { S.sel = made; edited(); } else toast('Put the playhead inside the selected layer to split it.');
}
let clip = null;
on('layermenu', (e) => menu(e.clientX, e.clientY, [
  { label: 'Duplicate', key: 'Ctrl+D', run: () => duplicate() }, { label: 'Split at playhead', key: 'Ctrl+Shift+D', run: split }, '-',
  { label: 'Trim start to playhead', key: 'Alt+[', run: () => trim('in') }, { label: 'Trim end to playhead', key: 'Alt+]', run: () => trim('out') }, '-', { label: 'Copy to other shots', disabled: S.project.shots.length < 2, run: copyToShots }, '-', { label: 'Delete', key: 'Del', run: remove }]));
function trim(side) { for (const l of selected()) { if (l.type === 'env' || l.locked) continue; if (side === 'in' && S.t < layerOut(l, S.project)) l.in = S.t; if (side === 'out' && S.t > l.in) l.out = S.t >= lastT() - 1e-6 ? null : snapT(S.t + 1 / S.project.fps); } edited(); }
function moveTo(side) { for (const l of selected()) { if (l.type === 'env' || l.locked) continue; const a = side === 'in' ? S.t - l.in : S.t - layerOut(l, S.project); if (!a) continue; const o = layerOut(l, S.project); l.in = Math.max(0, l.in + a); l.out = o + a >= S.project.duration ? null : o + a; for (const p of Object.values(l.props)) for (const k of p.keys) k.t = snapT(k.t + a); } edited(); }
function reveal(ids) {
  const list = S.sel.length ? selected() : ids === 'keyed' ? S.project.layers : []; if (!list.length) return toast('Select a layer first.');
  const key = JSON.stringify(ids), shut = list.every((l) => l.ui.open && JSON.stringify(l.ui.only) === key);
  for (const l of list) { l.ui.open = !shut && (ids === 'keyed' ? visibleProps(l).some((i) => l.props[i].keys.length) : visibleProps(l).some((i) => ids.includes(i))); l.ui.only = shut ? null : ids; }
  edited();
}
function stepKey(dir) {
  const ts = new Set(); for (const l of S.sel.length ? selected() : S.project.layers) for (const p of Object.values(l.props)) for (const k of p.keys) ts.add(k.t);
  const e = 0.5 / S.project.fps, a = [...ts].sort((x, y) => x - y), t = dir > 0 ? a.find((x) => x > S.t + e) : a.reverse().find((x) => x < S.t - e); if (t != null) setTime(t);
}

// ---- shots ----
function goShot(i) { if (i === S.project.cur) return; desk.rec?.finish(); stop(); openShot(i); tl.fit(); desk.fit(); edited(); }
function setLength(v) {
  const p = S.project; p.duration = v; for (const l of p.layers) { if (l.out != null && l.out >= v) l.out = null; if (l.in >= v) l.in = 0; }
  p.lines = p.lines.filter((x) => x.t < v); p.markers = p.markers.filter((m) => m.t < v); setTime(S.t); tl.fit(); desk.fit(); edited();
}
const shotName = () => { let i = S.project.shots.length + 1; while (S.project.shots.some((x) => x.name === `Shot ${i}`)) i++; return `Shot ${i}`; };
function newShot(kind) {
  stop(); const p = S.project; let d;
  if (kind === 'copy') d = cloneShot();
  else if (kind === 'blank') { const e = emptyProject(); d = { duration: p.duration, layers: e.layers, markers: [], lines: [], ref: null }; } else {
    // Continue: everything holds the state it had on this shot's last frame.
    const t = lastT(); stage.apply(t); d = cloneShot(); Object.assign(d, { markers: [], lines: [], takes: [], frames: [], audio: [], heads: [] }); const cam = activeCamera(p, t)?.id;
    d.layers = d.layers.filter((l) => (l.type === 'camera' ? l.id === cam : isLive(l, p, t)));
    for (const l of d.layers) {
      for (const id in l.props) { const q = l.props[id]; q.v = evalProp(q, t, DEFS[l.type][id].kind); q.keys = []; }
      if (l.opts.autoOrient) { l.props.rotation.v = l.props.rotation.v.map((x, i) => (i === 1 ? x + (stage.heading(layerById(l.id), t) * 180) / Math.PI : x)); l.opts.autoOrient = false; }
      l.in = 0; l.out = null; if (l.parent && !d.layers.some((x) => x.id === l.parent)) l.parent = null; if (!['poi', 'free', undefined].includes(l.opts.aim) && !d.layers.some((x) => x.id === l.opts.aim)) l.opts.aim = 'poi';
    }
    if (d.ref) { const at = refAt(d.ref, t, p.duration), next = at == null ? null : at + d.ref.speed / p.fps; if (next == null || next > d.ref.dur - 0.1) d.ref = null; else Object.assign(d.ref, { in: 0, out: null, trim: next }); }
  }
  addShot(d, shotName()); tl.fit(); edited();
}
function copyToShots() {
  let n = 0; const sel = selected(), cur = S.project.cur;
  eachShot((d, i) => {
    if (i === cur) return; n++;
    for (const l of sel) {
      const x = d.layers.find((y) => y.id === l.id);
      if (x) { x.name = l.name; x.opts = { ...structuredClone(l.opts), ...(l.opts.aim !== undefined && { aim: x.opts.aim }) }; for (const id of ['color', 'opacity', 'background', 'floor', 'grid', 'ambient', 'ambientColor']) if (l.props[id] && !l.props[id].keys.length && !x.props[id].keys.length) x.props[id].v = l.props[id].v; } else if (l.type !== 'env') {
        const c = freshKeys(structuredClone(l)); if (c.parent && !d.layers.some((y) => y.id === c.parent)) c.parent = null; if (!['poi', 'free', undefined].includes(c.opts.aim) && !d.layers.some((y) => y.id === c.opts.aim)) c.opts.aim = 'poi'; d.layers.splice(Math.max(0, d.layers.length - 1), 0, c);
      }
    }
  });
  commit(); toast(`Copied to ${n} other shot${n === 1 ? '' : 's'}. Their own movement is unchanged.`);
}
function renameShot(i) {
  const x = S.project.shots[i], f = h('input', { class: 'numedit', style: 'width:220px;height:28px', value: x.name, 'aria-label': 'Shot name' }), go = () => { x.name = f.value.trim() || x.name; d.close(); edited(); };
  const d = dialog('Rename shot', f, [h('button', { onclick: () => d.close() }, 'Cancel'), h('button', { class: 'pri', onclick: go }, 'Rename')]); f.onkeydown = (e) => { if (e.key === 'Enter') go(); }; f.select();
}
function moveShot(i, k) { const p = S.project, c = p.shots[p.cur], [x] = p.shots.splice(i, 1); p.shots.splice(i + k, 0, x); p.cur = p.shots.indexOf(c); edited(); }
function deleteShot(i) { const p = S.project; if (p.shots.length < 2) return; if (i === p.cur) { stop(); openShot(i ? i - 1 : 1); } const c = p.shots[p.cur]; p.shots.splice(i, 1); p.cur = p.shots.indexOf(c); tl.fit(); edited(); }
function shotTabs() {
  const p = S.project; if (!p) return; const len = []; eachShot((d, i) => { len[i] = outDur(d); });
  $('shots').replaceChildren(...p.shots.map((x, i) => h('button', { role: 'tab', 'aria-selected': i === p.cur, title: 'Double-click to rename, right-click for more', onclick: () => goShot(i), ondblclick: () => renameShot(i), oncontextmenu: (e) => { e.preventDefault(); menu(e.clientX, e.clientY, [{ label: 'Rename…', run: () => renameShot(i) }, { label: 'Move left', disabled: !i, run: () => moveShot(i, -1) }, { label: 'Move right', disabled: i === p.shots.length - 1, run: () => moveShot(i, 1) }, '-', { label: 'Delete shot', disabled: p.shots.length < 2, run: () => deleteShot(i) }]); } }, x.name, h('small', {}, `${+len[i].toFixed(2)} s`))),
    h('button', { title: 'Add a shot', 'aria-label': 'Add a shot', onclick: (e) => under(e, [{ label: 'Continue from the last frame', run: () => newShot('continue') }, { label: 'Duplicate this shot', run: () => newShot('copy') }, { label: 'Blank shot', run: () => newShot('blank') }]) }, '+'));
}

// ---- reference clip and 3D models ----
function showRef(on) { $('pref').hidden = $('rsplit').hidden = !on; $('tref').setAttribute('aria-pressed', on); emit('redraw'); }
async function useClip(f) { if (!f) return; stop(); showRef(true); await ref.use(f); }
let swapping = null;
async function useModel(f) {
  if (!f) return; const to = swapping && layerById(swapping); swapping = null;
  const home = tabs.now;
  try {
    const m = await parseModel(f), asset = await putAsset(f, f.name, 'model'); keepModel(asset, m); addToBin({ asset, name: f.name, kind: 'model' }); tabs.go(home); if (tabs.now !== home) return;
    const big = Math.max(...m.size), odd = big > 60 || big < 0.03, fit = +(odd ? 2 : big).toFixed(3);
    if (to) { to.opts.asset = asset; to.opts.file = f.name; to.opts.fit = fit; edited(); } else add('model', { asset, file: f.name, fit });
    if (odd) toast(`${f.name} was ${big > 60 ? 'very large' : 'very small'}, so it was scaled to 2 m. Change Longest side to adjust it.`); else if (m.tris > 400000) toast(`${f.name} is very detailed (${Math.round(m.tris / 1000)}k triangles), so playback may be slow.`);
  } catch (e) { toast(e.message, true); }
}
on('mocap', (l) => captureDialog(stage, { layer: l }));
on('swapmodel', (l) => { swapping = l.id; $('gfile').click(); });
function addMarker() { const p = S.project; if (p.markers.some((m) => Math.abs(m.t - S.t) < 0.5 / p.fps)) return; p.markers.push({ id: uid(), t: S.t, name: String(p.markers.length + 1) }); p.markers.sort((a, b) => a.t - b.t); edited(); }

// ---- files ----
const tabs = new Tabs({
  host: $('tabs'), stop: () => { desk.rec?.finish(); stop(); }, save: () => save(), demo: demoProject, blank: freshProject, make: () => newProject(),
  look: () => views.map((v) => ({ mode: v.mode, scale: v.scale, center: v.center.clone(), orbit: { ...v.orbit, c: v.orbit.c.clone() } })),
  frame: (look) => { flush(); views.forEach((v, i) => { if (!look) return v.fit(); const { mode, scale, center, orbit } = look[i]; Object.assign(v, { mode, scale, orbit: { ...orbit, c: orbit.c.clone() } }); v.center.copy(center); const s = $('vh' + i).querySelector('select'); if (s) s.value = mode; }); emit('redraw'); },
});
const newProject = () => { stop(); if (!settings.wizard) return tabs.add(freshProject(), true); projectWizard({ open: (p) => tabs.add(p, true), blank: freshProject, desk, capture: (what) => captureDialog(stage, { what }) }); };
const assist = new Assistant(tl, $('kassist')); on('assist', () => { if (!assist.el) assist.toggle(); }); $('addline').onclick = () => lineDialog();
function cutHere() { flush(); const p = S.project, D = p.duration, s = cuts(p).find((x) => S.t >= x.a - 1e-6 && S.t < x.b - 1e-6); if (S.t <= 0) return toast('Move the playhead to where the cut should be.'); if (s && Math.abs(s.a - S.t) < 0.5 / p.fps) return toast('There is already a cut here.'); add('camera'); if (s && s.b < D - 1e-6) { selected()[0].out = s.b; edited(); } }
on('cuthere', cutHere); $('cuthere').onclick = cutHere;
on('gotab', (slot) => tabs.go(tabs.list.find((t) => t.slot === slot)));
let told = false; on('notkept', () => { if (told) return; told = true; toast('There is no room left to keep your open projects for next time. Save them to files before you close the app.', true); });
const pick = async (name, kind) => { try { return await askSave(name, kind); } catch (e) { toast('Could not open the save window. ' + e.message, true); return null; } };
const saveTo = async (to, blob, msg) => { try { await to.write(blob); toast(msg); return true; } catch (e) { await to.discard(); toast('Could not save. ' + e.message, true); } };
const needed = (p) => p.bin.filter((x) => !isMissing(x.asset));
async function save() {
  const tab = tabs.now, src = JSON.stringify(S.project), list = needed(S.project), to = await pick(safeName(S.project.name) + '.blockout.json', 'json'); if (!to) return false; const assets = {};
  for (const x of list) if (x.kind === 'model') { const a = await getAsset(x.asset); if (a) assets[x.asset] = { name: a.name, data: await toBase64(a.blob) }; } // 3D models travel with the project
  const rest = list.filter((x) => x.kind !== 'model').length, ok = await saveTo(to, new Blob([JSON.stringify({ ...JSON.parse(src), ...(Object.keys(assets).length && { assets }) }, null, 1)], { type: 'application/json' }), `Saved ${to.name}.${rest ? ' Clips, pictures and sounds stay on this computer. To take them along, use Save project with its files.' : ''}`); if (ok) { tab.saved = src; tab.fresh = false; tabs.changed(); }
  return !!ok;
}
// Project and all its files in one zip, which any computer can also just unpack.
async function packed(src = JSON.stringify(S.project), list = needed(S.project)) {
  const files = {}, parts = [], had = new Set(); for (const x of list) { const a = await getAsset(x.asset); if (!a) continue; const dot = a.name.lastIndexOf('.'), stem = safeName(dot > 0 ? a.name.slice(0, dot) : a.name), ext = dot > 0 ? a.name.slice(dot).replace(/[^.\w]/g, '') : ''; let n = stem + ext; for (let i = 2; had.has(n.toLowerCase()); i++) n = `${stem} (${i})${ext}`; had.add(n.toLowerCase()); files[x.asset] = 'files/' + n; parts.push(['files/' + n, a.blob]); }
  return zip([['project.blockout.json', new Blob([JSON.stringify({ ...JSON.parse(src), files }, null, 1)], { type: 'application/json' })], ...parts]);
}
async function saveAll() {
  const tab = tabs.now, src = JSON.stringify(S.project), list = needed(S.project), to = await pick(safeName(S.project.name) + '.blockout.zip', 'zip'); if (!to) return false; toast('Packing the files…');
  try { const ok = await saveTo(to, await packed(src, list), `Saved ${to.name} with ${list.length === 1 ? '1 file' : `${list.length} files`}.`); if (ok) { tab.saved = src; tab.fresh = false; tabs.changed(); } return !!ok; } catch (e) { await to.discard(); toast(e.message, true); return false; }
}
async function openPacked(file) {
  const all = await unzip(file), main = [...all.keys()].find((k) => /(^|\/)project\.blockout\.json$/i.test(k)); if (!main) throw new Error('There is no Blockout Studio project in this zip file.'); const base = main.slice(0, main.lastIndexOf('/') + 1), d = JSON.parse(await all.get(main).text()), p = validateProject(d);
  for (const [id, name] of Object.entries(d.files || {})) { const b = all.get(base + name); if (!b) continue; const x = binOf(id, p), short = String(name).split('/').pop(), type = { video: /\.webm$/i.test(short) ? 'video/webm' : 'video/mp4', image: '', audio: '', model: 'model/gltf-binary' }[x?.kind] || ''; await putAsset(new Blob([await b.arrayBuffer()], { type }), x?.name || short, x?.kind || 'video', id); if (x?.kind === 'model') forgetModel(id); }
  tabs.add(p); toast(`Opened ${S.project.name}.`);
}
async function open(file) {
  if (!file) return; const kind = kindOf(file); if (kind === 'model') return useModel(file); if (kind === 'video') return useClip(file); if (kind) return intoBin([file]);
  try {
    if (/\.zip$/i.test(file.name)) return await openPacked(file);
    const d = JSON.parse(await file.text()), p = validateProject(d);
    for (const [id, a] of Object.entries(d.assets || {})) if (typeof a?.data === 'string') { await putAsset(fromBase64(a.data, 'model/gltf-binary'), String(a.name), 'model', id); forgetModel(id); }
    tabs.add(p); toast(`Opened ${S.project.name}.`);
  } catch (e) { toast(e instanceof SyntaxError ? 'That file is not a Blockout Studio project.' : e.message, true); }
}
const openAll = async (files) => { files = [...files]; if (files.length > 1 && files.every(kindOf)) return intoBin(files); for (const f of files) await open(f); };
// ---- bin ----
async function intoBin(files, more) { const list = await importFiles(files, more); if (list.length) { showLeft('bin'); edited(); toast(list.length === 1 ? `${list[0].name} is in the bin.` : `${list.length} files are in the bin.`); } return list; }
const said = (s) => (s ? `cut ${s.n}` : 'the whole shot');
const doBin = {
  add: intoBin,
  take: (x, s) => { placeTake(x, s); showRef(true); edited(); const k = takeAt(S.project, S.t), trim = k?.trim; toast(`${x.name} is the take on ${said(s)}.${trim ? ` Its first ${trim.toFixed(2)} s are left out.` : ''}`); },
  clip: (x) => { showRef(true); ref.choose(x); }, frame: (x, slot, s) => { pinFrame(x, slot, s); showRef(true); edited(); },
  sound: async (x) => { if (!(await buffer(x.asset))) return toast(`${x.name} has no sound that can be used.`, true); desk.place(x); space(true); edited(); },
  model: (x) => add('model', { asset: x.asset, file: x.name, fit: S.project.layers.find((l) => l.opts.asset === x.asset)?.opts.fit || 2 }),
  compare: async (x) => { const a = await getAsset(x.asset); if (!a) return toast(`${x.name} is not on this computer.`, true); stop(); flush(); compareDialog(stage, new File([a.blob], x.name, { type: a.blob.type })); },
  use: (x) => { const p = S.project, s = stretchAt(p, S.t); if (x.kind === 'audio') return doBin.sound(x); if (x.kind === 'model') return doBin.model(x); if (x.kind === 'image') return s ? doBin.frame(x, 'start', s) : doBin.frame(x, 'at', null); if (x.use !== 'take') return doBin.clip(x); const f = x.from, t = f?.shot === p.shots[p.cur].id && f.cam && spanOf(p, f); doBin.take(x, t || (stretches(p).length > 1 ? s : null)); if (t && (S.t < t.a || S.t >= t.b)) setTime(t.a); },
};
const bin = new Bin($('bin'), doBin);
function showLeft(k) { const b = k === 'bin'; $('bin').hidden = !b; $('fx').hidden = b; $('lbin').setAttribute('aria-selected', b); $('lfx').setAttribute('aria-selected', !b); if (b) bin.build(); } $('lfx').onclick = () => showLeft('fx'); $('lbin').onclick = () => showLeft('bin');
function space(on2) { if (desk.on === on2) return; $('snd').hidden = !on2; $('tl').hidden = on2; $('ptl').classList.toggle('sound', on2); $('wsound').setAttribute('aria-pressed', on2); $('wscene').setAttribute('aria-pressed', !on2); if (on2) { desk.build(); dirty.build = true; } else { tl.layout(); emit('structure'); } } $('wscene').onclick = () => { desk.rec?.finish(); space(false); }; $('wsound').onclick = () => space(true);
$('srec').onclick = (e) => desk.record(e.currentTarget); $('simp').onclick = () => desk.pick(); $('strk').onclick = () => { desk.addTrack(); edited(); }; $('sspl').onclick = () => desk.split();
async function bring(what, s, slot) { const f = await pickFiles(what === 'image' ? ACCEPT.image : ACCEPT.video, what === 'video'); if (!f.length) return; const list = await importFiles(f); const x = list.filter((y) => y.kind === what); if (what === 'image') { if (x[0]) doBin.frame(x[0], slot, s); } else { for (const y of x) placeTake(y, s); if (x.length) doBin.take(x[x.length - 1], s); } }
const takeItems = (s) => { const p = S.project, now = p.takes.find((x) => sameSpot(x, s)), v = versions(s); return [...v.map((x, i) => ({ label: `${x.asset === now?.asset ? '✓ ' : ''}Version ${i + 1}: ${x.name}`, run: () => doBin.take(x, s) })), { label: v.length ? 'Import another take…' : 'Import a take…', run: () => bring('video', s) }, ...(now ? [{ label: 'Take off', run: () => { p.takes = p.takes.filter((x) => x !== now); edited(); } }] : [])]; };
on('takemenu', ({ e, s }) => menu(e.clientX, e.clientY, takeItems(s)));
on('cutmenu', ({ e, s }) => menu(e.clientX, e.clientY, [{ label: 'Cut to a new camera at the playhead', run: () => cutHere() }, { label: 'Hide this camera', disabled: !s, run: () => { s.cam.visible = false; edited(); } }, ...(s ? ['-', ...takeItems(s), '-', { label: 'Import start frame…', run: () => bring('image', s, 'start') }, { label: 'Import end frame…', run: () => bring('image', s, 'end') }, '-', { label: 'Save its first frame…', run: () => still(frameTime(S.project, { slot: 'start', cam: s.cam.id, k: s.k }), `cut ${s.n} first`) }, { label: 'Save its last frame…', run: () => still(frameTime(S.project, { slot: 'end', cam: s.cam.id, k: s.k }), `cut ${s.n} last`) }] : [])]));
// Bin items and files dropped on a timeline land where they are dropped.
for (const id of ['tl', 'snd']) $(id).addEventListener('drop', async (e) => {
  const key = e.dataTransfer.getData('text/x-blockout-bin'), files = [...e.dataTransfer.files]; if (!key && !(files.length && files.every(kindOf))) return; e.preventDefault(); e.stopPropagation(); const p = S.project;
  if (id === 'snd') { const t = Math.max(0, desk.at(e.clientX)), tr = p.audio.find((x) => x.id === e.target.closest('.arow2')?.dataset.track) || null; if (files.length) return desk.bring(files, t, tr); const x = p.bin.find((y) => y.id === key); if (!x) return; if (!(await buffer(x.asset))) return toast(`${x.name} has no sound that can be used.`, true); desk.place(x, desk.snap(t), tr); return edited(); }
  const t = clamp(snapT(tl.at(e.clientX)), 0, lastT()), s = stretchAt(p, t), many = stretches(p).length > 1, list = files.length ? await importFiles(files) : [p.bin.find((y) => y.id === key)].filter(Boolean);
  for (const x of list) { if (x.kind === 'video') doBin.take(x, many ? s : null); else if (x.kind === 'image') { const k = s && (t - s.a) / (s.b - s.a); if (s && (k < 0.2 || k > 0.8)) doBin.frame(x, k < 0.5 ? 'start' : 'end', s); else { pinFrame(x, 'at', null, t); showRef(true); edited(); } } else if (x.kind === 'audio') { desk.place(x, outTime(p, t)); space(true); edited(); } else doBin.model(x); }
});
let landed = 0; $('bfile').onchange = async (e) => { const f = [...e.target.files]; e.target.value = ''; const list = await importFiles(f); if (list.length) edited(); window.blockout.landed = { n: ++landed, list: list.map((x) => x.id) }; }; // used by the Claude plugin
$('file').onchange = async (e) => { const f = [...e.target.files]; e.target.value = ''; await openAll(f); };
for (const [id, fn] of [['vfile', useClip], ['gfile', useModel]]) $(id).onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; fn(f); };
addEventListener('dragover', (e) => e.preventDefault()); addEventListener('drop', (e) => { e.preventDefault(); const x = S.project.bin.find((y) => y.id === e.dataTransfer.getData('text/x-blockout-bin')); if (x) return e.target.closest('main,#ptl') && !e.target.closest('#bin') ? doBin.use(x) : null; openAll(e.dataTransfer.files); });
const frameBlob = (t, pass = S.pass) => {
  const p = S.project, c = document.createElement('canvas'); c.width = p.width; c.height = p.height; stage.sync();
  if (pass === 'depth') { const r = stage.autoDepth(); stage.setDepthRange(r.near, r.far); }
  stage.renderFrame(t, c.getContext('2d', { alpha: false }), p.width, p.height, pass); emit('redraw'); return new Promise((r) => c.toBlob(r));
};
const tagOf = { full: '', clean: '_clean', depth: '_depth' };
const baseName = () => { const p = S.project; return safeName(p.shots.length > 1 ? `${p.name} ${p.shots[p.cur].name}` : p.name); };
async function still(t = S.t, name = `f${String(Math.round(t * S.project.fps)).padStart(4, '0')}`) {
  stop(); const blob = frameBlob(t), to = await pick(`${baseName()}${tagOf[S.pass]}_${name}.png`, 'png');
  if (to) await saveTo(to, await blob, `Saved ${to.name}.`);
}
async function firstLast() {
  stop(); const pass = S.pass, dir = await pickFolder(); if (!dir) return;
  try { for (const [t, n] of [[0, 'first'], [lastT(), 'last']]) await (await dir.file(`${baseName()}${tagOf[pass]}_${n}.png`)).write(await frameBlob(t, pass)); toast(`Saved the first and last frame in ${dir.name}.`); } catch (e) { toast('Could not save. ' + e.message, true); }
}
// The first and last frame of every cut, each file named after its cut.
function cutFrames(which = ['start', 'end']) { const p = S.project; return stretches(p).flatMap((s) => which.map((slot) => ({ s, slot, t: frameTime(p, { slot, cam: s.cam.id, k: s.k }), name: `${String(s.n).padStart(2, '0')} ${safeName(s.cam.name)}${s.k ? ` (${s.k + 1})` : ''}_${slot === 'start' ? 'first' : 'last'}` }))); }
async function cutStills() {
  stop(); const pass = S.pass, list = cutFrames(), dir = await pickFolder(); if (!dir) return;
  try { const box = await dir.sub(`${baseName()} frames`); for (const x of list) await (await box.file(`${x.name}${tagOf[pass]}.png`)).write(await frameBlob(x.t, pass)); toast(`Saved ${list.length} frames in ${box.name}.`); } catch (e) { toast('Could not save. ' + e.message, true); }
}
const pickFolder = async () => { try { return await askFolder(); } catch (e) { toast('Could not open the folder window. ' + e.message, true); return null; } };

// ---- dialogs ----
function shotSettings() {
  const p = S.project, w = { fps: p.fps, o: `${p.width}x${p.height}`, target: p.target };
  const field = (l, c) => h('label', { class: 'f' }, h('span', {}, l), c), dur = h('input', { type: 'number', min: 0.1, max: 7200, step: 'any', value: String(+p.duration.toFixed(4)) }), fr = h('input', { type: 'number', min: 1, step: 1 });
  const note = h('p', { class: 'hint' }), warn = h('p', { class: 'warnbox' }), fit = h('button', { onclick: () => { const g = fitTarget(w.target, +dur.value || p.duration); rate.value = String(w.fps = g.fps); fr.value = g.frames; dur.value = +(g.frames / g.fps).toFixed(4); check(); } }, 'Fit length and frame rate');
  const check = () => { const g = TARGETS[w.target], bad = targetIssues(p, outDur({ ...p, duration: +dur.value || 0 }), w.fps, w.target); note.textContent = g.note || ''; warn.textContent = bad.join(' '); fit.hidden = !g.fps || !bad.length; };
  const toF = () => { fr.value = Math.max(1, Math.ceil(dur.value * w.fps - 1e-3)); check(); };
  const rate = select([12, 15, 16, 24, 25, 30, 48, 50, 60].map((x) => [String(x), `${x} fps`]), String(w.fps), (v) => { w.fps = +v; toF(); }, 'Frame rate'); dur.oninput = toF; fr.oninput = () => { dur.value = +(fr.value / w.fps).toFixed(4); check(); };
  const d = dialog('Shot settings', h('div', { class: 'form' }, field('Video model', select(Object.entries(TARGETS).map(([k, g]) => [k, g.label]), w.target, (v) => { w.target = v; check(); }, 'Video model')), note, field('Length in seconds', dur), field('Length in frames', fr), field('Frame rate', rate),
    field('Frame', select([...(FRAMES.some((x) => `${x[1]}x${x[2]}` === w.o) ? [] : [[w.o, w.o.replace('x', ' × ')]]), ...FRAMES.map(([n, x, y]) => [`${x}x${y}`, `${n} (${x} × ${y})`])], w.o, (v) => { w.o = v; }, 'Frame')), warn, h('div', {}, fit), p.shots.length > 1 && h('p', { class: 'hint' }, 'Length is for this shot. The other settings apply to every shot.')),
  [h('button', { onclick: () => d.close() }, 'Cancel'), h('button', { class: 'pri', onclick: () => {
    let v = parseFloat(dur.value); if (!(v >= 0.05 && v <= 7200)) return dur.focus(); if (Math.abs(v * w.fps - Math.round(v * w.fps)) < 0.01) v = Math.round(v * w.fps) / w.fps;
    stop(); p.target = w.target; p.fps = w.fps; [p.width, p.height] = w.o.split('x').map(Number); d.close(); setLength(v);
  } }, 'Apply')]); toF();
}
function promptDialog() {
  stop(); const box = h('textarea', { 'aria-label': 'Prompt', spellcheck: false }); box.value = describe(stage); emit('redraw'); const late = lineIssues(S.project).map(([x, m]) => `${x.who}, "${x.text.length > 40 ? x.text.slice(0, 40) + '…' : x.text}": ${m}`);
  const d = dialog('Prompt for this shot', [h('p', { class: 'hint' }, 'Written from your layer names and keyframes. Add the look, setting and characters, then paste it next to the video.'), box, late.length ? h('p', { class: 'warnbox' }, late.join('\n')) : ''], [h('button', { onclick: () => d.close() }, 'Close'), h('button', { onclick: async () => { const to = await pick(baseName() + ' prompt.txt', 'txt'); if (to) await saveTo(to, new Blob([box.value], { type: 'text/plain' }), `Saved ${to.name}.`); } }, 'Save as text…'), h('button', { class: 'pri', onclick: async () => { try { await navigator.clipboard.writeText(box.value); } catch { box.select(); document.execCommand('copy'); } toast('Prompt copied.'); } }, 'Copy')]);
}
const want = { full: true, clean: false, depth: false, stills: false, prompt: false, wav: false }; let withSound = true;
// Remembers how much head each clip got, so that finished takes line up with their cuts by themselves.
function keepHeads(list) { const p = S.project; for (const c of list) { const x = { cam: c.cam, k: c.k, head: c.head / p.fps, len: c.frames.length / p.fps }; p.heads = [...p.heads.filter((y) => !sameSpot(y, x)), x]; } amend(); }
const cut = { as: 'one', head: 0, tail: 0, min: null, fill: null }; // how the last export was split; min and fill are worked out until they are changed
function exportDialog() {
  stop(); const p = S.project, N = frameCount(p); const heard = anySound(); let rate = 'standard', all = false, as = cut.as; const auto = stage.autoDepth(); emit('redraw');
  const num = (v, o) => h('input', { type: 'number', value: String(v), ...o }), a = num(0, { min: 0, max: N - 1 }), b = num(N - 1, { min: 0, max: N - 1 }), near = num(auto.near, { min: 0.05, step: 'any' }), far = num(auto.far, { min: 0.2, step: 'any' }), info = h('p', { class: 'hint' }), warn = h('p', { class: 'warnbox' });
  const f = (l, c) => h('label', { class: 'f' }, h('span', {}, l), c), ra = f('First frame', a), rb = f('Last frame', b), rn = f('White at (m)', near), rf = f('Black at (m)', far);
  const goal = TARGETS[p.target], secs = (v, o) => num(v, { min: 0, step: 'any', ...o }), hd = secs(cut.head), tl2 = secs(cut.tail), mn = secs(cut.min ?? goal.min ?? 0), captured = !!p.ref?.cuts?.length || p.layers.some((l) => l.opts.scenery && l.in > 0); let fill = cut.fill || (captured ? 'still' : 'move');
  const fh = f('Head (s)', hd), ft = f('Tail (s)', tl2), fm = f('Shortest clip (s)', mn), ff = f('Heads and tails show', select([['move', 'The action carrying on'], ['still', 'A still picture']], fill, (v) => { fill = cut.fill = v; show(); }, 'Heads and tails show')), rows = h('ul', { class: 'clips' }), splitBox = h('div', { class: 'form' }, fh, ft, fm, ff, rows), n0 = (i) => clamp(+i.value || 0, 0, 60);
  const clipOpts = () => ({ head: n0(hd), tail: n0(tl2), min: n0(mn), step: goal.step || 0, fill }), kinds2 = () => (all ? [['one', 'One video for each shot'], ['join', 'One video with all shots in a row'], ['cuts', 'A separate clip for each camera']] : [['one', 'One video'], ['cuts', 'A separate clip for each camera']]), asBox = h('span', { class: 'asbox' }), asRow = h('label', { class: 'f' }, h('span', {}, 'Save as'), asBox);
  const asPick = () => { if (!kinds2().some(([k]) => k === as)) as = 'one'; asBox.replaceChildren(select(kinds2(), as, (v) => { as = v; show(); }, 'Save as')); };
  const range = () => { const x = clamp(Math.round(+a.value || 0), 0, N - 1), y = clamp(Math.round(+b.value || 0), x, N - 1); return [x, y + 1]; };
  const show = () => {
    const [x, y] = range(), vids = ['full', 'clean', 'depth'].filter((k) => want[k]).length; let s = (y - x) / p.fps, bad = targetIssues(p, s); if (all) { s = 0; bad = []; eachShot((q, i) => { s += frameCount(p, q) / p.fps; targetIssues(p, outDur(q)).forEach((m) => bad.push(`${p.shots[i].name}: ${m}`)); }); if (as === 'join') bad = targetIssues(p, s); }
    splitBox.hidden = as !== 'cuts'; if (as === 'cuts') { const list = []; bad = []; eachShot((q, i) => { if (all || i === p.cur) for (const c of cameraClips({ ...p, ...q }, clipOpts())) list.push([all ? `${p.shots[i].name}, ` : '', c]); }); s = list.reduce((x, [, c]) => x + c.frames.length, 0) / p.fps; const w = (n) => +(n / p.fps).toFixed(2); rows.replaceChildren(...list.map(([z, c]) => { const long = goal.max && c.frames.length / p.fps > goal.max + 0.5 / p.fps; return h('li', { class: long ? 'long' : '' }, `${z}${c.name}: ${w(c.b - c.a)} s${c.head || c.tail ? `, with head ${w(c.head)} s and tail ${w(c.tail)} s: ${w(c.frames.length)} s` : ''}${long ? `. Longer than ${goal.label} usually handles` : ''}`); })); if (goal.fps && goal.fps !== p.fps) bad.push(`${goal.label} works at ${goal.fps} fps; this project is ${p.fps} fps.`); if (!list.length) bad.push('No camera is live in this shot.'); }
    ra.hidden = rb.hidden = all || as !== 'one'; rn.hidden = rf.hidden = !want.depth || all || as === 'cuts'; go.disabled = !Object.keys(want).some((k) => want[k] && (k !== 'wav' || heard)) || (as === 'cuts' && !rows.childElementCount); warn.textContent = bad.join(' ');
    info.textContent = `${p.width}×${p.height} H.264, ${p.fps} fps, ${+s.toFixed(2)} s in total${vids ? `. At most about ${Math.max(0.1, (RATES[rate] * s * vids) / 8e6).toFixed(1)} MB of video` : ''}.`;
  };
  const tick = (k, label, more) => { const i = h('input', { type: 'checkbox', onchange: () => { want[k] = i.checked; show(); } }); i.checked = want[k]; return h('label', { class: 'check' }, i, h('span', {}, label, more && h('small', {}, more))); };
  const go = h('button', { class: 'pri', onclick: async () => {
    const [from, to] = range(), kinds = Object.keys(want).filter((k) => want[k] && (k !== 'wav' || heard)), one = as !== 'cuts' && (!all || as === 'join') && kinds.length === 1 && kinds[0] !== 'stills'; Object.assign(cut, { as, head: n0(hd), tail: n0(tl2) }); let out = null, dir = null;
    if (one) { out = await pick((all ? safeName(p.name) : baseName()) + ({ prompt: ' prompt.txt', wav: '_sound.wav' }[kinds[0]] || tagOf[kinds[0]] + '.mp4'), { prompt: 'txt', wav: 'wav' }[kinds[0]] || 'mp4'); if (!out) return; } else { dir = await pickFolder(); if (!dir) return; }
    d.close(); runExport({ kinds, all, as, clips: clipOpts(), from, to, bitrate: RATES[rate], out, dir, sound: heard && withSound, depth: { near: +near.value || auto.near, far: +far.value || auto.far } });
  } }, 'Export…');
  for (const i of [a, b, near, far, hd, tl2]) i.oninput = show; mn.oninput = () => { cut.min = n0(mn); show(); }; asPick();
  const d = dialog('Export', h('div', { class: 'form' }, h('div', { class: 'checks' }, tick('full', 'Blockout video', 'With labels and grid. The reference clip is never included'), tick('clean', 'Clean video', 'No labels or grid'), tick('depth', 'Depth video', 'Near is white, far is black. For depth-controlled workflows such as Wan VACE'), tick('stills', 'First and last frame', 'PNG stills, for models that take start and end images'), tick('prompt', 'Prompt', 'A text description of the movement'), heard && tick('wav', 'Sound as a WAV file', 'For models that take a voice or music track'), heard && check('Put the sound into the videos', withSound, (v) => { withSound = v; }), guides() > 0 && h('p', { class: 'hint' }, `${guides() === 1 ? '1 guide track is' : `${guides()} guide tracks are`} left out.`)),
    p.shots.length > 1 && f('Shots', select([['one', p.shots[p.cur].name], ['all', `All ${p.shots.length} shots`]], 'one', (v) => { all = v === 'all'; asPick(); show(); }, 'Shots')), asRow, splitBox, ra, rb, rn, rf, f('Quality', select([['draft', 'Draft (4 Mbps)'], ['standard', 'Standard (10 Mbps)'], ['high', 'High (20 Mbps)']], rate, (v) => { rate = v; show(); }, 'Quality')), info, warn), [h('button', { onclick: () => d.close() }, 'Cancel'), go]); show();
}
async function runExport({ kinds, all, as = 'one', clips = {}, from, to, bitrate, out, dir, sound = true, depth }) {
  const p = S.project, ac = new AbortController(), bar = h('progress', { max: 1, value: 0 }), txt = h('p', { class: 'hint' }, 'Starting…'), pv = h('canvas', { class: 'pv', width: p.width / 2, height: p.height / 2 }), g = pv.getContext('2d');
  const d = dialog('Exporting', [pv, bar, txt], [h('button', { onclick: () => ac.abort() }, 'Cancel export')]); d.addEventListener('cancel', (e) => { e.preventDefault(); ac.abort(); });
  const home = { cur: p.cur, t: S.t, sel: S.sel }, jobs = []; for (let i = 0; i < p.shots.length; i++) if (all || i === p.cur) for (const k of kinds) jobs.push([i, k]);
  if (as === 'join') { jobs.splice(0, jobs.length, ...kinds.map((k) => [0, k])); }
  const log = [];
  let n = 0, file = null, big = false, last = ''; exporting = true;
  try {
    if (as === 'cuts') { // one file for each camera, in a folder of their own
      const box = await dir.sub(`${all ? safeName(p.name) : baseName()} clips`), list = []; dir = box; for (let i = 0; i < p.shots.length; i++) if (all || i === p.cur) { openShot(i); const cs = cameraClips(p, clips); keepHeads(cs); for (const c of cs) list.push([i, c]); }
      jobs.splice(0, jobs.length, ...list.flatMap(([i, c]) => kinds.map((k) => [i, k, c])));
    }
    for (const [i, k, c] of jobs) {
      if (ac.signal.aborted) throw new DOMException('Export cancelled', 'AbortError');
      if (p.cur !== i) openShot(i); await modelsReady(p.layers.filter((l) => l.type === 'model' && l.opts.asset).map((l) => l.opts.asset)); stage.sync(); n++; big = false;
      if (c) {
        const stem = `${all ? `${safeName(p.shots[i].name)} - ` : ''}${String(c.n).padStart(2, '0')} ${safeName(c.name)}`, fr = c.frames, at = (q) => sceneTime(p, q.f / p.fps); if (k === kinds[0]) log.push([stem, c]);
        if (k === 'stills') { stage.only = c.cam; try { for (const [q, x] of [[fr[0], '_first.png'], [fr[fr.length - 1], '_last.png']]) { file = await dir.file(stem + x); await file.write(await frameBlob(at(q), 'full')); } } finally { stage.only = null; } continue; }
        if (k === 'prompt') { file = await dir.file(stem + ' prompt.txt'); await file.write(new Blob([describe(stage, { cam: c.cam, a: c.sa, b: c.sb, shift: c.head / p.fps })], { type: 'text/plain' })); continue; }
        if (k === 'wav') { file = await dir.file(stem + '_sound.wav'); await file.write(await mixWav(soundPlan({ frames: fr }), fr.length / p.fps)); continue; }
        file = await dir.file(stem + tagOf[k] + '.mp4'); await file.write(await exportMp4(stage, { frames: fr, bitrate, sound, pass: k, signal: ac.signal, onProgress: (q, N, cv) => { bar.value = (n - 1 + q / N) / jobs.length; txt.textContent = `${file.name}: frame ${q} of ${N} (${n} of ${jobs.length})`; g.drawImage(cv, 0, 0, pv.width, pv.height); } })); continue;
      }
      const joined = as === 'join' ? p.shots.flatMap((_, x) => { openShot(x); const shot = { i: x }; return Array.from({ length: frameCount(p) }, (_, f) => ({ f, shot })); }) : null, openIt = async (x) => { openShot(x); await modelsReady(p.layers.filter((l) => l.type === 'model' && l.opts.asset).map((l) => l.opts.asset)); stage.sync(); };
      const A = all ? 0 : from, B = all ? frameCount(p) : to, name = (x) => out || dir.file((joined ? safeName(p.name) : baseName()) + x);
      if (k === 'stills') { for (const [fr, x] of [[A, '_first.png'], [B - 1, '_last.png']]) { if (joined) await openIt(fr === A ? 0 : p.shots.length - 1); file = await name(x); await file.write(await frameBlob(joined && fr !== A ? lastT() : sceneTime(p, fr / p.fps), 'full')); last = file.name; } continue; }
      if (k === 'prompt') { file = await name(' prompt.txt'); const said = []; for (let x = joined ? 0 : i; x < (joined ? p.shots.length : i + 1); x++) { if (joined) await openIt(x); said.push((joined ? `${p.shots[x].name}\n` : '') + describe(stage)); } await file.write(new Blob([said.join('\n\n')], { type: 'text/plain' })); last = file.name; continue; }
      if (k === 'wav') { file = await name('_sound.wav'); last = file.name; await file.write(await mixWav(soundPlan({ from: A, to: B, frames: joined }), (joined ? joined.length : B - A) / p.fps)); continue; }
      file = await name(tagOf[k] + '.mp4'); last = file.name; const t0 = performance.now(); big = !!file.handle && (bitrate * (joined ? joined.length : B - A)) / p.fps / 8 > 300e6; // long exports go straight to disk
      const blob = await exportMp4(stage, { from: A, to: B, frames: joined, open: openIt, bitrate, sound, handle: big ? file.handle : null, pass: k, depth: all ? null : depth, signal: ac.signal, onProgress: (q, N, cv) => { bar.value = (n - 1 + q / N) / jobs.length; const s = (performance.now() - t0) / 1000; txt.textContent = `${file.name}: frame ${q} of ${N}, about ${Math.ceil((s / q) * (N - q))} s left${jobs.length > 1 ? ` (${n} of ${jobs.length})` : ''}`; g.drawImage(cv, 0, 0, pv.width, pv.height); } });
      if (blob) await file.write(blob);
    }
    if (log.length) { file = await dir.file('Clip list.txt'); await file.write(new Blob([clipList(p, log)], { type: 'text/plain' })); }
    file = null; toast(dir ? `Exported everything to ${dir.name}.` : `Exported ${last}.`);
  } catch (e) { if (file) await file.discard(big); toast(e.name === 'AbortError' ? `Export cancelled.${dir && n > 1 ? ' Files already finished were kept.' : ''}` : 'Export failed. ' + e.message, e.name !== 'AbortError'); } finally {
    openShot(home.cur); S.t = home.t; S.sel = home.sel; exporting = false; d.close(); emit('structure');
  }
}
// Says which part of each clip is used, so that heads and tails can be cut off again after rendering.
function clipList(p, log) {
  const s = (n) => (n / p.fps).toFixed(2);
  return [`${p.name}, ${p.fps} fps`, 'Use: the part of each clip between its head and its tail. Frames are counted from 0.', '', ...log.map(([name, c]) => `${name}\n  Length ${s(c.frames.length)} s (${c.frames.length} frames)\n  Use ${s(c.head)} s to ${s(c.head + c.b - c.a)} s (frames ${c.head} to ${c.head + c.b - c.a - 1})\n  In the shot: ${s(c.a)} s to ${s(c.b)} s\n`)].join('\n').replaceAll('\n', '\r\n');
}
function help() {
  const rows = [['Space', 'Play or pause'], ['← →', 'Step one frame (Shift: ten)'], ['Home / End', 'First or last frame'], ['J / K', 'Previous or next keyframe'], ['V / C', 'Select tool / Camera tool'], ['P A R S T', 'Show position, aim, rotation, scale, opacity'], ['U', 'Show animated properties'], ['F9', 'Soft ease on selected keyframes'], ['[ ]', 'Move layer start or end to playhead'], ['Alt+[ ]', 'Trim layer to playhead'], ['Ctrl+D', 'Duplicate layer'], ['Ctrl+Shift+D', 'Split layer'], ['Ctrl+C / V', 'Copy or paste keyframes or layers'], ['Ctrl+Z / Shift+Z', 'Undo or redo'], ['Ctrl+Tab', 'Next open project (desktop app)'], ['M', 'Add a marker (also while playing)'], ['F', 'Fit 3D views'], ['Del', 'Delete keyframes or layers']];
  const m = [['Drag an object', 'Moves it. In perspective and the shot view it slides on the floor; hold Shift to lift it.'], ['Drag an arrow', 'Moves along one axis. Hold Ctrl to snap to 0.25 m.'], ['Yellow dot (Top view)', 'Turns the object. Hold Shift to snap to 15°.'], ['Pink diamond', 'Where the camera or light is aimed.'], ['Camera tool, shot view', 'Drag to orbit, right-drag to dolly, Shift-drag to truck, wheel to dolly, Alt+wheel to zoom the lens.'], ['3D views', 'Wheel zooms. Drag empty space to pan, or to orbit in Perspective.'], ['Timeline', 'Ctrl+wheel zooms, Shift+wheel scrolls. Right-click keyframes to change easing. Keyframes and bars snap to markers.'], ['Projects', 'Each open project has its own tab at the top, with its own undo history. A blue dot means it has changes that are not saved to a file. Layers can be copied from one project and pasted into another.'], ['Cuts', 'Cut here adds a camera that takes over at the playhead. The Cuts row shows which camera is live: drag a white line to move a cut.'], ['Clips with cuts', 'Use the cuts button below the reference clip to split it into cameras or shots. The capture window reads each part by itself.'], ['Dialogue', 'Add line puts a line at the playhead. It turns red when it does not fit its time or a cut crosses it.'], ['Slow motion', 'Select Environment and keyframe Scene speed. Everything slows down together.'], ['Curves and timing', 'More curves for keyframes, and tools to reverse, space, stretch and stagger them.'], ['Bin', 'Keeps every clip, take, picture, sound and 3D model of the project. Double-click to use one, right-click for more, or drag it onto a timeline.'], ['Takes and frames', 'Right-click a cut to lay a finished render over it, choose between versions, or import and save its start and end frame.'], ['Sound', 'Switch the timeline from Scene to Sound to import or record sounds. They play along and go into the exported video. G on a track makes it a guide, which stays out of exports.'], ['Capture motion', 'In the Reference panel. Reads people, camera and environment together. Click people in the picture to select or deselect them.'], ['Compare with a render', 'In the File menu. Shows a finished video beside the blockout and checks its cuts.'], ['Manual', 'github.com/mauimauricio83/blockout-studio, MANUAL.md'], ['Shots', 'Click a tab to open a shot, right-click it for more. Right-click a layer to copy it to the other shots.'], ['Any number', 'Drag to change, click to type. Shift is faster, Ctrl is finer.']];
  const d = dialog('Controls', h('div', { class: 'help' }, h('dl', {}, rows.map(([k, v]) => [h('dt', {}, h('kbd', {}, kb(k))), h('dd', {}, v)])), h('dl', { class: 'wide' }, m.map(([k, v]) => [h('dt', {}, k), h('dd', {}, kb(v))]))), [h('button', { class: 'pri', onclick: () => d.close() }, 'Close')]);
}

// ---- top bar and transport ----
const under = (e, items) => { const r = e.currentTarget.getBoundingClientRect(); menu(r.left, r.bottom + 2, items); };
$('mfile').onclick = (e) => under(e, [{ label: settings.wizard ? 'New project…' : 'New project', key: 'Ctrl+N', run: () => newProject() }, { label: 'Open demo shot', run: () => tabs.add(demoProject()) }, '-', { label: 'Open project…', key: 'Ctrl+O', run: () => $('file').click() }, { label: 'Save project…', key: 'Ctrl+S', run: save }, { label: 'Save project with its files…', run: saveAll }, { label: 'Close project', key: 'Ctrl+W', run: () => tabs.close(tabs.now) }, '-', { label: 'Import files into the bin…', run: async () => { const f = await pickFiles(ACCEPT.any, true); if (f.length) intoBin(f); } }, { label: 'Open reference clip…', run: () => $('vfile').click() }, { label: stretches(S.project).length > 1 ? 'Import a take for the whole shot…' : 'Import a take…', run: () => bring('video', null) }, { label: 'Compare with a render…', run: () => $('rfile').click() }, { label: 'Import 3D model…', run: () => { swapping = null; $('gfile').click(); } }, '-', { label: 'Save first and last frame…', run: firstLast }, { label: 'Export…', key: 'Ctrl+M', run: exportDialog }, '-', { label: 'Settings…', run: openSettings }]);
const inUse = () => new Set(tabs.list.flatMap((t) => [...tabs.json(t).matchAll(/"asset":"([^"]+)"/g)].map((m) => m[1]))), openSettings = () => { stop(); settingsDialog(stage, inUse); }; $('settings').onclick = openSettings;
$('rfile').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) { stop(); flush(); compareDialog(stage, f); } };
$('mglb').onclick = () => { swapping = null; $('gfile').click(); }; $('tref').onclick = () => showRef($('pref').hidden); $('refx').onclick = () => showRef(false); $('prompt').onclick = promptDialog; $('mark').onclick = addMarker;
const setPass = (k) => { S.pass = k; if (k === 'depth') { stop(); const r = stage.autoDepth(); stage.setDepthRange(r.near, r.far); } [...$('passes').children].forEach((x) => x.setAttribute('aria-pressed', x.dataset.k === k)); emit('redraw'); };
$('passes').append(...[['full', 'Blockout', 'What you are building'], ['clean', 'Clean', 'Without labels or grid'], ['depth', 'Depth', 'Near is white, far is black']].map(([k, n, t]) => h('button', { 'data-k': k, title: t, 'aria-pressed': k === 'full', onclick: () => setPass(k) }, n)));
on('history', () => { if (S.pass === 'depth') { const r = stage.autoDepth(); stage.setDepthRange(r.near, r.far); emit('redraw'); } });
document.querySelectorAll('[data-add]').forEach((b) => { b.onclick = () => add(b.dataset.add); });
$('mshape').onclick = () => { stop(); libraryDialog(stage, add); emit('redraw'); };
$('mlight').onclick = (e) => under(e, [{ label: 'Sun', run: () => add('sun') }, { label: 'Spot light', run: () => add('spot') }, { label: 'Point light', run: () => add('point') }]);
$('pname').onchange = (e) => { S.project.name = e.target.value.trim() || 'Untitled shot'; commit(); };
$('spec').onclick = shotSettings; $('export').onclick = exportDialog; $('help').onclick = help;
$('undo').append(icon('undo')); $('redo').append(icon('redo')); $('undo').onclick = () => undo(-1); $('redo').onclick = () => undo(1);
const tool = (t) => { S.tool = t; $('tsel').setAttribute('aria-pressed', t === 'select'); $('tcam').setAttribute('aria-pressed', t === 'camera'); $('phint').textContent = t === 'camera' ? 'Drag to orbit, right-drag to dolly, Shift-drag to truck, Alt+wheel for lens' : ''; emit('redraw'); };
$('tsel').prepend(icon('cursor')); $('tcam').prepend(icon('camera')); $('tsel').onclick = () => tool('select'); $('tcam').onclick = () => tool('camera');
const toggle = (id, key) => { $(id).onclick = () => { S[key] = !S[key]; $(id).setAttribute('aria-pressed', S[key]); emit('redraw'); }; }; toggle('auto', 'autoKey'); toggle('loop', 'loop'); toggle('guides', 'guides');
for (const [id, ic, fn] of [['first', 'first', () => setTime(0)], ['back', 'prev', () => setTime(S.t - 1 / S.project.fps)], ['play', 'play', play], ['fwd', 'next', () => setTime(S.t + 1 / S.project.fps)], ['last', 'last', () => setTime(lastT())], ['loop', 'loop'], ['guides', 'guides'], ['still', 'still']]) { $(id).append(icon(ic, id === 'play' ? 16 : 14)); if (fn) $(id).onclick = () => { if (id !== 'play') stop(); fn(); }; }
$('still').onclick = (e) => under(e, [{ label: 'Save this frame…', run: () => still() }, { label: 'Save first and last frame…', run: firstLast }, { label: 'Save first and last frame of every cut…', disabled: stretches(S.project).length < 2, run: cutStills }, '-', { label: 'Pin a picture to this frame…', run: () => bring('image', null, 'at') }]);
$('tc').onclick = () => { stop(); const i = h('input', { value: String(Math.round(S.t * S.project.fps)), 'aria-label': 'Go to frame', class: 'numedit' }), d = dialog('Go to frame', h('label', { class: 'f' }, h('span', {}, 'Frame'), i), [h('button', { class: 'pri', onclick: () => go() }, 'Go')]); const go = () => { const n = +i.value; d.close(); if (Number.isFinite(n)) setTime(n / S.project.fps); }; i.onkeydown = (e) => { if (e.key === 'Enter') go(); }; i.select(); };
views.forEach((v, i) => { $('vh' + i).append(select(VIEW_MODES, v.mode, (m) => v.setMode(m), 'View angle'), h('button', { class: 'ib', title: 'Fit view (F)', 'aria-label': 'Fit view', onclick: () => v.fit() }, icon('frame'))); });
const one = h('button', { class: 'ib txtb', title: 'Show one or two views', onclick: () => { const s = $('views').classList.toggle('single'); one.textContent = s ? '1 view' : '2 views'; emit('redraw'); } }, '2 views'); $('vh0').append(one);
for (const [e, n] of [['linear', 'Linear'], ['ease', 'Ease'], ['easeIn', 'Ease in'], ['easeOut', 'Ease out'], ['smooth', 'Smooth'], ['hold', 'Hold']]) $('eases').append(h('button', { class: 'eb', title: `Set selected keyframes to ${n.toLowerCase()}`, onclick: () => { if (!tl.ease(e)) toast('Select one or more keyframes first.'); } }, h('i', { class: `kg k-${e}` }), n));
const lane = () => (desk.on ? desk : tl); $('zin').onclick = () => lane().zoom(1.4); $('zout').onclick = () => lane().zoom(1 / 1.4); $('zfit').onclick = () => lane().fit();

// ---- panel resizing ----
for (const s of document.querySelectorAll('.split')) s.addEventListener('pointerdown', (e) => {
  const k = s.dataset.k, root = document.documentElement, v0 = parseFloat(getComputedStyle(root).getPropertyValue('--' + k));
  drag(e, (_, dx, dy) => { const up = k === 'th' || k === 'rh', d = up ? -dy : k === 'vw' ? -dx : dx, max = k === 'rh' ? $('lcol').clientHeight - 90 : k === 'th' ? innerHeight * 0.72 : innerWidth * 0.45; root.style.setProperty('--' + k, clamp(v0 + d, up ? 150 : 220, max) + 'px'); emit('redraw'); });
});

// ---- keyboard ----
addEventListener('keydown', (e) => {
  if (exporting || document.querySelector('dialog[open]') || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && !['range', 'checkbox', 'color'].includes(e.target.type)) return;
  const c = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), f = 1 / S.project.fps; let hit = true;
  if (desk.on && desk.key(e, k, c)) return e.preventDefault();
  if (c && k === 'z') undo(e.shiftKey ? 1 : -1); else if (c && k === 'y') undo(1); else if (c && k === 's') save(); else if (c && k === 'o') $('file').click(); else if (c && k === 'm') exportDialog(); else if (c && k === 'n') newProject(); else if (c && k === 'w') tabs.close(tabs.now); else if (c && k === 'tab') tabs.step(e.shiftKey ? -1 : 1);
  else if (c && k === 'd') e.shiftKey ? split() : duplicate();
  else if (c && k === 'c') { if (tl.copy()) clip = null; else { clip = selected().map((l) => structuredClone(l)); if (clip.length) toast('Layer copied.'); } } else if (c && k === 'v') { if (clip?.length) duplicate(clip); else tl.paste(); } else if (c && k === 'a') { if (S.sel.length === 1 && S.selKeys.size) for (const p of Object.values(selected()[0].props)) p.keys.forEach((x) => S.selKeys.add(x.id)); else S.sel = S.project.layers.filter((l) => l.type !== 'env').map((l) => l.id); emit('structure'); } else if (c) hit = false;
  else if (k === ' ') play(); else if (k === 'home') { stop(); setTime(0); } else if (k === 'end') { stop(); setTime(lastT()); } else if (k === 'arrowleft' || k === 'pageup') { stop(); setTime(S.t - f * (e.shiftKey ? 10 : 1)); } else if (k === 'arrowright' || k === 'pagedown') { stop(); setTime(S.t + f * (e.shiftKey ? 10 : 1)); }
  else if (k === 'j') stepKey(-1); else if (k === 'k') stepKey(1); else if (k === 'v') tool('select'); else if (k === 'c') tool('camera'); else if (k === 'm') addMarker(); else if (k === 'f') views.forEach((v) => v.fit());
  else if (e.code === 'BracketLeft') e.altKey ? trim('in') : moveTo('in'); else if (e.code === 'BracketRight') e.altKey ? trim('out') : moveTo('out');
  else if (k === 'p') reveal(['position']); else if (k === 'a') reveal(['poi']); else if (k === 'r') reveal(['rotation']); else if (k === 's') reveal(['scale']); else if (k === 't') reveal(['opacity', 'intensity', 'ambient']); else if (k === 'u') reveal('keyed');
  else if (k === 'f9') { if (!tl.ease(e.shiftKey ? 'easeIn' : 'ease')) toast('Select one or more keyframes first.'); } else if (k === 'delete' || k === 'backspace') { if (!tl.del()) remove(); } else if (k === 'escape') { if (S.selKeys.size) { S.selKeys.clear(); emit('structure'); } else setSel([]); } else if (k === '?') help(); else hit = false;
  if (hit) e.preventDefault();
});

// ---- start ----
if (MAC) for (const e of document.querySelectorAll('[title]')) e.title = kb(e.title);
// Closing the window. The desktop app asks this first and waits for the answer.
const leave = async () => { if (exporting || document.querySelector('dialog.busy')) { toast('Something is still running. Cancel it first, or wait until it is done.', true); return false; } desk.rec?.finish(); stop(); flush(); return tabs.quit(); };
if (!/Electron/.test(navigator.userAgent)) addEventListener('beforeunload', (e) => { if (tabs.list.some((t) => tabs.dirty(t))) e.preventDefault(); });
if (tabs.restore()) { S.sel = [S.project.layers[0].id]; emit('structure'); }
flush(); views.forEach((v) => v.fit()); requestAnimationFrame(loop);
tidyAssets(inUse());
window.blockout = { newProject, leave, guides, evenOut, spanel, getAsset, spanOf, importFiles, placeTake, pinFrame, useAsClip, versions, stretches, stretchAt, frameTime, takeAt, takeTime, sameSpot, binOf, bin, doBin, desk, space, packed, saveAll, cutFrames, cutStills, keepHeads, soundPlan, mixer, mixWav, planOf, hasSound, buffer, relink, FRAMES, frameName, showRef, showLeft, openSettings, freshProject, play, stop, intoBin, settings, saveSettings, solveShared, cores, cameraClips, clipList, clipCuts, clipParts, partsDialog, intoCameras, intoShots, exportDialog, CURVES, sayTime, lineIssue, compareDialog, readCuts, matchCuts, plannedCuts, outTime, sceneTime, outDur, cuts, evalProp, tabs, mocap, captureDialog, capture, ref, describe, useClip, useModel, newShot, goShot, eachShot, runExport, frameBlob, setPass, setLength, open, targetIssues, fitTarget, refAt, copyToShots, flush, S, stage, exportMp4, frameCount, views, program, tl, setTime, setVal, addKey, val, edited, loadProject, demoProject, emptyProject, validateProject, add };

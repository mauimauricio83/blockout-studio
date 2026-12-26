// Effect Controls panel.
import { S, DEFS, defsOf, visibleProps, selected, SHAPES, PALETTE, setVal, edited, emit, descendants, val, outDur, addKey } from './model.js';
import { h, numField, select, check, icon } from './dom.js';
import { watch, keyNav, valueFields } from './controls.js';
import { presetsFor, runPreset, POSES, setPose } from './presets.js';
import { Stage } from './stage.js';
import { LIBRARY } from './library.js';
import { WALKS } from './gait.js';

const po = { dur: 2, amt: 100, blend: false }, closed = new Set();
const SETS = {
  'White studio': ['#f4f5f6', '#f1f2f3', 55, '#5b6068'], 'Light gray': ['#d3d5d8', '#cfd1d5', 55, '#4d525a'],
  'Mid gray': ['#8d9096', '#8a8d93', 55, '#2e3136'], 'Dark stage': ['#1b1d21', '#4a4d53', 15, '#c8ccd2'],
};
export class Panel {
  constructor(host, stage) { this.host = host; this.stage = stage; this.up = []; }
  refresh() { this.up.forEach((f) => f()); }
  group(name, ...rows) {
    const key = name, g = h('section', { class: 'grp' + (closed.has(key) ? ' shut' : '') });
    const b = h('button', { class: 'ghead', 'aria-expanded': !closed.has(key), onclick: () => { closed.has(key) ? closed.delete(key) : closed.add(key); g.classList.toggle('shut'); b.setAttribute('aria-expanded', !closed.has(key)); } }, icon('twirl', 10), name);
    g.append(b, h('div', { class: 'gbody' }, rows)); return g;
  }
  row(label, ...c) { return h('div', { class: 'row' }, h('span', { class: 'rl' }, label), h('span', { class: 'vals' }, c)); }
  build() {
    this.up = []; const l = selected()[0], top = this.host.scrollTop;
    if (!l) {
      this.host.replaceChildren(h('div', { class: 'empty' }, h('p', {}, 'Select a layer to edit it.'), h('p', {}, 'Click an object in any view, or a layer in the timeline.')));
      return;
    }
    const out = [];
    const name = h('input', { class: 'lname', value: l.name, 'aria-label': 'Layer name', onchange: () => { l.name = name.value.trim() || l.name; edited(); } });
    out.push(h('div', { class: 'ltop' }, name, S.sel.length > 1 && h('small', {}, `+${S.sel.length - 1} more`)));
    const ids = visibleProps(l), groups = {};
    for (const id of ids) (groups[defsOf(l)[id].group] ||= []).push(id);
    const special = this.options(l);
    for (const [g, list] of Object.entries(groups)) out.push(this.group(g, ...(special[g + '^'] || []), list.map((id) => this.prop(l, id)), ...(special[g] || [])));
    if (special.Object) out.push(this.group('Object', ...special.Object));
    if (l.type !== 'env') out.push(this.group('Parenting', this.parent(l)));
    out.push(this.presets(l));
    this.host.replaceChildren(...out); this.host.scrollTop = top;
  }
  prop(l, id) {
    const d = defsOf(l)[id], r = h('div', { class: 'row prop' }, watch(l, id, this.up), h('span', { class: 'rl' }, d.label), valueFields(l, id, this.up), keyNav(l, id, this.up));
    if (id === 'color') return [r, h('div', { class: 'swatches' }, [...PALETTE, '#f2f2f2', '#2b2d31'].map((c) => h('button', { style: `background:${c}`, 'aria-label': `Set color ${c}`, title: c, onclick: () => { setVal(l, id, c); edited(); } })))];
    if (d.kind !== 'num') return r;
    const max = id === 'focal' ? 200 : id === 'intensity' ? 300 : d.max;
    const s = h('input', { type: 'range', min: d.min, max, step: 'any', 'aria-label': d.label, oninput: () => { setVal(l, id, +s.value); emit('values'); }, onchange: edited });
    const f = () => { s.value = val(l, id, S.t); }; f(); this.up.push(f);
    const o = [r, h('div', { class: 'slide' }, s)];
    if (id === 'focal') {
      const n = h('div', { class: 'hint' }), g = () => { const a = S.project.width / S.project.height, v = Stage.vfov(val(l, id, S.t), a), hz = (2 * Math.atan(Math.tan((v * Math.PI) / 360) * a) * 180) / Math.PI; n.textContent = `Horizontal field of view ${hz.toFixed(0)}° (full-frame sensor)`; }; g(); this.up.push(g);
      o.push(h('div', { class: 'chips' }, [14, 18, 24, 35, 50, 85, 135].map((m) => h('button', { onclick: () => { setVal(l, id, m); edited(); } }, m))), n);
    }
    return o;
  }
  opt(l, key, label, o = {}) { return this.row(label, numField({ get: () => l.opts[key], set: (v) => { l.opts[key] = v; emit('opts'); }, done: edited, step: 0.02, dec: 2, min: 0.05, max: 200, unit: 'm', label, ...o }, this.up)); }
  sel(l, key, label, list) { return this.row(label, select(list, l.opts[key], (v) => { l.opts[key] = v; edited(); }, label)); }
  chk(l, key, label) { return h('div', { class: 'row' }, check(label, l.opts[key], (v) => { l.opts[key] = v; edited(); })); }
  label(l) {
    const i = h('input', { class: 'txt', value: l.opts.label, placeholder: 'No label', 'aria-label': 'Label text', oninput: () => { l.opts.label = i.value; emit('opts'); }, onchange: edited });
    const surf = l.type === 'person' || l.opts.shape === 'box' || l.opts.shape === 'card';
    return [this.row('Label', i), this.sel(l, 'labelMode', 'Label style', [...(surf ? [['surface', 'On surface']] : []), ['float', 'Floating tag'], ['none', 'Hidden']]), this.opt(l, 'labelSize', 'Label size', { unit: '%', step: 0.5, dec: 0, min: 10, max: 500 })];
  }
  aimList(l) { const no = descendants(l.id); return S.project.layers.filter((x) => !no.has(x.id) && ['person', 'shape', 'model', 'text', 'null'].includes(x.type)).map((x) => [x.id, 'Follow ' + x.name]); }
  options(l) {
    const o = l.opts, r = {};
    if (l.type === 'camera') {
      r['Transform^'] = [this.row('Aim', select([['poi', 'Point of interest'], ['free', 'Free (tilt, pan, roll)'], ...this.aimList(l)], o.aim, (v) => {
        const n = this.stage.nodes.get(l.id);
        if (v === 'free' && o.aim !== 'free' && !l.props.rotation.keys.length) { // keep the current framing when switching to free
          const e = n.root.rotation.clone().setFromQuaternion(n.root.quaternion, 'YXZ'); l.props.rotation.v = [e.x, e.y, e.z].map((x) => (x * 180) / Math.PI);
        } else if (o.aim === 'free' && v !== 'free' && !l.props.rotation.keys.length) l.props.rotation.v = [0, 0, 0];
        o.aim = v; edited();
      }, 'Aim')), o.aim !== 'poi' && o.aim !== 'free' && this.opt(l, 'aimHeight', 'Aim height', { min: -20 })];
      r.Lens = [this.opt(l, 'shakeSpeed', 'Shake speed', { unit: '×', min: 0.1, max: 5 })];
    } else if (l.type === 'light') {
      r['Light^'] = [this.sel(l, 'kind', 'Type', [['sun', 'Sun (parallel)'], ['spot', 'Spot'], ['point', 'Point']])];
      if (o.kind !== 'point') r['Transform^'] = [this.sel(l, 'aim', 'Aim', [['poi', 'Aim point'], ...this.aimList(l)]), o.aim !== 'poi' && this.opt(l, 'aimHeight', 'Aim height', { min: -20 })];
      r.Light = [this.chk(l, 'shadow', 'Cast shadows'), o.kind !== 'sun' && h('div', { class: 'hint' }, '100% fully lights a surface 4 m away.')];
    } else if (l.type === 'person') {
      const sit = (v) => { if (l.locked) return; setVal(l, 'sit', v); edited(); };
      r['Pose^'] = o.body === 'block' ? [h('div', { class: 'pgrid' }, h('button', { onclick: () => sit(0) }, 'Stand'), h('button', { onclick: () => sit(100) }, 'Sit'))] : [h('div', { class: 'pgrid three' }, Object.keys(POSES).map((k) => h('button', { onclick: () => setPose(l, k, po.blend && po.dur) }, k))),
        h('div', { class: 'row' }, check('Move into the pose over the preset length', po.blend, (v) => { po.blend = v; })),
        h('div', { class: 'row' }, h('button', { class: 'wide', title: 'Read the movement of a person in the reference clip', onclick: () => emit('mocap', l) }, 'Capture motion from the reference clip…'))];
      r.Object = [this.sel(l, 'body', 'Body', [['posable', 'Posable (arms and legs)'], ['block', 'Simple block']]), this.opt(l, 'height', 'Height', { min: 0.3, max: 10 }), ...this.label(l), this.chk(l, 'autoOrient', 'Face direction of travel'), o.body === 'posable' && this.chk(l, 'gait', 'Walk or run while moving'), o.body === 'posable' && o.gait && this.sel(l, 'walk', 'Walking style', Object.entries(WALKS)), o.body === 'posable' && o.gait && this.chk(l, 'jog', 'Always run, even when slow'), this.chk(l, 'grid', 'Grid on surface')];
    } else if (l.type === 'model') {
      r.Object = [this.row('File', h('span', { class: 'fn', title: o.file }, o.file || 'Missing')), h('div', { class: 'row' }, h('span', { class: 'grow' }), h('button', { onclick: () => emit('swapmodel', l) }, 'Replace file…')),
        this.opt(l, 'fit', 'Longest side', { min: 0.01, max: 500 }), this.chk(l, 'flat', 'Plain blockout color'), ...this.label(l), this.chk(l, 'autoOrient', 'Face direction of travel'), o.flat && this.chk(l, 'grid', 'Grid on surface')];
    }
    else if (l.type === 'shape') {
      r.Object = [this.row('Shape', select(Object.entries(SHAPES), o.shape, (v) => { const std = (k) => LIBRARY[k]?.size, was = std(o.shape); if (std(v)) o.size = [...std(v)]; else if (was) o.size = [1, 1, 1]; o.shape = v; edited(); }, 'Shape')),
        LIBRARY[o.shape] && h('div', { class: 'row' }, h('span', { class: 'grow' }), h('button', { title: 'Set the width, height and depth back to real size', onclick: () => { o.size = [...LIBRARY[o.shape].size]; edited(); } }, 'Real size')),
        this.row('Size W H D', [0, 1, 2].map((i) => numField({ get: () => o.size[i], set: (v) => { o.size[i] = v; emit('opts'); }, done: edited, step: 0.02, dec: 2, min: 0.01, max: 200, unit: 'm', label: 'Size ' + 'WHD'[i] }, this.up))),
        this.sel(l, 'pivot', 'Pivot', [['base', 'Base (sits on floor)'], ['center', 'Center (tumbles)']]), ...this.label(l), this.chk(l, 'autoOrient', 'Face direction of travel'), this.chk(l, 'grid', 'Grid on surface')];
    } else if (l.type === 'text') { const i = h('input', { class: 'txt', value: o.text, 'aria-label': 'Text', oninput: () => { o.text = i.value; emit('opts'); }, onchange: edited }); r.Object = [this.row('Text', i), this.opt(l, 'height', 'Text height')]; } else if (l.type === 'env') {
      r['Set^'] = [this.row('Look', h('span', { class: 'chips' }, Object.entries(SETS).map(([n, [bg, fl, am, gc]]) => h('button', { onclick: () => { setVal(l, 'background', bg); setVal(l, 'floor', fl); setVal(l, 'ambient', am); o.gridColor = gc; edited(); } }, n)))),
        this.sel(l, 'set', 'Set type', [['floor', 'Endless floor'], ['wall', 'Floor and back wall'], ['room', 'Room (4 walls)'], ['none', 'Empty void']])];
      const sp = h('div', { class: 'hint' }), sf = () => { const d = outDur(S.project); sp.textContent = Math.abs(d - S.project.duration) < 0.01 ? 'Slows or speeds up everything together: people, objects and camera.' : `Everything slows or speeds up together. ${+S.project.duration.toFixed(2)} s on the timeline plays for ${d.toFixed(1)} s.`; }; sf(); this.up.push(sf); r.Time = [sp];
      const gc = h('input', { type: 'color', value: o.gridColor, 'aria-label': 'Grid color', oninput: () => { o.gridColor = gc.value; emit('opts'); }, onchange: edited });
      r.Set = [this.row('Grid color', gc), this.opt(l, 'gridSize', 'Grid square'), o.set === 'room' && this.opt(l, 'width', 'Room width', { min: 1 }), (o.set === 'room' || o.set === 'wall') && this.opt(l, 'depth', o.set === 'wall' ? 'Wall distance ×2' : 'Room depth', { min: 1 }), (o.set === 'room' || o.set === 'wall') && this.opt(l, 'height', 'Wall height', { min: 0.5 }), this.chk(l, 'edges', 'Outline object edges')];
    }
    return r;
  }
  parent(l) { return this.row('Parent', parentSelect(l)); }
  presets(l) {
    return this.group('Motion presets',
      this.row('Length', numField({ get: () => po.dur, set: (v) => { po.dur = v; }, step: 0.02, dec: 2, min: 0.1, max: 600, unit: 's', label: 'Preset length' }, this.up)),
      this.row('Strength', numField({ get: () => po.amt, set: (v) => { po.amt = v; }, step: 0.5, dec: 0, min: 5, max: 400, unit: '%', label: 'Preset strength' }, this.up)),
      h('div', { class: 'pgrid' }, presetsFor(l).map((p) => h('button', { onclick: () => runPreset(this.stage, l, p, po) }, p[0]))),
      h('div', { class: 'hint' }, 'Adds editable keyframes from the playhead.'));
  }
}
export function parentSelect(l) {
  const no = descendants(l.id);
  return select([['', 'None'], ...S.project.layers.filter((x) => !no.has(x.id) && x.type !== 'env' && x.type !== 'light').map((x) => [x.id, x.name])], l.parent || '', (v) => { l.parent = v || null; edited(); }, `Parent of ${l.name}`);
}

// Effect Controls panel.
import { S, DEFS, defsOf, visibleProps, selected, SHAPES, PALETTE, setVal, edited, emit, descendants, val, outDur, together } from './model.js';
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
    this.up = []; const sel = selected(), free = sel.filter((x) => !x.locked), l = (sel.length > 1 ? free : sel)[0], top = this.host.scrollTop;
    this.list = sel.length > 1 ? free : sel;
    if (sel.length > 1 && !l) return this.host.replaceChildren(h('div', { class: 'empty' }, h('p', {}, 'All selected layers are locked.')));
    if (!l) {
      this.host.replaceChildren(h('div', { class: 'empty' }, h('p', {}, 'Select a layer to edit it.'), h('p', {}, 'Click an object in any view, or a layer in the timeline.')));
      return;
    }
    if (sel.length > 1) return this.buildMany(sel, top);
    const out = [];
    const name = h('input', { class: 'lname', value: l.name, 'aria-label': 'Layer name', onchange: () => { l.name = name.value.trim() || l.name; edited(); } });
    out.push(h('div', { class: 'ltop' }, name));
    const ids = visibleProps(l), groups = {};
    for (const id of ids) (groups[defsOf(l)[id].group] ||= []).push(id);
    const special = this.options(l);
    for (const [g, list] of Object.entries(groups)) out.push(this.group(g, ...(special[g + '^'] || []), list.map((id) => this.prop(l, id)), ...(special[g] || [])));
    if (special.Object) out.push(this.group('Object', ...special.Object));
    if (l.type !== 'env') out.push(this.group('Parenting', this.parent(l)));
    out.push(this.presets(l));
    this.host.replaceChildren(...out); this.host.scrollTop = top;
  }
  // Several layers: only what they all have. Every change goes to all of them.
  buildMany(sel, top) {
    const L = this.list, l = L[0], skip = sel.length - L.length, out = [], same = L.every((x) => x.type === l.type);
    out.push(h('div', { class: 'ltop many' }, h('b', {}, `${sel.length} layers`), h('small', { title: L.map((x) => x.name).join(', ') }, L.map((x) => x.name).join(', '))), h('div', { class: 'hint' }, `Changes go to all of them. Drag a number to shift each by the same amount, type one to make them equal.${skip ? ` ${skip === 1 ? 'One locked layer is' : `${skip} locked layers are`} left as ${skip === 1 ? 'it is' : 'they are'}.` : ''}`));
    const like = (a, b) => a.kind === b.kind && a.label === b.label && a.unit === b.unit, groups = {}, special = same ? this.options(l) : this.shared(L);
    for (const id of visibleProps(l)) if (L.every((x) => visibleProps(x).includes(id) && like(defsOf(x)[id], defsOf(l)[id]))) (groups[defsOf(l)[id].group] ||= []).push(id);
    for (const g of new Set([...Object.keys(groups), ...Object.keys(special).filter((k) => k.endsWith('^')).map((k) => k.slice(0, -1))])) out.push(this.group(g, ...(special[g + '^'] || []), (groups[g] || []).map((id) => this.prop(l, id)), ...(special[g] || [])));
    if (special.Object) out.push(this.group('Object', ...special.Object));
    if (L.every((x) => x.type !== 'env')) out.push(this.group('Parenting', this.row('Parent', parentSelect(L))));
    if (presetsFor(l).some(([n]) => L.every((x) => presetsFor(x).some(([m]) => m === n)))) out.push(this.presets(l));
    if (out.length === 2) out[1].textContent = 'These layers have no settings in common.';
    this.host.replaceChildren(...out); this.host.scrollTop = top;
  }
  shared(L) { // different kinds of layers: the settings that people, shapes and models share
    if (!L.every((x) => ['person', 'shape', 'model'].includes(x.type))) return {};
    return { Object: [...this.label(L[0]), this.chk(L[0], 'autoOrient', 'Face direction of travel'), L.every((x) => x.type !== 'model' || x.opts.flat) && this.chk(L[0], 'grid', 'Grid on surface')] };
  }
  every(f) { return this.list.every((x) => f(x.opts, x)); }
  mix(key) { return this.list.some((x) => x.opts[key] !== this.list[0].opts[key]); }
  choose(list, get, set, label) { const mix = this.list.some((x) => get(x) !== get(this.list[0])), s = select(mix ? [['\u0000', 'Mixed'], ...list] : list, mix ? '\u0000' : get(this.list[0]), (v) => { if (v !== '\u0000') together(() => this.list.forEach((x) => set(x, v))); }, label); return s; }
  prop(l, id) {
    const L = this.list, T = L.length > 1 ? L : l, put = (v) => L.forEach((x) => setVal(x, id, v)), d = defsOf(l)[id], r = h('div', { class: 'row prop' }, watch(T, id, this.up), h('span', { class: 'rl' }, d.label), valueFields(T, id, this.up), keyNav(T, id, this.up));
    if (id === 'color') return [r, h('div', { class: 'swatches' }, [...PALETTE, '#f2f2f2', '#2b2d31'].map((c) => h('button', { style: `background:${c}`, 'aria-label': `Set color ${c}`, title: c, onclick: () => { put(c); edited(); } })))];
    if (d.kind !== 'num') return r;
    const max = id === 'focal' ? 200 : id === 'intensity' ? 300 : d.max;
    const s = h('input', { type: 'range', min: d.min, max, step: 'any', 'aria-label': d.label, oninput: () => { put(+s.value); emit('values'); }, onchange: edited });
    const f = () => { s.value = val(l, id, S.t); s.classList.toggle('mix', L.some((x) => Math.abs(val(x, id, S.t) - val(l, id, S.t)) > 1e-6)); }; f(); this.up.push(f);
    const o = [r, h('div', { class: 'slide' }, s)];
    if (id === 'focal') {
      const n = h('div', { class: 'hint' }), g = () => { const a = S.project.width / S.project.height, v = Stage.vfov(val(l, id, S.t), a), hz = (2 * Math.atan(Math.tan((v * Math.PI) / 360) * a) * 180) / Math.PI; n.textContent = L.some((x) => val(x, id, S.t) !== val(l, id, S.t)) ? 'The lenses differ.' : `Horizontal field of view ${hz.toFixed(0)}° (full-frame sensor)`; }; g(); this.up.push(g);
      o.push(h('div', { class: 'chips' }, [14, 18, 24, 35, 50, 85, 135].map((m) => h('button', { onclick: () => { put(m); edited(); } }, m))), n);
    }
    return o;
  }
  opt(l, key, label, o = {}) { return this.row(label, numField({ many: this.list.map((x) => ({ get: () => x.opts[key], set: (v) => { x.opts[key] = v; emit('opts'); } })), done: edited, step: 0.02, dec: 2, min: 0.05, max: 200, unit: 'm', label, ...o }, this.up)); }
  sel(l, key, label, list) { return this.row(label, this.choose(list, (x) => x.opts[key], (x, v) => { x.opts[key] = v; }, label)); }
  chk(l, key, label) { const c = check(label, l.opts[key], (v) => { this.list.forEach((x) => { x.opts[key] = v; }); edited(); }); if (this.mix(key)) (c.matches('input') ? c : c.querySelector('input')).indeterminate = true; return h('div', { class: 'row' }, c); }
  text(key, label, none = '') { const mix = this.mix(key), i = h('input', { class: 'txt', value: mix ? '' : this.list[0].opts[key], placeholder: mix ? 'Mixed' : none, 'aria-label': label, oninput: () => { this.list.forEach((x) => { x.opts[key] = i.value; }); emit('opts'); }, onchange: edited }); return i; }
  label(l) {
    const i = this.text('label', 'Label text', 'No label'), surf = this.every((o, x) => x.type === 'person' || o.shape === 'box' || o.shape === 'card');
    return [this.row('Label', i), this.sel(l, 'labelMode', 'Label style', [...(surf ? [['surface', 'On surface']] : []), ['float', 'Floating tag'], ['none', 'Hidden']]), this.opt(l, 'labelSize', 'Label size', { unit: '%', step: 0.5, dec: 0, min: 10, max: 500 })];
  }
  aimList() { const no = new Set(this.list.flatMap((x) => [...descendants(x.id)])); return S.project.layers.filter((x) => !no.has(x.id) && ['person', 'shape', 'model', 'text', 'null'].includes(x.type)).map((x) => [x.id, 'Follow ' + x.name]); }
  options(l) {
    const o = l.opts, r = {}, solo = this.list.length === 1;
    if (l.type === 'camera') {
      r['Transform^'] = [this.row('Aim', this.choose([['poi', 'Point of interest'], ['free', 'Free (tilt, pan, roll)'], ...this.aimList()], (x) => x.opts.aim, (l, v) => {
        const n = this.stage.nodes.get(l.id), o = l.opts;
        if (v === 'free' && o.aim !== 'free' && !l.props.rotation.keys.length) { // keep the current framing when switching to free
          const e = n.root.rotation.clone().setFromQuaternion(n.root.quaternion, 'YXZ'); l.props.rotation.v = [e.x, e.y, e.z].map((x) => (x * 180) / Math.PI);
        } else if (o.aim === 'free' && v !== 'free' && !l.props.rotation.keys.length) l.props.rotation.v = [0, 0, 0];
        o.aim = v;
      }, 'Aim')), this.every((o) => o.aim !== 'poi' && o.aim !== 'free') && this.opt(l, 'aimHeight', 'Aim height', { min: -20 })];
      r.Lens = [this.opt(l, 'shakeSpeed', 'Shake speed', { unit: '×', min: 0.1, max: 5 })];
    } else if (l.type === 'light') {
      r['Light^'] = [this.sel(l, 'kind', 'Type', [['sun', 'Sun (parallel)'], ['spot', 'Spot'], ['point', 'Point']])];
      if (this.every((o) => o.kind !== 'point')) r['Transform^'] = [this.sel(l, 'aim', 'Aim', [['poi', 'Aim point'], ...this.aimList()]), this.every((o) => o.aim !== 'poi') && this.opt(l, 'aimHeight', 'Aim height', { min: -20 })];
      r.Light = [this.chk(l, 'shadow', 'Cast shadows'), this.every((o) => o.kind !== 'sun') && h('div', { class: 'hint' }, '100% fully lights a surface 4 m away.')];
    } else if (l.type === 'person') {
      const posed = this.every((q) => q.body === 'posable'), pose = (k) => together(() => this.list.forEach((x) => { if (x.opts.body === 'posable') setPose(x, k, po.blend && po.dur); else if (!x.locked) setVal(x, 'sit', k === 'Sit' ? 100 : 0); }));
      r['Pose^'] = !posed ? [h('div', { class: 'pgrid' }, ['Stand', 'Sit'].map((k) => h('button', { onclick: () => pose(k) }, k)))] : [h('div', { class: 'pgrid three' }, Object.keys(POSES).map((k) => h('button', { onclick: () => pose(k) }, k))),
        h('div', { class: 'row' }, check('Move into the pose over the preset length', po.blend, (v) => { po.blend = v; })),
        solo && h('div', { class: 'row' }, h('button', { class: 'wide', title: 'Read the movement of a person in the reference clip', onclick: () => emit('mocap', l) }, 'Capture motion from the reference clip…'))];
      r.Object = [this.sel(l, 'body', 'Body', [['posable', 'Posable (arms and legs)'], ['block', 'Simple block']]), this.opt(l, 'height', 'Height', { min: 0.3, max: 10 }), ...this.label(l), this.chk(l, 'autoOrient', 'Face direction of travel'), posed && this.chk(l, 'gait', 'Walk or run while moving'), posed && this.every((q) => q.gait) && this.sel(l, 'walk', 'Walking style', Object.entries(WALKS)), posed && this.every((q) => q.gait) && this.chk(l, 'jog', 'Always run, even when slow'), this.chk(l, 'grid', 'Grid on surface')];
    } else if (l.type === 'model') {
      r.Object = [solo && this.row('File', h('span', { class: 'fn', title: o.file }, o.file || 'Missing')), solo && h('div', { class: 'row' }, h('span', { class: 'grow' }), h('button', { onclick: () => emit('swapmodel', l) }, 'Replace file…')),
        this.opt(l, 'fit', 'Longest side', { min: 0.01, max: 500 }), this.chk(l, 'flat', 'Plain blockout color'), ...this.label(l), this.chk(l, 'autoOrient', 'Face direction of travel'), this.every((q) => q.flat) && this.chk(l, 'grid', 'Grid on surface')];
    }
    else if (l.type === 'shape') {
      r.Object = [this.row('Shape', this.choose(Object.entries(SHAPES), (x) => x.opts.shape, ({ opts: o }, v) => { const std = (k) => LIBRARY[k]?.size, was = std(o.shape); if (std(v)) o.size = [...std(v)]; else if (was) o.size = [1, 1, 1]; o.shape = v; }, 'Shape')),
        this.every((q) => LIBRARY[q.shape]) && h('div', { class: 'row' }, h('span', { class: 'grow' }), h('button', { title: 'Set the width, height and depth back to real size', onclick: () => { this.list.forEach(({ opts: q }) => { q.size = [...LIBRARY[q.shape].size]; }); edited(); } }, 'Real size')),
        this.row('Size W H D', [0, 1, 2].map((i) => numField({ many: this.list.map(({ opts: q }) => ({ get: () => q.size[i], set: (v) => { q.size[i] = v; emit('opts'); } })), done: edited, step: 0.02, dec: 2, min: 0.01, max: 200, unit: 'm', label: 'Size ' + 'WHD'[i] }, this.up))),
        this.sel(l, 'pivot', 'Pivot', [['base', 'Base (sits on floor)'], ['center', 'Center (tumbles)']]), ...this.label(l), this.chk(l, 'autoOrient', 'Face direction of travel'), this.chk(l, 'grid', 'Grid on surface')];
    } else if (l.type === 'text') { r.Object = [this.row('Text', this.text('text', 'Text')), this.opt(l, 'height', 'Text height')]; } else if (l.type === 'env') {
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
      h('div', { class: 'pgrid' }, presetsFor(l).filter(([n]) => this.list.every((x) => presetsFor(x).some(([m]) => m === n))).map(([n]) => h('button', { onclick: () => together(() => this.list.forEach((x) => runPreset(this.stage, x, presetsFor(x).find(([m]) => m === n), po))) }, n))),
      h('div', { class: 'hint' }, 'Adds editable keyframes from the playhead.'));
  }
}
export function parentSelect(l) {
  const L = [].concat(l), mix = L.some((x) => x.parent !== L[0].parent), no = new Set(L.flatMap((x) => [...descendants(x.id)]));
  return select([...(mix ? [['\u0000', 'Mixed']] : []), ['', 'None'], ...S.project.layers.filter((x) => !no.has(x.id) && x.type !== 'env' && x.type !== 'light').map((x) => [x.id, x.name])], mix ? '\u0000' : L[0].parent || '', (v) => { if (v === '\u0000') return; L.forEach((x) => { x.parent = v || null; }); edited(); }, `Parent of ${L.map((x) => x.name).join(', ')}`);
}

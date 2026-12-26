// Property controls shared by the Effect Controls panel and the timeline.
import { S, defsOf, val, setVal, addKey, removeKey, keyAt, setTime, emit, edited, primary } from './model.js';
import { h, icon, numField } from './dom.js';

// l is one layer, or a list of layers that are edited together.
const arr = (l) => (Array.isArray(l) ? l : [l]), nameOf = (l) => (Array.isArray(l) ? `${l.length} layers` : l.name);
const allKeyed = (l, id) => arr(l).every((x) => x.props[id].keys.length), allHere = (l, id) => arr(l).every((x) => keyAt(x.props[id], S.t));
export function toggleWatch(l, id) {
  const on = allKeyed(l, id);
  for (const x of arr(l)) { const p = x.props[id]; if (on) { p.v = val(x, id, S.t); p.keys = []; } else if (!p.keys.length) addKey(x, id); }
  edited();
}
export function toggleKey(l, id) { const on = allHere(l, id); for (const x of arr(l)) { const k = keyAt(x.props[id], S.t); if (on) removeKey(x, id, k); else if (!k) addKey(x, id); } edited(); }
export function jumpKey(l, id, dir) {
  const ks = arr(l).flatMap((x) => x.props[id].keys).sort((a, b) => a.t - b.t), e = 0.5 / S.project.fps;
  const k = dir > 0 ? ks.find((x) => x.t > S.t + e) : [...ks].reverse().find((x) => x.t < S.t - e);
  if (k) setTime(k.t);
}
export function watch(l, id, up) {
  const n = defsOf(arr(l)[0])[id].label, b = h('button', { class: 'ib watch', title: 'Stopwatch: turn keyframing on or off', 'aria-label': `Animate ${n}`, onclick: () => toggleWatch(l, id) }, icon('watch', 13));
  const f = () => { const on = allKeyed(l, id); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }; f(); up.push(f);
  return b;
}
export function keyNav(l, id, up) {
  const n = defsOf(arr(l)[0])[id].label;
  const a = h('button', { class: 'ib', 'aria-label': `Previous ${n} keyframe`, onclick: () => jumpKey(l, id, -1) }, icon('prev', 10));
  const k = h('button', { class: 'ib kd', title: 'Add or remove a keyframe here', 'aria-label': `Toggle ${n} keyframe`, onclick: () => toggleKey(l, id) }, h('i'));
  const b = h('button', { class: 'ib', 'aria-label': `Next ${n} keyframe`, onclick: () => jumpKey(l, id, 1) }, icon('next', 10));
  const w = h('span', { class: 'knav' }, a, k, b);
  const f = () => { w.classList.toggle('off', !arr(l).some((x) => x.props[id].keys.length)); k.classList.toggle('on', allHere(l, id)); }; f(); up.push(f);
  return w;
}
export function valueFields(l, id, up) {
  const L = arr(l), one = L[0], put = (v) => L.forEach((x) => setVal(x, id, structuredClone(v))), d = defsOf(one)[id], chg = () => emit('values');
  if (d.kind === 'color') {
    const i = h('input', { type: 'color', 'aria-label': `${nameOf(l)} ${d.label}`, oninput: () => { put(i.value); chg(); }, onchange: () => edited() });
    const f = () => { const v = val(one, id, S.t), mix = L.some((x) => val(x, id, S.t) !== v); if (i.value !== v) i.value = v; i.classList.toggle('mix', mix); i.title = mix ? 'Mixed colors. Choose one to give it to all.' : ''; }; f(); up.push(f);
    return h('span', { class: 'vals' }, i);
  }
  if (d.kind === 'num') return h('span', { class: 'vals' }, numField({ many: L.map((x) => ({ get: () => val(x, id, S.t), set: (v) => { setVal(x, id, v); chg(); } })), done: edited, ...d }, up));
  const link = id === 'scale' && one.ui.linkScale !== false;
  const axes = ['X', 'Y', 'Z'];
  return h('span', { class: 'vals' },
    id === 'scale' && h('button', { class: 'ib link' + (link ? ' on' : ''), title: 'Scale all axes together', 'aria-label': 'Scale all axes together', 'aria-pressed': link, onclick: () => { L.forEach((x) => { x.ui.linkScale = !link; }); edited(); } }, link ? '⚭' : '⚬'),
    axes.map((x, i) => numField({ ...d, label: `${d.label} ${x}`, many: L.map((y) => ({ get: () => val(y, id, S.t)[i], set: (v) => {
      const c = val(y, id, S.t).slice(), was = c[i];
      if (link) { if (was) for (let j = 0; j < 3; j++) c[j] = j === i ? v : (c[j] * v) / was; else c.fill(v); } else c[i] = v;
      setVal(y, id, c); chg();
    } })), done: edited }, up)));
}

// Property controls shared by the Effect Controls panel and the timeline.
import { S, defsOf, val, setVal, addKey, removeKey, keyAt, setTime, emit, edited, primary } from './model.js';
import { h, icon, numField } from './dom.js';

export function toggleWatch(l, id) {
  const p = l.props[id];
  if (p.keys.length) { p.v = val(l, id, S.t); p.keys = []; } else addKey(l, id);
  edited();
}
export function toggleKey(l, id) { const k = keyAt(l.props[id], S.t); if (k) removeKey(l, id, k); else addKey(l, id); edited(); }
export function jumpKey(l, id, dir) {
  const ks = l.props[id].keys, e = 0.5 / S.project.fps;
  const k = dir > 0 ? ks.find((x) => x.t > S.t + e) : [...ks].reverse().find((x) => x.t < S.t - e);
  if (k) setTime(k.t);
}
export function watch(l, id, up) {
  const n = defsOf(l)[id].label, b = h('button', { class: 'ib watch', title: 'Stopwatch: turn keyframing on or off', 'aria-label': `Animate ${n}`, onclick: () => toggleWatch(l, id) }, icon('watch', 13));
  const f = () => { const on = !!l.props[id].keys.length; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }; f(); up.push(f);
  return b;
}
export function keyNav(l, id, up) {
  const n = defsOf(l)[id].label;
  const a = h('button', { class: 'ib', 'aria-label': `Previous ${n} keyframe`, onclick: () => jumpKey(l, id, -1) }, icon('prev', 10));
  const k = h('button', { class: 'ib kd', title: 'Add or remove a keyframe here', 'aria-label': `Toggle ${n} keyframe`, onclick: () => toggleKey(l, id) }, h('i'));
  const b = h('button', { class: 'ib', 'aria-label': `Next ${n} keyframe`, onclick: () => jumpKey(l, id, 1) }, icon('next', 10));
  const w = h('span', { class: 'knav' }, a, k, b);
  const f = () => { const ks = l.props[id].keys; w.classList.toggle('off', !ks.length); k.classList.toggle('on', !!keyAt(l.props[id], S.t)); }; f(); up.push(f);
  return w;
}
export function valueFields(l, id, up) {
  const d = defsOf(l)[id], chg = () => emit('values');
  if (d.kind === 'color') {
    const i = h('input', { type: 'color', 'aria-label': `${l.name} ${d.label}`, oninput: () => { setVal(l, id, i.value); chg(); }, onchange: () => edited() });
    const f = () => { const v = val(l, id, S.t); if (i.value !== v) i.value = v; }; f(); up.push(f);
    return h('span', { class: 'vals' }, i);
  }
  if (d.kind === 'num') return h('span', { class: 'vals' }, numField({ get: () => val(l, id, S.t), set: (v) => { setVal(l, id, v); chg(); }, done: edited, ...d }, up));
  const link = id === 'scale' && l.ui.linkScale !== false;
  const axes = ['X', 'Y', 'Z'];
  return h('span', { class: 'vals' },
    id === 'scale' && h('button', { class: 'ib link' + (link ? ' on' : ''), title: 'Scale all axes together', 'aria-label': 'Scale all axes together', 'aria-pressed': link, onclick: () => { l.ui.linkScale = !link; edited(); } }, link ? '⚭' : '⚬'),
    axes.map((x, i) => numField({ ...d, label: `${d.label} ${x}`, get: () => val(l, id, S.t)[i], set: (v) => {
      const c = val(l, id, S.t).slice(), was = c[i];
      if (link) { if (was) for (let j = 0; j < 3; j++) c[j] = j === i ? v : (c[j] * v) / was; else c.fill(v); } else c[i] = v;
      setVal(l, id, c); chg();
    }, done: edited }, up)));
}

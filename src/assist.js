// Keyframe assistant: named easing curves and timing tools for the selected keyframes.
import { S, selected, sortKeys, snapT, frameOf, edited, lastT, clamp } from './model.js';
import { h, select, toast, drag } from './dom.js';
import { CURVES, WAYS, ease, flip, validFx } from './curves.js';

const set = { d: 'both', gaps: 'all', a: 100, frames: 3, stretch: 150 };
const NS = 'http://www.w3.org/2000/svg';
function graph(f, w = 52, H = 38) {
  const s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path'), pts = []; for (let i = 0; i <= 48; i++) pts.push(`${(4 + (i / 48) * (w - 8)).toFixed(1)} ${(H - 9 - ease(f, i / 48) * (H - 18)).toFixed(1)}`);
  s.setAttribute('viewBox', `0 0 ${w} ${H}`); s.setAttribute('width', w); s.setAttribute('height', H); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', 'M' + pts.join('L')); p.setAttribute('fill', 'none'); p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', '1.6'); s.append(p); return s;
}
// The keyframes to work on, one list per property: the selected ones, or every keyframe of the selected layers.
function lists(tl) {
  const pick = tl.picked(), src = pick.length > 1 ? pick : pick.length ? pick : tl.all().filter((x) => S.sel.includes(x.l.id) && !x.l.locked), map = new Map();
  for (const x of src) { const id = x.l.id + '/' + x.id; if (!map.has(id)) map.set(id, { l: x.l, prop: x.l.props[x.id], keys: [] }); map.get(id).keys.push(x.k); }
  return [...map.values()].map((g) => ({ ...g, keys: g.keys.sort((a, b) => a.t - b.t) }));
}
const tidy = (g) => { sortKeys(g.prop); g.prop.keys = g.prop.keys.filter((k) => g.keys.includes(k) || !g.keys.some((q) => frameOf(q.t) === frameOf(k.t))); };

export class Assistant {
  constructor(tl, button) { this.tl = tl; this.button = button; this.at = null; button.onclick = () => this.toggle(); }
  toggle() { if (this.el) { this.el.remove(); this.el = null; } else this.open(); this.button.setAttribute('aria-pressed', !!this.el); }
  // Gaps: pairs of neighbouring keyframes. With one keyframe selected, the gap after it.
  gaps() {
    const out = []; for (const g of lists(this.tl)) { const K = g.prop.keys, list = g.keys.length === 1 ? [g.keys[0]] : g.keys.slice(0, -1); for (const k of list) { const i = K.indexOf(k); if (i >= 0 && i < K.length - 1 && (g.keys.length === 1 || g.keys.includes(K[i + 1]))) out.push({ k, first: k === list[0], last: k === list[list.length - 1] }); } } return out;
  }
  apply(c) {
    const gaps = this.gaps(); if (!gaps.length) return toast('Select two or more keyframes, or a layer that has some.');
    for (const { k, first, last } of gaps) {
      const d = set.gaps === 'all' ? set.d : set.gaps === 'start' ? (first ? set.d : null) : first && last ? 'both' : first ? 'in' : last ? 'out' : null;
      if (k.e === 'hold') k.e = 'linear'; if (d && c) k.fx = validFx({ c, d, a: set.a }); else delete k.fx;
    }
    edited(); toast(c ? `${CURVES[c]} on ${gaps.length} gap${gaps.length === 1 ? '' : 's'}.` : 'Curves removed.');
  }
  shift(fn, need = 2) { const L = lists(this.tl).filter((g) => g.keys.length >= need); if (!L.length) return toast(need > 1 ? 'Select two or more keyframes of the same property.' : 'Select some keyframes first.'); fn(L); L.forEach(tidy); edited(); }
  reverse() {
    this.shift((L) => L.forEach(({ keys }) => {
      const a = keys[0].t, b = keys[keys.length - 1].t, n = keys.length - 1, fx = keys.map((k) => k.fx), swap = { easeIn: 'easeOut', easeOut: 'easeIn' };
      keys.forEach((k, i) => { k.t = snapT(a + b - k.t); k.e = swap[k.e] || k.e; const f = flip(i ? fx[i - 1] : null); if (f) k.fx = f; else if (i || fx[n] === undefined) delete k.fx; });
    }));
  }
  even() { this.shift((L) => L.forEach(({ keys }) => { const a = keys[0].t, d = (keys[keys.length - 1].t - a) / (keys.length - 1); keys.forEach((k, i) => { k.t = snapT(a + i * d); }); }), 3); }
  stretch() { this.shift((L) => { const a = Math.min(...L.map((g) => g.keys[0].t)); L.forEach(({ keys }) => keys.forEach((k) => { k.t = clamp(snapT(a + ((k.t - a) * set.stretch) / 100), 0, lastT()); })); }); }
  stagger() {
    const order = S.project.layers.filter((l) => S.sel.includes(l.id)); if (order.length < 2) return toast('Select two or more layers to stagger.');
    this.shift((L) => L.forEach(({ l, keys }) => { const d = (order.indexOf(l) * set.frames) / S.project.fps; keys.forEach((k) => { k.t = clamp(snapT(k.t + d), 0, lastT()); }); }), 1);
  }
  open() {
    const grid = h('div', { class: 'agrid' }), draw = () => grid.replaceChildren(...Object.entries(CURVES).map(([c, n]) => h('button', { title: `${n}, ${WAYS[set.gaps === 'ends' ? 'both' : set.d].toLowerCase()}`, onclick: () => this.apply(c) }, graph(validFx({ c, d: set.gaps === 'ends' ? 'both' : set.d, a: set.a })), h('span', {}, n))));
    const num = (key, min, max, unit) => { const i = h('input', { type: 'number', min, max, value: String(set[key]), 'aria-label': unit, onchange: () => { set[key] = clamp(+i.value || 0, min, max); i.value = set[key]; } }); return h('span', { class: 'anum' }, i, unit); };
    const s = h('input', { type: 'range', min: 0, max: 200, step: 5, value: String(set.a), 'aria-label': 'Strength', oninput: () => { set.a = +s.value; pc.textContent = set.a + '%'; draw(); } }), pc = h('span', { class: 'apc' }, set.a + '%'), way = select(Object.entries(WAYS), set.d, (v) => { set.d = v; draw(); }, 'Direction');
    const head = h('h3', {}, 'Keyframe assistant', h('span', { class: 'grow' }), h('button', { class: 'ib', 'aria-label': 'Close', onclick: () => this.toggle() }, '✕'));
    this.el = h('section', { class: 'assist', 'aria-label': 'Keyframe assistant' }, head,
      h('div', { class: 'arow' }, h('label', {}, 'Direction', way), h('label', {}, 'Apply to', select([['all', 'Every gap'], ['ends', 'Start and end'], ['start', 'Start only']], set.gaps, (v) => { set.gaps = v; way.disabled = v === 'ends'; draw(); }, 'Gaps')), h('label', { class: 'grow' }, 'Strength', s, pc)),
      grid, h('div', { class: 'arow' }, h('button', { onclick: () => this.apply(null) }, 'Remove curves'), h('button', { title: 'Play the move backwards', onclick: () => this.reverse() }, 'Reverse'), h('button', { title: 'Same time between all keyframes', onclick: () => this.even() }, 'Space evenly')),
      h('div', { class: 'arow' }, h('button', { title: 'Longer or shorter, from the first keyframe', onclick: () => this.stretch() }, 'Stretch to'), num('stretch', 5, 1000, '%'), h('button', { title: 'Start each selected layer a little later than the one above', onclick: () => this.stagger() }, 'Stagger layers by'), num('frames', -500, 500, 'frames')),
      h('p', { class: 'hint' }, 'Works on the selected keyframes, or on all keyframes of the selected layer. Curved paths keep their shape. Strength above 100% only changes Back and Elastic.'));
    way.disabled = set.gaps === 'ends'; draw(); document.body.append(this.el);
    const put = (x, y) => { this.at = [clamp(x, 4, innerWidth - this.el.offsetWidth - 4), clamp(y, 4, innerHeight - this.el.offsetHeight - 4)]; this.el.style.left = this.at[0] + 'px'; this.el.style.top = this.at[1] + 'px'; };
    const r = this.button.getBoundingClientRect(); put(...(this.at || [r.left, r.top - this.el.offsetHeight - 8]));
    head.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; const [x, y] = this.at; drag(e, (_, dx, dy) => put(x + dx, y + dy)); });
  }
}

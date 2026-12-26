// Shape library: search, pick, place.
import { h, dialog } from './dom.js';
import { SHAPES } from './model.js';
import { LIBRARY, GROUPS } from './library.js';

const seen = new Map();
const words = (k) => LIBRARY[k]?.words || `${SHAPES[k]} basic shape`.toLowerCase();
export function libraryDialog(stage, add) {
  const find = h('input', { class: 'txt', type: 'search', placeholder: 'Search, for example chair, car, weapon', 'aria-label': 'Search shapes', spellcheck: false }), list = h('div', { class: 'lib' }), none = h('p', { class: 'hint', hidden: true }, 'Nothing matches. Try a simpler word, or build it from boxes and cylinders.');
  const use = (k) => { d.close(); add(k); }, all = Object.entries(GROUPS).map(([g, name]) => {
    const kinds = Object.keys(SHAPES).filter((k) => (LIBRARY[k]?.group || 'basic') === g), tiles = kinds.map((k) => {
      if (!seen.has(k)) seen.set(k, stage.thumb(k, 132, 96)); const s = LIBRARY[k]?.size;
      return { k, el: h('button', { class: 'tile', title: s ? `${s[0]} × ${s[1]} × ${s[2]} m` : 'Any size', onclick: () => use(k) }, h('img', { src: seen.get(k), alt: '', width: 132, height: 96 }), h('span', {}, SHAPES[k])) };
    });
    return { tiles, el: h('section', {}, h('h3', {}, name), h('div', { class: 'tiles' }, tiles.map((t) => t.el))) };
  });
  list.append(...all.map((s) => s.el)); const hits = () => all.flatMap((s) => s.tiles).filter((t) => !t.el.hidden);
  find.oninput = () => { const q = find.value.toLowerCase().split(/\s+/).filter(Boolean); for (const s of all) { for (const t of s.tiles) t.el.hidden = !q.every((w) => words(t.k).includes(w)); s.el.hidden = s.tiles.every((t) => t.el.hidden); } none.hidden = !!hits().length; };
  find.onkeydown = (e) => { if (e.key === 'Enter' && hits().length) use(hits()[0].k); };
  const d = dialog('Shape library', [find, none, list, h('p', { class: 'hint' }, 'Objects come in at real size and face the camera. Change their size, color and label like any other layer.')], [h('button', { onclick: () => d.close() }, 'Close')]); d.classList.add('wide'); find.focus();
}

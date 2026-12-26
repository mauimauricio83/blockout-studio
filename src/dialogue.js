// Dialogue: who says what, when. Lines go into the prompt; the blockout itself has no sound.
import { S, uid, snapT, clamp, sayTime, lineIssue, outTime, sceneTime, edited, emit, setTime } from './model.js';
import { h, dialog, select } from './dom.js';

const OTHER = 'Voice-over';
export function lineDialog(line) {
  emit('stop'); const p = S.project, people = p.layers.filter((l) => l.type === 'person').map((l) => l.name), names = [...new Set([...people, ...(line?.who ? [line.who] : []), OTHER])];
  const x = line ? { ...line } : { id: uid(), who: S.project.layers.find((l) => l.type === 'person' && S.sel.includes(l.id))?.name || people[0] || OTHER, text: '', how: '', t: S.t, out: null };
  const f = (l, c) => h('label', { class: 'f' }, h('span', {}, l), c), num = (v) => h('input', { type: 'number', min: 0, step: 'any', value: String(+v.toFixed(2)) });
  const text = h('textarea', { 'aria-label': 'Line', class: 'line', placeholder: 'What they say' }); text.value = x.text; const how = h('input', { class: 'txt', value: x.how, placeholder: 'Optional, for example: whispering, or firm and declarative', 'aria-label': 'Delivery' }), start = num(x.t), len = num(line ? x.out - x.t : 1), note = h('p', { class: 'hint' }), warn = h('p', { class: 'warnbox' }); let own = !!line;
  const read = () => { const t = clamp(snapT(+start.value || 0), 0, Math.max(0, p.duration - 1 / p.fps)); return { ...x, text: text.value.trim(), how: how.value.trim(), t, out: Math.min(p.duration, t + Math.max(1 / p.fps, +len.value || 0)) }; };
  const show = () => { const need = sayTime(text.value); if (!own && need) { const t = +start.value || 0; len.value = +(sceneTime(p, outTime(p, t) + need) - t).toFixed(2); } note.textContent = need ? `Takes about ${need.toFixed(1)} s to say at a normal pace.` : 'The length is worked out from the words.'; warn.textContent = need ? lineIssue(p, read()) : ''; ok.disabled = !need; };
  const ok = h('button', { class: 'pri', onclick: () => { const v = read(); d.close(); p.lines = [...p.lines.filter((y) => y.id !== v.id), v].sort((a, b) => a.t - b.t); edited(); } }, line ? 'Save' : 'Add line');
  const d = dialog(line ? 'Edit line' : 'Add line', h('div', { class: 'form' }, f('Who', select(names.map((k) => [k, k]), x.who, (v) => { x.who = v; }, 'Who speaks')), text, f('Delivery', how), f('Starts at (s)', start), f('Length (s)', len), h('div', {}, h('button', { onclick: () => { own = false; show(); } }, 'Fit length to the words')), note, warn),
    [line && h('button', { onclick: () => { d.close(); p.lines = p.lines.filter((y) => y.id !== line.id); edited(); } }, 'Delete'), h('span', { class: 'grow' }), h('button', { onclick: () => d.close() }, 'Cancel'), ok]);
  text.oninput = how.oninput = start.oninput = show; len.oninput = () => { own = true; show(); }; show(); text.focus();
}
export const lineIssues = (p) => p.lines.map((x) => [x, lineIssue(p, x)]).filter(([, m]) => m);
export const jumpToLine = (x) => { emit('stop'); setTime(x.t); };

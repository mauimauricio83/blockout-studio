// Small DOM helpers and the scrubbable number field.
export const MAC = /mac/i.test(navigator.platform);
export const kb = (s) => (MAC ? s.replace(/Ctrl\+Shift\+/g, '⇧⌘').replace(/Ctrl\+(?=[A-Z]\b|Tab)/g, '⌘').replace(/Alt\+(?=[[\]])/g, '⌥').replace(/\bCtrl\b/g, 'Cmd').replace(/\bAlt\b/g, 'Option') : s); // shortcuts as this computer writes them
export function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || (v === false && !k.startsWith('aria-'))) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k in e && k !== 'list' && typeof v !== 'string') e[k] = v;
    else e.setAttribute(k, v === true && !k.startsWith('aria-') ? '' : v);
  }
  e.append(...kids.flat(Infinity).filter((x) => x != null && x !== false));
  return e;
}
const PATHS = {
  play: 'M4 2.5v11l9.5-5.5z', pause: 'M4 3h3v10H4zM9 3h3v10H9z', first: 'M3 3h2v10H3zM13 3v10L6 8z', last: 'M11 3h2v10h-2zM3 3v10l7-5z',
  prev: 'M10.5 3v10L4 8z', next: 'M5.5 3v10L12 8z', loop: 'M4 5h6V3l3.5 3L10 9V7H5v3H3V6a1 1 0 0 1 1-1zM12 11H6v2l-3.5-3L6 7v2h5V6h2v4a1 1 0 0 1-1 1z',
  eye: 'M8 3.5C4.5 3.5 2 6.3 1.2 8 2 9.7 4.5 12.5 8 12.500S14 9.7 14.8 8C14 6.3 11.5 3.5 8 3.500zm0 7.200A2.7 2.7 0 1 1 8 5.300a2.7 2.7 0 0 1 0 5.400z',
  lock: 'M5 7V5.500a3 3 0 0 1 6 0V7h1v6.500H4V7zm1.5 0h3V5.500a1.5 1.5 0 0 0-3 0z',
  watch: 'M6.5 1h3v1.500h-1v1.050a5 5 0 1 1-1 0V2.500h-1zM8 5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zm-.5 1h1v3h-1z',
  twirl: 'M5 3l6 5-6 5z', cursor: 'M4 1.500l8.5 7.7-4 .4 2.3 4.3-1.9 1-2.2-4.400L4 13z',
  camera: 'M1.5 4.500h8.500v2.300l4-2.300v7l-4-2.300v2.300H1.500z', undo: 'M6 3v2.500h3.500a4 4 0 0 1 0 8H5V12h4.500a2.5 2.5 0 0 0 0-5H6v2.500L2 6.200z', redo: 'M10 3v2.500H6.500a4 4 0 0 0 0 8H11V12H6.500a2.5 2.5 0 0 1 0-5H10v2.500l4-3.300z',
  still: 'M5.5 3.5 6.5 2h3l1 1.500H14v9.500H2V3.500zM8 5.500a2.7 2.7 0 1 0 0 5.4 2.7 2.7 0 0 0 0-5.400z', guides: 'M2 3h12v10H2zm1 1v2.300h2.700V4zm3.7 0v2.300h2.600V4zm3.6 0v2.300H13V4zM3 7.300v1.900h2.700V7.300zm3.7 0v1.900h2.600V7.300zm3.6 0v1.900H13V7.300zM3 10.200V12h2.700v-1.800zm3.7 0V12h2.600v-1.800zm3.6 0V12H13v-1.800z',
  frame: 'M2 2h4v1.500H3.500V6H2zm8 0h4v4h-1.500V3.500H10zM2 10h1.500v2.500H6V14H2zm10.5 0H14v4h-4v-1.500h2.500zM6 6h4v4H6z',
};
export function icon(name, size = 14) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 16 16'); s.setAttribute('width', size); s.setAttribute('height', size); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', PATHS[name]); p.setAttribute('fill', 'currentColor'); p.setAttribute('fill-rule', 'evenodd');
  s.append(p); return s;
}
export function drag(e, move, end) {
  e.preventDefault(); const f = document.activeElement; if (f && !f.contains(e.target) && /^(INPUT|TEXTAREA|SELECT)$/.test(f.tagName)) f.blur(); // or the shortcuts would still go to that field
  const x0 = e.clientX, y0 = e.clientY; let moved = false;
  const mv = (ev) => { if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 3) return; moved = true; move?.(ev, ev.clientX - x0, ev.clientY - y0); };
  const up = (ev) => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); end?.(ev, moved); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
}
export const fmt = (v, dec) => { const s = (+v).toFixed(dec); return +s === 0 ? (0).toFixed(dec) : s; };

// Drag to scrub, click to type. Shift = 10x, Ctrl = 0.1x.
// many: [{ get, set }], one for each layer edited together. Dragging keeps their differences, typing gives them all the same value.
export function numField({ many, get = many[0].get, set = (v) => many.forEach((m) => m.set(v)), done, step = 1, dec = 0, min = -Infinity, max = Infinity, unit = '', label = '' }, updaters) {
  const cl = (v) => Math.min(max, Math.max(min, v));
  const e = h('span', { class: 'num', tabindex: 0, role: 'spinbutton', 'aria-label': label, title: label });
  const units = (s) => s + (unit === '°' || unit === '%' ? unit : unit ? ' ' + unit : ''), mixed = () => many?.length > 1 && many.some((m) => fmt(m.get(), dec) !== fmt(get(), dec)); let from = null;
  const show = () => { if (e.firstElementChild) return; const v = get(), mix = mixed(); e.textContent = !mix ? units(fmt(v, dec)) : from ? units((v < from[0] ? '' : '+') + fmt(v - from[0], dec)) : 'Mixed'; e.classList.toggle('mix', mix); if (mix) e.removeAttribute('aria-valuenow'); else e.setAttribute('aria-valuenow', fmt(v, dec)); };
  const shift = (d) => many.forEach((m, i) => m.set(cl(from[i] + d)));
  const edit = () => {
    if (e.firstElementChild) return;
    const i = h('input', { class: 'numedit', 'aria-label': label }); i.value = mixed() ? '' : fmt(get(), dec); i.placeholder = mixed() ? 'All' : '';
    e.replaceChildren(i); i.focus(); i.select();
    let over = false;
    const finish = (ok) => {
      if (over) return; over = true;
      const v = parseFloat(i.value.replace(',', '.')); e.replaceChildren();
      if (ok && Number.isFinite(v) && (mixed() || fmt(v, dec) !== fmt(get(), dec))) { set(cl(v)); show(); done?.(); } else show();
    };
    i.addEventListener('blur', () => finish(true));
    i.addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') { finish(true); if (e.isConnected) e.focus(); } if (ev.key === 'Escape') finish(false); });
  };
  e.addEventListener('pointerdown', (ev) => {
    if (e.firstElementChild || ev.button) return;
    ev.stopPropagation(); e.focus();
    const v0 = get(); document.body.classList.add('scrubbing');
    let last = ev.clientX, acc = v0, sum = 0; const group = many?.length > 1; if (group) from = many.map((m) => m.get());
    drag(ev, (m) => { const k = m.shiftKey ? 10 : m.ctrlKey || m.metaKey ? 0.1 : 1; const d = (m.clientX - last) * step * k; last = m.clientX; if (group) shift(sum += d); else set(acc = cl(acc + d)); show(); },
      (_, moved) => { document.body.classList.remove('scrubbing'); from = null; show(); if (moved) done?.(); else edit(); });
  });
  e.addEventListener('keydown', (ev) => {
    if (ev.target !== e) return;
    if (ev.key === 'Enter') { ev.preventDefault(); ev.stopPropagation(); edit(); }
    const s = ev.key === 'ArrowUp' ? 1 : ev.key === 'ArrowDown' ? -1 : 0;
    if (s) { ev.preventDefault(); ev.stopPropagation(); const d = s * step * (ev.shiftKey ? 20 : 2); if (many?.length > 1) { from = many.map((m) => m.get()); shift(d); from = null; } else set(cl(get() + d)); show(); done?.(); }
  });
  show(); updaters?.push(show);
  return e;
}
export function select(options, value, onchange, label) {
  const s = h('select', { 'aria-label': label, onchange: () => onchange(s.value) }, options.map(([v, t]) => { const o = h('option', { value: v }); o.textContent = t; return o; }));
  s.value = value; return s;
}
export function check(label, value, onchange) {
  const i = h('input', { type: 'checkbox', onchange: () => onchange(i.checked) }); i.checked = !!value;
  return h('label', { class: 'check' }, i, h('span', {}, label));
}
export function menu(x, y, items) {
  document.querySelector('.menu')?.remove();
  const m = h('div', { class: 'menu', role: 'menu' }, items.map((it) => it === '-' ? h('hr') : h('button', { role: 'menuitem', disabled: !!it.disabled, onclick: () => { close(); it.run(); } }, h('span', {}, it.label), it.key && h('kbd', {}, kb(it.key)))));
  const close = () => { m.remove(); removeEventListener('pointerdown', away, true); removeEventListener('keydown', esc, true); };
  const away = (e) => { if (!m.contains(e.target)) close(); };
  const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  document.body.append(m);
  m.style.left = Math.min(x, innerWidth - m.offsetWidth - 6) + 'px'; m.style.top = Math.max(4, Math.min(y, innerHeight - m.offsetHeight - 6)) + 'px';
  addEventListener('pointerdown', away, true); addEventListener('keydown', esc, true);
  m.querySelector('button:not(:disabled)')?.focus();
}
export function dialog(title, body, buttons) {
  const d = h('dialog', { 'aria-label': title }, h('h2', {}, title), h('div', { class: 'dbody' }, body), h('div', { class: 'dfoot' }, buttons));
  d.addEventListener('close', () => d.remove()); d.addEventListener('keydown', (e) => e.stopPropagation());
  document.body.append(d); d.showModal(); return d;
}
export function toast(msg, bad) {
  document.querySelector('.toast')?.remove();
  const t = h('div', { class: 'toast' + (bad ? ' bad' : ''), role: 'status' }, msg); document.body.append(t);
  setTimeout(() => t.remove(), bad ? 7000 : 3500);
}
// Always ask where to save. Resolves to a target, or null if the user cancels. Call it straight from a click or key press.
const KINDS = { mp4: ['MP4 video', 'video/mp4', '.mp4'], png: ['PNG image', 'image/png', '.png'], json: ['Blockout project', 'application/json', '.json'], txt: ['Text', 'text/plain', '.txt'], wav: ['WAV sound', 'audio/wav', '.wav'], zip: ['Blockout project with its files', 'application/zip', '.zip'] };
export const pickFiles = (accept, multiple = false) => new Promise((ok) => { const i = h('input', { type: 'file', accept, multiple }); i.onchange = () => ok([...i.files]); i.oncancel = () => ok([]); i.click(); });
export async function askSave(name, kind) {
  if (!window.showSaveFilePicker) return { name, write: async (b) => download(b, name), discard: async () => {} }; // browsers without a save dialog
  const [description, mime, ext] = KINDS[kind] || [];
  try {
    const handle = await showSaveFilePicker({ id: 'blockout-' + kind, suggestedName: name, ...(mime && { types: [{ description, accept: { [mime]: [ext] } }] }) });
    return {
      name: handle.name, handle,
      write: async (b) => { const w = await handle.createWritable(); await w.write(b); await w.close(); },
      discard: async (partial) => { try { if (partial || !(await handle.getFile()).size) await handle.remove(); } catch { /* nothing to tidy */ } }, // the dialog leaves an empty file behind
    };
  } catch (e) { if (e.name === 'AbortError') return null; throw e; }
}
// Ask for one folder, for exports that make several files. Existing files are never overwritten.
export async function askFolder() {
  if (!window.showDirectoryPicker) return { name: 'your downloads', async sub() { return this; }, file: async (name) => ({ name, write: async (b) => download(b, name), discard: async () => {} }) };
  let dir; try { dir = await showDirectoryPicker({ id: 'blockout-folder', mode: 'readwrite' }); } catch (e) { if (e.name === 'AbortError') return null; throw e; }
  return folder(dir);
}
function folder(dir) {
  return {
    name: dir.name,
    sub: async (want) => { let name = want; for (let i = 2; ; i++) { try { await dir.getDirectoryHandle(name); } catch (e) { if (e.name === 'NotFoundError') break; if (e.name !== 'TypeMismatchError') throw e; } name = `${want} (${i})`; } return folder(await dir.getDirectoryHandle(name, { create: true })); }, // a new folder inside this one
    file: async (want) => {
      const dot = want.lastIndexOf('.'), a = want.slice(0, dot), z = want.slice(dot); let name = want;
      for (let i = 2; ; i++) { try { await dir.getFileHandle(name); name = `${a} (${i})${z}`; } catch (e) { if (e.name === 'NotFoundError') break; if (e.name !== 'TypeMismatchError') throw e; name = `${a} (${i})${z}`; } }
      const handle = await dir.getFileHandle(name, { create: true });
      return { name, handle, write: async (b) => { const w = await handle.createWritable(); await w.write(b); await w.close(); }, discard: async () => { try { await dir.removeEntry(name); } catch { /* already gone */ } } };
    },
  };
}
function download(blob, name) {
  const u = URL.createObjectURL(blob), a = h('a', { href: u, download: name }); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 60000);
}
export const safeName = (s) => (s.replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim() || 'blockout').slice(0, 80);

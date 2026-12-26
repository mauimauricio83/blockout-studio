// The project bin: every clip, take, picture, sound and 3D model the project uses or keeps at hand, and the ways to put them to use.
import { S, addToBin, binOf, usedBy, stretches, stretchAt, sameSpot, spanOf, uid, edited, emit, clamp } from './model.js';
import { h, menu, dialog, toast, askSave, pickFiles } from './dom.js';
import { putAsset, getAsset } from './assets.js';

const EXT = { video: /\.(mp4|mov|webm|mkv|m4v)$/i, image: /\.(png|jpe?g|webp|gif|avif|bmp)$/i, audio: /\.(wav|mp3|m4a|aac|ogg|oga|flac|opus)$/i, model: /\.glb$/i };
export const ACCEPT = { video: 'video/*,.mp4,.mov,.webm,.mkv,.m4v', image: 'image/*,.png,.jpg,.jpeg,.webp', audio: 'audio/*,.wav,.mp3,.m4a,.aac,.ogg,.flac,.opus', any: 'video/*,image/*,audio/*,.mkv,.glb' };
export const kindOf = (f) => Object.keys(EXT).find((k) => EXT[k].test(f.name)) || ['video', 'image', 'audio'].find((k) => f.type.startsWith(k + '/')) || null;
export const isMissing = (id) => gone.has(id); const gone = new Set();

// Length and size of a file. Also tells sound apart from video, whatever the file is called.
export async function probe(blob, kind) {
  const url = URL.createObjectURL(blob); try {
    if (kind === 'image') { const i = new Image(); i.src = url; try { await i.decode(); } catch { throw new Error('This picture cannot be read. Use a PNG or JPEG file.'); } return { kind, w: i.naturalWidth, h: i.naturalHeight, dur: 0 }; }
    const v = document.createElement('video'); v.preload = 'metadata'; v.muted = true; v.src = url; await new Promise((ok, no) => { v.onloadedmetadata = ok; v.onerror = () => no(new Error(kind === 'audio' ? 'This sound cannot be read. Use a WAV, MP3 or M4A file.' : 'This clip cannot be played here. Convert it to an H.264 MP4 and try again.')); });
    if (!Number.isFinite(v.duration)) { v.currentTime = 1e7; await new Promise((r) => { v.ondurationchange = r; setTimeout(r, 3000); }); } if (!(v.duration > 0) || !Number.isFinite(v.duration)) throw new Error('The length of this file could not be read. Convert it to an H.264 MP4 or a WAV file and try again.');
    return { kind: v.videoWidth ? 'video' : 'audio', w: v.videoWidth, h: v.videoHeight, dur: v.duration };
  } finally { URL.revokeObjectURL(url); }
}
// Reads files and puts them in the bin. Does not record an undo step by itself: the caller does, together with what it does with them.
export async function importFiles(files, more = {}) {
  const home = S.slot, made = [], bad = []; let model = null;
  for (const f of files) {
    const kind = kindOf(f); if (!kind) { bad.push(`${f.name}: this kind of file is not supported.`); continue; }
    try {
      let d; if (kind === 'model') { const m = await import('./models3d.js'); model = await m.parseModel(f); d = { kind, dur: 0, w: 0, h: 0 }; } else d = await probe(f, kind);
      const asset = await putAsset(f, f.name, d.kind); if (model) { (await import('./models3d.js')).keepModel(asset, model); model = null; } if (S.slot !== home) emit('gotab', home); if (S.slot !== home) return made; made.push(addToBin({ asset, name: f.name, ...d, ...more }));
    } catch (e) { bad.push(`${f.name}: ${e.message}`); }
  }
  if (bad.length) toast(bad.join(' '), true); return made;
}
// Connects a file that is no longer on this computer. Everything that used it works again.
export async function relink(item, file) {
  const d = item.kind === 'model' ? { kind: 'model' } : await probe(file, item.kind); if (d.kind !== item.kind) throw new Error(`${file.name} is not the same kind of file as ${item.name}.`);
  await putAsset(file, file.name, item.kind, item.asset); gone.delete(item.asset); if (item.kind === 'model') (await import('./models3d.js')).forgetModel(item.asset); emit('relinked', item.asset); edited();
  toast(item.dur && Math.abs(d.dur - item.dur) > 0.1 ? `${item.name} is back, but this file is ${d.dur.toFixed(1)} s long and the old one was ${item.dur.toFixed(1)} s. Check its timing.` : `${item.name} is back.`);
}
export async function findFile(item) { const [f] = await pickFiles(ACCEPT[item.kind] || '.glb'); if (f) try { await relink(item, f); } catch (e) { toast(e.message, true); } }

// ---- pictures for the list ----
const thumbs = new Map();
export function thumb(asset, kind) { if (!thumbs.has(asset)) thumbs.set(asset, make(asset, kind).catch(() => null).then((x) => { if (!x) thumbs.delete(asset); return x; })); return thumbs.get(asset); }
async function make(asset, kind) {
  const a = await getAsset(asset); if (!a) { gone.add(asset); return null; } gone.delete(asset); if (kind !== 'video' && kind !== 'image') return null; const url = URL.createObjectURL(a.blob), c = document.createElement('canvas'); c.width = 128; c.height = 72;
  try {
    let e; if (kind === 'image') { e = new Image(); e.src = url; await e.decode(); } else { e = document.createElement('video'); e.muted = true; e.preload = 'auto'; e.src = url; await new Promise((ok, no) => { e.onloadeddata = ok; e.onerror = no; }); await new Promise((ok) => { e.onseeked = ok; setTimeout(ok, 2000); e.currentTime = Math.min(e.duration * 0.25, 2); }); }
    const w = e.naturalWidth || e.videoWidth, H = e.naturalHeight || e.videoHeight, k = Math.min(128 / w, 72 / H), g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 128, 72); g.drawImage(e, (128 - w * k) / 2, (72 - H * k) / 2, w * k, H * k); return c.toDataURL('image/jpeg', 0.8);
  } finally { URL.revokeObjectURL(url); }
}

// ---- putting files to use ----
const here = (s) => ({ shot: S.project.shots[S.project.cur].id, cam: s?.cam?.id || null, k: s?.k || 0 });
// The reference clip of the shot. The one it replaces keeps its timing for when it is chosen again.
export function useAsClip(item) {
  const p = S.project, old = p.ref; if (old?.asset === item.asset) return old; const back = p.refs.find((r) => r.asset === item.asset), alike = old && Math.abs(old.dur - item.dur) < 0.15;
  p.refs = [...(old ? [old] : []), ...p.refs.filter((r) => r.asset !== item.asset && r.asset !== old?.asset)].slice(0, 60);
  p.ref = back || { asset: item.asset, name: item.name, dur: item.dur, in: old?.in ?? 0, out: null, trim: alike ? old.trim : 0, speed: alike ? old.speed : 1, loop: false, sound: old?.sound ?? true, overlay: old?.overlay ?? false, opacity: old?.opacity ?? 50 };
  return p.ref;
}
// A finished render on one cut, or on the whole shot when s is null. skip: seconds to leave out at the start; by default the head that this cut was exported with.
export function placeTake(item, s, { skip, overlay } = {}) {
  const p = S.project, was = p.takes.find((x) => sameSpot(x, s)), hd = p.heads.find((x) => sameSpot(x, s)), auto = hd && Math.abs(hd.len - item.dur) < 0.35 ? hd.head : was && Math.abs(was.dur - item.dur) < 0.15 ? was.trim : 0;
  item.use = 'take'; item.from = here(s); const x = { id: was?.id || uid(), asset: item.asset, name: item.name, dur: item.dur, cam: s?.cam?.id || null, k: s?.k || 0, trim: clamp(skip ?? auto, 0, item.dur * 0.99), speed: was?.speed ?? 1, sound: was?.sound ?? true, overlay: overlay ?? was?.overlay ?? true, opacity: was?.opacity ?? 60 };
  p.takes = [...p.takes.filter((y) => !sameSpot(y, s)), x]; return x;
}
// slot: 'start' or 'end' of a cut, or 'at' a time.
export function pinFrame(item, slot, s, t = S.t) {
  const p = S.project; item.use = 'frame'; item.from = here(s); const at = slot === 'at', was = p.frames.find((x) => (at ? x.slot === 'at' && Math.abs(x.t - t) < 0.5 / p.fps : x.slot === slot && sameSpot(x, s)));
  const x = { id: was?.id || uid(), asset: item.asset, name: item.name, slot, t: at ? t : 0, cam: at ? null : s.cam.id, k: at ? 0 : s.k, overlay: was?.overlay ?? true, opacity: was?.opacity ?? 50 }; p.frames = [...p.frames.filter((y) => y !== was), x]; return x;
}
// All takes ever placed on this cut, oldest first.
export function versions(s) { const h0 = here(s); return S.project.bin.filter((x) => x.kind === 'video' && x.use === 'take' && x.from && x.from.shot === h0.shot && (x.from.cam || null) === h0.cam && x.from.k === h0.k); }
export const spotName = (x) => { const s = x.cam && spanOf(S.project, x); return !x.cam ? 'the whole shot' : s ? `cut ${s.n}` : 'a removed camera'; };

export function purge(item) { // out of the bin and out of every shot
  const p = S.project, a = item.asset, no = (x) => x.asset !== a; for (const d of [p, ...p.shots.map((x) => x.data).filter(Boolean)]) { if (d.ref?.asset === a) d.ref = null; d.refs = d.refs.filter(no); d.takes = d.takes.filter(no); d.frames = d.frames.filter(no); for (const t of d.audio) t.clips = t.clips.filter(no); d.layers = d.layers.filter((l) => !(l.type === 'model' && l.opts.asset === a)); }
  p.bin = p.bin.filter((x) => x !== item); S.sel = S.sel.filter((id) => p.layers.some((l) => l.id === id)); edited();
}
export const places = (item) => { const p = S.project; return [p, ...p.shots.map((x) => x.data).filter(Boolean)].filter((d) => usedBy({ ...d, refs: [] }).some((u) => u.asset === item.asset)).length; };

// ---- the panel ----
const NAMES = { video: 'Clip', image: 'Picture', audio: 'Sound', model: '3D model' };
export class Bin {
  constructor(host, io) { this.host = host; this.io = io; this.show = 'all'; this.sel = null; this.list = h('div', { class: 'blist' }); this.bar = h('div', { class: 'bbar' }); host.append(this.bar, this.list); }
  build() {
    if (!this.host.clientHeight && this.done) { this.stale = true; return; } this.stale = false; this.done = true; const p = S.project, all = p.bin, n = (k) => all.filter((x) => this.fits(x, k)).length;
    this.bar.replaceChildren(h('button', { class: 'pri', onclick: async () => { const f = await pickFiles(ACCEPT.any, true); if (f.length) this.io.add(f); } }, 'Import…'), h('span', { class: 'chips' }, [['all', 'All'], ['take', 'Takes'], ['video', 'Clips'], ['image', 'Pictures'], ['audio', 'Sounds'], ['model', 'Models']].filter(([k]) => k === 'all' || k === this.show || n(k)).map(([k, t]) => h('button', { 'aria-pressed': this.show === k, onclick: () => { this.show = k; this.build(); } }, `${t} ${n(k)}`))));
    const rows = all.filter((x) => this.fits(x, this.show)).reverse(); this.list.replaceChildren(...rows.map((x) => this.row(x)), rows.length ? '' : h('div', { class: 'empty' }, all.length ? 'Nothing of this kind yet.' : 'Reference clips, finished takes, start and end frames, sounds and 3D models of this project are kept here. Import files, or drop them on the window.'));
  }
  fits(x, k) { return k === 'all' || (k === 'take' ? x.use === 'take' : k === 'video' ? x.kind === 'video' && x.use !== 'take' : x.kind === k); }
  row(x) {
    const used = places(x), pic = h('i', { class: 'bpic b-' + x.kind }, x.kind === 'audio' ? '♪' : x.kind === 'model' ? '▣' : ''), said = [x.use === 'take' ? 'Take' : x.use === 'frame' ? 'Frame' : x.use === 'recording' ? 'Recording' : NAMES[x.kind], x.dur ? `${x.dur.toFixed(1)} s` : '', x.w ? `${x.w}×${x.h}` : ''].filter(Boolean).join(', '), v = x.use === 'take' && x.from?.shot === S.project.shots[S.project.cur].id ? this.version(x) : '';
    const el = h('div', { class: 'bitem' + (this.sel === x.id ? ' sel' : ''), tabindex: 0, role: 'button', draggable: true, title: x.note || x.name, 'data-id': x.id, onclick: () => { this.sel = x.id; this.list.querySelectorAll('.sel').forEach((e) => e.classList.remove('sel')); el.classList.add('sel'); }, ondblclick: () => this.io.use(x), onkeydown: (e) => { if (e.key === 'Enter') this.io.use(x); if (e.key === 'Delete') { e.stopPropagation(); this.remove(x); } }, oncontextmenu: (e) => { e.preventDefault(); this.menu(e.clientX, e.clientY, x); }, ondragstart: (e) => { e.dataTransfer.setData('text/x-blockout-bin', x.id); e.dataTransfer.effectAllowed = 'copy'; } },
      pic, h('span', { class: 'btxt' }, h('b', {}, x.name), h('small', {}, [said, v].filter(Boolean).join('. ')), x.note && h('small', {}, x.note)), used ? h('i', { class: 'dot', title: used > 1 ? `Used in ${used} shots` : 'Used in this project' }) : '', h('button', { class: 'ib', 'aria-label': `Actions for ${x.name}`, title: 'Actions', onclick: (e) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); this.menu(r.left, r.bottom, x); } }, '⋯'));
    thumb(x.asset, x.kind).then((u) => { if (u) pic.style.backgroundImage = `url(${u})`; else if (gone.has(x.asset)) { el.classList.add('gone'); el.querySelector('small').textContent = 'Not on this computer. Choose Find file in its menu.'; } }); return el;
  }
  version(x) { const s = x.from.cam ? { cam: x.from.cam, k: x.from.k } : null, all = S.project.bin.filter((y) => y.use === 'take' && y.from && y.from.shot === x.from.shot && y.from.cam === x.from.cam && y.from.k === x.from.k); return `Version ${all.indexOf(x) + 1} for ${spotName(s || {})}`; }
  menu(X, Y, x) {
    const p = S.project, s = stretchAt(p, S.t), many = stretches(p).length > 1, on = s ? `cut ${s.n}` : 'this cut', io = this.io;
    const uses = { video: [{ label: many ? `Place as take on ${on}` : 'Place as take on this shot', disabled: many && !s, run: () => io.take(x, many ? s : null) }, many && { label: 'Place as take on the whole shot', run: () => io.take(x, null) }, { label: 'Use as reference clip', run: () => io.clip(x) }, { label: 'Use its sound', run: () => io.sound(x) }, { label: 'Compare with the blockout…', run: () => io.compare(x) }], image: [{ label: `Start frame of ${on}`, disabled: !s, run: () => io.frame(x, 'start', s) }, { label: `End frame of ${on}`, disabled: !s, run: () => io.frame(x, 'end', s) }, { label: 'Pin at the playhead', run: () => io.frame(x, 'at', null) }], audio: [{ label: 'Add to the sound at the playhead', run: () => io.sound(x) }], model: [{ label: 'Add to the scene', run: () => io.model(x) }] }[x.kind].filter(Boolean);
    menu(X, Y, [...uses, '-', { label: 'Rename or add a note…', run: () => this.rename(x) }, { label: 'Save a copy…', disabled: gone.has(x.asset), run: () => this.copy(x) }, { label: 'Find file…', disabled: !gone.has(x.asset), run: () => findFile(x) }, '-', { label: 'Remove from the project', run: () => this.remove(x) }]);
  }
  rename(x) {
    const a = h('input', { class: 'txt', value: x.name, 'aria-label': 'Name' }), b = h('input', { class: 'txt', value: x.note, 'aria-label': 'Note' }), go = () => { x.name = a.value.trim() || x.name; x.note = b.value.trim(); d.close(); edited(); };
    const d = dialog('Rename', h('div', { class: 'form' }, h('label', { class: 'f' }, h('span', {}, 'Name'), a), h('label', { class: 'f' }, h('span', {}, 'Note'), b)), [h('button', { onclick: () => d.close() }, 'Cancel'), h('button', { class: 'pri', onclick: go }, 'Apply')]); d.onkeydown = (e) => { if (e.key === 'Enter') go(); }; a.select();
  }
  async copy(x) { try { const a = getAsset(x.asset), to = await askSave(x.name, 'any'); if (!to) return; const r = await a; await to.write(r.blob); toast(`Saved ${to.name}.`); } catch (e) { toast('Could not save. ' + e.message, true); } }
  remove(x) {
    const n = places(x); if (!n) return purge(x); const d = dialog('Remove from the project', h('p', {}, `${x.name} is used in ${n === 1 ? 'a shot' : `${n} shots`}. Removing it takes it out there too. The original file on your computer is not touched.`), [h('button', { onclick: () => d.close() }, 'Cancel'), h('button', { class: 'pri', onclick: () => { d.close(); purge(x); } }, 'Remove')]);
  }
}
export { binOf };

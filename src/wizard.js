// New project, step by step: from scratch or from a clip, how the clip is read, then the frame, the length and the sound.
import { S, FRAMES, TARGETS, emptyProject, fitTarget, addShot, edited, emit, openShot } from './model.js';
import { h, select, check, dialog, toast, pickFiles, safeName } from './dom.js';
import { importFiles, useAsClip, probe, kindOf, ACCEPT } from './bin.js';
import { clipCuts, cutTimes, intoCameras, intoShots, share } from './parts.js';
import { buffer } from './sound.js';
import { settings, saveSettings } from './settings.js';

const KEEP = 'clip', last = { cuts: 'one', make: 'cams', read: 'all' };
// io: open(project) puts it in a tab, blank() -> a new project from the settings, desk, capture(what), length(seconds)
export function projectWizard(io) {
  const base = io.blank(), w = { from: null, files: [], ...last, name: '', target: base.target, size: `${base.width}x${base.height}`, fps: base.fps, length: base.duration, sound: 'none', guide: true, song: null }; let step = 0;
  const body = h('div', { class: 'wiz' }), foot = h('div', { class: 'wfoot' }), d = dialog('New project', body, foot); const f = (l, c, more) => [h('label', { class: 'f' }, h('span', {}, l), c), more && h('p', { class: 'hint fh' }, more)];
  const steps = () => (w.from === 'clip' ? ['Start', 'Clip', 'Project'] : ['Start', 'Project']), clip = () => w.from === 'clip', near = () => { const c = w.files[0]; if (!c) return FRAMES[2]; return [...FRAMES].sort((a, b) => Math.abs(Math.log((a[1] / a[2]) / (c.w / c.h))) - Math.abs(Math.log((b[1] / b[2]) / (c.w / c.h))))[0]; };
  const cards = (list, on, go, label) => h('div', { class: 'cards', role: 'group', 'aria-label': label }, list.map(([k, t, s]) => h('button', { class: 'card', 'aria-pressed': on === k, onclick: () => go(k) }, h('b', {}, t), h('small', {}, s))));
  const take = async (files) => { const vids = files.filter((x) => kindOf(x) === 'video'), out = []; for (const x of vids) try { const q = await probe(x, 'video'); if (q.kind !== 'video') throw new Error('This file has sound but no video.'); out.push({ file: x, ...q }); } catch (e) { toast(`${x.name}: ${e.message}`, true); } if (!d.isConnected || !out.length) return; w.files = out; w.size = KEEP; if (!w.named) w.name = out[0].file.name.replace(/\.[^.]+$/, '').slice(0, 60); w.sound = 'clip'; draw(); };
  const draw = () => {
    const all = steps(), name = all[step], next = step < all.length - 1; foot.replaceChildren(h('button', { onclick: () => d.close() }, 'Cancel'), step ? h('button', { onclick: () => { step--; draw(); } }, 'Back') : '', h('button', { class: 'pri', disabled: (!w.from) || (name === 'Clip' && !w.files.length), onclick: () => { if (next) { step++; draw(); } else make(); } }, next ? 'Next' : 'Create'));
    const head = h('ol', { class: 'wsteps' }, all.map((s, i) => h('li', { 'aria-current': i === step ? 'step' : null }, s))); let page;
    if (name === 'Start') page = [cards([['blank', 'From scratch', 'An empty set with a camera and a light. You place and animate everything.'], ['clip', 'From a reference clip', 'People, camera and surroundings are read from a video and turned into an editable scene.']], w.from, (k) => { w.from = k; if (k === 'blank') { w.files = []; if (w.size === KEEP) w.size = `${base.width}x${base.height}`; if (w.sound === 'clip') w.sound = 'none'; } step = 1; draw(); }, 'Start from'), h('div', { class: 'wskip' }, check('Show these steps for every new project', settings.wizard, (v) => saveSettings({ wizard: v })), h('button', { onclick: () => { d.close(); io.open(io.blank()); } }, 'Skip, use my settings'))];
    if (name === 'Clip') {
      const n = w.files.length, drop = h('div', { class: 'wdrop' }, n ? w.files.map((x) => h('div', {}, h('b', {}, x.file.name), ` ${x.w} × ${x.h}, ${x.dur.toFixed(1)} s`)) : h('p', {}, 'Drop one or more video files here.'), h('button', { onclick: async () => take(await pickFiles(ACCEPT.video, true)) }, n ? 'Choose others…' : 'Choose files…'));
      drop.ondragover = (e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); e.stopPropagation(); } }; drop.ondrop = (e) => { e.preventDefault(); e.stopPropagation(); take([...e.dataTransfer.files]); };
      page = [drop, n === 1 && cards([['one', 'One shot', 'It runs from start to end without a cut.'], ['cuts', 'Several shots', 'It cuts between shots. The cuts are looked for first, and each part is read by itself.']], w.cuts, (k) => { w.cuts = k; draw(); }, 'What is in the clip'), n > 1 && h('p', { class: 'hint' }, `Every file becomes a shot of its own, ${n} in all.`), n === 1 && w.cuts === 'cuts' && f('Make', select([['cams', 'One shot, with a camera for each part'], ['shots', 'A separate shot for each part']], w.make, (v) => { w.make = v; }, 'Make')),
        n > 0 && f('Read from it', select([['all', 'Everything: people, camera and environment'], ['people', 'People and the camera move'], ['environment', 'Environment and the camera move'], ['none', 'Nothing yet, only show it beside the scene']], w.read, (v) => { w.read = v; }, 'Read from it'), 'You choose the people next, in the capture window.')];
    }
    if (name === 'Project') {
      const nm = h('input', { value: w.name, placeholder: 'Untitled project', oninput: () => { w.name = nm.value; w.named = true; } }), g = TARGETS[w.target], len = h('input', { type: 'number', min: 0.1, max: 7200, step: 'any', value: String(+w.length.toFixed(3)), oninput: () => { w.length = +len.value; } }), c = near();
      page = [f('Name', nm), f('Video model', select(Object.entries(TARGETS).map(([k, x]) => [k, x.label]), w.target, (v) => { w.target = v; if (TARGETS[v].fps) { const q = fitTarget(v, w.length); w.fps = q.fps; if (!clip()) w.length = q.frames / q.fps; } draw(); }, 'Video model'), g.note), f('Frame', select([...(clip() ? [[KEEP, `Like the clip: ${c[0]} (${c[1]} × ${c[2]})`]] : []), ...FRAMES.map(([k, x, y]) => [`${x}x${y}`, `${k} (${x} × ${y})`])], w.size, (v) => { w.size = v; }, 'Frame')),
        f('Frame rate', select([12, 15, 16, 24, 25, 30, 48, 50, 60].map((x) => [String(x), `${x} fps`]), String(w.fps), (v) => { w.fps = +v; }, 'Frame rate')), clip() ? f('Length', h('span', {}, w.files.length > 1 ? 'Each shot as long as its clip' : `As long as the clip, ${w.files[0].dur.toFixed(1)} s`)) : f('Length in seconds', len),
        f('Sound', select([['none', 'No sound'], ...(clip() ? [['clip', 'The sound of the clip']] : []), ['file', w.song ? w.song.name : 'A sound file…']], w.sound, async (v) => { if (v === 'file') { const [x] = await pickFiles(`${ACCEPT.audio},${ACCEPT.video}`); if (x) { w.song = x; w.sound = 'file'; } } else w.sound = v; if (d.isConnected) draw(); }, 'Sound')), w.sound !== 'none' && f('Use the sound', select([['yes', 'As a guide only, left out of exports'], ['no', 'In the exported video']], w.guide ? 'yes' : 'no', (v) => { w.guide = v === 'yes'; }, 'Use the sound'))];
    }
    body.replaceChildren(head, h('div', { class: 'form' }, page.flat(9).filter(Boolean)));
  };
  async function make() {
    if (!clip() && !(w.length >= 0.05 && w.length <= 7200)) return toast('Give a length between 0.05 and 7200 seconds.', true); Object.assign(last, { cuts: w.cuts, make: w.make, read: w.read }); d.close();
    const p = emptyProject(), [x, y] = (w.size === KEEP ? near().slice(1) : w.size.split('x')).map(Number), len = (s) => Math.max(1, Math.floor(s * w.fps + 1e-3)) / w.fps; Object.assign(p, { name: safeName(w.name.trim() || 'Untitled project'), width: x, height: y, fps: w.fps, target: w.target, duration: clip() ? len(w.files[0].dur) : Math.max(1, Math.round(w.length * w.fps)) / w.fps }); io.open(p);
    if (!clip() && w.sound === 'none') return; const home = S.slot, note = h('p', { class: 'hint' }, 'Bringing in the files…'), bar = h('progress', { max: 1 }), ac = new AbortController(), b = dialog('Setting up the project', [bar, note], [h('button', { onclick: () => ac.abort() }, 'Skip')]); b.classList.add('busy'); b.addEventListener('cancel', (e) => { e.preventDefault(); ac.abort(); }); const said = []; let ready = false;
    try {
      const items = clip() ? await importFiles(w.files.map((q) => q.file)) : [], q = S.project; if (clip() && !items.length) return; if (S.slot !== home) return;
      items.forEach((it, i) => { if (i) { const L = emptyProject().layers; addShot({ duration: len(it.dur), layers: L }, it.name.replace(/\.[^.]+$/, '').slice(0, 24)); } useAsClip(it); if (i || items.length > 1) q.shots[q.cur].name = it.name.replace(/\.[^.]+$/, '').slice(0, 24); q.ref.sound = false; if (w.files.length > 1 || w.cuts === 'one') q.ref.cuts = []; }); if (items.length > 1) openShot(0);
      if (items.length === 1 && w.cuts === 'cuts') {
        note.textContent = 'Looking for cuts in the clip…'; const r = q.ref; let c = null; try { c = await clipCuts(r, { onProgress: (v) => { bar.value = v; }, signal: ac.signal }); } catch (e) { if (e.name !== 'AbortError') throw e; } if (S.slot !== home) return; share(r.asset);
        if (cutTimes(r).length) { if (w.make === 'cams') intoCameras(); else { intoShots(); q.shots.splice(0, 1); q.cur--; openShot(0); } said.push(`Found ${cutTimes(r).length === 1 ? '1 cut' : `${cutTimes(r).length} cuts`}.`); } else said.push(c ? 'No cuts were found, so it is one shot.' : 'The cuts were not looked for.');
      }
      if (w.sound !== 'none') {
        note.textContent = 'Reading the sound…'; const [it] = w.sound === 'file' ? await importFiles([w.song]) : [null]; const put = async (item, r) => { if (!item || !(await buffer(item.asset))) return false; const t = io.desk.addTrack(w.sound === 'file' ? 'Sound' : 'Sound of the clip'); t.guide = w.guide; const k = io.desk.place(item, 0, t); if (r) { k.trim = r.trim; k.len = Math.min(k.dur - k.trim, S.project.duration); } return true; };
        let some = false; if (it) some = await put(it, null); else if (w.sound === 'clip') { const at = q.cur; for (let i = 0; i < q.shots.length; i++) { if (S.slot !== home) return; openShot(i); const r = q.ref; if (r) some = (await put(items.find((z) => z.asset === r.asset), r)) || some; } openShot(at); } if (!some) said.push(w.sound === 'file' ? 'The sound could not be read.' : 'The clip has no sound.');
      }
      ready = true;
    } catch (e) { toast(e.message, true); } finally { b.close(); if (S.slot === home) { edited(); emit('fit'); emit('time'); emit('project'); } }
    if (ready && said.length) toast(said.join(' ')); if (ready && clip() && w.read !== 'none') io.capture(w.read);
  }
  draw(); return d;
}

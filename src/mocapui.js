// The "Capture motion" window: choose a figure, watch the tracking, get keyframes.
import * as THREE from 'three';
import { S, edited, emit, makeLayer, refEnd, layerById, activeCamera, setSel, PALETTE } from './model.js';
import { h, select, dialog, toast } from './dom.js';
import { getAsset } from './assets.js';
import { track, solve, applyMotion, BONES } from './mocap.js';

const opt = { who: 'ask', move: 'travel', dir: 'camera', start: '', detail: 'normal', lens: '28' };
export function mocapDialog(stage, layer) {
  emit('stop'); const p = S.project, r = p.ref; if (!r) return toast('Open a reference clip first. The motion is read from it.', true);
  const people = p.layers.filter((l) => l.type === 'person'); let to = (layer && people.includes(layer) ? layer : people.find((l) => S.sel.includes(l.id)) || people[0])?.id || 'new';
  const f = (l, c) => h('label', { class: 'f' }, h('span', {}, l), c), pick = (k, label, list) => f(label, select(list, opt[k], (v) => { opt[k] = v; show(); }, label));
  const lens = pick('lens', 'Clip was filmed', [['18', 'Very wide (action camera)'], ['28', 'Wide (phone)'], ['50', 'Normal lens'], ['85', 'Zoomed in']]), start = pick('start', 'Starts', [['', 'Where the figure stands now'], ['clip', 'Where the clip shows them']]), show = () => { lens.hidden = opt.move !== 'travel'; start.hidden = lens.hidden || opt.dir !== 'camera'; };
  const go = h('button', { class: 'pri', onclick: () => { d.close(); run(stage, to); } }, 'Capture');
  const d = dialog('Capture motion', h('div', { class: 'form' }, h('p', { class: 'hint' }, `Reads a person from ${r.name} and turns their movement into keyframes. Works best with one person, full body in view, and a camera that stays still. Jumps, fingers and faces are not captured.`),
    f('Apply to', select([...people.map((l) => [l.id, l.name]), ['new', 'A new person']], to, (v) => { to = v; }, 'Apply to')),
    pick('who', 'Person to follow', [['ask', 'Ask me if there are several'], ['big', 'The largest'], ['left', 'Furthest left at the start'], ['right', 'Furthest right at the start']]),
    pick('move', 'Capture', [['travel', 'Body and path across the floor'], ['body', 'Body only']]),
    pick('dir', 'Direction', [['camera', 'As seen by the shot camera'], ['keep', "Keep the figure's facing"]]), start, lens,
    pick('detail', 'Keyframes', [['light', 'Few (easy to edit)'], ['normal', 'Balanced'], ['full', 'Many (closest match)']]),
    h('p', { class: 'hint' }, 'It replaces keyframes the figure has during the clip, and you can undo it.')), [h('button', { onclick: () => d.close() }, 'Cancel'), go]); show();
}
async function run(stage, to) {
  const p = S.project, r = p.ref, ac = new AbortController(), bar = h('progress', { max: 1, value: 0 }), txt = h('p', { class: 'hint' }, 'Loading the pose tracker…'), pv = h('canvas', { class: 'pv', width: 480, height: 270 }), g = pv.getContext('2d');
  const d = dialog('Capturing motion', [pv, bar, txt], [h('button', { onclick: () => ac.abort() }, 'Cancel')]); d.addEventListener('cancel', (e) => { e.preventDefault(); ac.abort(); });
  const fit = (src) => { const k = Math.min(480 / src.width, 340 / src.height), w = Math.round(src.width * k), H = Math.round(src.height * k); if (pv.width !== w || pv.height !== H) { pv.width = w; pv.height = H; } g.drawImage(src, 0, 0, w, H); return [w, H]; };
  const choose = (src, all) => new Promise((ok, no) => {
    const [w, H] = fit(src), box = (p) => [p.b[0] * w - 8, p.b[1] * H - 14, (p.b[2] - p.b[0]) * w + 16, Math.min(H, p.b[3] * H + 8) - p.b[1] * H + 14]; txt.textContent = `Found ${all.length} people. Click the one to capture.`; bar.hidden = true; g.lineWidth = 3; g.font = '600 15px system-ui';
    all.forEach((p, n) => { const [x, y, bw, bh] = box(p); g.strokeStyle = '#4da3ff'; g.strokeRect(x, y, bw, bh); g.fillStyle = '#1473e6'; g.fillRect(x, y, 22, 22); g.fillStyle = '#fff'; g.fillText(n + 1, x + 7, y + 16); });
    const done = (n) => { pick.remove(); pv.onclick = null; pv.style.cursor = ''; bar.hidden = false; ok(n); }, pick = h('div', { class: 'chips' }, all.map((_, n) => h('button', { onclick: () => done(n) }, `Person ${n + 1}`))); txt.after(pick); pick.firstElementChild.focus();
    pv.style.cursor = 'pointer'; pv.onclick = (e) => { const r = pv.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * w, y = ((e.clientY - r.top) / r.height) * H, hits = all.map((p, n) => [n, box(p)]).filter(([, b]) => x > b[0] && x < b[0] + b[2] && y > b[1] && y < b[1] + b[3]).sort((p, q) => Math.abs(x - p[1][0] - p[1][2] / 2) - Math.abs(x - q[1][0] - q[1][2] / 2)); if (hits.length) done(hits[0][0]); };
    ac.signal.addEventListener('abort', () => no(new DOMException('Cancelled', 'AbortError')));
  });
  try {
    const a = await getAsset(r.asset); if (!a) throw new Error('Find the reference clip on this computer first.');
    const from = Math.max(0, Math.ceil(r.in * p.fps - 1e-6)), end = Math.min(Math.ceil(refEnd({ ...r, loop: false }, p.duration) * p.fps - 1e-6), Math.ceil(p.duration * p.fps - 1e-6)) - 1;
    if (end - from < 3) throw new Error('The clip covers too little of this shot to capture.');
    const m = await track(a.blob, { who: opt.who, from, to: end, signal: ac.signal, choose, onSearch: (src) => { fit(src); txt.textContent = 'Looking for people…'; }, onFrame: (n, all, src, pts) => {
      bar.value = n / all; txt.textContent = `Frame ${n} of ${all}${pts ? '' : ', no one found'}`; const [w, H] = fit(src); if (pts) { g.strokeStyle = '#4da3ff'; g.lineWidth = 3; g.beginPath(); for (const [i, j] of BONES) { g.moveTo(pts[i].x * w, pts[i].y * H); g.lineTo(pts[j].x * w, pts[j].y * H); } g.stroke(); }
    } });
    if (ac.signal.aborted) throw new DOMException('Cancelled', 'AbortError');
    let l = layerById(to); if (!l) { const n = p.layers.filter((x) => x.type === 'person').length; l = makeLayer('person', { name: `Person ${n + 1}`, label: `PERSON ${n + 1}`, color: PALETTE[n % PALETTE.length] }); }
    const cam = activeCamera(p, from / p.fps), ahead = new THREE.Vector3(0, 0, -1); stage.sync(); stage.apply(from / p.fps);
    if (cam && opt.dir === 'camera') { ahead.applyQuaternion(stage.nodes.get(cam.id).root.getWorldQuaternion(new THREE.Quaternion())).setY(0); if (ahead.length() < 0.05) ahead.set(0, 0, -1); ahead.normalize(); }
    const eye = cam && opt.start === 'clip' && opt.dir === 'camera' && opt.move === 'travel' ? new THREE.Vector3().setFromMatrixPosition(stage.nodes.get(cam.id).root.matrixWorld) : null, right = new THREE.Vector3().crossVectors(ahead, new THREE.Vector3(0, 1, 0)), sol = solve(m, { fps: p.fps, lens: +opt.lens, height: l.opts.height, right, ahead });
    if (!layerById(l.id)) p.layers.unshift(l); const count = applyMotion(l, sol, { from, travel: opt.move === 'travel', detail: opt.detail, keepFacing: opt.dir === 'keep', origin: eye && [eye.x, eye.z] });
    setSel([l.id]); edited(); emit('time');
    const found = m.frames.filter(Boolean).length / m.frames.length, notes = [found < 0.9 && `The person was only found in ${Math.round(found * 100)}% of frames, so the gaps are guesses.`, sol.filled ? `The legs were out of view for ${Math.round(sol.unseen * 100)}% of the clip, so a walk was filled in there.` : !sol.legs && 'The legs were out of view, so they were left alone.', m.moving && opt.move === 'travel' && 'The camera moves in this clip, so the path is relative to it.', m.many && opt.who !== 'ask' && 'More than one person is in view. Check that the right one was followed.'].filter(Boolean);
    d.close(); toast([`Captured ${l.name}: ${count} keyframes.`, ...notes].join(' '), notes.length > 0);
  } catch (e) { d.close(); toast(e.name === 'AbortError' ? 'Capture cancelled. Nothing was changed.' : 'Could not capture the motion. ' + e.message, e.name !== 'AbortError'); }
}

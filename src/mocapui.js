// The "Capture motion" window: choose a figure, watch the tracking, get keyframes.
import * as THREE from 'three';
import { S, edited, emit, makeLayer, refEnd, layerById, activeCamera, setSel, PALETTE } from './model.js';
import { h, select, check, dialog, toast } from './dom.js';
import { getAsset } from './assets.js';
import { track, solve, solveCameraOnly, applyMotion, applyCamera, moves, BONES } from './mocap.js';
import { solveAnyLens, solveCamera } from './camtrack.js';

const opt = { who: 'ask', move: 'travel', dir: 'camera', start: '', detail: 'normal', lens: 'auto', cam: 'smooth', limbs: false };
let known = null; // the last camera read from a clip, so that a second person lands in the same space
export function mocapDialog(stage, layer) {
  emit('stop'); const p = S.project, r = p.ref; if (!r) return toast('Open a reference clip first. The motion is read from it.', true);
  const people = p.layers.filter((l) => l.type === 'person'); let to = (layer && people.includes(layer) ? layer : people.find((l) => S.sel.includes(l.id)) || people[0])?.id || 'new';
  const f = (l, c) => h('label', { class: 'f' }, h('span', {}, l), c), pick = (k, label, list) => f(label, select(list, opt[k], (v) => { opt[k] = v; show(); }, label));
  const cam = pick('cam', 'Camera', [['smooth', 'Copy the camera move, smoothed'], ['exact', 'Copy the camera move with its shake'], ['off', 'Leave my camera alone']]);
  const limbs = check('Track arms and legs too (can be jittery)', opt.limbs, (v) => { opt.limbs = v; });
  const lens = pick('lens', 'Clip was filmed', [['auto', 'Work it out'], ['18', 'Very wide (action camera)'], ['28', 'Wide (phone)'], ['50', 'Normal lens'], ['85', 'Zoomed in']]), start = pick('start', 'Starts', [['', 'Where the figure stands now'], ['clip', 'Where the clip shows them']]), show = () => { const solo = opt.move === 'camera', path = opt.move === 'travel'; lens.hidden = opt.move === 'body'; cam.hidden = opt.move === 'body'; const follows = path && opt.cam !== 'off'; start.hidden = !path || follows || opt.dir !== 'camera'; dir.hidden = solo || follows; for (const x of [apply, who, limbs]) x.hidden = solo; };
  const apply = f('Apply to', select([...people.map((l) => [l.id, l.name]), ['new', 'A new person']], to, (v) => { to = v; }, 'Apply to')), who = pick('who', 'Person to follow', [['ask', 'Ask me if there are several'], ['big', 'The largest'], ['left', 'Furthest left at the start'], ['right', 'Furthest right at the start']]);
  const dir = pick('dir', 'Direction', [['camera', 'As seen by the shot camera'], ['keep', "Keep the figure's facing"]]);
  const go = h('button', { class: 'pri', onclick: () => { d.close(); run(stage, to); } }, 'Capture');
  const d = dialog('Capture motion', h('div', { class: 'form' }, h('p', { class: 'hint' }, `Reads a person from ${r.name} and turns their movement into keyframes. Works best with the full body in view and no cuts. Jumps, fingers and faces are not captured.`),
    pick('move', 'Capture', [['travel', 'Body and path across the floor'], ['body', 'Body only, on the spot'], ['camera', 'Camera move only']]), apply, who, limbs, cam, dir, start, lens,
    pick('detail', 'Keyframes', [['light', 'Few (easy to edit)'], ['normal', 'Balanced'], ['full', 'Many (closest match)']]),
    h('p', { class: 'hint' }, 'It replaces the keyframes that the figure and the camera have during the clip. You can undo it.')), [h('button', { onclick: () => d.close() }, 'Cancel'), go]); show();
}
async function run(stage, to) {
  const p = S.project, r = p.ref, ac = new AbortController(), solo = opt.move === 'camera', withCam = solo || (opt.move === 'travel' && opt.cam !== 'off'), bar = h('progress', { max: 1, value: 0 }), txt = h('p', { class: 'hint' }, 'Loading the pose tracker…'), pv = h('canvas', { class: 'pv', width: 480, height: 270 }), g = pv.getContext('2d');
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
    const id = JSON.stringify([r.asset, r.in, r.trim, r.speed, from, end, p.fps, opt.lens]), have = withCam && !solo && known?.id === id ? known : null; let shot = p.layers.find((l) => l.id === have?.layer) || activeCamera(p, from / p.fps);
    const m = await track(a.blob, { who: opt.who, person: !solo, camera: withCam && !have, from, to: end, signal: ac.signal, choose, onSearch: (src) => { fit(src); txt.textContent = 'Looking for people…'; }, onFrame: (n, all, src, pts, dots) => {
      bar.value = n / all; txt.textContent = `Frame ${n} of ${all}${pts || solo ? '' : ', no one found'}`; const [w, H] = fit(src); if (dots) { g.fillStyle = '#ffd23f'; for (const q of dots.live) { const e = q.p[q.p.length - 1]; g.fillRect((e[0] / dots.w) * w - 1, (e[1] / dots.h) * H - 1, 2.5, 2.5); } } if (pts) { g.strokeStyle = '#4da3ff'; g.lineWidth = 3; g.beginPath(); for (const [i, j] of BONES) { g.moveTo(pts[i].x * w, pts[i].y * H); g.lineTo(pts[j].x * w, pts[j].y * H); } g.stroke(); }
    } });
    if (ac.signal.aborted) throw new DOMException('Cancelled', 'AbortError');
    // The camera first: the path of the person is measured from it.
    const tick = async () => { await new Promise((ok) => setTimeout(ok, 30)); if (ac.signal.aborted) throw new DOMException('Cancelled', 'AbortError'); }; let cm = have?.cm || null, lost = false;
    if (withCam && !cm) { txt.textContent = 'Working out the camera move…'; bar.removeAttribute('value'); await tick(); cm = opt.lens === 'auto' ? await solveAnyLens(m.points, { fps: p.fps, tick }) : { ...solveCamera(m.points, { lens: +opt.lens, fps: p.fps }), lens: +opt.lens }; cm.early = m.early; await tick(); if (!cm.enough || cm.err > 2.5) { cm = null; lost = true; } }
    if (solo && !cm) throw new Error('There is too little fixed detail in the background to follow.');
    const mv = cm && moves(cm), l = solo ? null : layerById(to) || (() => { const n = p.layers.filter((x) => x.type === 'person').length; return makeLayer('person', { name: `Person ${n + 1}`, label: `PERSON ${n + 1}`, color: PALETTE[n % PALETTE.length] }); })();
    let right, ahead = new THREE.Vector3(0, 0, -1), eye = null; stage.sync(); stage.apply(from / p.fps);
    if (have) { ahead.copy(have.ahead); eye = have.eye.clone(); }
    else if (shot) { ahead.applyQuaternion(stage.nodes.get(shot.id).root.getWorldQuaternion(new THREE.Quaternion())).setY(0); if (ahead.length() < 0.05) ahead.set(0, 0, -1); ahead.normalize(); eye = new THREE.Vector3().setFromMatrixPosition(stage.nodes.get(shot.id).root.matrixWorld); }
    if (!cm && opt.dir !== 'camera') ahead.set(0, 0, -1); right = new THREE.Vector3().crossVectors(ahead, new THREE.Vector3(0, 1, 0));
    const lens = cm?.lens || +opt.lens || 28, clipPlace = cm || (opt.start === 'clip' && opt.dir === 'camera' && opt.move === 'travel');
    const sol = solo ? solveCameraOnly(cm, { up: eye ? Math.max(0.2, eye.y) : 1.5, right, ahead }) : solve(m, { fps: p.fps, lens, height: l.opts.height, right, ahead, cam: cm, limbs: opt.limbs, space: have?.space }), said = [];
    // Copy the camera, unless an earlier capture already did and it may have been adjusted since.
    if (cm && !(have && shot?.props.rotation.keys.length)) {
      if (mv.still && solo) said.push('The clip was filmed with a still camera, so there is no move to copy.');
      else { if (!shot) { shot = makeLayer('camera', {}); p.layers.unshift(shot); } eye ||= new THREE.Vector3(0, 1.5, 6); const n = applyCamera(shot, sol.camera, { from, early: cm.early, lens, eye, smoothing: opt.cam === 'exact' ? 0.04 : 0.35, detail: opt.detail }); said.push(mv.still ? `${shot.name} now matches the clip's still camera.` : `${shot.name} follows the clip's camera: ${n} keyframes, ${cm.travels ? 'turning and travelling' : `turning ${Math.round(mv.turn)}° on the spot`}.`); }
      known = { id, cm, space: sol.space, ahead: ahead.clone(), eye: eye?.clone(), layer: shot?.id };
    }
    let count = 0; if (l) { if (!layerById(l.id)) p.layers.unshift(l); count = applyMotion(l, sol, { from, travel: opt.move === 'travel', detail: opt.detail, keepFacing: !cm && opt.dir === 'keep', origin: clipPlace && eye && [eye.x, eye.z], limbs: opt.limbs }); setSel([l.id]); } else if (shot) setSel([shot.id]);
    edited(); emit('time');
    const found = solo ? 1 : m.frames.filter(Boolean).length / m.frames.length, notes = [found < 0.9 && `The person was only found in ${Math.round(found * 100)}% of frames, so the gaps are guesses.`, !solo && opt.limbs && (sol.filled ? `The legs were out of view for ${Math.round(sol.unseen * 100)}% of the clip, so a walk was filled in there.` : !sol.legs && 'The legs were out of view, so they were left alone.'), lost && 'The background had too little detail to follow the camera, so the path is relative to it.', cm?.travels && solo && !sol.floor && 'The floor was not visible, so the size of the camera move is a guess.', !withCam && m.moving && opt.move === 'travel' && 'The camera moves in this clip, so the path is relative to it. Set Camera to copy the move to correct that.', m.many && opt.who !== 'ask' && 'More than one person is in view. Check that the right one was followed.'].filter(Boolean);
    d.close(); toast([l && `Captured ${l.name}: ${count} keyframes.`, ...said, ...notes].filter(Boolean).join(' '), notes.length > 0);
  } catch (e) { d.close(); toast(e.name === 'AbortError' ? 'Capture cancelled. Nothing was changed.' : 'Could not capture the motion. ' + e.message, e.name !== 'AbortError'); }
}

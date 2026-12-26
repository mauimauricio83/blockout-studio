// The "Capture motion" window: choose a figure, watch the tracking, get keyframes. And the "Capture scenery" window, which turns the background into walls and blocks.
import * as THREE from 'three';
import { S, edited, emit, makeLayer, refEnd, layerById, activeCamera, setSel, PALETTE } from './model.js';
import { h, select, check, dialog, toast } from './dom.js';
import { getAsset } from './assets.js';
import { track, solve, solveCameraOnly, applyMotion, applyCamera, moves, BONES } from './mocap.js';
import { solveAnyLens, solveCamera, placePoints } from './camtrack.js';
import { buildScenery } from './scenery.js';

const opt = { who: 'ask', move: 'travel', dir: 'camera', start: '', detail: 'normal', lens: 'auto', cam: 'smooth', limbs: false, much: 'normal' };
let known = null; // the last camera read from a clip, so that a second person or the scenery lands in the same space. guess: nothing gave its size away
const LENS = [['auto', 'Work it out'], ['18', 'Very wide (action camera)'], ['28', 'Wide (phone)'], ['50', 'Normal lens'], ['85', 'Zoomed in']], stop = () => new DOMException('Cancelled', 'AbortError');
const clipRange = (p, r) => { const from = Math.max(0, Math.ceil(r.in * p.fps - 1e-6)), end = Math.min(Math.ceil(refEnd({ ...r, loop: false }, p.duration) * p.fps - 1e-6), Math.ceil(p.duration * p.fps - 1e-6)) - 1; if (end - from < 3) throw new Error('The clip covers too little of this shot to capture.'); return { from, end, id: JSON.stringify([r.asset, r.in, r.trim, r.speed, from, end, p.fps, opt.lens]) }; };
// The window with the clip playing while it is read.
function watch(title, first) {
  const ac = new AbortController(), bar = h('progress', { max: 1, value: 0 }), txt = h('p', { class: 'hint' }, first), pv = h('canvas', { class: 'pv', width: 480, height: 270 }), g = pv.getContext('2d');
  const d = dialog(title, [pv, bar, txt], [h('button', { onclick: () => ac.abort() }, 'Cancel')]); d.addEventListener('cancel', (e) => { e.preventDefault(); ac.abort(); });
  const fit = (src) => { const k = Math.min(480 / src.width, 340 / src.height), w = Math.round(src.width * k), H = Math.round(src.height * k); if (pv.width !== w || pv.height !== H) { pv.width = w; pv.height = H; } g.drawImage(src, 0, 0, w, H); return [w, H]; };
  const specks = (dots, w, H) => { g.fillStyle = '#ffd23f'; for (const q of dots.live) { const e = q.p[q.p.length - 1]; g.fillRect((e[0] / dots.w) * w - 1, (e[1] / dots.h) * H - 1, 2.5, 2.5); } };
  return { ac, bar, txt, pv, g, d, fit, specks, tick: async () => { await new Promise((ok) => setTimeout(ok, 30)); if (ac.signal.aborted) throw stop(); } };
}
async function readCamera(m, w) { // null when the background has too little to follow
  const fps = S.project.fps; w.txt.textContent = 'Working out the camera move…'; w.bar.removeAttribute('value'); await w.tick();
  const cm = opt.lens === 'auto' ? await solveAnyLens(m.points, { fps, tick: w.tick }) : { ...solveCamera(m.points, { lens: +opt.lens, fps }), lens: +opt.lens }; cm.early = m.early; await w.tick(); return !cm.enough || cm.err > 2.5 ? null : cm;
}
function facing(shot, from, stage) { // where the shot camera stands and looks as the clip begins
  const ahead = new THREE.Vector3(0, 0, -1); stage.sync(); stage.apply(from / S.project.fps); if (!shot) return { ahead, eye: null }; const n = stage.nodes.get(shot.id).root;
  ahead.applyQuaternion(n.getWorldQuaternion(new THREE.Quaternion())).setY(0); if (ahead.length() < 0.05) ahead.set(0, 0, -1); return { ahead: ahead.normalize(), eye: new THREE.Vector3().setFromMatrixPosition(n.matrixWorld) };
}
const moved = (l) => !!l && (l.props.position.keys.length > 0 || l.props.rotation.keys.length > 0); // still carries the move that was copied, so not undone or cleared since
const side = (ahead) => new THREE.Vector3().crossVectors(ahead, new THREE.Vector3(0, 1, 0));
export function mocapDialog(stage, layer) {
  emit('stop'); const p = S.project, r = p.ref; if (!r) return toast('Open a reference clip first. The motion is read from it.', true);
  const people = p.layers.filter((l) => l.type === 'person'); let to = (layer && people.includes(layer) ? layer : people.find((l) => S.sel.includes(l.id)) || people[0])?.id || 'new';
  const f = (l, c) => h('label', { class: 'f' }, h('span', {}, l), c), pick = (k, label, list) => f(label, select(list, opt[k], (v) => { opt[k] = v; show(); }, label));
  const cam = pick('cam', 'Camera', [['smooth', 'Copy the camera move, smoothed'], ['exact', 'Copy the camera move with its shake'], ['off', 'Leave my camera alone']]);
  const limbs = check('Track arms and legs too (can be jittery)', opt.limbs, (v) => { opt.limbs = v; });
  const lens = pick('lens', 'Clip was filmed', LENS), start = pick('start', 'Starts', [['', 'Where the figure stands now'], ['clip', 'Where the clip shows them']]), show = () => { const solo = opt.move === 'camera', path = opt.move === 'travel'; lens.hidden = opt.move === 'body'; cam.hidden = opt.move === 'body'; const follows = path && opt.cam !== 'off'; start.hidden = !path || follows || opt.dir !== 'camera'; dir.hidden = solo || follows; for (const x of [apply, who, limbs]) x.hidden = solo; };
  const apply = f('Apply to', select([...people.map((l) => [l.id, l.name]), ['new', 'A new person']], to, (v) => { to = v; }, 'Apply to')), who = pick('who', 'Person to follow', [['ask', 'Ask me if there are several'], ['big', 'The largest'], ['left', 'Furthest left at the start'], ['right', 'Furthest right at the start']]);
  const dir = pick('dir', 'Direction', [['camera', 'As seen by the shot camera'], ['keep', "Keep the figure's facing"]]);
  const go = h('button', { class: 'pri', onclick: () => { d.close(); run(stage, to); } }, 'Capture');
  const d = dialog('Capture motion', h('div', { class: 'form' }, h('p', { class: 'hint' }, `Reads a person from ${r.name} and turns their movement into keyframes. Works best with the full body in view and no cuts. Jumps, fingers and faces are not captured.`),
    pick('move', 'Capture', [['travel', 'Body and path across the floor'], ['body', 'Body only, on the spot'], ['camera', 'Camera move only']]), apply, who, limbs, cam, dir, start, lens,
    pick('detail', 'Keyframes', [['light', 'Few (easy to edit)'], ['normal', 'Balanced'], ['full', 'Many (closest match)']]),
    h('p', { class: 'hint' }, 'It replaces the keyframes that the figure and the camera have during the clip. You can undo it.')), [h('button', { onclick: () => d.close() }, 'Cancel'), go]); show();
}
async function run(stage, to) {
  const p = S.project, r = p.ref, w0 = watch('Capturing motion', 'Loading the pose tracker…'), { ac, bar, txt, pv, g, d, fit, tick } = w0, solo = opt.move === 'camera', withCam = solo || (opt.move === 'travel' && opt.cam !== 'off');
  const choose = (src, all) => new Promise((ok, no) => {
    const [w, H] = fit(src), box = (p) => [p.b[0] * w - 8, p.b[1] * H - 14, (p.b[2] - p.b[0]) * w + 16, Math.min(H, p.b[3] * H + 8) - p.b[1] * H + 14]; txt.textContent = `Found ${all.length} people. Click the one to capture.`; bar.hidden = true; g.lineWidth = 3; g.font = '600 15px system-ui';
    all.forEach((p, n) => { const [x, y, bw, bh] = box(p); g.strokeStyle = '#4da3ff'; g.strokeRect(x, y, bw, bh); g.fillStyle = '#1473e6'; g.fillRect(x, y, 22, 22); g.fillStyle = '#fff'; g.fillText(n + 1, x + 7, y + 16); });
    const done = (n) => { pick.remove(); pv.onclick = null; pv.style.cursor = ''; bar.hidden = false; ok(n); }, pick = h('div', { class: 'chips' }, all.map((_, n) => h('button', { onclick: () => done(n) }, `Person ${n + 1}`))); txt.after(pick); pick.firstElementChild.focus();
    pv.style.cursor = 'pointer'; pv.onclick = (e) => { const r = pv.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * w, y = ((e.clientY - r.top) / r.height) * H, hits = all.map((p, n) => [n, box(p)]).filter(([, b]) => x > b[0] && x < b[0] + b[2] && y > b[1] && y < b[1] + b[3]).sort((p, q) => Math.abs(x - p[1][0] - p[1][2] / 2) - Math.abs(x - q[1][0] - q[1][2] / 2)); if (hits.length) done(hits[0][0]); };
    ac.signal.addEventListener('abort', () => no(stop()));
  });
  try {
    const a = await getAsset(r.asset); if (!a) throw new Error('Find the reference clip on this computer first.');
    const { from, end, id } = clipRange(p, r), have = withCam && !solo && known?.id === id ? known : null, keep = have && !have.guess; let shot = p.layers.find((l) => l.id === have?.layer) || activeCamera(p, from / p.fps);
    const m = await track(a.blob, { who: opt.who, person: !solo, camera: withCam && !have, from, to: end, signal: ac.signal, choose, onSearch: (src) => { fit(src); txt.textContent = 'Looking for people…'; }, onFrame: (n, all, src, pts, dots) => {
      bar.value = n / all; txt.textContent = `Frame ${n} of ${all}${pts || solo ? '' : ', no one found'}`; const [w, H] = fit(src); if (dots) w0.specks(dots, w, H); if (pts) { g.strokeStyle = '#4da3ff'; g.lineWidth = 3; g.beginPath(); for (const [i, j] of BONES) { g.moveTo(pts[i].x * w, pts[i].y * H); g.lineTo(pts[j].x * w, pts[j].y * H); } g.stroke(); }
    } });
    if (ac.signal.aborted) throw stop();
    // The camera first: the path of the person is measured from it.
    let cm = have?.cm || null, lost = false;
    if (withCam && !cm) { cm = await readCamera(m, w0); lost = !cm; }
    if (solo && !cm) throw new Error('There is too little fixed detail in the background to follow.');
    const mv = cm && moves(cm), l = solo ? null : layerById(to) || (() => { const n = p.layers.filter((x) => x.type === 'person').length; return makeLayer('person', { name: `Person ${n + 1}`, label: `PERSON ${n + 1}`, color: PALETTE[n % PALETTE.length] }); })();
    let { ahead, eye } = have ? { ahead: have.ahead.clone(), eye: have.eye.clone() } : facing(shot, from, stage);
    if (!cm && opt.dir !== 'camera') ahead.set(0, 0, -1); const right = side(ahead);
    const lens = cm?.lens || +opt.lens || 28, clipPlace = cm || (opt.start === 'clip' && opt.dir === 'camera' && opt.move === 'travel');
    const sol = solo ? solveCameraOnly(cm, { up: eye ? Math.max(0.2, eye.y) : 1.5, right, ahead }) : solve(m, { fps: p.fps, lens, height: l.opts.height, right, ahead, cam: cm, limbs: opt.limbs, space: keep ? have.space : null }), said = [], scenery = have && !keep && p.layers.some((x) => x.opts.scenery);
    // Copy the camera, unless an earlier capture already did and it may have been adjusted since.
    if (cm && !(keep && shot?.props.rotation.keys.length)) {
      if (mv.still && solo) said.push('The clip was filmed with a still camera, so there is no move to copy.');
      else { if (!shot) { shot = makeLayer('camera', {}); p.layers.unshift(shot); } eye ||= new THREE.Vector3(0, 1.5, 6); const n = applyCamera(shot, sol.camera, { from, early: cm.early, lens, eye, smoothing: opt.cam === 'exact' ? 0.04 : 0.35, detail: opt.detail }); said.push(mv.still ? `${shot.name} now matches the clip's still camera.` : `${shot.name} follows the clip's camera: ${n} keyframes, ${cm.travels ? 'turning and travelling' : `turning ${Math.round(mv.turn)}° on the spot`}.`); }
      known = { id, cm, points: have?.points || m.points, space: sol.space, rows: sol.camera, guess: solo && !sol.floor, ahead: ahead.clone(), eye: eye?.clone(), layer: shot?.id };
    }
    let count = 0; if (l) { if (!layerById(l.id)) p.layers.unshift(l); count = applyMotion(l, sol, { from, travel: opt.move === 'travel', detail: opt.detail, keepFacing: !cm && opt.dir === 'keep', origin: clipPlace && eye && [eye.x, eye.z], limbs: opt.limbs }); setSel([l.id]); } else if (shot) setSel([shot.id]);
    edited(); emit('time');
    const found = solo ? 1 : m.frames.filter(Boolean).length / m.frames.length, notes = [found < 0.9 && `The person was only found in ${Math.round(found * 100)}% of frames, so the gaps are guesses.`, !solo && opt.limbs && (sol.filled ? `The legs were out of view for ${Math.round(sol.unseen * 100)}% of the clip, so a walk was filled in there.` : !sol.legs && 'The legs were out of view, so they were left alone.'), lost && 'The background had too little detail to follow the camera, so the path is relative to it.', scenery && 'The size of the scene is now measured from this person. Capture the scenery again to match it.', cm?.travels && solo && !sol.floor && 'The floor was not visible, so the size of the camera move is a guess.', !withCam && m.moving && opt.move === 'travel' && 'The camera moves in this clip, so the path is relative to it. Set Camera to copy the move to correct that.', m.many && opt.who !== 'ask' && 'More than one person is in view. Check that the right one was followed.'].filter(Boolean);
    d.close(); toast([l && `Captured ${l.name}: ${count} keyframes.`, ...said, ...notes].filter(Boolean).join(' '), notes.length > 0);
  } catch (e) { d.close(); toast(e.name === 'AbortError' ? 'Capture cancelled. Nothing was changed.' : 'Could not capture the motion. ' + e.message, e.name !== 'AbortError'); }
}

// ---- scenery ----
export function sceneryDialog(stage) {
  emit('stop'); const p = S.project, r = p.ref; if (!r) return toast('Open a reference clip first. The scenery is read from it.', true);
  const pick = (k, label, list) => h('label', { class: 'f' }, h('span', {}, label), select(list, opt[k], (v) => { opt[k] = v; show(); }, label)), had = p.layers.some((l) => l.opts.scenery);
  const cam = pick('cam', 'Camera', [['smooth', 'Copy the camera move too, smoothed'], ['exact', 'Copy the camera move too, with its shake'], ['off', 'Leave my camera alone']]), done = h('p', { class: 'hint' }, 'The camera of this clip was already captured, so this is quick and the scenery lands in the same place.'), show = () => { let same = false; try { same = known?.id === clipRange(p, r).id && moved(layerById(known.layer)); } catch { /* said when it runs */ } cam.hidden = same; done.hidden = !same; };
  const d = dialog('Capture scenery', h('div', { class: 'form' }, h('p', { class: 'hint' }, `Builds rough grey walls and blocks from the background of ${r.name}. The camera of the clip has to travel: a camera that stands still or only turns does not show how far away things are.`),
    pick('much', 'Amount', [['few', 'Only the largest'], ['normal', 'Balanced'], ['many', 'As much as possible']]), cam, pick('lens', 'Clip was filmed', LENS), done,
    h('p', { class: 'hint' }, `${had ? 'It replaces the scenery captured earlier. ' : ''}Plain walls, glass, water and moving things are often missed. You can undo it.`)), [h('button', { onclick: () => d.close() }, 'Cancel'), h('button', { class: 'pri', onclick: () => { d.close(); runScenery(stage); } }, 'Capture')]); show();
}
async function runScenery(stage) {
  const p = S.project, r = p.ref, w = watch('Capturing scenery', 'Loading…'), { ac, bar, txt, d } = w;
  try {
    const a = await getAsset(r.asset); if (!a) throw new Error('Find the reference clip on this computer first.');
    const { from, end, id } = clipRange(p, r), have = known?.id === id ? known : null; let cm = have?.cm, points = have?.points, shot = layerById(have?.layer) || activeCamera(p, from / p.fps);
    if (!cm) {
      const m = await track(a.blob, { person: false, camera: true, from, to: end, signal: ac.signal, onFrame: (n, all, src, _, dots) => { bar.value = n / all; txt.textContent = `Frame ${n} of ${all}`; const [W, H] = w.fit(src); if (dots) w.specks(dots, W, H); } });
      if (ac.signal.aborted) throw stop(); points = m.points; cm = await readCamera(m, w); if (!cm) throw new Error('There is too little fixed detail in the background to follow.');
    }
    if (!cm.travels) throw new Error('The camera stands still or only turns in this clip, so there is no telling how far away things are. Scenery needs a camera that travels.');
    txt.textContent = 'Building the scenery…'; bar.removeAttribute('value'); await w.tick();
    const same = have && have.eye && layerById(have.layer), there = same && moved(same), at = same ? { ahead: have.ahead.clone(), eye: have.eye.clone() } : facing(shot, from, stage), { ahead } = at, eye = at.eye || new THREE.Vector3(0, 1.5, 6), right = side(ahead);
    const sol = same ? { space: have.space, camera: have.rows, floor: !have.guess } : solveCameraOnly(cm, { up: Math.max(0.2, eye.y), right, ahead });
    const people = []; stage.sync(); for (const l of p.layers) if (l.type === 'person' && l.visible && l.props.position.keys.length) for (let f = from; f <= end; f += Math.max(1, Math.round(p.fps / 4))) { stage.apply(f / p.fps); const q = new THREE.Vector3().setFromMatrixPosition(stage.nodes.get(l.id).root.matrixWorld); people.push([q.x, q.z]); } stage.apply(S.t);
    const { boxes } = buildScenery(placePoints(points, cm), { frames: cm.frames, rows: sol.camera, space: sol.space, eye, right, ahead, people, detail: opt.much }); if (!boxes.length) throw new Error('Nothing solid enough stood out in the background. Clips with walls, fences, buildings or trees that the camera passes work best.');
    const said = []; if (!there && opt.cam !== 'off') { if (!shot) { shot = makeLayer('camera', {}); p.layers.unshift(shot); } said.push(`${shot.name} follows the clip's camera: ${applyCamera(shot, sol.camera, { from, early: cm.early, lens: cm.lens, eye, smoothing: opt.cam === 'exact' ? 0.04 : 0.35, detail: 'normal' })} keyframes.`); }
    if (!same) known = { id, cm, points, space: sol.space, rows: sol.camera, guess: !sol.floor, ahead: ahead.clone(), eye: eye.clone(), layer: opt.cam === 'off' ? null : shot?.id };
    // One parent for all of it, so that it can be moved, scaled or hidden in one go.
    const old = new Set(p.layers.filter((l) => l.opts.scenery).map((l) => l.id)); p.layers = p.layers.filter((l) => !old.has(l.id)); for (const l of p.layers) { if (old.has(l.parent)) l.parent = null; if (old.has(l.opts.aim)) l.opts.aim = 'poi'; }
    const top = makeLayer('null', { name: 'Scenery' }), made = boxes.map((b) => { const l = makeLayer('box', { name: b.name, size: b.size, pos: b.pos, rot: [0, b.turn, 0], color: b.name.startsWith('Backdrop') ? '#c3c8cf' : '#a4aab3' }); l.parent = top.id; l.opts.scenery = true; return l; }); top.opts.scenery = true;
    const i = p.layers.findIndex((l) => l.type === 'light' || l.type === 'env'); p.layers.splice(i < 0 ? p.layers.length : i, 0, top, ...made); setSel([top.id]); edited(); emit('time'); d.close();
    const near = made.filter((l) => !l.name.startsWith('Backdrop')).length, far = made.length - near, n = (k, one, many) => `${k} ${k === 1 ? one : many}`, list = [near && n(near, 'wall or block', 'walls and blocks'), far && n(far, 'piece of backdrop', 'pieces of backdrop')].filter(Boolean).join(' and ');
    toast([`Captured ${list}, attached to Scenery.`, ...said, !sol.floor && 'The floor was not visible, so the size is a guess: scale Scenery, or capture a person first.'].filter(Boolean).join(' '), !sol.floor);
  } catch (e) { d.close(); toast(e.name === 'AbortError' ? 'Capture cancelled. Nothing was changed.' : 'Could not capture the scenery. ' + e.message, e.name !== 'AbortError'); }
}

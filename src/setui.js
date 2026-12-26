// The settings window.
import { FRAMES, TARGETS } from './model.js';
import { h, select, check, dialog, toast } from './dom.js';
import { settings, saveSettings } from './settings.js';
import { cores } from './campool.js';
import { stored, clearIdle } from './assets.js';
import { microphones, openMic } from './sound.js';
import { gpuTracking } from './mocap.js';

export function graphicsCard(gl) { const e = gl.getExtension('WEBGL_debug_renderer_info'), s = String(e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)), m = s.match(/^ANGLE \([^,]+, (.+?)(?: \(0x[0-9a-f]+\))?(?: Direct3D.*|, .*)?\)$/i); return { name: m ? m[1] : s, soft: /swiftshader|llvmpipe|basic render|software/i.test(s) }; }
const size = (n) => (n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.round(n / 1e6)} MB`);
export function settingsDialog(stage, inUse) {
  const w = { ...settings }, card = graphicsCard(stage.renderer.getContext()), f = (l, c, more) => [h('label', { class: 'f' }, h('span', {}, l), c), more && h('p', { class: 'hint fh' }, more)], pick = (k, list, label) => select(list.map(([v, t]) => [String(v), t]), String(w[k]), (v) => { w[k] = typeof settings[k] === 'number' ? +v : v; }, label), all = navigator.hardwareConcurrency || 4;
  const micBox = h('span'), used = h('span', {}, 'Counting…'), clear = h('button', { disabled: true, onclick: async () => { const { idle, n } = await stored(inUse()), q = dialog('Clear unused files', h('p', {}, `${n} files (${size(idle)}) are not used by any project that is open now. Projects you saved and closed may still need them: they would ask you to find those files again. The original files on your computer are not touched.`), [h('button', { onclick: () => q.close() }, 'Cancel'), h('button', { class: 'pri', onclick: async () => { q.close(); await clearIdle(inUse()); await count(); toast('Unused files were cleared.'); } }, `Clear ${size(idle)}`)]); } }, 'Clear unused files…');
  const count = async () => { const s = await stored(inUse()); used.textContent = `${size(s.size)} stored, ${size(s.idle)} of it not used by an open project. `; clear.disabled = !s.n; };
  const mics = async () => { const l = await microphones(), named = l.some((m) => m.label); micBox.replaceChildren(select([['', 'The standard microphone'], ...l.filter((m) => m.deviceId && m.deviceId !== 'default').map((m, i) => [m.deviceId, m.label || `Microphone ${i + 1}`])], w.mic, (v) => { w.mic = v; }, 'Microphone'), named || !l.length ? '' : h('button', { onclick: async () => { try { (await openMic()).close(); mics(); } catch (e) { toast(e.message, true); } } }, 'Show names')); };
  const d = dialog('Settings', h('div', { class: 'form sets' },
    h('h3', {}, 'Speed'), h('p', { class: 'hint fh' }, card.soft ? `No graphics card is in use (${card.name}). Update the graphics driver of this computer; everything will be much faster.` : `Graphics card in use: ${card.name}. It always draws the 3D views and the exported frames.`),
    f('Body tracking', pick('tracking', [['auto', `Automatic (${gpuTracking('auto', card.soft) ? 'graphics card' : 'processor'})`], ['gpu', 'Graphics card'], ['cpu', 'Processor']], 'Body tracking'), 'The graphics card is several times faster. Choose the processor if a capture fails or looks wrong.'),
    f('Camera solving', pick('cores', [[0, `Automatic (${cores(0)} of ${all} processor threads)`], ...[1, 2, 4, 6, 8, 12, 16, 24, 32].filter((n) => n <= all).map((n) => [n, n === 1 ? '1 thread' : `${n} threads`])], 'Camera solving'), 'Works out the camera move of a clip. The result is the same with any number; fewer leaves room for other programs.'),
    f('Video encoding', pick('encoder', [['auto', 'Automatic'], ['prefer-hardware', 'Graphics card'], ['prefer-software', 'Processor']], 'Video encoding')),
    h('h3', {}, 'New projects'), check('Show the steps for a new project', w.wizard, (v) => { w.wizard = v; }), f('Frame', pick('size', FRAMES.map(([n, x, y]) => [`${x}x${y}`, `${n} (${x} × ${y})`]), 'Frame')), f('Frame rate', pick('fps', [12, 15, 16, 24, 25, 30, 48, 50, 60].map((x) => [x, `${x} fps`]), 'Frame rate')), f('Length', pick('length', [3, 4, 5, 8, 10, 15, 30].map((x) => [x, `${x} seconds`]), 'Length')), f('Video model', pick('target', Object.entries(TARGETS).map(([k, g]) => [k, g.label]), 'Video model')),
    h('h3', {}, 'Recording'), f('Microphone', micBox), f('Countdown', pick('count', [[0, 'None'], [1, '1 second'], [3, '3 seconds'], [5, '5 seconds']], 'Countdown')),
    h('h3', {}, 'Storage'), f('Keep up to', pick('store', [2, 5, 10, 20, 50, 100].map((x) => [x, `${x} GB`]), 'Keep up to'), 'Imported files stay in the app so that projects open with them. When there is more than this, files that no open project uses are cleared at the next start, oldest first.'), h('div', { class: 'row' }, used, clear)),
  [h('button', { onclick: () => d.close() }, 'Cancel'), h('button', { class: 'pri', onclick: () => { saveSettings(w); d.close(); toast('Settings saved.'); } }, 'Save')]); mics(); count(); return d;
}

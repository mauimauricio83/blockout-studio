// Properties while the sound workspace is open: the selected sound, and the track it is on.
import { S, edited, cuts, outTime } from './model.js';
import { h, numField, select, check, toast } from './dom.js';
import { Panel } from './panel.js';
import { evenOut } from './sound.js';

// Ready-made characters. Each one only sets the numbers below it.
export const TONES = { plain: ['As recorded', { lowCut: 0, highCut: 0, bass: 0, treble: 0, room: 0 }], phone: ['Telephone', { lowCut: 400, highCut: 3200, bass: 0, treble: 4, room: 0 }], wall: ['Behind a wall', { lowCut: 0, highCut: 500, bass: 3, treble: 0, room: 8 }], hall: ['Large hall', { lowCut: 80, highCut: 0, bass: 0, treble: -2, room: 45 }], close: ['Close and warm', { lowCut: 60, highCut: 0, bass: 4, treble: 2, room: 0 }] };
const toneOf = (c) => Object.keys(TONES).find((k) => Object.entries(TONES[k][1]).every(([a, v]) => c[a] === v)) || 'own';
export class SoundPanel extends Panel {
  constructor(host, desk) { super(host, null); this.desk = desk; }
  num(o, key, label, more) { return this.row(label, numField({ get: () => o[key], set: (v) => { o[key] = v; if (o.len) { o.len = Math.min(o.len, o.dur - o.trim); o.fi = Math.min(o.fi, o.len); o.fo = Math.min(o.fo, o.len); } this.desk.layout(); this.refresh(); }, done: edited, label, ...more }, this.up)); }
  build() {
    this.up = []; const f = this.desk.find(), c = f?.c, t = f?.t || this.desk.tracks.find((x) => x.id === this.desk.arm), top = this.host.scrollTop, out = [];
    if (!t) return this.host.replaceChildren(h('div', { class: 'empty' }, h('p', {}, 'No sound yet.'), h('p', {}, 'Import a sound or record your voice, then select it to change its volume, fades and tone.')));
    const nm = h('input', { class: 'lname', value: (c || t).name, 'aria-label': c ? 'Name of the sound' : 'Name of the track', onchange: () => { (c || t).name = nm.value.trim() || (c || t).name; edited(); } }); out.push(h('div', { class: 'ltop' }, nm));
    if (c) {
      const s = { step: 0.02, dec: 2, min: 0, unit: 's' };
      out.push(this.group('Level', this.num(c, 'gain', 'Volume', { step: 0.5, min: 0, max: 400, unit: '%' }), this.num(c, 'pan', 'Left to right', { step: 0.5, min: -100, max: 100 }), this.num(c, 'fi', 'Fade in', { ...s, max: c.len }), this.num(c, 'fo', 'Fade out', { ...s, max: c.len }),
        h('div', { class: 'row rbtn' }, h('button', { title: 'Sets the volume so that this sound is about as loud as the others you do this to', onclick: async () => { const v = await evenOut(c); if (v == null) return toast('This sound is silent, or its file is missing.', true); if (!this.desk.find(c.id)) return; c.gain = v; edited(); toast(`Volume set to ${v}%.`); } }, 'Set to normal loudness'))));
      out.push(this.group('Tone', this.row('Character', select([...Object.entries(TONES).map(([k, [n]]) => [k, n]), ...(toneOf(c) === 'own' ? [['own', 'My own']] : [])], toneOf(c), (k) => { if (TONES[k]) { Object.assign(c, TONES[k][1]); edited(); } }, 'Character')),
        this.num(c, 'bass', 'Bass', { step: 0.1, dec: 1, min: -24, max: 24, unit: 'dB' }), this.num(c, 'treble', 'Treble', { step: 0.1, dec: 1, min: -24, max: 24, unit: 'dB' }), this.num(c, 'lowCut', 'Cut below', { step: 5, min: 0, max: 2000, unit: 'Hz' }), this.num(c, 'highCut', 'Cut above', { step: 20, min: 0, max: 20000, unit: 'Hz' }), this.num(c, 'room', 'Echo of a room', { step: 0.5, min: 0, max: 100, unit: '%' }), h('div', { class: 'hint' }, 'Cut below takes out rumble, cut above muffles. 0 turns either off.')));
      out.push(this.group('Timing', this.num(c, 't', 'Starts at', { ...s, max: 7200 }), this.num(c, 'trim', 'Skip first', { ...s, max: Math.max(0, c.dur - 0.05) }), this.num(c, 'len', 'Length', { ...s, min: 0.02, max: c.dur }), h('div', { class: 'row rbtn' }, h('button', { onclick: () => { c.t = this.desk.now(); edited(); } }, 'Start at playhead'), h('button', { title: 'Moves it to the start of the cut the playhead is in', onclick: () => { const p = S.project, k = cuts(p).find((x) => S.t >= x.a - 1e-6 && S.t < x.b - 1e-6); if (k) { c.t = outTime(p, k.a); edited(); } } }, 'Start with this cut'))));
    }
    out.push(this.group(c ? `Track: ${t.name}` : 'Track', this.row('Use', select([['no', 'In the exported video'], ['yes', 'Guide only']], t.guide ? 'yes' : 'no', (v) => { t.guide = v === 'yes'; edited(); }, 'Use of this track')), h('div', { class: 'hint' }, t.guide ? 'You hear it while you work. It is left out of videos and sound files.' : 'You hear it while you work, and it goes into exported videos and sound files.'),
      this.num(t, 'gain', 'Track volume', { step: 0.5, min: 0, max: 400, unit: '%' }), this.num(t, 'pan', 'Left to right', { step: 0.5, min: -100, max: 100 }), check('Mute', t.mute, (v) => { t.mute = v; edited(); }), check('Hear only this track', t.solo, (v) => { t.solo = v; edited(); })));
    if (!c) out.push(h('div', { class: 'hint pad' }, 'Select a sound on the track to change its own volume, fades and tone.'));
    this.host.replaceChildren(...out); this.host.scrollTop = top;
  }
}

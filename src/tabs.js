// Open projects. The active one lives in S; the others wait here, with their own undo history, until their tab is chosen.
import { S, emit, on, uid, loadProject, validateProject } from './model.js';
import { h, dialog, menu, kb } from './dom.js';
const FIRST = 'blockout-autosave', LIST = 'blockout-tabs'; // FIRST is where versions before 1.6 kept their only project
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } }, del: (k) => { try { localStorage.removeItem(k); } catch { /* storage unavailable */ } } };

export class Tabs {
  // io: host, stop(), look() -> how the 3D views are framed, frame(look or null to fit), save() -> true once saved, demo() -> the first project ever shown, blank() -> a new one
  constructor(io) { this.io = io; this.list = []; this.now = null; on('history', () => this.changed()); }
  json(t) { return t === this.now ? S.hist[S.histAt] : t.hist ? t.hist[t.histAt] : JSON.stringify(t.project); }
  dirty(t) { return t.saved !== this.json(t); }
  name(t) { return (t === this.now ? S.project : t.project).name; }

  restore() {
    let list = [], cur = null; try { const d = JSON.parse(store.get(LIST)); list = d.tabs.filter((t) => typeof t?.slot === 'string' && t.slot.startsWith(FIRST)); cur = d.cur; } catch { /* first run, or an older version */ }
    if (!list.some((t) => t.slot === FIRST)) list.push({ slot: FIRST, dirty: true });
    for (const { slot, dirty } of list) { try { const s = store.get(slot); if (!s) continue; const project = validateProject(JSON.parse(s)); this.list.push({ slot, project, saved: dirty === false ? JSON.stringify(project) : null }); } catch { /* damaged: leave it out */ } }
    const first = !this.list.length; if (first) this.list.push({ slot: FIRST, project: this.io.demo(), saved: undefined, fresh: true });
    this.show(this.list.find((t) => t.slot === cur) || this.list[0]); return first;
  }
  park() { if (this.now) Object.assign(this.now, { project: S.project, t: S.t, sel: S.sel, hist: S.hist, histAt: S.histAt, look: this.io.look() }); }
  show(t) {
    this.now = t; S.slot = t.slot;
    if (t.hist) { Object.assign(S, { project: t.project, t: t.t, sel: t.sel, hist: t.hist, histAt: t.histAt }); S.selKeys.clear(); emit('project'); emit('structure'); emit('time'); emit('history'); } else { loadProject(t.project); if (t.saved === undefined) { t.saved = S.hist[0]; this.changed(); } }
    this.io.frame(t.look || null);
  }
  go(t) { if (!t || t === this.now || !this.list.includes(t)) return; this.io.stop(); this.park(); this.show(t); }
  step(d) { const n = this.list.length; this.go(this.list[(this.list.indexOf(this.now) + d + n) % n]); }
  // Opens a project in its own tab. An untouched new project gives up its tab instead of being left behind.
  add(project, fresh = false, saved) {
    this.io.stop(); const t = this.now;
    if (!fresh && t?.fresh && !this.dirty(t)) { Object.assign(t, { project, saved, fresh: false, hist: null, look: null }); return this.show(t); }
    this.park(); const made = { slot: `${FIRST}-${uid()}`, project, saved, fresh }; this.list.splice(this.list.indexOf(t) + 1, 0, made); this.show(made);
  }
  close(t) {
    if (!this.dirty(t)) return this.drop(t);
    const d = dialog('Close project', h('p', {}, `${this.name(t)} has changes that are not saved to a file.`), [h('button', { onclick: () => d.close() }, 'Cancel'), h('button', { onclick: () => { d.close(); this.drop(t); } }, 'Close without saving'), h('button', { class: 'pri', onclick: async () => { d.close(); this.go(t); if (await this.io.save()) this.drop(t); } }, 'Save…')]);
  }
  // Before the window closes. Resolves to true once it may.
  quit() {
    if (this.asking) return this.asking; const open = this.list.filter((t) => this.dirty(t)); if (!open.length) return Promise.resolve(true);
    this.asking = new Promise((ok) => {
      let sure = false; const one = open.length === 1, left = new Set(open), save = async (t) => { this.go(t); if (!(await this.io.save())) return; left.delete(t); if (!left.size) { sure = true; d.close(); } else list(); }, box = h('div', { class: 'qlist' });
      const list = () => box.replaceChildren(...open.map((t) => h('div', { class: 'row' }, h('span', { class: 'rl' }, this.name(t)), left.has(t) ? h('button', { onclick: () => save(t) }, 'Save…') : h('span', { class: 'hint' }, 'Saved'))));
      const d = dialog('Save before closing?', [h('p', {}, one ? `${this.name(open[0])} has changes that are not saved to a file.` : `${open.length} projects have changes that are not saved to a file.`), one ? '' : box, h('p', { class: 'hint' }, 'If you close without saving, they are still open the next time you start the app on this computer.')],
        [h('button', { onclick: () => d.close() }, 'Cancel'), h('button', { class: one ? '' : 'pri', onclick: () => { sure = true; d.close(); } }, 'Close without saving'), one && h('button', { class: 'pri', onclick: () => save(open[0]) }, 'Save…')].filter(Boolean));
      if (!one) list(); d.addEventListener('close', () => { this.asking = null; ok(sure); });
    }); return this.asking;
  }
  drop(t) {
    const i = this.list.indexOf(t); if (i < 0) return; this.io.stop(); this.list.splice(i, 1);
    if (t === this.now) { this.now = null; if (!this.list.length) this.list.push({ slot: `${FIRST}-${uid()}`, project: this.io.blank(), saved: undefined, fresh: true }); this.show(this.list[Math.min(i, this.list.length - 1)]); }
    store.del(t.slot); this.changed();
  }
  changed() { if (!this.now) return; store.set(LIST, JSON.stringify({ cur: this.now.slot, tabs: this.list.map((t) => ({ slot: t.slot, dirty: this.dirty(t) })) })); this.draw(); }
  draw() {
    this.io.host.replaceChildren(...this.list.map((t) => {
      const on = t === this.now, n = this.name(t), open = this.dirty(t);
      return h('div', { class: 'ptab' + (on ? ' on' : ''), onauxclick: (e) => { if (e.button === 1) { e.preventDefault(); this.close(t); } }, oncontextmenu: (e) => { e.preventDefault(); menu(e.clientX, e.clientY, [{ label: 'Duplicate project', run: () => { this.go(t); const p = JSON.parse(this.json(t)); p.name += ' copy'; this.add(p, false, null); } }, '-', { label: 'Close project', key: 'Ctrl+W', run: () => this.close(t) }]); } },
        h('button', { role: 'tab', 'aria-selected': on, title: open ? `${n} (not saved to a file)` : n, onclick: () => this.go(t) }, open && h('i', { class: 'dot' }), h('span', {}, n)), h('button', { class: 'ib', 'aria-label': `Close ${n}`, title: 'Close project', onclick: () => this.close(t) }, '✕'));
    }), h('button', { class: 'ib plus', 'aria-label': 'New project', title: kb('New project (Ctrl+N in the desktop app)'), onclick: () => this.io.make() }, '+'));
    this.io.host.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
}

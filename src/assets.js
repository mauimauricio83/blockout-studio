// Imported files (reference clips, 3D models) live in the browser's database; projects point at them by id.
import { uid } from './model.js';
import { settings } from './settings.js';
const limit = () => settings.store * 1e9; // unused files are cleared, oldest first, once everything together passes this
let db;
const open = () => (db ||= new Promise((ok, no) => { const q = indexedDB.open('blockout-assets', 1); q.onupgradeneeded = () => q.result.createObjectStore('files', { keyPath: 'id' }); q.onsuccess = () => ok(q.result); q.onerror = () => { db = null; no(q.error); }; }));
const run = async (mode, fn) => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction('files', mode), q = fn(t.objectStore('files')); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error); }); };
const mem = new Map(); // keeps this session working even if the database is unavailable

export async function putAsset(blob, name, kind, id = uid() + uid()) {
  const rec = { id, name, kind, blob, size: blob.size, used: Date.now() }; mem.set(id, rec);
  try { await run('readwrite', (s) => s.put(rec)); } catch { /* still in memory */ }
  return id;
}
export async function getAsset(id) {
  if (mem.has(id)) return mem.get(id);
  try { const r = await run('readonly', (s) => s.get(id)); if (r) mem.set(id, r); return r || null; } catch { return null; }
}
export async function tidyAssets(keep) {
  try {
    const all = (await run('readonly', (s) => s.getAll())).sort((a, b) => a.used - b.used); let sum = all.reduce((n, r) => n + r.size, 0);
    for (const r of all) { if (sum <= limit()) break; if (keep.has(r.id)) continue; await run('readwrite', (s) => s.delete(r.id)); mem.delete(r.id); sum -= r.size; }
  } catch { /* nothing to tidy */ }
}
// What is stored, and how much of it no open project uses.
export async function stored(keep) { try { const all = await run('readonly', (s) => s.getAll()), sum = (l) => l.reduce((n, r) => n + r.size, 0), idle = all.filter((r) => !keep.has(r.id)); return { size: sum(all), idle: sum(idle), n: idle.length }; } catch { return { size: 0, idle: 0, n: 0 }; } }
export async function clearIdle(keep) { const all = await run('readonly', (s) => s.getAllKeys()); for (const id of all) if (!keep.has(id)) { await run('readwrite', (s) => s.delete(id)); mem.delete(id); } }
export async function toBase64(blob) { const u = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); }
export const fromBase64 = (s, type) => new Blob([Uint8Array.from(atob(s), (c) => c.charCodeAt(0))], { type });

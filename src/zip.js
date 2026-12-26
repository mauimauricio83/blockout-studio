// Plain zip files without compression: video and pictures are already compressed. Files are never read into memory as a whole.
const T = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
async function crc(blob) { let c = 0xffffffff; const r = blob.stream().getReader(); for (;;) { const { done, value } = await r.read(); if (done) break; for (let i = 0; i < value.length; i++) c = T[(c ^ value[i]) & 255] ^ (c >>> 8); } return (c ^ 0xffffffff) >>> 0; }
const bytes = (n, f) => { const b = new DataView(new ArrayBuffer(n)); f(b); return new Uint8Array(b.buffer); };
// list: [[name, blob]]
export async function zip(list, onStep) {
  const out = [], dir = []; let at = 0;
  for (const [i, [name, blob]] of list.entries()) {
    onStep?.(i, list.length); const n = new TextEncoder().encode(name), sum = await crc(blob); if (at + blob.size > 0xfffffff0) throw new Error('These files are larger than 4 GB together, which is more than one project file can hold.');
    const mid = (b, o) => { b.setUint16(o, 20, true); b.setUint16(o + 2, 0x800, true); b.setUint16(o + 4, 0, true); b.setUint16(o + 6, 0, true); b.setUint16(o + 8, 0x21, true); b.setUint32(o + 10, sum, true); b.setUint32(o + 14, blob.size, true); b.setUint32(o + 18, blob.size, true); b.setUint16(o + 22, n.length, true); };
    out.push(bytes(30, (b) => { b.setUint32(0, 0x04034b50, true); mid(b, 4); }), n, blob); dir.push(bytes(46, (b) => { b.setUint32(0, 0x02014b50, true); b.setUint16(4, 20, true); mid(b, 6); b.setUint32(42, at, true); }), n); at += 30 + n.length + blob.size;
  }
  const size = dir.reduce((s, x) => s + x.length, 0); dir.push(bytes(22, (b) => { b.setUint32(0, 0x06054b50, true); b.setUint16(8, list.length, true); b.setUint16(10, list.length, true); b.setUint32(12, size, true); b.setUint32(16, at, true); }));
  return new Blob([...out, ...dir], { type: 'application/zip' });
}
// Returns a Map of name to blob. Only reads zips without compression, such as the ones made here.
export async function unzip(blob) {
  const bad = () => new Error('This zip file is damaged, or it is not a Blockout Studio project.'), view = async (a, n) => new DataView(await blob.slice(a, a + n).arrayBuffer()), from = Math.max(0, blob.size - 66000), end = await view(from, 66000); let e = end.byteLength - 22; while (e >= 0 && end.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw bad();
  const n = end.getUint16(e + 10, true), dir = await view(end.getUint32(e + 16, true), end.getUint32(e + 12, true)), out = new Map(); let o = 0;
  for (let i = 0; i < n; i++) {
    if (o + 46 > dir.byteLength || dir.getUint32(o, true) !== 0x02014b50) throw bad(); const len = dir.getUint16(o + 28, true), at = dir.getUint32(o + 42, true), size = dir.getUint32(o + 24, true), name = new TextDecoder().decode(new Uint8Array(dir.buffer, o + 46, len)); if (dir.getUint16(o + 10, true)) throw new Error('This zip file was compressed again by another program. Unzip it, then zip project and files without compression, or open the original.');
    const h = await view(at, 30); if (h.byteLength < 30) throw bad(); const a = at + 30 + h.getUint16(26, true) + h.getUint16(28, true); if (a + size > blob.size) throw bad(); if (!name.endsWith('/')) out.set(name, blob.slice(a, a + size)); o += 46 + len + dir.getUint16(o + 30, true) + dir.getUint16(o + 32, true);
  }
  return out;
}

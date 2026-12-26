// node desktop/smoke.mjs <path to the app's executable> [screenshot.png]: starts the packaged app with empty data and checks that it really works.
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const [exe, shot] = process.argv.slice(2), port = 9300 + Math.floor(Math.random() * 500), data = mkdtempSync(path.join(tmpdir(), 'blockout-smoke-'));
const child = spawn(exe, [`--remote-debugging-port=${port}`], { env: { ...process.env, BLOCKOUT_DATA: data }, stdio: 'ignore' }), wait = (n) => new Promise((r) => setTimeout(r, n));
const fail = (m) => { console.log(`::error::${m}`); child.kill(); process.exit(1); };
setTimeout(() => fail('The app did not finish its checks in 3 minutes.'), 180000).unref(); child.on('error', (e) => fail(e.message));
let page; for (let i = 0; i < 120 && !page; i++) { await wait(500); try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page' && t.url.startsWith('file:')); } catch { /* still starting */ } }
if (!page) fail('The app window did not open.');
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
let n = 0; const waiting = new Map(); ws.onmessage = (m) => { const d = JSON.parse(m.data); waiting.get(d.id)?.(d); };
const send = (method, params = {}) => new Promise((ok) => { waiting.set(++n, ok); ws.send(JSON.stringify({ id: n, method, params })); });
for (let i = 0; i < 60; i++) { const r = await send('Runtime.evaluate', { expression: 'typeof blockout' }); if (r.result?.result?.value === 'object') break; await wait(500); }
const checks = async () => {
  const B = blockout, S = B.S, out = [], ok = (name, pass, more = '') => out.push([name, !!pass, String(more)]), B64 = async (b) => { const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (const c of u) s += String.fromCharCode(c); return s; };
  ok('demo project is open', S.project.layers.length > 3, S.project.name);
  B.add('person'); B.flush(); const first = JSON.stringify(S.project); B.tabs.add(B.emptyProject(), true); B.flush(); B.add('box'); B.flush(); const two = B.tabs.list.length === 2; B.tabs.step(1); B.flush(); ok('projects keep to their own tabs', two && JSON.stringify(S.project) === first);
  const png = await B.frameBlob(0.5); ok('draws a frame', png.size > 20000, png.size);
  B.setLength(0.5); try { const mp4 = await B.exportMp4(B.stage, { from: 0, to: 12, bitrate: 1e7, pass: 'full', onProgress() {} }); ok('exports an H.264 MP4', mp4.size > 5000 && (await B64(mp4)).includes('avc1'), mp4.size); } catch (e) { ok('exports an H.264 MP4', false, e.message); }
  ok('can ask where to save', !!window.showSaveFilePicker); ok('motion capture is included', await new Promise((r) => { const s = document.createElement('script'); s.src = 'mocap.js'; s.onload = () => r(!!window.BLOCKOUT_MOCAP); s.onerror = () => r(false); document.head.append(s); }));
  return out;
};
const r = await send('Runtime.evaluate', { expression: `(${checks})()`, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) fail(r.result.exceptionDetails.exception?.description || 'The checks stopped with an error.');
let bad = 0; for (const [name, pass, more] of r.result.result.value) { console.log(`${pass ? '::notice::pass' : '::error::FAIL'} ${name}${more && ` (${more})`}`); bad += !pass; }
if (shot) writeFileSync(shot, Buffer.from((await send('Page.captureScreenshot')).result.data, 'base64'));
await send('Runtime.evaluate', { expression: 'blockout.leave = async () => true' }); await Promise.race([send('Browser.close'), wait(3000)]); child.kill(); process.exit(bad ? 1 : 0);

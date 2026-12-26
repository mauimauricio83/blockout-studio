// node build-exe.mjs -> dist/Blockout Studio.exe, one file with the browser engine inside.
// Needs vendor/electron.zip (official Electron win32-x64) and vendor/rcedit-x64.exe. The C# compiler ships with Windows.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
const run = (c, a) => execFileSync(c, a, { stdio: 'inherit' }), N = 'Blockout Studio', W = 'work', R = `${W}/app`;
const SHA = 'f64c8a5a81d9b420b636fdba13e180f49d69f2198e1d86a8b01f858b17a9483c'; // from Electron 33.4.11 SHASUMS256.txt
if (createHash('sha256').update(readFileSync('vendor/electron.zip')).digest('hex') !== SHA) throw new Error('vendor/electron.zip is not the expected Electron 33.4.11 build');
run('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'desktop/icon.ps1']);
run('node', ['build.mjs']);
rmSync(W, { recursive: true, force: true }); mkdirSync(R, { recursive: true });
run('C:/Windows/System32/tar.exe', ['-xf', 'vendor/electron.zip', '-C', R]);
for (const f of readdirSync(`${R}/locales`)) if (f !== 'en-US.pak') rmSync(`${R}/locales/${f}`);
rmSync(`${R}/resources/default_app.asar`, { force: true });
renameSync(`${R}/electron.exe`, `${R}/${N}.exe`);
run('vendor/rcedit-x64.exe', [`${R}/${N}.exe`, '--set-icon', 'desktop/icon.ico', '--set-version-string', 'FileDescription', N, '--set-version-string', 'ProductName', N]);
const A = `${R}/resources/app`; mkdirSync(A);
writeFileSync(`${A}/package.json`, JSON.stringify({ name: 'blockout-studio', productName: N, version: '1.9.1', main: 'main.cjs' }));
cpSync('desktop/main.cjs', `${A}/main.cjs`); cpSync('desktop/icon.ico', `${A}/icon.ico`); cpSync(`dist/${N}.html`, `${A}/app.html`); cpSync('dist/mocap.js', `${A}/mocap.js`); for (const f of ['LICENSE', 'NOTICE']) cpSync(`node_modules/@mediapipe/tasks-vision/${f}`, `${A}/MediaPipe-${f}.txt`);
run('C:/Windows/System32/tar.exe', ['-a', '-cf', `${W}/app.zip`, '-C', R, ...readdirSync(R)]);
writeFileSync(`${W}/id.txt`, createHash('sha256').update(readFileSync(`${W}/app.zip`)).digest('hex').slice(0, 12));
run('C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe', ['/nologo', '/codepage:65001', '/target:winexe', '/optimize+', '/platform:x64', '/win32icon:desktop\\icon.ico',
  '/r:System.Windows.Forms.dll', '/r:System.Drawing.dll', '/r:System.Core.dll', '/r:System.IO.Compression.dll', '/r:System.IO.Compression.FileSystem.dll',
  `/resource:${W}\\app.zip,app.zip`, `/resource:${W}\\id.txt,id.txt`, `/out:dist\\${N}.exe`, 'desktop\\Launcher.cs']);
rmSync(W, { recursive: true, force: true });

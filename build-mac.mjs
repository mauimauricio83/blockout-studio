// node build-mac.mjs [arm64|x64] -> dist/Blockout-Studio-mac-<arch>.dmg. Runs on a Mac only: it uses the packaging tools that come with macOS.
// Downloads the official Electron build once and checks it. The app is signed ad hoc (no Apple developer account), so macOS asks before the first launch.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
if (process.platform !== 'darwin') throw new Error('The Mac version has to be built on a Mac. The GitHub workflow in .github/workflows/mac.yml does that.');
const run = (c, a) => execFileSync(c, a, { stdio: 'inherit' }), N = 'Blockout Studio', arch = process.argv[2] || process.arch, V = '33.4.11', { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const SHA = { arm64: '9c763751c280b20ec93cecdc7f369bed876fc6728863a9ba5d7435096401f048', x64: '67f3b851e7583309e7bbe3e3e819b1e1c6033ab57207d838bc4ed4982ccef456' }[arch]; // from Electron 33.4.11 SHASUMS256.txt
if (!SHA) throw new Error('Choose arm64 (Apple silicon) or x64 (Intel).');
const zip = `vendor/electron-darwin-${arch}.zip`; mkdirSync('vendor', { recursive: true });
if (!existsSync(zip)) run('curl', ['-sSLf', '-o', zip, `https://github.com/electron/electron/releases/download/v${V}/electron-v${V}-darwin-${arch}.zip`]);
if (createHash('sha256').update(readFileSync(zip)).digest('hex') !== SHA) throw new Error(`${zip} is not the expected Electron ${V} build`);
run('node', ['build.mjs']); if (!existsSync('dist/mocap.js')) throw new Error('Motion capture is missing from this build. See README.md.');

const W = `work-mac-${arch}`, app = `${W}/dmg/${N}.app`, C = `${app}/Contents`; rmSync(W, { recursive: true, force: true }); mkdirSync(`${W}/dmg`, { recursive: true });
run('ditto', ['-x', '-k', zip, `${W}/electron`]); renameSync(`${W}/electron/Electron.app`, app); renameSync(`${C}/MacOS/Electron`, `${C}/MacOS/${N}`);
rmSync(`${C}/Resources/default_app.asar`, { force: true }); rmSync(`${C}/Resources/electron.icns`, { force: true });
const icons = `${W}/icon.iconset`; mkdirSync(icons);
for (const s of [16, 32, 128, 256, 512]) for (const k of [1, 2]) run('sips', ['-z', s * k, s * k, 'desktop/icon-1024.png', '--out', `${icons}/icon_${s}x${s}${k === 2 ? '@2x' : ''}.png`].map(String));
run('iconutil', ['-c', 'icns', icons, '-o', `${C}/Resources/icon.icns`]);
const plist = (k, v) => run('plutil', ['-replace', k, '-string', v, `${C}/Info.plist`]);
for (const [k, v] of Object.entries({ NSMicrophoneUsageDescription: 'Blockout Studio uses the microphone when you press Record in the sound workspace.', CFBundleName: N, CFBundleDisplayName: N, CFBundleExecutable: N, CFBundleIdentifier: 'com.github.mauimauricio83.blockout-studio', CFBundleIconFile: 'icon.icns', CFBundleShortVersionString: version, CFBundleVersion: version, LSApplicationCategoryType: 'public.app-category.video' })) plist(k, v);
const A = `${C}/Resources/app`; mkdirSync(A);
writeFileSync(`${A}/package.json`, JSON.stringify({ name: 'blockout-studio', productName: N, version, main: 'main.cjs' }));
cpSync('desktop/main.cjs', `${A}/main.cjs`); cpSync(`dist/${N}.html`, `${A}/app.html`); cpSync('dist/mocap.js', `${A}/mocap.js`); for (const f of ['LICENSE', 'NOTICE']) cpSync(`node_modules/@mediapipe/tasks-vision/${f}`, `${A}/MediaPipe-${f}.txt`);
run('codesign', ['--force', '--deep', '--sign', '-', app]); run('codesign', ['--verify', '--deep', '--strict', app]);
symlinkSync('/Applications', `${W}/dmg/Applications`);
run('hdiutil', ['create', '-volname', N, '-srcfolder', `${W}/dmg`, '-fs', 'HFS+', '-format', 'UDZO', '-ov', `dist/Blockout-Studio-mac-${arch}.dmg`]);

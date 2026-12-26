import { build } from 'esbuild';
import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
const bg = await build({ entryPoints: ['src/camworker.js'], bundle: true, minify: true, format: 'iife', target: 'chrome110', write: false, legalComments: 'none' }); // runs in background threads
const r = await build({ entryPoints: ['src/main.js'], bundle: true, minify: !process.argv.includes('--dev'), format: 'iife', target: 'chrome110', write: false, legalComments: 'none', define: { __CAMWORKER__: JSON.stringify(bg.outputFiles[0].text) } });
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = readFileSync('src/style.css', 'utf8');
const html = readFileSync('src/index.html', 'utf8').replace('/*ICON*/', () => readFileSync('desktop/icon-256.png').toString('base64')).replace('/*CSS*/', () => css).replace('/*JS*/', () => js);
mkdirSync('dist', { recursive: true });
writeFileSync('dist/Blockout Studio.html', html);
// The pose tracker (Google MediaPipe) is large, so it is a separate file that loads the first time it is needed.
const mp = 'node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal', model = 'vendor/mediapipe/pose_landmarker_heavy.task', b64 = (f) => readFileSync(f).toString('base64');
if (existsSync(model)) writeFileSync('dist/mocap.js', `window.BLOCKOUT_MOCAP={js:"${b64(mp + '.js')}",wasm:"${b64(mp + '.wasm')}",model:"${b64(model)}"}`);
else console.warn(`No ${model}, so motion capture will not work in this build. See README.md.`);
console.log('built', (html.length / 1024).toFixed(0) + ' KB');

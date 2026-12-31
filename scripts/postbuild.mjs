// Writes dist/precache.json (all built files) and stamps the service worker cache name.
import { readdirSync, statSync, writeFileSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { copyFileSync, mkdirSync } from 'node:fs';
const dist = 'dist';
// text recognition: the engine and two languages. The language files are unpacked, because Android's packer renames *.gz files.
mkdirSync(join(dist, 'ocr'), { recursive: true });
copyFileSync('node_modules/tesseract.js/dist/worker.min.js', join(dist, 'ocr/worker.min.js'));
copyFileSync('node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js', join(dist, 'ocr/tesseract-core-simd-lstm.wasm.js'));
for (const l of ['heb', 'eng']) writeFileSync(join(dist, `ocr/${l}.traineddata`), gunzipSync(readFileSync(`node_modules/@tesseract.js-data/${l}/4.0.0_best_int/${l}.traineddata.gz`)));
const walk = d => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = walk(dist).map(p => './' + relative(dist, p).split('\\').join('/')).filter(f => !f.endsWith('sw.js') && !f.endsWith('precache.json') && !f.includes('/ocr/'));
files.unshift('./');
writeFileSync(join(dist, 'precache.json'), JSON.stringify(files));
const sw = readFileSync(join(dist, 'sw.js'), 'utf8').replace('__BUILD__', Date.now().toString(36));
writeFileSync(join(dist, 'sw.js'), sw);
console.log(`precache: ${files.length} files`);

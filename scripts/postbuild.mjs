// Writes dist/precache.json (all built files) and stamps the service worker cache name.
import { readdirSync, statSync, writeFileSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
const dist = 'dist';
const walk = d => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = walk(dist).map(p => './' + relative(dist, p).split('\\').join('/')).filter(f => !f.endsWith('sw.js') && !f.endsWith('precache.json'));
files.unshift('./');
writeFileSync(join(dist, 'precache.json'), JSON.stringify(files));
const sw = readFileSync(join(dist, 'sw.js'), 'utf8').replace('__BUILD__', Date.now().toString(36));
writeFileSync(join(dist, 'sw.js'), sw);
console.log(`precache: ${files.length} files`);

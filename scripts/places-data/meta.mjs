// Writes public/places-meta.json: the app reads this small file first and downloads a dataset only when its hash changed.
import fs from 'node:fs';
import { createHash } from 'node:crypto';
const out = {};
for (const [k, f] of [['osm', 'public/places-data.json'], ['overture', 'public/places-overture.json']]) {
  if (!fs.existsSync(f)) continue;
  const ds = JSON.parse(fs.readFileSync(f, 'utf8'));
  out[k] = { generated: ds.generated, hash: createHash('sha256').update(JSON.stringify(ds.p)).digest('hex'), n: ds.p.length };
}
fs.writeFileSync('public/places-meta.json', JSON.stringify(out) + '\n');
console.log(out);

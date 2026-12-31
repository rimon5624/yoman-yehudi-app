// Builds public/kosher-il.json from the open dataset of the Chief Rabbinate of Israel (approved imported foods, data.gov.il,
// licence "Other (Open)"), and public/kosher-meta.json (date + hash), which the app reads first. Run weekly by CI.
// Usage: node scripts/kosher/israel.mjs [rawFile]   (rawFile: a saved copy of the records, for tests)
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { pack } from './pack.mjs';

const API = 'https://data.gov.il/api/3/action/', DATASET = 'mazon', OUT = 'public/kosher-il.json', META = 'public/kosher-meta.json';
const get = async u => {
  for (let i = 0; ; i++) {
    try { const r = await fetch(u, { headers: { 'User-Agent': 'yoman-yehudi-app (github.com/rimon5624/yoman-yehudi-app)' }, signal: AbortSignal.timeout(120000) }); if (!r.ok) throw new Error('HTTP ' + r.status); const j = await r.json(); if (!j.success) throw new Error('not successful'); return j.result; }
    catch (e) { if (i >= 4) throw e; console.log('retry', u, e.message); await new Promise(r => setTimeout(r, 15000 * (i + 1))); }
  }
};
let records, updated;
if (process.argv[2]) ({ records, updated } = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')));
else {
  const pkg = await get(API + 'package_show?id=' + DATASET);
  if (pkg.license_id !== 'other-open') throw new Error('the licence changed: ' + pkg.license_id);
  const res = pkg.resources.find(r => r.datastore_active); updated = res.last_modified;
  records = [];
  for (;;) {
    const r = await get(`${API}datastore_search?resource_id=${res.id}&limit=10000&offset=${records.length}&sort=_id`);
    records.push(...r.records); console.log(records.length, '/', r.total);
    if (!r.records.length || records.length >= r.total) { if (records.length < r.total) throw new Error('incomplete'); break; }
  }
  if (process.env.RAW) fs.writeFileSync(process.env.RAW, JSON.stringify({ updated, records }));
}
const ds = pack(records, updated);
const old = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : null;
if (old && ds.p.length < old.p.length * 0.6) throw new Error(`only ${ds.p.length} rows (were ${old.p.length}) – not replacing`);
fs.writeFileSync(OUT, JSON.stringify(ds));
fs.writeFileSync(META, JSON.stringify({ il: { generated: ds.generated, hash: createHash('sha256').update(JSON.stringify([ds.d, ds.p])).digest('hex'), n: ds.p.length } }) + '\n');
console.log(`${ds.p.length} rows, ${(fs.statSync(OUT).size / 1e6).toFixed(1)} MB, updated ${ds.generated}`);

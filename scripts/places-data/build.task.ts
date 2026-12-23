// Builds public/places-data.json – every Jewish place in OpenStreetMap worldwide (synagogues, mikvaot, vessel mikvaot,
// Chabad houses, kosher food) in a compact form, so the app searches on the device instantly and offline instead of
// waiting for the overloaded public Overpass servers. Run by .github/workflows/places-data.yml (weekly + on demand):
//   npx vitest run --config vitest.data.config.ts
// Slow global queries are fine here (minutes, with retries) – nobody is waiting.
import { it } from 'vitest';
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { OVERPASS, KINDS, parseOverpass, qs, type PoI } from '../../src/services/places';
import { packDataset, type Dataset } from '../../src/services/placesData';

const CHABAD = 'chabad|habad|jabad|lubavitch|חב.?ד|בית חב';
const QUERIES: { name: string; q: string; required: boolean }[] = [
  { name: 'religion=jewish', q: 'nwr["religion"="jewish"];', required: true },
  { name: 'mikveh', q: '(nwr["amenity"="mikveh"];nwr["mikveh"];);', required: true },
  { name: 'kosher', q: 'nwr["diet:kosher"~"^(yes|only)$"];', required: true },
  { name: 'kosher cuisine', q: 'nwr["cuisine"~"kosher",i];', required: false },
  { name: 'kosher by name (food)', q: `nwr["amenity"~"^(restaurant|cafe|fast_food)$"]["name"~${qs('kosher|כשר')},i];`, required: false },
  { name: 'kosher by name (shops)', q: `nwr["shop"]["name"~${qs('kosher|כשר')},i];`, required: false },
  { name: 'chabad without religion tag', q: `nwr["amenity"="place_of_worship"]["name"~${qs(CHABAD)},i];`, required: false },
];
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

async function run(q: string): Promise<any> {
  const body = 'data=' + encodeURIComponent(`[out:json][timeout:900];${q}out center tags;`);
  let wait = 20000;
  for (let attempt = 0; attempt < 8; attempt++) {
    for (const u of OVERPASS) {
      const t0 = Date.now();
      try {
        const r = await fetch(u, { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'YomanYehudi data build (github.com/rimon5624/yoman-yehudi-app)' }, signal: AbortSignal.timeout(960000) });
        const text = await r.text();
        if (r.status === 200) {
          const j = JSON.parse(text);
          if (typeof j.remark === 'string' && /error|timed out|memory/i.test(j.remark)) throw new Error('remark: ' + j.remark);
          console.log(`  ${new URL(u).host}: ${j.elements.length} elements in ${Date.now() - t0} ms`);
          return j;
        }
        console.log(`  ${new URL(u).host}: HTTP ${r.status} after ${Date.now() - t0} ms`);
      } catch (e: any) { console.log(`  ${new URL(u).host}: ${e?.message ?? e} after ${Date.now() - t0} ms`); }
    }
    console.log(`  all servers failed, waiting ${wait / 1000} s`); await sleep(wait); wait = Math.min(wait * 2, 300000);
  }
  throw new Error('no server answered');
}

it('build places dataset', async () => {
  const all = new Map<string, PoI & { kinds: Set<string> }>();
  for (const { name, q, required } of QUERIES) {
    console.log(name);
    let j: any;
    try { j = await run(q); } catch (e) { if (required) throw e; console.log('  skipped (optional)'); continue; }
    for (const k of KINDS) for (const p of parseOverpass(j, k)) {
      const x = all.get(p.id); if (x) x.kinds.add(k); else all.set(p.id, { ...p, kinds: new Set([k]) });
    }
  }
  const ds: Dataset = packDataset([...all.values()].map(p => ({ ...p, kinds: [...p.kinds] as any })), new Date().toISOString());
  const counts = Object.fromEntries(KINDS.map(k => [k, [...all.values()].filter(p => p.kinds.has(k)).length]));
  console.log('counts', counts);
  // sanity: refuse to replace a good dataset with a much smaller one (partial server answer)
  const file = 'public/places-data.json';
  if (existsSync(file)) {
    const old: Dataset = JSON.parse(readFileSync(file, 'utf8'));
    if (ds.p.length < old.p.length * 0.8) throw new Error(`new dataset too small: ${ds.p.length} vs ${old.p.length}`);
  }
  if (counts.synagogue < 2000) throw new Error('too few synagogues – partial answer?');
  writeFileSync(file, JSON.stringify(ds));
  writeFileSync('places-data-summary.txt', `generated ${ds.generated}\nplaces ${ds.p.length}\n${JSON.stringify(counts)}\nsize ${JSON.stringify(ds).length} bytes\n`);
}, 3 * 3600e3);

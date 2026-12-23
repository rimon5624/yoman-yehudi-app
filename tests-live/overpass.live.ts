// Sends the app's real queries to the real public servers and reports status, time and result counts per kind.
import { it, expect, afterAll } from 'vitest';
import { appendFileSync } from 'node:fs';
// also written to a file → shown as a workflow annotation (readable through the API)
const log0 = console.log;
console.log = (...a: any[]) => { log0(...a); try { appendFileSync('live-results.txt', a.join(' ') + '\n'); } catch { /* ignore */ } };
afterAll(() => { console.log = log0; });
import { OVERPASS, KINDS, DEFAULT_RADIUS, buildCombinedQuery, buildQuery, parseCombined, parseOverpass, overpassRequest } from '../src/services/places';

const PLACES = { 'Haifa': { lat: 32.8184, lon: 34.9885 }, Jerusalem: { lat: 31.778, lon: 35.235 }, 'New York': { lat: 40.6694, lon: -73.9422 } };
const post = async (u: string, q: string) => {
  const t0 = Date.now();
  try {
    const r = await fetch(u, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'YomanYehudi live check (github.com/rimon5624/yoman-yehudi-app)' }, signal: AbortSignal.timeout(60000) });
    const text = await r.text();
    let j: any = null; try { j = JSON.parse(text); } catch { /* not json */ }
    return { status: r.status, ms: Date.now() - t0, j, text: j ? '' : text.slice(0, 300) };
  } catch (e: any) { return { status: 0, ms: Date.now() - t0, j: null, text: String(e?.message ?? e) }; }
};
const counts = (r: Record<string, any[]>) => KINDS.map(k => `${k}=${r[k].length}`).join(' ');

const OVERPASS_TOO = !['maps', 'discover'].includes(process.env.LIVE_ONLY ?? '');
it.runIf(OVERPASS_TOO)('combined query on every server', async () => {
  let ok = 0;
  for (const [name, c] of Object.entries(PLACES)) {
    const q = buildCombinedQuery(c, DEFAULT_RADIUS);
    for (const u of OVERPASS) {
      const r = await post(u, q);
      const line = `${name} | ${new URL(u).host} | HTTP ${r.status} | ${r.ms} ms`;
      if (r.j) { ok++; console.log(`${line} | ${counts(parseCombined(r.j, c, DEFAULT_RADIUS))}${r.j.remark ? ' | remark: ' + r.j.remark : ''}`); }
      else console.log(`${line} | ${r.text}`);
    }
  }
  expect(ok).toBeGreaterThan(0);
});

it.runIf(OVERPASS_TOO)('single-kind queries (main server)', async () => {
  const c = PLACES['Haifa'];
  for (const k of KINDS) {
    const r = await post(OVERPASS[0], buildQuery(k, { around: { ...c, r: DEFAULT_RADIUS[k] * 1000 } }));
    console.log(`single ${k} | HTTP ${r.status} | ${r.ms} ms | ${r.j ? parseOverpass(r.j, k, c).length + ' results' : r.text}`);
  }
});

it.runIf(OVERPASS_TOO)('the app request path (hedged) end to end', async () => {
  const c = PLACES['Haifa'];
  const t0 = Date.now();
  const j = await overpassRequest(buildCombinedQuery(c, DEFAULT_RADIUS));
  const r = parseCombined(j, c, DEFAULT_RADIUS);
  console.log(`hedged | ${Date.now() - t0} ms | ${counts(r)}`);
  console.log('nearest:', KINDS.map(k => `${k}: ${r[k].slice(0, 3).map(p => `${p.name} (${p.dist?.toFixed(1)} km)`).join(', ')}`).join('\n'));
});

it.runIf(OVERPASS_TOO)('area search (Chabad in Thailand)', async () => {
  const t0 = Date.now();
  const r = await post(OVERPASS[0], buildQuery('chabad', { areaId: 3600002067731, center: { lat: 13.75, lon: 100.5 } }));
  console.log(`area chabad TH | HTTP ${r.status} | ${Date.now() - t0} ms | ${r.j ? parseOverpass(r.j, 'chabad').length + ' results' : r.text}`);
});

it('OpenFreeMap: style loads, vector tiles carry Hebrew names (name:he)', async () => {
  const t0 = Date.now();
  const s = await fetch('https://tiles.openfreemap.org/styles/liberty').then(r => r.json());
  const srcUrl = Object.values<any>(s.sources).find(x => x.type === 'vector')?.url;
  const tj = await fetch(srcUrl).then(r => r.json());
  const fields = new Set((tj.vector_layers ?? []).flatMap((l: any) => Object.keys(l.fields ?? {})));
  const symbols = s.layers.filter((l: any) => l.type === 'symbol').length;
  console.log(`openfreemap | style ${Date.now() - t0} ms | ${s.layers.length} layers (${symbols} symbol) | tiles ${srcUrl} | name:he ${fields.has('name:he')} | name:en ${fields.has('name:en')} | glyphs ${s.glyphs}`);
  expect(symbols).toBeGreaterThan(5);
});
it('satellite and terrain tiles answer', async () => {
  for (const u of ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/10/422/612', 'https://tile.opentopomap.org/10/612/422.png']) {
    const r = await fetch(u, { headers: { 'User-Agent': 'YomanYehudi live check' } });
    console.log(`tiles | ${new URL(u).host} | HTTP ${r.status} | ${r.headers.get('content-type')}`);
  }
});

it('OpenFreeMap fonts contain Hebrew glyphs', async () => {
  const s = await fetch('https://tiles.openfreemap.org/styles/liberty').then(r => r.json());
  const fonts = new Set<string>();
  for (const l of s.layers) for (const f of (l.layout?.['text-font'] ?? [])) if (typeof f === 'string') fonts.add(f);
  for (const f of fonts) {
    const u = s.glyphs.replace('{fontstack}', encodeURIComponent(f)).replace('{range}', '1280-1535');
    const r = await fetch(u); const b = await r.arrayBuffer();
    const latin = await fetch(s.glyphs.replace('{fontstack}', encodeURIComponent(f)).replace('{range}', '0-255')).then(x => x.arrayBuffer());
    console.log(`glyphs | ${f} | hebrew range HTTP ${r.status} ${b.byteLength} bytes | latin ${latin.byteLength} bytes`);
  }
});

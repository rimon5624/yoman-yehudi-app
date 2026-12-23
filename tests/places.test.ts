import { describe, it, expect, vi } from 'vitest';
vi.mock('../src/services/platform', () => ({ isNative: () => false }));
import { buildQuery, parseOverpass, parseNominatim, navLinks, distanceKm } from '../src/services/places';

const here = { lat: 31.778, lon: 35.235 };
const fixture = { elements: [
  { type: 'node', id: 1, lat: 31.7790, lon: 35.2350, tags: { amenity: 'place_of_worship', religion: 'jewish', name: 'בית כנסת הגדול', 'addr:street': 'המלך ג׳ורג׳', 'addr:housenumber': '56', 'addr:city': 'ירושלים', website: 'www.example.org', denomination: 'orthodox' } },
  { type: 'way', id: 2, center: { lat: 31.7900, lon: 35.2100 }, tags: { amenity: 'place_of_worship', religion: 'jewish', name: 'Beit Chabad Rechavia', phone: '+972-2-1234567' } },
  { type: 'node', id: 3, tags: { name: 'no coordinates' } },
  { type: 'node', id: 4, lat: 31.7790, lon: 35.2350, tags: { amenity: 'place_of_worship', religion: 'jewish', name: 'בית כנסת הגדול' } }, // duplicate (node + building)
  { type: 'node', id: 5, lat: 31.7700, lon: 35.2300, tags: { amenity: 'place_of_worship', religion: 'jewish' } },
] };

describe('places (OpenStreetMap)', () => {
  it('builds Overpass queries for each kind, around a point or inside an area', () => {
    const q = buildQuery('synagogue', { around: { lat: 31.778, lon: 35.235, r: 3000 } });
    expect(q).toContain('[out:json]');
    expect(q).toContain('nwr["amenity"="place_of_worship"]["religion"="jewish"](around:3000,31.77800,35.23500);');
    expect(q).toContain('out center tags');
    const c = buildQuery('chabad', { areaId: 3600001473946, center: here });
    expect(c.startsWith('[out:json][timeout:25];area(3600001473946)->.a;')).toBe(true);
    expect(c).toContain('(area.a)');
    expect(buildQuery('mikveh', { around: { ...here, r: 5000 } })).toContain('["amenity"="mikveh"]');
    expect(buildQuery('kosher', { around: { ...here, r: 5000 } })).toContain('["diet:kosher"~"^(yes|only)$"]');
    // every selector starts with an indexed tag – no regex-only scans over all objects (that was the slow part)
    for (const k of ['synagogue', 'mikveh', 'kelim', 'chabad', 'kosher'] as const)
      for (const s of buildQuery(k, { around: { ...here, r: 5000 } }).match(/nwr\[[^\]]+\]/g)!) expect(s).not.toMatch(/^nwr\["name"/);
  });
  it('parses nodes and ways (center), skips missing coordinates, dedupes, sorts by distance', () => {
    const l = parseOverpass(fixture, 'synagogue', here);
    expect(l.map(p => p.id)).toEqual(['node/1', 'node/5', 'way/2']);
    expect(l[0].address).toBe('המלך ג׳ורג׳ 56, ירושלים');
    expect(l[0].website).toBe('https://www.example.org');
    expect(l[1].name).toBe('בית כנסת'); // unnamed → generic name
    expect(l[2].phone).toBe('+972-2-1234567');
    expect(l[0].dist!).toBeCloseTo(0.111, 2);
  });
  it('vessel mikvaot (tevilat kelim): own query and tab, excluded from the regular mikvaot list', () => {
    expect(buildQuery('kelim', { around: { ...here, r: 3000 } })).toContain('nwr["mikveh"]');
    const j = { elements: [
      { type: 'node', id: 7, lat: 31.78, lon: 35.22, tags: { amenity: 'mikveh', name: 'מקווה כלים – רחביה' } },
      { type: 'node', id: 8, lat: 31.79, lon: 35.22, tags: { amenity: 'mikveh', name: 'מקווה נשים' } },
      { type: 'node', id: 9, lat: 31.79, lon: 35.23, tags: { amenity: 'mikveh', mikveh: 'kelim' } },
    ] };
    expect(parseOverpass(j, 'kelim', here).map(p => p.id).sort()).toEqual(['node/7', 'node/9']);
    expect(parseOverpass(j, 'kelim', here).find(p => p.id === 'node/9')!.name).toBe('מקווה כלים');
    expect(parseOverpass(j, 'mikveh', here).map(p => p.id)).toEqual(['node/8']);
  });
  it('Chabad: keeps only Chabad-named / Chabad-denomination places', () => {
    expect(parseOverpass(fixture, 'chabad', here).map(p => p.name)).toEqual(['Beit Chabad Rechavia']);
  });
  it('Nominatim: countries/regions search the whole area (OSM area id), cities by radius', () => {
    const r = parseNominatim([
      { display_name: 'ประเทศไทย Thailand', lat: '14.8', lon: '100.8', osm_type: 'relation', osm_id: 2067731, addresstype: 'country' },
      { display_name: 'Paris, France', lat: '48.85', lon: '2.35', osm_type: 'relation', osm_id: 7444, addresstype: 'city' },
    ]);
    expect(r[0]).toMatchObject({ country: true, areaId: 3602067731 });
    expect(r[1]).toMatchObject({ country: false, areaId: undefined });
  });
  it('navigation links', () => {
    const l = navLinks({ lat: 31.7, lon: 35.2 });
    expect(l.waze).toBe('https://waze.com/ul?ll=31.7,35.2&navigate=yes');
    expect(l.google).toBe('https://www.google.com/maps/dir/?api=1&destination=31.7,35.2');
    const d = distanceKm({ lat: 31.778, lon: 35.235 }, { lat: 32.0853, lon: 34.7818 }); // Jerusalem Old City → Tel Aviv ≈ 55 km
    expect(d).toBeGreaterThan(53); expect(d).toBeLessThan(57);
  });
});

import { buildCombinedQuery, parseCombined, overpassRequest, OVERPASS, cacheKey, cacheGet, cachePut, DEFAULT_RADIUS } from '../src/services/places';

describe('faster place searches', () => {
  it('one combined query for all tabs, each kind with its own radius', () => {
    const q = buildCombinedQuery(here, DEFAULT_RADIUS);
    expect(q).toContain('(around:3000,31.77800,35.23500)');   // synagogues 3 km
    expect(q).toContain('(around:50000,31.77800,35.23500)');  // chabad 50 km
    expect(q).toContain('diet:kosher');
    expect(q).toContain('out center tags qt');
    expect((q.match(/nwr\["amenity"="mikveh"\]\(around:15000/g) ?? []).length).toBe(1); // duplicates removed
  });
  it('splits the combined answer into kinds and keeps each kind within its radius', () => {
    const j = { elements: [
      { type: 'node', id: 1, lat: 31.779, lon: 35.235, tags: { amenity: 'place_of_worship', religion: 'jewish', name: 'בית חב״ד העיר' } },  // synagogue + chabad
      { type: 'node', id: 2, lat: 31.90, lon: 35.235, tags: { amenity: 'place_of_worship', religion: 'jewish', name: 'רחוק' } },         // 13 km: beyond 3 km
      { type: 'node', id: 3, lat: 31.78, lon: 35.236, tags: { amenity: 'restaurant', 'diet:kosher': 'only', name: 'פיצה' } },
      { type: 'node', id: 4, lat: 31.78, lon: 35.237, tags: { amenity: 'restaurant', 'diet:kosher': 'no', name: 'לא כשר' } },
    ] };
    const r = parseCombined(j, here, DEFAULT_RADIUS);
    expect(r.synagogue.map(p => p.id)).toEqual(['node/1']);
    expect(r.chabad.map(p => p.id)).toEqual(['node/1']);
    expect(r.kosher.map(p => p.name)).toEqual(['פיצה']);
    expect(r.mikveh).toEqual([]);
  });
  it('hedged request: a slow first server does not hold the answer back', async () => {
    vi.useFakeTimers();
    const hits: string[] = [];
    vi.stubGlobal('window', { setTimeout: (f: any, ms: number) => setTimeout(f, ms) });
    vi.stubGlobal('fetch', (u: string, o: any) => { hits.push(u); return new Promise((res, rej) => {
      const delay = u === OVERPASS[0] ? 20000 : 100;
      const t = setTimeout(() => res({ ok: true, json: async () => ({ elements: [{ id: u }] }) }), delay);
      o.signal?.addEventListener('abort', () => { clearTimeout(t); rej(new Error('aborted')); });
    }); });
    const p = overpassRequest('q', 3500);
    await vi.advanceTimersByTimeAsync(3700);
    const j = await p;
    expect(j.elements[0].id).toBe(OVERPASS[1]);
    expect(hits).toEqual([OVERPASS[0], OVERPASS[1]]);
    vi.useRealTimers(); vi.unstubAllGlobals();
  });
  it('hedged request: a failing server moves on immediately; overload remark counts as failure', async () => {
    const hits: string[] = [];
    vi.stubGlobal('window', { setTimeout: (f: any, ms: number) => setTimeout(f, ms) });
    vi.stubGlobal('fetch', async (u: string) => { hits.push(u);
      if (u === OVERPASS[0]) return { ok: false, status: 429 };
      if (u === OVERPASS[1]) return { ok: true, json: async () => ({ remark: 'runtime error: Query timed out', elements: [] }) };
      return { ok: true, json: async () => ({ elements: [{ id: 'third' }] }) }; });
    const j = await overpassRequest('q', 10000);
    expect(j.elements[0].id).toBe('third');
    expect(hits.length).toBe(3);
    vi.unstubAllGlobals();
  });
  it('results are cached on the device (rounded location, per kind and radius)', () => {
    const store: Record<string, string> = {};
    vi.stubGlobal('localStorage', { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } });
    const k = cacheKey('mikveh', { lat: 31.7781, lon: 35.2349 }, 15);
    expect(k).toBe(cacheKey('mikveh', { lat: 31.7799, lon: 35.2321 }, 15)); // ~1 km cell
    cachePut(k, [{ id: 'node/1', kind: 'mikveh', name: 'מקווה', lat: 1, lon: 2 }]);
    expect(cacheGet(k)!.list[0].name).toBe('מקווה');
    expect(cacheGet(cacheKey('mikveh', { lat: 31.7781, lon: 35.2349 }, 40))).toBeNull();
    vi.unstubAllGlobals();
  });
});

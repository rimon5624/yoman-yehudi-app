import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import type { Dataset } from '../src/services/placesData';

const kv = new Map<string, any>();
vi.mock('../src/data/db', () => ({ getKV: async (k: string) => kv.get(k), setKV: async (k: string, v: any) => { kv.set(k, structuredClone(v)); } }));
const set = (generated: string, n: number, name = 'מקום'): Dataset => ({ v: 2, generated, p: Array.from({ length: n }, (_, i) => ['n' + i, 1, 3177800 + i, 3523500, name + i]) as any });
let copies: Map<string, string>, remote: Record<string, any>, asked: string[], online: boolean;
beforeEach(() => {
  kv.clear(); copies = new Map(); asked = []; online = true; vi.resetModules();
  vi.stubGlobal('caches', { open: async () => ({ match: async (u: string) => copies.has(u) ? new Response(copies.get(u)) : undefined, put: async (u: string, r: Response) => { copies.set(u, await r.text()); } }) });
  vi.stubGlobal('fetch', async (u: string) => {
    if (u.startsWith('./')) return new Response(JSON.stringify(u.includes('overture') ? set('2026-12-01', 5) : set('2026-12-01', 10)));
    asked.push(u.split('/').pop()!); if (!online) throw new Error('offline');
    const o = remote[u.split('/').pop()!]; return o ? new Response(JSON.stringify(o)) : new Response('', { status: 404 });
  });
});
const load = async () => ({ ...await import('../src/services/placesData'), ...await import('../src/services/placesRefresh') });
const publish = async (osm: Dataset, ov: Dataset) => { const { digest } = await load(); const m = async (d: Dataset) => ({ generated: d.generated, hash: await digest(d), n: d.p.length }); remote = { 'places-data.json': osm, 'places-overture.json': ov, 'places-meta.json': { osm: await m(osm), overture: await m(ov) } }; };

describe('places refresh without a new app version', () => {
  it('downloads only the changed file, uses it at once and after a restart, and does not ask again for a week', async () => {
    await publish(set('2026-12-27', 12, 'חדש'), set('2026-12-27', 5));       // the second one: new date, same places
    const m = await load(); const r = await m.refreshPlaces(['osm', 'overture']);
    expect(r.state).toBe('updated'); expect(asked).toEqual(['places-meta.json', 'places-data.json']);
    expect((await m.loadDataset('osm'))!.all).toHaveLength(12);
    expect((await m.refreshPlaces(['osm', 'overture'])).state).toBe('fresh'); expect(asked).toHaveLength(2);
    vi.resetModules(); expect((await (await load()).loadDataset('osm'))!.all[0].row[4]).toBe('חדש0');
  });
  it('offline or a broken file: keeps what is there and tries again next time', async () => {
    await publish(set('2026-12-27', 12), set('2026-12-27', 5)); const m = await load();
    online = false; expect((await m.refreshPlaces(['osm'])).state).toBe('failed');
    online = true; const good = remote['places-data.json']; remote['places-data.json'] = set('2026-12-27', 12, 'אחר');
    expect((await m.refreshPlaces(['osm'])).state).toBe('failed'); expect((await m.loadDataset('osm'))!.all).toHaveLength(10); expect(copies.size).toBe(0);
    remote['places-data.json'] = good; expect((await m.refreshPlaces(['osm'])).state).toBe('updated');
  });
  it('a file that lost most of its places is refused; an older one is not a refresh', async () => {
    await publish(set('2026-12-27', 3), set('2026-11-01', 9)); const m = await load();
    expect((await m.refreshPlaces(['osm'])).state).toBe('failed'); expect((await m.refreshPlaces(['overture'])).state).toBe('same');
  });
  it('an app update with a newer file wins over the old copy; weekly limit', async () => {
    const m = await load();
    expect(m.newer(set('2026-12-27', 1), set('2026-12-20', 2))!.p).toHaveLength(1); expect(m.newer(set('2026-12-01', 1), set('2026-12-20', 2))!.p).toHaveLength(2);
    expect(m.isDue(undefined, 1e12)).toBe(true); expect(m.isDue(1e12 - 6 * 864e5, 1e12)).toBe(false); expect(m.isDue(1e12 - 7 * 864e5, 1e12)).toBe(true);
  });
  it('the published index matches the shipped files', async () => {
    const { digest } = await load(); const meta = JSON.parse(fs.readFileSync('public/places-meta.json', 'utf8'));
    for (const [k, f] of [['osm', 'places-data'], ['overture', 'places-overture']]) expect(meta[k].hash).toBe(await digest(JSON.parse(fs.readFileSync(`public/${f}.json`, 'utf8'))));
  });
});

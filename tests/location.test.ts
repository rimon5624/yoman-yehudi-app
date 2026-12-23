// Location service: permission handling, fallback from a quick low-power fix to GPS, error classes, caching.
import { describe, it, expect, vi, beforeEach } from 'vitest';

let native = true;
vi.mock('../src/services/platform', () => ({ isNative: () => native }));
const calls: any[] = [];
let perm = { location: 'granted', coarseLocation: 'granted' };
let behaviour: ((o: any) => any)[] = [];
vi.mock('@capacitor/geolocation', () => ({
  Geolocation: {
    checkPermissions: async () => perm,
    requestPermissions: async () => perm,
    getCurrentPosition: async (o: any) => { calls.push(o); const f = behaviour.shift(); if (!f) throw new Error('no fix'); return f(o); },
  },
}));

const fix = (lat = 31.77, lon = 35.21) => () => ({ coords: { latitude: lat, longitude: lon, accuracy: 30, altitude: 800 }, timestamp: Date.now() });

describe('location service', () => {
  beforeEach(async () => { vi.resetModules(); calls.length = 0; perm = { location: 'granted', coarseLocation: 'granted' }; native = true; });
  it('falls back from a quick cached fix to high-accuracy GPS', async () => {
    behaviour = [() => { throw Object.assign(new Error('Timeout expired'), { code: 3 }); }, fix()];
    const { getLocation } = await import('../src/services/location');
    const r = await getLocation(0);
    expect(r.ok).toBe(true);
    expect(calls.map(c => c.enableHighAccuracy)).toEqual([false, true]);
  });
  it('denied permission → "denied", no position request', async () => {
    perm = { location: 'denied', coarseLocation: 'denied' };
    const { getLocation } = await import('../src/services/location');
    const r = await getLocation(0);
    expect(r).toEqual({ ok: false, error: 'denied' });
    expect(calls.length).toBe(0);
  });
  it('location services off → "off" (stops retrying)', async () => {
    behaviour = [() => { throw new Error('location disabled'); }, fix()];
    const { getLocation } = await import('../src/services/location');
    expect(await getLocation(0)).toEqual({ ok: false, error: 'off' });
    expect(calls.length).toBe(1);
  });
  it('approximate-only permission is enough; result is cached and concurrent callers share one request', async () => {
    perm = { location: 'denied', coarseLocation: 'granted' };
    behaviour = [fix()];
    const { getLocation } = await import('../src/services/location');
    const [a, b] = await Promise.all([getLocation(0), getLocation(0)]);
    expect(a.ok && b.ok).toBe(true);
    expect(calls.length).toBe(1);
    const c = await getLocation(60000);
    expect(c.ok).toBe(true);
    expect(calls.length).toBe(1); // served from cache
  });
  it('web: navigator.geolocation with the same fallback', async () => {
    native = false;
    const seq: any[] = [];
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition: (ok: any, err: any, o: any) => { seq.push(o.enableHighAccuracy); if (seq.length === 1) err({ code: 2, message: 'unavailable' }); else ok({ coords: { latitude: 1, longitude: 2, accuracy: 5, altitude: null }, timestamp: 1 }); } } });
    const { getLocation } = await import('../src/services/location');
    const r = await getLocation(0);
    expect(r.ok).toBe(true);
    expect(seq).toEqual([false, true]);
    vi.unstubAllGlobals();
  });
  it('a GPS fix near a listed city becomes "my location (near …)" with its candle-lighting custom', async () => {
    vi.doMock('../src/ui/ui', () => ({ Sheet: () => null, Field: () => null, Toggle: () => null }));
    vi.doMock('../src/data/db', () => ({ getAll: async () => [], put: async () => { }, del: async () => { }, getKV: async () => undefined, setKV: async () => { }, clearAll: async () => { }, dumpAll: async () => ({}), restoreAll: async () => { }, bulkPut: async () => { } }));
    const { placeFromFix } = await import('../src/ui/PlacePicker');
    const p = placeFromFix(31.778, 35.235, null);
    expect(p.name).toContain('ירושלים');
    expect(p.candleMins).toBe(40);
  });
});

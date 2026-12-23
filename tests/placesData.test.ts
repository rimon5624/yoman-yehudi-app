import { describe, it, expect } from 'vitest';
import { packDataset, unpack, nearFrom, inBox } from '../src/services/placesData';
import { parseNominatim, type PoI, type PlaceKind } from '../src/services/places';

const P = (id: string, kinds: PlaceKind[], lat: number, lon: number, name: string, extra: Partial<PoI> = {}) => ({ id, kind: kinds[0], kinds, lat, lon, name, ...extra });
const list = [
  P('node/1', ['synagogue', 'chabad'], 31.7800, 35.2210, 'בית חב״ד לדוגמה', { phone: '08-1234567' }),
  P('way/2', ['synagogue'], 31.7900, 35.2250, 'בית כנסת אוהל משה', { address: 'הרצל 1, ירושלים' }),
  P('node/3', ['mikveh'], 31.8500, 35.2250, 'מקווה'),
  P('node/4', ['kosher'], 13.7563, 100.5018, 'Kosher Bangkok', { cuisine: 'israeli' }),
  P('relation/5', ['synagogue'], -16.5, 179.9, 'Fiji', {}),
  P('node/6', ['synagogue'], -16.5, -179.9, 'Fiji east', {}),
];
const all = unpack(packDataset(list, '2026-10-29T00:00:00Z'));

describe('on-device places dataset', () => {
  it('pack/unpack keeps ids, kinds, coordinates (≈1 m) and fields', () => {
    expect(all[0].id).toBe('node/1'); expect(all[1].id).toBe('way/2'); expect(all[4].id).toBe('relation/5');
    expect(Math.abs(all[0].lat - 31.78)).toBeLessThan(1e-5);
    const p = nearFrom(all, 'synagogue', { lat: 31.78, lon: 35.221 }, 3);
    expect(p.map(x => x.name)).toEqual(['בית חב״ד לדוגמה', 'בית כנסת אוהל משה']);
    expect(p[0].phone).toBe('08-1234567'); expect(p[1].address).toBe('הרצל 1, ירושלים'); expect(p[0].kind).toBe('synagogue');
    expect(nearFrom(all, 'chabad', { lat: 31.78, lon: 35.221 }, 3).length).toBe(1);
  });
  it('radius is a real distance, not the box', () => {
    expect(nearFrom(all, 'mikveh', { lat: 31.78, lon: 35.221 }, 7).length).toBe(0);  // ~7.8 km away
    expect(nearFrom(all, 'mikveh', { lat: 31.78, lon: 35.221 }, 8).length).toBe(1);
  });
  it('country bounding box (incl. one crossing the antimeridian)', () => {
    expect(inBox(all, 'kosher', [5.6, 20.5, 97.3, 105.6]).map(x => x.name)).toEqual(['Kosher Bangkok']);
    expect(inBox(all, 'synagogue', [-21, -12, 176, -178]).length).toBe(2);
  });
  it('geocoder bounding box is parsed', () => {
    const [g] = parseNominatim([{ display_name: 'Thailand', lat: '14', lon: '100', addresstype: 'country', osm_type: 'relation', osm_id: 1, boundingbox: ['5.6', '20.5', '97.3', '105.6'] }]);
    expect(g.box).toEqual([5.6, 20.5, 97.3, 105.6]);
  });
});

import { mergePlaces as mp } from '../src/services/placesData';
describe('merging keeps neighbours apart', () => {
  const at = (id: string, name: string, lat: number, lon: number) => ({ id, kind: 'kosher' as const, name, lat, lon, src: ['osm' as const] });
  it('two different places 30 m apart stay two; same place in two languages merges', () => {
    expect(mp([[at('a', 'Square Kosher Cafe', 31.7790, 35.2340)], [at('b', 'Joe Steakhouse', 31.7792, 35.2342)]]).length).toBe(2);
    expect(mp([[at('a', 'בית הכנסת הגדול', 31.77900, 35.23500)], [at('b', 'Great Synagogue', 31.77902, 35.23498)]]).length).toBe(1);
    expect(mp([[at('a', "Max's Kosher Grill", 38.9, -77.03)], [at('b', 'Maxs Kosher Grill', 38.9005, -77.0302)]]).length).toBe(1);
  });
});

import { parseContactDate } from '../src/services/contacts';
describe('contact dates', () => {
  it('formats Android contacts use', () => {
    expect(parseContactDate('1990-03-15')).toEqual({ date: '1990-03-15' });
    expect(parseContactDate('19900315')).toEqual({ date: '1990-03-15' });
    expect(parseContactDate('--03-15')).toEqual({ noYear: '03-15' });
    expect(parseContactDate('15/3/1990')).toEqual({ date: '1990-03-15' });
    expect(parseContactDate('sometime')).toBeNull();
  });
});

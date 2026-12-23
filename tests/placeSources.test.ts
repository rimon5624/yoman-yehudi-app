import { describe, it, expect } from 'vitest';
import { parseGoogle, parseFoursquare, verifyHit, queryText } from '../src/services/placeSources';
import { mergePlaces, unpack, nearFrom } from '../src/services/placesData';

const c = { lat: 38.9, lon: -77.03 };
describe('online hits are confirmed or marked suspect', () => {
  it('Foursquare: kosher category or name confirms; a tip-only hit is suspect', () => {
    const r = parseFoursquare({ results: [
      { fsq_place_id: 'a', name: 'Char Bar', latitude: 38.9, longitude: -77.03, categories: [{ name: 'Kosher Restaurant' }] },
      { fsq_place_id: 'b', name: 'Max\'s Kosher Grill', latitude: 38.9, longitude: -77.03, categories: [{ name: 'Burger Joint' }] },
      { fsq_place_id: 'c', name: 'Joe\'s Steakhouse', latitude: 38.9, longitude: -77.03, categories: [{ name: 'Steakhouse' }] },
      { fsq_place_id: 'd', name: 'Kosher-style Deli', latitude: 38.9, longitude: -77.03, categories: [{ name: 'Deli' }] },
    ] }, 'kosher', c);
    expect(r[0].suspect).toBeFalsy(); expect(r[0].why).toContain('Kosher Restaurant');
    expect(r[1].suspect).toBeFalsy(); expect(r[1].why).toContain('Kosher');
    expect(r[2].suspect).toBe(true); expect(r[2].why).toContain('Foursquare');
    expect(r[3].suspect).toBe(true);
  });
  it('Google: synagogue type confirms, plain hit is suspect; Hebrew names confirm', () => {
    const g = parseGoogle({ places: [
      { id: '1', displayName: { text: 'Adas Israel' }, location: { latitude: 38.9, longitude: -77.05 }, types: ['synagogue', 'place_of_worship'] },
      { id: '2', displayName: { text: 'Community Center' }, location: { latitude: 38.9, longitude: -77.05 }, types: ['community_center'] },
    ] }, 'synagogue', c);
    expect(g[0].suspect).toBeFalsy(); expect(g[1].suspect).toBe(true);
    expect(verifyHit('kosher', { id: 'x', kind: 'kosher', name: 'פיצה כשרה למהדרין', lat: 0, lon: 0 }, 'Google', ['restaurant']).suspect).toBeFalsy();
  });
  it('a suspect hit confirmed by another source is no longer suspect', () => {
    const sus = { id: 'google:1', kind: 'kosher' as const, name: 'Char Bar', lat: 38.9, lon: -77.03, src: ['google' as const], suspect: true, why: 'x' };
    const ok = { id: 'node/1', kind: 'kosher' as const, name: 'Char Bar', lat: 38.90001, lon: -77.03, src: ['osm' as const], why: 'מסומן "כשר בלבד" ב-OpenStreetMap' };
    const m = mergePlaces([[sus], [ok]], c);
    expect(m.length).toBe(1); expect(m[0].suspect).toBeFalsy(); expect(m[0].why).toContain('OpenStreetMap');
  });
  it('on-device kosher places explain why; "kosher-style" names are suspect', () => {
    const all = unpack({ v: 2, generated: '', p: [['n1', 16, 3890000, -7703000, 'Kosher-style Deli'], ['n2', 16, 3890000, -7703010, 'Shouk', '', '', '', '', '', '', '', 'restaurant', '1']] } as any, 'osm');
    const r = nearFrom(all, 'kosher', c, 5);
    expect(r.find(p => p.name === 'Shouk')!.why).toContain('כשר בלבד');
    expect(r.find(p => p.name.startsWith('Kosher-style'))!.suspect).toBe(true);
  });
  it('query words', () => {
    expect(queryText('kosher', true)).toBe('מסעדה כשרה'); expect(queryText('synagogue', false)).toBe('synagogue');
  });
});

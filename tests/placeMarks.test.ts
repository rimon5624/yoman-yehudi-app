import { describe, it, expect } from 'vitest';
import { applyMarks, findMark, sameName, metres, type PlaceMark } from '../src/services/placeMarks';
import type { PoI } from '../src/services/places';

const p = (id: string, name: string, lat: number, lon: number, extra: Partial<PoI> = {}): PoI => ({ id, kind: 'kosher', name, lat, lon, ...extra });
const mark = (x: PoI, m: Partial<PlaceMark>): PlaceMark => ({ id: x.id, kind: x.kind, name: x.name, lat: x.lat, lon: x.lon, at: 1, ...m });

describe('place marks', () => {
  const a = p('osm/n1', 'Kosher Grill', 31.77800, 35.23500, { suspect: true });
  const b = p('fsq/9', 'Café Neighbour', 31.77801, 35.23501);            // ~1.5 m away, different place
  const a2 = p('google/x', 'Kosher Grill Jerusalem', 31.77812, 35.23505); // same place from another source, ~14 m
  it('distance helper', () => expect(Math.round(metres(a, a2))).toBe(14));
  it('names', () => {
    expect(sameName('Kosher Grill', 'Kosher Grill Jerusalem')).toBe(true);
    expect(sameName('בית חב״ד רחביה', 'בית חבד רחביה')).toBe(true);
    expect(sameName('Kosher Grill', 'Café Neighbour')).toBe(false);
  });
  it('matches by id, or nearby with a similar name – never a neighbour in the same building', () => {
    const marks = [mark(a, { mark: 'hidden' })];
    expect(findMark(a, marks)).toBeTruthy();
    expect(findMark(a2, marks)).toBeTruthy();
    expect(findMark(b, marks)).toBeUndefined();
  });
  it('verified clears "suspect", hidden splits off, favourites first', () => {
    const r1 = applyMarks([b, a], [mark(a, { mark: 'verified', fav: true })]);
    expect(r1.shown.map(x => x.id)).toEqual(['osm/n1', 'fsq/9']);
    expect(r1.shown[0].suspect).toBe(false);
    expect(r1.shown[0].verified).toBe(true);
    const r2 = applyMarks([a, b], [mark(b, { mark: 'hidden' })]);
    expect(r2.hidden.map(x => x.id)).toEqual(['fsq/9']);
    expect(r2.shown[0].suspect).toBe(true);
  });
});

// Strict syntax check of every Overpass QL query the app sends (the live servers are not reachable from the
// development machine, and the mocked UI test does not parse queries – an unescaped quote in "חב"ד" once turned
// every query into a parse error on the real server).
import { describe, it, expect } from 'vitest';
import { buildQuery, buildCombinedQuery, DEFAULT_RADIUS, KINDS, qs, matchesKind } from '../src/services/places';

/** Parser for the Overpass QL subset the app uses. Returns the regex values found; throws on any syntax error. */
export function parseQL(q: string): string[] {
  let i = 0; const regexes: string[] = [];
  const err = (m: string) => { throw new Error(`${m} at ${i}: …${q.slice(i, i + 40)}`); };
  const lit = (s: string) => { if (q.startsWith(s, i)) { i += s.length; return true; } return false; };
  const must = (s: string) => { if (!lit(s)) err(`expected ${s}`); };
  const num = () => { const m = /^-?\d+(\.\d+)?/.exec(q.slice(i)); if (!m) err('number'); i += m![0].length; return +m![0]; };
  const str = () => { must('"'); let s = ''; while (i < q.length && q[i] !== '"') { if (q[i] === '\\') { s += q[i + 1]; i += 2; } else s += q[i++]; } must('"'); return s; };
  must('[out:json]'); must('[timeout:'); num(); must(']'); must(';');
  let area = false;
  if (lit('area(')) { num(); must(')->.a;'); area = true; }
  must('(');
  while (lit('nwr')) {
    let filters = 0;
    while (lit('[')) {
      str(); filters++;
      if (lit('=')) str(); else if (lit('~')) { const r = str(); new RegExp(r); regexes.push(r); lit(',i'); }
      must(']');
    }
    if (!filters) err('selector without tag filter');
    if (lit('(around:')) { const r = num(); must(','); const la = num(); must(','); const lo = num(); must(')'); if (r <= 0 || Math.abs(la) > 90 || Math.abs(lo) > 180) err('bad around'); }
    else if (area && lit('(area.a)')) { /* ok */ } else err('missing spatial filter');
    must(';');
  }
  must(');'); must('out center tags qt '); num(); must(';');
  if (i !== q.length) err('trailing text');
  return regexes;
}

const here = { lat: 31.78, lon: 35.22 };
describe('Overpass queries are valid QL', () => {
  it('rejects the old bug (a raw double quote inside a string)', () => {
    expect(() => parseQL('[out:json][timeout:25];(nwr["name"~"חב"ד",i](around:1000,31,34););out center tags qt 5;')).toThrow();
  });
  it('every kind, near me and inside an area', () => {
    for (const k of KINDS) {
      parseQL(buildQuery(k, { around: { ...here, r: 5000 } }));
      parseQL(buildQuery(k, { areaId: 3600001473946, center: here }));
    }
  });
  it('the combined query (default and custom radii)', () => {
    const rx = parseQL(buildCombinedQuery(here, DEFAULT_RADIUS));
    expect(rx.length).toBeGreaterThan(3);
    parseQL(buildCombinedQuery(here, { synagogue: 1, mikveh: 40, kelim: 25, chabad: 200, kosher: 2 }));
  });
  it('string escaping', () => {
    expect(qs('a"b\\c')).toBe('"a\\"b\\\\c"');
    expect(parseQL(`[out:json][timeout:25];(nwr["name"~${qs('חב"ד')},i](around:1000,31,34););out center tags qt 5;`)).toEqual(['חב"ד']);
  });
  it('Chabad spelling variants are still recognised', () => {
    for (const n of ['בית חב"ד', 'בית חב״ד', 'חבד ירושלים', "חב'ד", 'Chabad of Bangkok'])
      expect(matchesKind('chabad', { amenity: 'place_of_worship', religion: 'jewish', name: n })).toBe(true);
    expect(matchesKind('chabad', { amenity: 'place_of_worship', religion: 'jewish', name: 'חבורת תורה' })).toBe(false);
  });
});

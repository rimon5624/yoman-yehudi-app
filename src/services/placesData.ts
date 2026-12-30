// On-device datasets of Jewish places worldwide, shipped with the app, rebuilt weekly by CI and refreshed from
// the public repository when the places screen is opened (placesRefresh.ts):
//   places-data.json     – OpenStreetMap (ODbL)
//   places-overture.json – Overture Maps places (CDLA-Permissive-2.0), much better coverage of businesses
// Searching them is instant and works offline; online sources (live OSM, Google, Foursquare) are optional extras.
import { KINDS, distanceKm, KIND_NAME_RE, NOT_KOSHER_RE, type PlaceKind, type PoI, type PlaceSource } from './places';

/** Row: [id, kinds bitmask, lat×1e5, lon×1e5, name, address, phone, website, email, denomination, opening, cuisine, category, kosherOnly("1")] */
export type Row = [string, number, number, number, string, ...string[]];
export interface Dataset { v: 1 | 2; generated: string; source?: string; p: Row[] }
const FIELDS = ['address', 'phone', 'website', 'email', 'denomination', 'opening', 'cuisine', 'cat'] as const;
const short = (id: string) => id.replace(/^node\//, 'n').replace(/^way\//, 'w').replace(/^relation\//, 'r');
const long = (id: string) => /^[nwr]\d+$/.test(id) ? id.replace(/^n/, 'node/').replace(/^w/, 'way/').replace(/^r/, 'relation/') : id;

export function packDataset(list: (PoI & { kinds: PlaceKind[] })[], generated: string): Dataset {
  const p = list.map(x => {
    const mask = x.kinds.reduce((m, k) => m | (1 << KINDS.indexOf(k)), 0);
    const row: any[] = [short(x.id), mask, Math.round(x.lat * 1e5), Math.round(x.lon * 1e5), x.name, ...FIELDS.map(f => x[f] ?? ''), x.kosherOnly ? '1' : ''];
    while (row.length > 5 && row[row.length - 1] === '') row.pop();
    return row as Row;
  });
  return { v: 2, generated, p };
}

export interface Place0 { id: string; mask: number; lat: number; lon: number; row: Row; src: PlaceSource }
export function unpack(ds: Dataset, src: PlaceSource = 'osm'): Place0[] {
  return ds.p.map(r => ({ id: (src === 'osm' ? '' : src + ':') + long(r[0]), mask: r[1], lat: r[2] / 1e5, lon: r[3] / 1e5, row: r, src }));
}
function toPoI(x: Place0, kind: PlaceKind, from?: { lat: number; lon: number }): PoI {
  const p: PoI = { id: x.id, kind, name: x.row[4], lat: x.lat, lon: x.lon, src: [x.src] };
  FIELDS.forEach((f, i) => { const v = x.row[5 + i]; if (v) (p as any)[f] = v; });
  if (x.row[5 + FIELDS.length] === '1') p.kosherOnly = true;
  if (kind === 'kosher') {
    if (NOT_KOSHER_RE.test(p.name)) { p.suspect = true; p.why = `השם "${p.name}" – לא בהכרח כשר`; }
    else if (x.src === 'overture') p.why = /kosher/i.test(p.cat ?? '') ? `קטגוריה ב-Overture: ${p.cat!.replace(/_/g, ' ')}` : KIND_NAME_RE.kosher.test(p.name) ? 'השם כולל "כשר" (Overture)' : 'מסווג ככשר ב-Overture';
    else p.why = p.kosherOnly ? 'מסומן "כשר בלבד" ב-OpenStreetMap' : KIND_NAME_RE.kosher.test(p.name) && !p.cat ? 'השם כולל "כשר"' : 'מסומן כשר ב-OpenStreetMap';
  }
  if (from) p.dist = distanceKm(from, p);
  return p;
}

/** Places of a kind within `rKm` of a point, nearest first. */
export function nearFrom(all: Place0[], kind: PlaceKind, c: { lat: number; lon: number }, rKm: number): PoI[] {
  const bit = 1 << KINDS.indexOf(kind);
  const dLat = rKm / 111, dLon = rKm / (111 * Math.max(0.05, Math.cos(c.lat * Math.PI / 180)));
  const out: PoI[] = [];
  for (const x of all) {
    if (!(x.mask & bit) || Math.abs(x.lat - c.lat) > dLat || Math.abs(x.lon - c.lon) > dLon) continue;
    const p = toPoI(x, kind, c); if (p.dist! <= rKm) out.push(p);
  }
  return out.sort((a, b) => a.dist! - b.dist!);
}
/** Places of a kind inside a bounding box [south, north, west, east] (a country or region from the geocoder). */
export function inBox(all: Place0[], kind: PlaceKind, box: [number, number, number, number], from?: { lat: number; lon: number }): PoI[] {
  const bit = 1 << KINDS.indexOf(kind);
  const [s, n, w, e] = box; const wrap = w > e; // crosses the antimeridian
  const out = all.filter(x => (x.mask & bit) && x.lat >= s && x.lat <= n && (wrap ? (x.lon >= w || x.lon <= e) : (x.lon >= w && x.lon <= e))).map(x => toPoI(x, kind, from));
  return from ? out.sort((a, b) => a.dist! - b.dist!) : out.sort((a, b) => a.name.localeCompare(b.name, 'he'));
}

export interface LoadedSet { all: Place0[]; generated: string; source: PlaceSource; hash: string }
type SetName = 'osm' | 'overture';
const loaded = new Map<string, Promise<LoadedSet | null>>();
const FILES: Record<SetName, string> = { osm: './places-data.json', overture: './places-overture.json' };

// A newer copy downloaded by placesRefresh.ts. Kept in the browser cache and not in the database, so backups stay small.
const CACHE = 'places-data', copyUrl = (n: SetName) => `https://places.local/${n}.json`;
export async function readCopy(n: SetName): Promise<Dataset | null> {
  try { return await (await (await caches.open(CACHE)).match(copyUrl(n)))?.json() ?? null; } catch { return null; }
}
export async function writeCopy(n: SetName, ds: Dataset): Promise<void> {
  await (await caches.open(CACHE)).put(copyUrl(n), new Response(JSON.stringify(ds), { headers: { 'Content-Type': 'application/json' } }));
}
/** Hash of the places themselves (the build date alone does not count as a change). Same as scripts/places-data/meta.mjs. */
export async function digest(ds: Dataset): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(ds.p)));
  return [...new Uint8Array(h)].map(x => x.toString(16).padStart(2, '0')).join('');
}
const build = async (ds: Dataset, src: SetName): Promise<LoadedSet> => ({ all: unpack(ds, src), generated: ds.generated, source: src, hash: await digest(ds).catch(() => '') });
/** The newer of the file shipped with the app and the downloaded copy (an app update can bring a newer file). */
export const newer = (a: Dataset | null, b: Dataset | null): Dataset | null => !a?.p?.length ? (b?.p?.length ? b : null) : !b?.p?.length ? a : Date.parse(b.generated) > Date.parse(a.generated) ? b : a;

/** Loads a dataset once (null if this build has none). */
export function loadDataset(src: SetName): Promise<LoadedSet | null> {
  let p = loaded.get(src);
  if (!p) {
    p = Promise.all([fetch(FILES[src]).then(r => r.ok ? r.json() as Promise<Dataset> : null).catch(() => null), readCopy(src)])
      .then(([own, copy]) => { const ds = newer(own, copy); return ds ? build(ds, src) : null; }).catch(() => null);
    loaded.set(src, p);
  }
  return p;
}
export async function replaceDataset(src: SetName, ds: Dataset): Promise<LoadedSet> {
  const x = await build(ds, src); loaded.set(src, Promise.resolve(x)); return x;
}
/** Back-compat: the OpenStreetMap dataset. */
export const loadPlacesData = () => loadDataset('osm');

// ---- merging results from several sources

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[֑-ׇ]/g, '').replace(/["'׳״`.,\-–()]/g, ' ')
  .replace(/\b(the|of|and|restaurant|cafe|kosher|synagogue|congregation|inc|llc)\b|מסעדה|בית כנסת|כשר/g, ' ').replace(/\s+/g, ' ').trim();
function similar(a: string, b: string): boolean {
  const x = norm(a), y = norm(b);
  if (!x || !y) return false;
  if (x === y || x.includes(y) || y.includes(x)) return true;
  const A = new Set(x.split(' ')), B = y.split(' ');
  const common = B.filter(w => w.length > 1 && A.has(w)).length;
  return common >= Math.max(1, Math.min(A.size, B.length) - 1);
}
const script = (n: string) => /[\u0590-\u05FF]/.test(n) ? 'he' : /[a-z]/i.test(n) ? 'latin' : 'other';
const generic = (n: string) => !norm(n) || /^(בית כנסת|מקווה|מקווה כלים|בית חב״ד|מקום כשר|synagogue|mikvah|kosher)$/i.test(n.trim());
/**
 * Merge lists from several sources: the same place (similar name ≤ 150 m apart, or a generic name at the same spot) appears once,
 * with every source listed and missing details filled in from the others.
 */
export function mergePlaces(lists: PoI[][], from?: { lat: number; lon: number }): PoI[] {
  const out: PoI[] = [];
  for (const list of lists) for (const p of list) {
    // same place: similar name within 150 m, or practically the same spot (≤ 15 m) when a name is missing / generic
    // names in different scripts (OSM "בית הכנסת הגדול" / Overture "Great Synagogue") at almost the same spot (≤ 30 m)
    const m = out.find(q => { const d = distanceKm(p, q) * 1000; return (d <= 150 && similar(p.name, q.name)) || (d <= 15 && (generic(p.name) || generic(q.name))) || (d <= 30 && script(p.name) !== script(q.name)); });
    if (!m) { out.push({ ...p, src: [...(p.src ?? [])] }); continue; }
    for (const s of p.src ?? []) if (!m.src!.includes(s)) m.src!.push(s);
    // confirmed by any source → not suspect; keep the confirming reason
    if (m.suspect && !p.suspect) { m.suspect = false; delete m.suspect; if (p.why) m.why = p.why; }
    else if (!m.why && p.why) m.why = p.why;
    for (const k of ['address', 'phone', 'website', 'email', 'denomination', 'opening', 'cuisine', 'cat', 'link'] as const) if (!m[k] && p[k]) (m as any)[k] = p[k];
    if (p.kosherOnly) m.kosherOnly = true;
  }
  if (from) for (const p of out) p.dist = distanceKm(from, p);
  return from ? out.sort((a, b) => a.dist! - b.dist!) : out;
}

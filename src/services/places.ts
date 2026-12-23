// Jewish places near you or in a chosen area – synagogues, mikvaot, Chabad houses, kosher food – from
// OpenStreetMap (© OpenStreetMap contributors, ODbL) through the Overpass API; area names through Nominatim.
// Data is volunteer-maintained and may be incomplete: the screen says so and links to other directories.
import { isNative } from './platform';

export type PlaceKind = 'synagogue' | 'mikveh' | 'kelim' | 'chabad' | 'kosher';
export interface PoI {
  id: string; kind: PlaceKind; name: string; lat: number; lon: number; dist?: number;
  address?: string; phone?: string; website?: string; email?: string; denomination?: string; opening?: string; cuisine?: string;
  /** Category key: OSM amenity (restaurant, cafe…) or "shop:<type>", or an Overture/Google/Foursquare category */
  cat?: string;
  /** Certified kosher only (OSM diet:kosher=only); false/undefined = kosher options or unknown */
  kosherOnly?: boolean;
  /** Where the place came from (several after merging) */
  src?: PlaceSource[];
  /** Link to the place page in the source (Google Maps / Foursquare) */
  link?: string;
  /** Why the place counts as this kind (e.g. 'מסומן "כשר בלבד" ב-OpenStreetMap', 'קטגוריה: Kosher Restaurant') */
  why?: string;
  /** Nothing in the data confirms the kind (e.g. a text-search hit) – shown highlighted "suspect, check" */
  suspect?: boolean;
}

/** Names that state the kind. */
export const KIND_NAME_RE: Record<PlaceKind, RegExp> = {
  kosher: /kosher|כשר|glatt|mehadrin|מהדרין|לנדא|בד"ץ|בד״ץ|badatz/i,
  synagogue: /synagog|בית ה?כנסת|בית מדרש|\bshul\b|congregation|\bbeth?\b|\bbeit\b|minyan|מניין|מנין/i,
  chabad: /chabad|\bhabad\b|lubavitch|חב.?ד/i,
  mikveh: /mikv|mikw|miqv|מקוו?ה/i,
  kelim: /כלים|kelim|keilim|vessel|dishes|טבילת/i,
};
export const NOT_KOSHER_RE = /kosher[- ]style|non[- ]kosher|not kosher|לא כשר|kosher salt/i;
/** Reason text for a kosher place from OSM tags. */
export function osmKosherWhy(t: Record<string, string>): string {
  const d = t['diet:kosher'];
  if (d === 'only') return 'מסומן "כשר בלבד" ב-OpenStreetMap';
  if (d === 'yes') return 'מסומן "יש אפשרות כשרה" ב-OpenStreetMap';
  if (/kosher/i.test(t.cuisine ?? '')) return 'סוג מטבח: כשר (OpenStreetMap)';
  return 'השם כולל "כשר"';
}
export type PlaceSource = 'osm' | 'overture' | 'live' | 'google' | 'fsq';
export const SOURCE_LABEL: Record<PlaceSource, string> = { osm: 'OpenStreetMap', overture: 'Overture', live: 'OSM חי', google: 'Google', fsq: 'Foursquare' };
export type Area = { around: { lat: number; lon: number; r: number } } | { areaId: number; center: { lat: number; lon: number } };

export const KIND_LABEL: Record<PlaceKind, string> = { synagogue: 'בתי כנסת', mikveh: 'מקוואות', kelim: 'מקוואות כלים', chabad: 'בתי חב״ד', kosher: 'אוכל כשר' };
const UA = 'YomanYehudi/1.3 (https://github.com/rimon5624/yoman-yehudi-app)';
/** Public Overpass instances. Requests are hedged: the next one starts if the previous is slow or fails. */
export const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
export const KINDS: PlaceKind[] = ['synagogue', 'mikveh', 'kelim', 'chabad', 'kosher'];
/** Default search radius per kind (km). */
export const DEFAULT_RADIUS: Record<PlaceKind, number> = { synagogue: 3, mikveh: 15, kelim: 10, chabad: 50, kosher: 5 };

// NOTE: no double quote inside – it used to end the Overpass string ("חב"ד") and turn the whole query into a parse error.
// "חב.?ד" matches חב"ד, חב״ד, חב'ד and חבד.
const CHABAD_RE = 'chabad|habad|jabad|lubavitch|חב.?ד|בית חב';
const MIKVEH_RE = 'mikv|mikw|miqv|מקווה|מקוה';
export const KELIM_RE = 'כלים|kelim|keilim|kailim|vessel|dishes';

/** Overpass QL string literal (escapes backslash and double quote). */
export const qs = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

/**
 * Overpass selectors per kind. Every selector starts with an indexed key ("amenity", "religion", "diet:kosher",
 * "mikveh") – regex-only name searches over all objects were what made searches slow.
 */
function selectors(kind: PlaceKind, f: string): string[] {
  switch (kind) {
    case 'synagogue': return [`nwr["amenity"="place_of_worship"]["religion"="jewish"]${f};`];
    case 'mikveh': return [`nwr["amenity"="mikveh"]${f};`, `nwr["amenity"="public_bath"]["religion"="jewish"]${f};`, `nwr["religion"="jewish"]["name"~${qs(MIKVEH_RE)},i]${f};`];
    case 'kelim': return [`nwr["amenity"="mikveh"]${f};`, `nwr["mikveh"]${f};`, `nwr["religion"="jewish"]["name"~${qs(KELIM_RE)},i]${f};`];
    case 'chabad': return [`nwr["religion"="jewish"]["name"~${qs(CHABAD_RE)},i]${f};`, `nwr["religion"="jewish"]["denomination"~"chabad|lubavitch",i]${f};`, `nwr["amenity"="place_of_worship"]["name"~${qs(CHABAD_RE)},i]${f};`];
    case 'kosher': return [`nwr["diet:kosher"~"^(yes|only)$"]${f};`, `nwr["cuisine"~"kosher",i]${f};`,
      `nwr["amenity"~"^(restaurant|cafe|fast_food)$"]["name"~${qs('kosher|כשר')},i]${f};`, `nwr["shop"]["name"~${qs('kosher|כשר')},i]${f};`];
  }
}
const around = (lat: number, lon: number, r: number) => `(around:${Math.round(r)},${lat.toFixed(5)},${lon.toFixed(5)})`;
const OUT = (limit: number) => `out center tags qt ${limit};`;

/** Overpass QL for a kind inside an area (radius in metres, or an OSM area id). */
export function buildQuery(kind: PlaceKind, a: Area, limit = 300): string {
  const f = 'around' in a ? around(a.around.lat, a.around.lon, a.around.r) : '(area.a)';
  const head = 'around' in a ? '' : `area(${a.areaId})->.a;`;
  return `[out:json][timeout:25];${head}(${selectors(kind, f).join('')});${OUT(limit)}`;
}

/** One query for every kind around a point, each with its own radius (km) – fills all tabs with one request. */
export function buildCombinedQuery(c: { lat: number; lon: number }, radiusKm: Record<PlaceKind, number>, limit = 800): string {
  const parts = KINDS.flatMap(k => selectors(k, around(c.lat, c.lon, radiusKm[k] * 1000)));
  return `[out:json][timeout:25];(${[...new Set(parts)].join('')});${OUT(limit)}`;
}

/** Does an OSM object belong to this kind? (used to split combined results and to drop loose matches) */
const FOOD_AMENITY = /^(restaurant|cafe|fast_food|food_court|ice_cream|bar|pub|biergarten)$/;
/** Kosher: diet:kosher=yes/only, cuisine contains kosher, or a food place whose name says kosher / כשר (not "kosher-style"). */
export function isKosher(t: Record<string, string>): boolean {
  const d = t['diet:kosher'] ?? '';
  if (/^(yes|only)$/.test(d)) return true;
  if (d === 'no') return false;
  if (/kosher/i.test(t.cuisine ?? '')) return true;
  const names = `${t.name ?? ''} ${t['name:he'] ?? ''} ${t['name:en'] ?? ''}`;
  if (!/\bkosher\b|כשר/i.test(names) || /kosher[- ]style|non[- ]kosher|not kosher|לא כשר/i.test(names)) return false;
  return FOOD_AMENITY.test(t.amenity ?? '') || !!t.shop;
}
/** Category key of an OSM object (amenity, or shop:<type>). */
export const osmCat = (t: Record<string, string>) => t.amenity && t.amenity !== 'place_of_worship' ? t.amenity : t.shop ? `shop:${t.shop}` : undefined;

export function matchesKind(kind: PlaceKind, t: Record<string, string>): boolean {
  const names = `${t.name ?? ''} ${t['name:he'] ?? ''} ${t['name:en'] ?? ''}`;
  const kelim = new RegExp(KELIM_RE, 'i').test(`${names} ${t.mikveh ?? ''}`);
  const mikvehish = t.amenity === 'mikveh' || !!t.mikveh || (t.religion === 'jewish' && (t.amenity === 'public_bath' || new RegExp(MIKVEH_RE, 'i').test(names)));
  switch (kind) {
    case 'synagogue': return t.amenity === 'place_of_worship' && t.religion === 'jewish';
    case 'mikveh': return mikvehish && !kelim;
    case 'kelim': return kelim && (mikvehish || /טבילת|tevil/i.test(names));
    case 'chabad': return (t.religion === 'jewish' || t.amenity === 'place_of_worship') && new RegExp(CHABAD_RE, 'i').test(`${names} ${t.denomination ?? ''} ${t.operator ?? ''}`);
    case 'kosher': return isKosher(t);
  }
}

export function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const R = 6371, r = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const pickName = (t: Record<string, string>) => t['name:he'] || t.name || t['name:en'] || t['official_name'] || '';
const addr = (t: Record<string, string>) => {
  const street = [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' ');
  return [street, t['addr:city'] || t['addr:suburb'] || t['addr:place']].filter(Boolean).join(', ') || t['addr:full'] || undefined;
};
const url = (u?: string) => !u ? undefined : /^https?:\/\//i.test(u) ? u : `https://${u}`;

/** Overpass JSON → places (deduplicated, sorted by distance when `from` is given). */
export function parseOverpass(json: any, kind: PlaceKind, from?: { lat: number; lon: number }): PoI[] {
  const out = new Map<string, PoI>();
  for (const el of json?.elements ?? []) {
    const t: Record<string, string> = el.tags ?? {};
    const lat = el.lat ?? el.center?.lat, lon = el.lon ?? el.center?.lon;
    if (lat == null || lon == null) continue;
    const name = pickName(t) || (kind === 'kelim' ? 'מקווה כלים' : kind === 'mikveh' ? 'מקווה' : kind === 'synagogue' ? 'בית כנסת' : kind === 'chabad' ? 'בית חב״ד' : 'מקום כשר');
    if (!matchesKind(kind, t)) continue;
    const p: PoI = {
      id: `${el.type}/${el.id}`, kind, name, lat, lon,
      address: addr(t), phone: t.phone || t['contact:phone'], website: url(t.website || t['contact:website'] || t.url),
      email: t.email || t['contact:email'], denomination: t.denomination, opening: t.opening_hours, cuisine: t.cuisine,
      cat: kind === 'kosher' ? osmCat(t) : undefined, why: kind === 'kosher' ? osmKosherWhy(t) : undefined, kosherOnly: kind === 'kosher' && t['diet:kosher'] === 'only' ? true : undefined, src: ['live'],
    };
    for (const k of Object.keys(p) as (keyof PoI)[]) if (p[k] === undefined) delete p[k];
    if (from) p.dist = distanceKm(from, p);
    // same place mapped as node + building: keep one
    const dupKey = `${name}|${lat.toFixed(3)}|${lon.toFixed(3)}`;
    if (![...out.values()].some(x => `${x.name}|${x.lat.toFixed(3)}|${x.lon.toFixed(3)}` === dupKey)) out.set(p.id, p);
  }
  const list = [...out.values()];
  return from ? list.sort((a, b) => (a.dist ?? 0) - (b.dist ?? 0)) : list.sort((a, b) => a.name.localeCompare(b.name, 'he'));
}

/** Split a combined answer into kinds, keeping each kind within its own radius. */
export function parseCombined(json: any, from: { lat: number; lon: number }, radiusKm: Record<PlaceKind, number>): Record<PlaceKind, PoI[]> {
  const out = {} as Record<PlaceKind, PoI[]>;
  for (const k of KINDS) out[k] = parseOverpass(json, k, from).filter(p => (p.dist ?? 0) <= radiusKm[k] + 0.05);
  return out;
}

/** HTTP 400 from Overpass = the query itself is wrong: every server would answer the same, so don't retry. */
const httpErr = (status: number) => Object.assign(new Error(`HTTP ${status}`), { status, fatal: status === 400 });

async function httpPost(u: string, body: string, signal?: AbortSignal): Promise<any> {
  let j: any;
  if (isNative()) {
    const { CapacitorHttp } = await import('@capacitor/core');
    const r = await CapacitorHttp.post({ url: u, data: body, headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': UA }, connectTimeout: 8000, readTimeout: 30000 });
    if (r.status !== 200) throw httpErr(r.status);
    j = typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
  } else {
    const r = await fetch(u, { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal });
    if (!r.ok) throw httpErr(r.status);
    j = await r.json();
  }
  // Overpass reports server-side timeouts / overload in "remark" with a partial answer – treat as failure
  if (typeof j?.remark === 'string' && /runtime error|timed out|out of memory/i.test(j.remark)) throw new Error('server busy');
  return j;
}

export async function httpGet(u: string): Promise<any> {
  if (isNative()) {
    const { CapacitorHttp } = await import('@capacitor/core');
    const r = await CapacitorHttp.get({ url: u, headers: { 'User-Agent': UA, 'Accept-Language': 'he,en' }, connectTimeout: 8000, readTimeout: 15000 });
    if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
    return typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
  }
  const r = await fetch(u, { headers: { 'Accept-Language': 'he,en' } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

/**
 * Hedged request: start with the first server; if it has not answered within `hedgeMs` (or fails) start the next one;
 * the first good answer wins and the others are cancelled.
 */
export function overpassRequest(query: string, hedgeMs = 3500): Promise<any> {
  const body = 'data=' + encodeURIComponent(query);
  return new Promise((resolve, reject) => {
    let done = false, started = 0, failed = 0, lastErr: any;
    const ctrls: AbortController[] = [];
    const timers: ReturnType<typeof setTimeout>[] = [];
    const startNext = () => {
      if (done || started >= OVERPASS.length) return;
      const i = started++;
      const c = new AbortController(); ctrls.push(c);
      httpPost(OVERPASS[i], body, c.signal).then(j => {
        if (done) return; done = true; timers.forEach(clearTimeout); ctrls.forEach(x => x !== c && x.abort()); resolve(j);
      }).catch(e => {
        if (done) return; failed++;
        // keep the most telling error (a timeout from a dead mirror should not hide "HTTP 429" from the main one)
        if (!lastErr || !/HTTP|busy/.test(String(lastErr.message)) || /HTTP|busy/.test(String(e?.message))) lastErr = e;
        if (e?.fatal || failed >= OVERPASS.length) { done = true; timers.forEach(clearTimeout); reject(lastErr); } else startNext();
      });
      if (started < OVERPASS.length) timers.push(setTimeout(startNext, hedgeMs));
    };
    startNext();
  });
}

// ---- persistent cache (stale-while-revalidate): results stay on the device and show instantly next time
const CACHE_PREFIX = 'yy-places:v2:';
export const FRESH_MS = 24 * 3600e3;
export function cacheKey(kind: PlaceKind, c: { lat: number; lon: number }, rKm: number) { return `${kind}|${c.lat.toFixed(2)},${c.lon.toFixed(2)}|${rKm}`; }
export function cacheGet(key: string): { at: number; list: PoI[] } | null {
  try { const v = localStorage.getItem(CACHE_PREFIX + key); return v ? JSON.parse(v) : null; } catch { return null; }
}
export function cachePut(key: string, list: PoI[]) {
  try { localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ at: Date.now(), list })); }
  catch { // storage full – drop the oldest entries and retry once
    try { const keys = Object.keys(localStorage).filter(k => k.startsWith(CACHE_PREFIX)); keys.slice(0, Math.ceil(keys.length / 2)).forEach(k => localStorage.removeItem(k)); localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ at: Date.now(), list })); } catch { /* ignore */ }
  }
}

export async function fetchPlaces(kind: PlaceKind, a: Area, from?: { lat: number; lon: number }): Promise<PoI[]> {
  return parseOverpass(await overpassRequest(buildQuery(kind, a)), kind, from ?? ('around' in a ? a.around : a.center));
}
const inflightAll = new Map<string, Promise<Record<PlaceKind, PoI[]>>>();
/** All kinds near a point in one request; stores each kind in the cache. Switching tabs while it runs joins the same request. */
export function fetchAllNear(c: { lat: number; lon: number }, radiusKm: Record<PlaceKind, number>): Promise<Record<PlaceKind, PoI[]>> {
  const key = KINDS.map(k => cacheKey(k, c, radiusKm[k])).join(';');
  let p = inflightAll.get(key);
  if (!p) {
    p = overpassRequest(buildCombinedQuery(c, radiusKm)).then(j => {
      const r = parseCombined(j, c, radiusKm);
      for (const k of KINDS) cachePut(cacheKey(k, c, radiusKm[k]), r[k]);
      return r;
    }).finally(() => inflightAll.delete(key));
    inflightAll.set(key, p);
  }
  return p;
}

/** User-facing Hebrew message for a failed search. */
export function placesError(e: any): string {
  const m = String(e?.message ?? e ?? '');
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'אין חיבור לרשת.';
  if (e?.status === 429) return 'שרתי המפה הציבוריים הגבילו זמנית את מספר הבקשות. נסה שוב בעוד דקה.';
  if (e?.status === 400) return 'שגיאה בבקשת החיפוש (באג באפליקציה) – נא לדווח.';
  if (/timeout|timed out|busy|HTTP 5|HTTP 504/i.test(m)) return 'שרתי המפה הציבוריים לא ענו בזמן. נסה שוב בעוד רגע.';
  return `החיפוש נכשל (${m}). נסה שוב בעוד רגע.`;
}

export interface GeoResult { name: string; lat: number; lon: number; country: boolean; areaId?: number; type: string; box?: [number, number, number, number]; importance?: number }
/** Nominatim search → areas (countries get an OSM area id so the search covers the whole country). */
export function parseNominatim(json: any[]): GeoResult[] {
  return (json ?? []).map(r => {
    const country = r.addresstype === 'country' || r.type === 'country' || (r.class === 'boundary' && r.extratags?.admin_level === '2');
    const big = country || ['state', 'region', 'province', 'county'].includes(r.addresstype);
    const box = Array.isArray(r.boundingbox) && r.boundingbox.length === 4 ? r.boundingbox.map(Number) as [number, number, number, number] : undefined;
    return { name: r.display_name, lat: +r.lat, lon: +r.lon, country: big, areaId: big && r.osm_type === 'relation' ? 3600000000 + Number(r.osm_id) : undefined, type: r.addresstype ?? r.type, box, importance: r.importance != null ? +r.importance : undefined };
  });
}
export async function geocode(q: string): Promise<GeoResult[]> {
  return parseNominatim(await httpGet(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&accept-language=he,en&q=${encodeURIComponent(q)}`));
}

export function navLinks(p: { lat: number; lon: number; name?: string }) {
  return {
    waze: `https://waze.com/ul?ll=${p.lat},${p.lon}&navigate=yes`,
    google: `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lon}`,
    osm: `https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lon}#map=18/${p.lat}/${p.lon}`,
  };
}

/** Other directories to check when OpenStreetMap has no / incomplete data. */
export const DIRECTORIES: Record<PlaceKind, { label: string; url: string }[]> = {
  synagogue: [{ label: 'גוגל מפות – בתי כנסת', url: 'https://www.google.com/maps/search/synagogue' }],
  kelim: [{ label: 'גוגל מפות – מקווה כלים', url: 'https://www.google.com/maps/search/%D7%9E%D7%A7%D7%95%D7%95%D7%94+%D7%9B%D7%9C%D7%99%D7%9D' }],
  mikveh: [{ label: 'mikvah.org – מאגר מקוואות עולמי', url: 'https://mikvah.org/directory' }, { label: 'גוגל מפות – מקווה', url: 'https://www.google.com/maps/search/mikvah' }],
  chabad: [{ label: 'Chabad.org – כל בתי חב״ד בעולם', url: 'https://www.chabad.org/jewish-centers/' }],
  kosher: [{ label: 'גוגל מפות – מסעדות כשרות', url: 'https://www.google.com/maps/search/kosher+restaurant' }],
};

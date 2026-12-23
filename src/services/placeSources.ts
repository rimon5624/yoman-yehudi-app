// Optional online sources, each with the user's own API key (entered in the places screen, stored only on the device):
//   Google Places API (New) – Text Search;  Foursquare Places API.
// Results are labelled with their source; "kosher" there means the place calls itself kosher or the source tagged it –
// not a kashrut certificate.
import { isNative } from './platform';
import { distanceKm, KIND_NAME_RE, NOT_KOSHER_RE, type PlaceKind, type PoI } from './places';

/** What to ask each search service for, per kind (Israel: Hebrew wording finds more). */
export function queryText(kind: PlaceKind, inIsrael: boolean): string {
  if (inIsrael) return { synagogue: 'בית כנסת', mikveh: 'מקווה', kelim: 'מקווה כלים', chabad: 'בית חב"ד', kosher: 'מסעדה כשרה' }[kind];
  return { synagogue: 'synagogue', mikveh: 'mikvah', kelim: 'keilim mikvah', chabad: 'Chabad house', kosher: 'kosher' }[kind];
}
export const inIsrael = (c: { lat: number; lon: number }) => c.lat > 29.4 && c.lat < 33.4 && c.lon > 34.2 && c.lon < 35.95;

/**
 * Does a text-search hit really belong to the kind? Services also match reviews / tips, so a hit is confirmed only by
 * its category / type or by its name; otherwise it is kept but marked suspect ("check before relying on it").
 */
export function verifyHit(kind: PlaceKind, p: PoI, service: 'Google' | 'Foursquare', categories: string[]): PoI {
  const cats = categories.join(', ');
  const catOk = kind === 'kosher' ? /kosher/i.test(cats) : kind === 'synagogue' ? /synagogue/i.test(cats) : kind === 'mikveh' || kind === 'kelim' ? /mikv/i.test(cats) : false;
  if (kind === 'kosher' && NOT_KOSHER_RE.test(p.name)) return { ...p, suspect: true, why: `השם "${p.name}" – לא בהכרח כשר` };
  if (catOk) return { ...p, why: `קטגוריה ב-${service}: ${categories.find(c => /kosher|synagogue|mikv/i.test(c))!.replace(/_/g, ' ')}` };
  if (KIND_NAME_RE[kind].test(p.name)) return { ...p, why: `השם כולל "${p.name.match(KIND_NAME_RE[kind])![0]}"` };
  return { ...p, suspect: true, why: `נמצא בחיפוש טקסט ב-${service} (ייתכן שבגלל ביקורת או תיאור), אין סימון ${kind === 'kosher' ? 'כשרות' : 'מתאים'} בנתונים` };
}

async function request(method: 'GET' | 'POST', url: string, headers: Record<string, string>, body?: any): Promise<{ status: number; data: any }> {
  if (isNative()) {
    const { CapacitorHttp } = await import('@capacitor/core');
    const r = await CapacitorHttp.request({ method, url, headers: { ...headers, ...(body ? { 'Content-Type': 'application/json' } : {}) }, data: body, connectTimeout: 8000, readTimeout: 20000 });
    return { status: r.status, data: typeof r.data === 'string' ? safeJson(r.data) : r.data };
  }
  const r = await fetch(url, { method, headers: { ...headers, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20000) });
  return { status: r.status, data: safeJson(await r.text()) };
}
const safeJson = (s: string) => { try { return JSON.parse(s); } catch { return { raw: s.slice(0, 200) }; } };
function apiError(service: string, status: number, data: any): Error {
  const msg = data?.error?.message ?? data?.message ?? data?.raw ?? '';
  const e: any = new Error(status === 401 || status === 403 ? `${service}: המפתח נדחה (${status}). בדוק שהמפתח נכון ושה-API מופעל בחשבון.` : status === 429 ? `${service}: חרגת ממכסת הבקשות.` : `${service}: שגיאה ${status} ${String(msg).slice(0, 120)}`);
  e.status = status; return e;
}

// ---- Google Places API (New): POST places:searchText
const G_FIELDS = 'places.id,places.displayName,places.formattedAddress,places.location,places.nationalPhoneNumber,places.internationalPhoneNumber,places.websiteUri,places.primaryType,places.googleMapsUri,places.businessStatus,places.types,nextPageToken';
export function parseGoogle(json: any, kind: PlaceKind, from?: { lat: number; lon: number }): PoI[] {
  return (json?.places ?? []).filter((g: any) => g.location && g.businessStatus !== 'CLOSED_PERMANENTLY').map((g: any) => {
    const p: PoI = { id: 'google:' + g.id, kind, name: g.displayName?.text ?? '', lat: g.location.latitude, lon: g.location.longitude, src: ['google'] };
    if (g.formattedAddress) p.address = g.formattedAddress;
    if (g.nationalPhoneNumber || g.internationalPhoneNumber) p.phone = g.internationalPhoneNumber || g.nationalPhoneNumber;
    if (g.websiteUri) p.website = g.websiteUri;
    if (g.primaryType) p.cat = g.primaryType;
    if (g.googleMapsUri) p.link = g.googleMapsUri;
    if (from) p.dist = distanceKm(from, p);
    return verifyHit(kind, p, 'Google', [g.primaryType, ...(g.types ?? [])].filter(Boolean));
  });
}
export async function googleSearch(key: string, kind: PlaceKind, c: { lat: number; lon: number }, rKm: number, opts: { box?: [number, number, number, number]; areaName?: string; pages?: number } = {}): Promise<PoI[]> {
  const out: PoI[] = [];
  let token: string | undefined;
  const text = queryText(kind, inIsrael(c)) + (opts.box && opts.areaName ? ` in ${opts.areaName}` : '');
  for (let page = 0; page < (opts.pages ?? 3); page++) {
    const body: any = { textQuery: text, languageCode: 'he', pageSize: 20 };
    if (opts.box) body.locationRestriction = { rectangle: { low: { latitude: opts.box[0], longitude: opts.box[2] }, high: { latitude: opts.box[1], longitude: opts.box[3] } } };
    else body.locationBias = { circle: { center: { latitude: c.lat, longitude: c.lon }, radius: Math.min(50000, Math.max(500, rKm * 1000)) } };
    if (token) body.pageToken = token;
    let r = await request('POST', 'https://places.googleapis.com/v1/places:searchText', { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': G_FIELDS }, body);
    if (r.status === 400 && /pageSize/i.test(JSON.stringify(r.data))) { // older API revision: maxResultCount
      delete body.pageSize; body.maxResultCount = 20;
      r = await request('POST', 'https://places.googleapis.com/v1/places:searchText', { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': G_FIELDS }, body);
    }
    if (r.status !== 200) { if (page && out.length) break; throw apiError('Google', r.status, r.data); }
    out.push(...parseGoogle(r.data, kind, c));
    token = r.data?.nextPageToken; if (!token) break;
  }
  return opts.box ? out : out.filter(p => p.dist! <= rKm);
}

// ---- Foursquare Places API: GET places/search (API version 2025-06-17, service key as Bearer)
export function parseFoursquare(json: any, kind: PlaceKind, from?: { lat: number; lon: number }): PoI[] {
  return (json?.results ?? []).map((f: any) => {
    const lat = f.latitude ?? f.geocodes?.main?.latitude, lon = f.longitude ?? f.geocodes?.main?.longitude;
    if (lat == null || lon == null) return null;
    const id = f.fsq_place_id ?? f.fsq_id;
    const p: PoI = { id: 'fsq:' + id, kind, name: f.name ?? '', lat, lon, src: ['fsq'] };
    const a = f.location?.formatted_address ?? [f.location?.address, f.location?.locality].filter(Boolean).join(', ');
    if (a) p.address = a;
    if (f.tel) p.phone = f.tel;
    if (f.website) p.website = f.website;
    if (f.categories?.[0]?.name) p.cat = f.categories[0].name;
    if (id) p.link = `https://foursquare.com/v/${id}`;
    if (from) p.dist = distanceKm(from, p);
    return verifyHit(kind, p, 'Foursquare', (f.categories ?? []).map((c: any) => c.name ?? ''));
  }).filter(Boolean) as PoI[];
}
export async function foursquareSearch(key: string, kind: PlaceKind, c: { lat: number; lon: number }, rKm: number, opts: { box?: [number, number, number, number] } = {}): Promise<PoI[]> {
  // in Israel ask in Hebrew too (names there are often Hebrew); results of both are combined
  const words = inIsrael(c) && !opts.box ? [queryText(kind, false), queryText(kind, true)] : [queryText(kind, false)];
  const lists = await Promise.all(words.map(w => fsqOnce(key, w, kind, c, rKm, opts)));
  const seen = new Set<string>();
  return lists.flat().filter(p => !seen.has(p.id) && !!seen.add(p.id)).sort((a, b) => (a.dist ?? 0) - (b.dist ?? 0));
}
async function fsqOnce(key: string, word: string, kind: PlaceKind, c: { lat: number; lon: number }, rKm: number, opts: { box?: [number, number, number, number] }): Promise<PoI[]> {
  const q = new URLSearchParams({ query: word, limit: '50', fields: 'fsq_place_id,name,latitude,longitude,location,tel,website,categories' });
  if (opts.box) { q.set('sw', `${opts.box[0]},${opts.box[2]}`); q.set('ne', `${opts.box[1]},${opts.box[3]}`); }
  else { q.set('ll', `${c.lat},${c.lon}`); q.set('radius', String(Math.min(100000, Math.round(rKm * 1000)))); q.set('sort', 'DISTANCE'); }
  const r = await request('GET', `https://places-api.foursquare.com/places/search?${q}`, { Authorization: `Bearer ${key}`, 'X-Places-Api-Version': '2025-06-17', Accept: 'application/json' });
  if (r.status !== 200) throw apiError('Foursquare', r.status, r.data);
  const list = parseFoursquare(r.data, kind, c);
  return opts.box ? list : list.filter(p => p.dist! <= rKm);
}

/** Search links that need no key – open the area in Google Maps / Waze / kashrut directories. */
export function externalSearches(kind: PlaceKind, c: { lat: number; lon: number }): { label: string; url: string }[] {
  const g = (q: string) => `https://www.google.com/maps/search/${encodeURIComponent(q)}/@${c.lat.toFixed(5)},${c.lon.toFixed(5)},13z`;
  const isr = inIsrael(c);
  const common = [{ label: `Google מפות – "${queryText(kind, isr)}" באזור`, url: g(queryText(kind, isr)) }];
  const extra: Record<PlaceKind, { label: string; url: string }[]> = {
    kosher: [
      { label: 'OU Kosher', url: 'https://oukosher.org/' },
      { label: 'Star-K', url: 'https://www.star-k.org/' },
      { label: 'cRc (שיקגו)', url: 'https://www.crcweb.org/' },
      { label: 'KLBD (בריטניה ואירופה)', url: 'https://www.klbdkosher.org/' },
      { label: 'Kashrut.com – מאגר עולמי', url: 'https://www.kashrut.com/' },
    ],
    synagogue: [{ label: 'GoDaven – בתי כנסת וזמני מניינים', url: 'https://www.godaven.com/' }],
    mikveh: [{ label: 'mikvah.org – מאגר מקוואות עולמי', url: 'https://www.mikvah.org/' }],
    kelim: [{ label: 'mikvah.org – מאגר מקוואות', url: 'https://www.mikvah.org/' }],
    chabad: [{ label: 'Chabad.org – כל בתי חב״ד בעולם', url: 'https://www.chabad.org/jewish-centers/' }],
  };
  return [...common, ...extra[kind]];
}

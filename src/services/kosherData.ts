// Download, storage and refresh of the kosher lists. Everything stays on the phone, in the browser cache (not in the database,
// so backups stay small and carry no one else's list).
import { isNative } from './platform';
import { getKV, setKV } from '../data/db';
import { SOURCES, safeUrl, sourceOf, type Source, type SrcId } from '../engine/kosherSources';
import { parseBelgium, parseColombia, parseCyprus, parseIsrael, parseItaly, parseNewZealand, parseSwiss, parseSwissUpdate, makeDoc, makeHay, toLines, lineText, type Doc, type IlDataset, type Item, type Line } from '../engine/kosherLists';

const REPO = 'https://raw.githubusercontent.com/rimon5624/yoman-yehudi-app/main/public/', CACHE = 'kosher-data';
export const REFRESH_DAYS = 7;
/** What is known about a downloaded list. `edition`: as printed in it; `modified`: the file's date on the publisher's site. */
export interface ListInfo { id: SrcId; at: number; checked: number; url: string; edition?: string; modified?: string; n: number; error?: string; pdfs: string[];
  /** address + date of the file(s): when it is the same, nothing is downloaded again */ sig?: string }
export interface Loaded { info: ListInfo; items: Item[]; doc?: Doc }
interface Stored { info: ListInfo; items?: Omit<Item, 'hay'>[]; lines?: Line[] }

const key = (n: string) => `https://kosher.local/${encodeURIComponent(n)}`;
const cache = () => caches.open(CACHE);
const readJson = async <T>(n: string): Promise<T | null> => { try { return await (await (await cache()).match(key(n)))?.json() ?? null; } catch { return null; } };
const write = async (n: string, body: BodyInit, type: string) => (await cache()).put(key(n), new Response(body, { headers: { 'Content-Type': type } }));

// ---- network

export class DownloadError extends Error { }
interface Got { bytes: Uint8Array; modified?: string; url: string }
/** The native bridge hands files over as base64, but JSON comes already parsed, whatever was asked for. */
export function nativeBytes(d: unknown): Uint8Array {
  if (d && typeof d === 'object') return new TextEncoder().encode(JSON.stringify(d));
  const bin = atob(typeof d === 'string' ? d.replace(/\s/g, '') : ''), bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i); return bytes;
}
/** Some publishers' servers now and then answer with a web page (a check against robots) in place of the file: asked once more. */
async function getFile(url: string, ok: (g: Got) => boolean, again: () => void): Promise<Got> {
  let g = await get(url); if (ok(g)) return g; again(); await new Promise(r => setTimeout(r, 4000)); g = await get(url);
  if (!ok(g)) throw new DownloadError('האתר החזיר דף אינטרנט במקום הרשימה. כנראה חסימה זמנית שלו. לנסות שוב מאוחר יותר.'); return g;
}
const isPdf = (g: Got) => String.fromCharCode(...g.bytes.slice(0, 5)) === '%PDF-', isHtml = (g: Got) => /^\s*(<!doctype html|<html|<head|<script)/i.test(new TextDecoder().decode(g.bytes.slice(0, 300)).replace(/^\uFEFF/, ''));
/** On the phone the request goes out natively: the publishers' sites do not allow a web page to read them. */
async function get(url: string, timeout = 90000): Promise<Got> {
  if (isNative()) {
    const { CapacitorHttp } = await import('@capacitor/core');
    const r = await CapacitorHttp.get({ url, responseType: 'blob', connectTimeout: 20000, readTimeout: timeout, headers: { Accept: '*/*' } }).catch(() => { throw new DownloadError('אין חיבור לאתר המקור'); });
    if (r.status !== 200) throw new DownloadError(`האתר השיב בשגיאה ${r.status}`);
    const bytes = nativeBytes(r.data);
    const h = Object.entries(r.headers ?? {}).find(([k]) => k.toLowerCase() === 'last-modified')?.[1];
    return { bytes, modified: h as string | undefined, url: r.url || url };
  }
  let r: Response; try { r = await fetch(url, { signal: AbortSignal.timeout(timeout) }); } catch { throw new DownloadError('בדפדפן אי אפשר להוריד מהאתר הזה. באפליקציה המותקנת אפשר.'); }
  if (!r.ok) throw new DownloadError(`האתר השיב בשגיאה ${r.status}`);
  return { bytes: new Uint8Array(await r.arrayBuffer()), modified: r.headers.get('last-modified') ?? undefined, url: r.url || url };
}
/** Date and size of a file, without downloading it. */
async function stamp(url: string): Promise<string | null> {
  try {
    let h: Record<string, string>;
    if (isNative()) { const { CapacitorHttp } = await import('@capacitor/core'); const r = await CapacitorHttp.request({ method: 'HEAD', url, connectTimeout: 15000, readTimeout: 15000 }); if (r.status !== 200) return null; h = Object.fromEntries(Object.entries(r.headers ?? {}).map(([k, v]) => [k.toLowerCase(), String(v)])); }
    else { const r = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(15000) }); if (!r.ok) return null; h = Object.fromEntries(r.headers); }
    return h['last-modified'] ? `${h['last-modified']}/${h['content-length'] ?? ''}` : null;
  } catch { return null; }
}
const text = (g: Got) => new TextDecoder('utf-8').decode(g.bytes);

// ---- PDF

let pdfLib: Promise<any> | null = null;
export function pdfjs(): Promise<any> {
  return pdfLib ??= (async () => {
    const [lib, worker] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.min.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')]);
    lib.GlobalWorkerOptions.workerSrc = new URL(worker.default, location.href).href; return lib;
  })().catch(e => { pdfLib = null; throw e; });
}
export async function readPdf(bytes: Uint8Array, onPage?: (n: number, of: number) => void): Promise<Line[]> {
  const lib = await pdfjs(), task = lib.getDocument({ data: bytes.slice(), verbosity: 0, isEvalSupported: false }), d = await task.promise, out: Line[] = [];
  try {
    for (let n = 1; n <= d.numPages; n++) {
      const p = await d.getPage(n), t = await p.getTextContent();
      out.push(...toLines(n, t.items.filter((i: any) => i.str).map((i: any) => ({ str: i.str, x: i.transform[4], y: i.transform[5], h: i.height || Math.abs(i.transform[3]), w: i.width }))));
      p.cleanup(); onPage?.(n, d.numPages);
    }
  } finally { await task.destroy(); }
  return out;
}
export async function pdfBytes(name: string): Promise<Uint8Array | null> { try { const r = await (await cache()).match(key(name)); return r ? new Uint8Array(await r.arrayBuffer()) : null; } catch { return null; } }

// ---- one list

export type Progress = (s: string) => void;
const strip = (i: Item): Omit<Item, 'hay'> => { const { hay: _, ...r } = i; return r; };
const withHay = (i: Omit<Item, 'hay'>): Item => ({ ...i, hay: makeHay(i.name, i.alt, i.brand, i.maker, i.cat) });

async function fileUrl(s: Source, over: Record<string, string>): Promise<{ url: string; page?: string }> {
  const known = safeUrl(over[s.id], s.file); if (!s.find) return { url: known };
  try { const page = text(await get(s.page, 45000)), m = s.find.exec(page); return { url: m ? safeUrl(new URL(m[0], s.page).href, s.file) : known, page }; } catch { return { url: known }; }
}
/** The update sheets of the Swiss list published after the list itself, newest first. */
export function swissUpdates(page: string, listUrl: string): { url: string; day: string; title: string }[] {
  const from = /(20\d\d)(\d\d)(\d\d)/.exec(listUrl.split('/').pop() ?? '')?.slice(1).join('') ?? '0', seen = new Set<string>();
  return [...page.matchAll(/https:\/\/(?:www\.)?igb\.ch\/wp-content\/uploads\/[\w/.-]*Koscherupdate_(\d\d)\.(\d\d)\.(20\d\d)\.pdf/gi)]
    .map(m => ({ url: m[0], day: `${m[3]}${m[2]}${m[1]}`, title: `${+m[1]}.${+m[2]}.${m[3]}` })).filter(u => u.day > from && !seen.has(u.url) && !!seen.add(u.url)).sort((a, b) => b.day.localeCompare(a.day)).slice(0, 12);
}
async function download(s: Source, over: Record<string, string>, p: Progress, was?: ListInfo): Promise<Stored | null> {
  p('בודק…'); const { url, page } = await fileUrl(s, over), st = await stamp(url);
  const ups = s.format === 'swiss' ? swissUpdates(page ?? '', url) : [];
  const sig = st ? [url, st, ...ups.map(u => u.url)].join('|') : undefined;
  if (was && sig && was.sig === sig) return null;
  p('מוריד…'); const g = await getFile(url, x => s.format === 'table' ? true : s.format === 'json' || s.format === 'csv' ? !isHtml(x) : isPdf(x), () => p('מנסה שוב…'));
  const base = { id: s.id, at: Date.now(), checked: Date.now(), url, modified: g.modified, sig, pdfs: [] as string[] };
  const rows = (items: Item[], edition?: string): Stored => { if (!items.length) throw new DownloadError('הרשימה ריקה'); return { info: { ...base, edition, n: items.length }, items: items.map(strip) }; };
  if (s.format === 'json') { const j = JSON.parse(text(g)); return rows(parseItaly(j), [j.anno, j.costruita && fmtIso(j.costruita)].filter(Boolean).join(', ')); }
  if (s.format === 'csv') { const t = text(g); return rows(s.id === 'co' ? parseColombia(t) : s.id === 'be' ? parseBelgium(t) : parseNewZealand(t)); }
  if (s.format === 'table') {
    const d = new DOMParser().parseFromString(text(g), 'text/html');
    const best = [...d.querySelectorAll('table')].map(t => [...t.querySelectorAll('tr')].map(r => [...r.querySelectorAll('td,th')].map(c => c.textContent ?? ''))).sort((a, b) => b.length - a.length)[0] ?? [];
    return rows(parseCyprus(best));
  }
  const lines = await readPdf(g.bytes, (n, of) => { if (n % 5 === 0 || n === of) p(`קורא עמוד ${n} מתוך ${of}`); });
  const first = lines.filter(l => l.page <= 2).map(lineText).join('\n');
  if (s.expect && !s.expect.test(first)) throw new DownloadError('המסמך באתר אינו הרשימה המוכרת');
  const edition = s.edition?.exec(first)?.[0]; let out: Stored;
  if (s.format === 'swiss') {
    const items = parseSwiss(lines); out = rows(items, edition); if (items.length < 500 || items.filter(i => i.codes.length).length < 200) throw new DownloadError('המבנה של הרשימה השתנה');
    let missed = 0;
    for (const u of ups) try {
      p(`דף עדכון ${u.title}`); const b = await getFile(u.url, isPdf, () => p('מנסה שוב…')), name = `ch-u${u.day}.pdf`;
      out.items!.unshift(...parseSwissUpdate(await readPdf(b.bytes), `u${u.day}`, `עדכון ${u.title}`).map(strip)); await write(name, b.bytes as any, 'application/pdf'); out.info.pdfs.push(name);
    } catch { missed++; }
    out.info.n = out.items!.length; if (missed || !page) { out.info.error = 'חלק מדפי העדכון לא נקראו'; out.info.sig = undefined; }
  } else out = { info: { ...base, edition, n: lines.length }, lines };
  await write(`${s.id}.pdf`, g.bytes as any, 'application/pdf'); out.info.pdfs.unshift(`${s.id}.pdf`);
  return out;
}
const fmtIso = (d: string) => /^\d{4}-\d\d-\d\d/.test(d) ? d.slice(0, 10).split('-').reverse().map(Number).join('.') : d;

// ---- the Chief Rabbinate's list (shipped with the app)

interface Meta { il?: { generated: string; hash: string; n: number }; urls?: Record<string, string> }
export async function digestIl(ds: IlDataset): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([ds.d, ds.p]))); return [...new Uint8Array(h)].map(x => x.toString(16).padStart(2, '0')).join('');
}
export const okIl = (d: any): d is IlDataset => d?.v === 1 && Array.isArray(d.p) && d.p.length > 5000 && !!d.d && ['importer', 'certifier', 'maker', 'country', 'attrs', 'label', 'note', 'batch'].every(k => Array.isArray(d.d[k]));
async function loadIl(): Promise<Loaded | null> {
  const [own, copy] = await Promise.all([fetch('./kosher-il.json').then(r => r.ok ? r.json() : null).catch(() => null), readJson<IlDataset>('il.json')]);
  const ds = okIl(copy) && (!okIl(own) || Date.parse(copy.generated) > Date.parse(own.generated)) ? copy : okIl(own) ? own : null; if (!ds) return null;
  const items = parseIsrael(ds), t = Date.parse(ds.generated); return { items, info: { id: 'il', at: t, checked: t, url: sourceOf('il').page, edition: fmtIso(ds.generated), n: items.length, pdfs: [] } };
}

// ---- in memory

const mem = new Map<SrcId, Promise<Loaded | null>>();
export function loadList(id: SrcId): Promise<Loaded | null> {
  let p = mem.get(id);
  if (!p) {
    p = id === 'il' ? loadIl() : readJson<Stored>(`${id}.json`).then(s => !s ? null : { info: s.info, items: (s.items ?? []).map(withHay), doc: s.lines ? makeDoc(id, s.lines) : undefined });
    p = p.catch(() => null); mem.set(id, p); p.then(x => { if (!x) mem.delete(id); });
  }
  return p;
}
export async function loadAll(): Promise<Partial<Record<SrcId, Loaded>>> {
  const out: Partial<Record<SrcId, Loaded>> = {}; await Promise.all(SOURCES.map(async s => { const l = await loadList(s.id); if (l) out[s.id] = l; })); return out;
}
let meta: Promise<Meta> | null = null;
const getMeta = () => meta ??= fetch(REPO + 'kosher-meta.json', { cache: 'no-cache', signal: AbortSignal.timeout(20000) }).then(r => r.ok ? r.json() as Promise<Meta> : {} as Meta).catch((): Meta => ({})).then(m => { if (!m.il) meta = null; return m; });

/** Downloads one list. The copy already on the phone is replaced only after the new one was read successfully. */
export async function fetchList(id: SrcId, p: Progress = () => { }, force = false): Promise<Loaded> {
  const s = sourceOf(id), m = await getMeta();
  if (id === 'il') {
    const cur = await loadList('il'); if (!m.il) throw new DownloadError('אין חיבור למאגר');
    const last = await setChecked('il');
    if (cur && Date.parse(m.il.generated) <= cur.info.at) return { ...cur, info: { ...cur.info, checked: last } };
    p('מוריד…'); const ds = JSON.parse(text(await get(REPO + s.file))); if (!okIl(ds) || await digestIl(ds) !== m.il.hash) throw new DownloadError('הקובץ לא שלם');
    await write('il.json', JSON.stringify(ds), 'application/json'); mem.delete('il'); return (await loadList('il'))!;
  }
  const old = await loadList(id), st = await download(s, m.urls ?? {}, p, force ? undefined : old?.info);
  if (!st) { await setChecked(id); return old!; }
  if (old && st.info.n < old.info.n * 0.4) throw new DownloadError('הרשימה החדשה קצרה בהרבה מהקודמת, ולכן נשארה הקודמת');
  await write(`${id}.json`, JSON.stringify(st), 'application/json'); await setChecked(id); mem.delete(id); return (await loadList(id))!;
}
const setChecked = async (id: SrcId) => { const now = Date.now(); await setKV('kosherChecked', { ...await getKV<Record<string, number>>('kosherChecked') ?? {}, [id]: now }); return now; };
export async function removeList(id: SrcId): Promise<void> {
  const l = await loadList(id), c = await cache(); for (const n of [`${id}.json`, ...(l?.info.pdfs ?? [])]) await c.delete(key(n)); mem.delete(id);
}
/** Lists already on the phone that were last checked a week ago or more (a check that failed is tried again the next time). */
export async function dueLists(have: SrcId[]): Promise<SrcId[]> {
  const c = await getKV<Record<string, number>>('kosherChecked') ?? {}, now = Date.now(); return have.filter(i => !c[i] || c[i] > now || now - c[i] >= REFRESH_DAYS * 864e5);
}

// ---- what is this barcode (Open Food Facts: volunteers' data, ODbL)

export interface ProductId { code: string; name: string; brand: string; pack?: string; countries: string[]; ingredients?: string; milk: boolean; kosherTag: boolean; image?: string; categories?: string[] }
export async function identify(code: string): Promise<ProductId | null | 'offline'> {
  try {
    const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=code,product_name,product_name_en,brands,quantity,countries_tags,ingredients_text,allergens_tags,labels_tags,categories_tags,image_front_small_url`, { signal: AbortSignal.timeout(15000) });
    if (r.status === 404) return null; if (!r.ok) return 'offline'; const j = await r.json(), p = j.product; if (!p || j.status === 0) return null;
    const name = String(p.product_name || p.product_name_en || ''), brand = String(p.brands ?? '').split(',')[0].trim(); if (!name && !brand) return null;
    return { code, name, brand, pack: p.quantity || undefined, countries: (p.countries_tags ?? []).map((c: string) => c.replace(/^\w\w:/, '').replace(/-/g, ' ')), ingredients: p.ingredients_text || undefined,
      categories: (p.categories_tags ?? []).map(String), milk: (p.allergens_tags ?? []).includes('en:milk'), kosherTag: (p.labels_tags ?? []).some((l: string) => /kosher|kasher|cacher|koscher/i.test(l)), image: /^https:\/\/images\.openfoodfacts\.org\//.test(p.image_front_small_url ?? '') ? p.image_front_small_url : undefined };
  } catch { return 'offline'; }
}

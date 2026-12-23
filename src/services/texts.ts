// Daily-learning text inside the app, from the Sefaria API (open texts, CC-BY / public domain; the most complete
// open Jewish library with an API). Texts are cached on the device after the first read.
import { isNative } from './platform';

/** Sefaria ref from a hebcal / Sefaria URL ("https://www.sefaria.org/Bekhorot.42a?lang=bi" → "Bekhorot.42a-42b"). */
export function sefariaRef(url: string, wholeDaf = true): string | null {
  const m = /sefaria\.org\/([^?#]+)/.exec(url ?? '');
  if (!m) return null;
  let ref = decodeURIComponent(m[1]);
  // a Talmud daf: read both sides
  const daf = /^([A-Z][A-Za-z_' ]+)\.(\d+)a$/.exec(ref);
  if (wholeDaf && daf && !ref.includes(',')) ref = `${daf[1]}.${daf[2]}a-${daf[2]}b`;
  return ref;
}

/** Flatten Sefaria's nested text arrays, strip markup and footnotes. */
export function flattenText(t: any): string[] {
  const out: string[] = [];
  const walk = (x: any) => { if (Array.isArray(x)) x.forEach(walk); else if (typeof x === 'string' && x.trim()) out.push(clean(x)); };
  walk(t);
  return out.filter(Boolean);
}
const clean = (s: string) => s.replace(/<sup[^>]*>.*?<\/sup>/g, '').replace(/<i class="footnote">.*?<\/i>/g, '').replace(/<br\s*\/?>/g, ' ').replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

export interface TextResult { ref: string; heRef: string; paragraphs: string[]; version: string; license: string }
const KEY = 'yy-text:v1:';
export async function fetchSefaria(ref: string): Promise<TextResult> {
  try { const c = localStorage.getItem(KEY + ref); if (c) return JSON.parse(c); } catch { /* ignore */ }
  const u = `https://www.sefaria.org/api/v3/texts/${encodeURIComponent(ref)}?version=hebrew&return_format=text_only`;
  let j: any;
  if (isNative()) {
    const { CapacitorHttp } = await import('@capacitor/core');
    const r = await CapacitorHttp.get({ url: u, connectTimeout: 8000, readTimeout: 20000 });
    if (r.status !== 200) throw new Error(`Sefaria: HTTP ${r.status}`);
    j = typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
  } else {
    const r = await fetch(u, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`Sefaria: HTTP ${r.status}`);
    j = await r.json();
  }
  const v = j?.versions?.[0];
  if (!v) throw new Error(j?.error ?? 'הטקסט לא נמצא');
  const res: TextResult = { ref: j.ref ?? ref, heRef: j.heRef ?? ref, paragraphs: flattenText(v.text), version: v.versionTitle ?? '', license: v.license ?? '' };
  if (!res.paragraphs.length) throw new Error('הטקסט ריק');
  try { localStorage.setItem(KEY + ref, JSON.stringify(res)); } catch { /* storage full – fine */ }
  return res;
}

/** Other places to read the same text (no API – opened in the browser). */
export function otherReaders(heTitle: string): { label: string; url: string }[] {
  const q = encodeURIComponent(heTitle);
  return [
    { label: 'ויקיטקסט', url: `https://he.wikisource.org/w/index.php?search=${q}` },
    { label: 'על התורה', url: `https://alhatorah.org/` },
    { label: 'Dicta – ספרייה', url: `https://library.dicta.org.il/` },
  ];
}

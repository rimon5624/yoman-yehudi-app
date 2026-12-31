// Kosher product lists: one common record, the parsers of every published list, search, and what to be careful about.
// Pure functions (no network, no storage). What a list does not say is never filled in: "not found" is not "not kosher".

export type Status = 'P' | 'D' | 'M' | 'F' | '';                 // parve, dairy, meat, fish, not stated
export type Milk = 'israel' | 'stam' | 'powder' | '';            // chalav Yisrael, ordinary milk, ordinary milk powder, not stated
export type Pesach = 'yes' | 'kitniyot' | 'no' | '';
export interface Item {
  id: string; src: string; name: string; alt?: string; brand?: string; cat?: string; cert?: string;
  st: Status; milk: Milk; pesach: Pesach; codes: string[]; pack?: string; note?: string; exp?: string; url?: string;
  importer?: string; maker?: string; country?: string; certNo?: string; batch?: string; attrs?: string; label?: string;
  /** the list says the package must carry the symbol */ symbol?: boolean;
  /** the barcode is mentioned only in a remark */ inNote?: boolean;
  /** the list itself says this one is not acceptable / warns */ neg?: boolean;
  /** text found in a document: the lines as printed, and the page */ page?: number; lines?: string[]; y?: number;
  hay: string;
}
export type SourceKind = 'rabbinate' | 'community' | 'chabad';

// ---- text

/** Lower case, no accents, no nikud, no punctuation, single spaces: "Häagen-Dazs" and "haagen dazs" are the same. */
export function fold(s: string): string {
  return s.normalize('NFKD').replace(/[\u0300-\u036f\u0591-\u05c7]/g, '').toLowerCase()
    .replace(/ß/g, 'ss').replace(/ł/g, 'l').replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/đ/g, 'd').replace(/ı/g, 'i')
    .replace(/['’‘`´"״׳”“„«»]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
export const makeHay = (...parts: (string | undefined)[]) => ' ' + fold(parts.filter(Boolean).join(' ')) + ' ';
/** Barcodes are compared without leading zeros (UPC-A 012 digits = EAN-13 with a zero in front). */
export const normCode = (c: string) => c.replace(/\D/g, '').replace(/^0+/, '');
export const isBarcode = (s: string) => /^\d{8}$|^\d{12,14}$/.test(s.replace(/[\s-]/g, ''));
/** The last digit of a barcode is a check digit; a wrong one means a digit was mistyped or misread. */
export function checkDigitOk(code: string): boolean {
  const d = code.replace(/\D/g, ''); if (![8, 12, 13, 14].includes(d.length)) return false;
  let sum = 0; for (let i = d.length - 2, w = 3; i >= 0; i--, w = 4 - w) sum += +d[i] * w;
  return (10 - sum % 10) % 10 === +d[d.length - 1];
}
export function parseCsv(text: string, sep = ','): string[][] {
  const rows: string[][] = []; let row: string[] = [], v = '', q = false; const t = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { v += '"'; i++; } else q = false; } else v += c; }
    else if (c === '"' && v === '') q = true;
    else if (c === sep) { row.push(v); v = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(v); rows.push(row); row = []; v = ''; }
    else v += c;
  }
  if (v || row.length) { row.push(v); rows.push(row); }
  return rows.map(r => r.map(x => x.replace(/\s+/g, ' ').trim())).filter(r => r.some(Boolean));
}
const item = (src: string, n: number | string, x: Partial<Item> & { name: string }): Item => {
  const o: any = { st: '', milk: '', pesach: '', codes: [], ...x, id: `${src}:${n}`, src };
  for (const k of Object.keys(o)) if (o[k] === '' && !['st', 'milk', 'pesach', 'name'].includes(k)) delete o[k];
  o.hay = makeHay(o.name, o.alt, o.brand, o.maker, o.cat); return o;
};
/** Each list has its own column titles; a list whose titles changed is refused rather than misread. */
function need(found: string[], wanted: string[]) {
  const f = found.map(fold); for (const w of wanted) if (!f.includes(fold(w))) throw new Error('המבנה של הרשימה השתנה');
}

// ---- parsers

export interface IlDataset { v: 1; generated: string; d: Record<'importer' | 'certifier' | 'maker' | 'country' | 'attrs' | 'label' | 'note' | 'batch', string[]>; p: (string | number)[][] }
export function parseIsrael(ds: IlDataset): Item[] {
  const of = (k: keyof IlDataset['d'], i: any) => i ? ds.d[k][(i as number) - 1] : undefined;
  return ds.p.map((r, n) => {
    const a = of('attrs', r[8]) ?? '', e = r[3] as number, note = of('note', r[10])?.replace(/^\|\s*/, '');
    const st: Status = /חלבי/.test(a) ? 'D' : /בשרי/.test(a) ? 'M' : /פרווה/.test(a) ? 'P' : '';
    return item('il', n, {
      name: String(r[0] || r[1]), alt: r[0] && r[1] && r[0] !== r[1] ? String(r[1]) : undefined, certNo: r[2] ? String(r[2]) : undefined,
      exp: e ? `${Math.floor(e / 10000)}-${String(Math.floor(e / 100) % 100).padStart(2, '0')}-${String(e % 100).padStart(2, '0')}` : undefined,
      importer: of('importer', r[4]), cert: of('certifier', r[5]), maker: of('maker', r[6]), country: of('country', r[7]), attrs: a || undefined, label: of('label', r[9]), note, batch: of('batch', r[11]),
      st, milk: /חלב ישראל/.test(a) ? 'israel' : /אבקת חלב עכו/.test(a) ? 'powder' : /חמאת נכרי/.test(a) ? 'stam' : '',
      pesach: /כשר לפסח קטניות/.test(a) ? 'kitniyot' : /כשר לפסח/.test(a) ? 'yes' : /חמץ/.test(a) ? 'no' : '',
      symbol: /סמל הכשרות.{0,40}חייב להופיע/.test(note ?? ''),
    });
  });
}
export function parseItaly(j: any): Item[] {
  if (!Array.isArray(j?.prodotti) || !j.prodotti.length || !('hekhsher' in j.prodotti[0]) || !('stato' in j.prodotti[0])) throw new Error('המבנה של הרשימה השתנה');
  return j.prodotti.map((p: any, n: number) => {
    const s = String(p.stato ?? ''), note = String(p.note_en || p.note || '');
    return item('it', p.id ?? n, { name: String(p.nome || p.tipologia || p.marca), alt: p.nome_en || p.tipologia, brand: p.marca, cat: String(p.sezione ?? '').replace(/^\d+\s*-\s*/, ''), cert: p.hekhsher, pack: p.formato_en || p.formato,
      st: /pesce/i.test(s) ? 'F' : s[0] === 'P' ? 'P' : s[0] === 'L' ? 'D' : s[0] === 'C' ? 'M' : '', milk: /chalav israel|chalav yisrael|cholov yisroel/i.test(note) ? 'israel' : '',
      codes: Array.isArray(p.codici) ? p.codici.map(String) : [], note, symbol: !!p.simbolo });
  });
}
export function parseColombia(csv: string): Item[] {
  const [h, ...rows] = parseCsv(csv, ';'); need(h, ['Nombre', 'Marca', 'Estatus', 'Categoria', 'Observaciones']);
  return rows.filter(r => r[0]).map((r, n) => {
    const s = fold(r[2] ?? ''), note = r[5] ?? '', st: Status = s.startsWith('parve') ? 'P' : s.startsWith('lacteo') ? 'D' : s.startsWith('carnico') ? 'M' : '';
    return item('co', n, { name: r[0], brand: r[1], cat: r[3], maker: r[4], note, st, milk: /jalav israel/i.test(note) ? 'israel' : /jalav stam/i.test(note) ? 'stam' : '' });
  });
}
export function parseBelgium(csv: string): Item[] {
  const [h, ...rows] = parseCsv(csv); need(h, ['Product', 'Brand', 'Category', 'Document', 'Status', 'Certificate / list URL']);
  const c = (n: string) => h.map(fold).indexOf(fold(n));
  return rows.filter(r => r[c('Product')]).map((r, n) => {
    const m = /(?:valid until|expired(?: on)?)\s*(\d{4}-\d\d-\d\d)/i.exec(r[c('Status')] ?? '');
    return item('be', n, { name: r[c('Product')], brand: r[c('Brand')], cat: r[c('Category')], cert: r[c('Source')] || 'Shomre Hadas', certNo: r[c('Document')], exp: m?.[1] ?? '0000-00-00', url: /^https:\/\//.test(r[c('Certificate / list URL')] ?? '') ? r[c('Certificate / list URL')] : undefined, codes: isBarcode(r[c('Article code')] ?? '') ? [r[c('Article code')]] : [] });
  });
}
export function parseNewZealand(csv: string): Item[] {
  const all = parseCsv(csv), i = all.findIndex(r => fold(r[0] ?? '') === 'category'); if (i < 0) throw new Error('המבנה של הרשימה השתנה');
  need(all[i], ['Category', 'Brand', 'Name', 'Status', 'Symbol', 'Comments']);
  return all.slice(i + 1).filter(r => r[2] || r[1]).map((r, n) => {
    const s = (r[3] ?? '').trim().toUpperCase();
    return item('nz', n, { name: r[2] || r[1], brand: r[2] ? r[1] : undefined, cat: r[0], st: s === 'P' ? 'P' : s[0] === 'D' ? 'D' : s[0] === 'M' ? 'M' : '', symbol: /^yes/i.test(r[4] ?? '') || /must have kosher symbol/i.test(r[5] ?? ''), note: [s && !/^[PDM]$/.test(s) ? `Status: ${r[3]}` : '', r[4] && !/^(yes|no)$/i.test(r[4]) ? `Symbol: ${r[4]}` : '', r[5]].filter(Boolean).join(' · '), cert: r[6] });
  });
}
/** The table of the Kashrut Authority of Cyprus, as cell texts. */
export function parseCyprus(rows: string[][]): Item[] {
  const t = rows.map(r => r.map(x => x.replace(/[\s\u200b]+/g, ' ').trim())), i = t.findIndex(r => fold(r[0] ?? '') === 'product name'); if (i < 0) throw new Error('המבנה של הרשימה השתנה');
  need(t[i], ['Product Name', 'Brand Name', 'Kosher Symbol', 'Note']);
  return t.slice(i + 1).filter(r => r[0]).map((r, n) => {
    const all = `${r[2] ?? ''} ${r[3] ?? ''}`;
    return item('cy', n, { name: r[0], brand: r[1], cert: r[2], note: r[3], st: /(^|[\s-])D\b/.test(r[2] ?? '') || /chalav|cholov/i.test(all) ? 'D' : '', milk: /not (chalav|cholov)/i.test(all) ? 'stam' : /(chalav|cholov) (israel|yisr)/i.test(all) ? 'israel' : '' });
  });
}

// ---- documents (PDF)

export interface PdfText { str: string; x: number; y: number; h: number; w?: number }
export interface Line { page: number; y: number; parts: { x: number; s: string; h: number }[] }
/** Pieces of text on a page → lines from top to bottom, each with its columns from left to right. */
export function toLines(page: number, items: PdfText[]): Line[] {
  const rows: Line[] = [], ends = new Map<Line['parts'][0], number>();
  for (const t of items) {
    if (!t.str.trim()) continue;
    let r = rows.find(q => Math.abs(q.y - t.y) <= 2.5);
    if (!r) { r = { page, y: t.y, parts: [] }; rows.push(r); }
    const part = { x: t.x, s: t.str.replace(/\s+/g, ' '), h: t.h }; if (t.w) ends.set(part, t.x + t.w); r.parts.push(part);
  }
  for (const r of rows) {
    r.parts.sort((a, b) => a.x - b.x);
    // a word (or a barcode) that the file stores in pieces: pieces that touch are one
    for (let i = 1; i < r.parts.length;) {
      const a = r.parts[i - 1], b = r.parts[i], e = ends.get(a);
      if (e != null && Math.abs(b.x - e) < 0.12 * b.h && !/ $/.test(a.s) && !/^ /.test(b.s)) { a.s += b.s; a.h = Math.max(a.h, b.h); const n = ends.get(b); if (n != null) ends.set(a, n); else ends.delete(a); r.parts.splice(i, 1); } else i++;
    }
  }
  return rows.sort((a, b) => b.y - a.y);
}
export const lineText = (l: Line) => l.parts.map(p => p.s).join(' ').replace(/\s+/g, ' ').replace(/ ([,;:.)])/g, '$1').trim();

/** The Swiss list (SwissKosher data, published by the community of Basel): a table whose columns are at fixed places. */
export function parseSwiss(lines: Line[]): Item[] {
  const out: Item[] = []; let sec = '', sub: string[] = [], cert = '', cur: (Partial<Item> & { name: string; page: number; y: number; head: string[] }) | null = null, prevHeading = false, group: string[] = [];
  const COL = { name: [38, 330], m: [330, 348], code: [348, 432], pack: [432, 498], size: [498, 600] } as const;
  const at = (l: Line, [a, b]: readonly [number, number]) => l.parts.filter(p => p.x >= a && p.x < b).map(p => p.s).join(' ').replace(/\s+/g, ' ').trim();
  const flush = () => {
    if (!cur) return;
    const c = cur; cur = null; const note = [...new Set([...c.head, c.note ?? ''])].filter(Boolean).join(' · ');
    out.push(item('ch', out.length, { name: c.name, cat: c.cat, maker: c.maker, cert: c.cert, st: c.st, milk: '', codes: c.codes, pack: c.pack, note, page: c.page, y: c.y,
      neg: /nicht koscher|verboten|nichtkoscher|nicht erlaubt/i.test(note), symbol: /nur (koscher )?mit|nur mit dem/i.test(note) }));
  };
  const start = lines.findIndex((l, i) => /^IGFKL\b/i.test(lineText(l)) && lines.slice(i, i + 12).some(x => /\b\d{12,13}\b/.test(at(x, COL.code))));
  if (start < 0) throw new Error('המבנה של הרשימה השתנה');
  for (const l of lines.slice(Math.max(0, start - 3))) {
    const x = l.parts[0].x, h = Math.max(...l.parts.map(p => p.h)), t = lineText(l);
    if (/^- ?\d+ ?-$/.test(t)) continue;
    if (x < 38.5) {
      if (h >= 13) { flush(); sec = prevHeading && !sub.length ? `${sec} ${t}`.trim() : t; sub = []; cert = ''; group = []; prevHeading = true; continue; }
      if (h >= 11.3) { flush(); if (!prevHeading) sub = []; sub.push(t); cert = ''; group = []; prevHeading = true; continue; }
      if (h < 9.6) { flush(); cert = t; group = []; prevHeading = false; continue; }
      // 10 pt: a remark. Under a product it is about that product; before the products it is about all of them.
      if (cur) cur.note = [cur.note, t].filter(Boolean).join(' '); else group.push(t);
      prevHeading = false; continue;
    }
    prevHeading = false;
    const name = at(l, COL.name), code = at(l, COL.code), m = at(l, COL.m), pack = [at(l, COL.pack), at(l, COL.size)].filter(Boolean).join(' ');
    if (name && (!cur || code || m || pack || /[.!)]$/.test(cur.name) || cur.y - l.y > 14.9 || cur.page !== l.page || !/^[a-zäöü(,&-]/.test(name))) {
      flush(); cur = { name, page: l.page, y: l.y, cat: sec, maker: sub.join(', '), cert, st: m === 'm' ? 'D' : / P\b/.test(cert) ? 'P' : / D\b/.test(cert) ? 'D' : '', codes: [], pack, head: [...group] };
    } else if (name && cur) cur.name += ' ' + name;
    else if (cur && pack && !code) cur.pack = `${cur.pack ?? ''} ${pack}`.trim();
    if (cur) for (const c of code.match(/\d{7,14}/g) ?? []) cur.codes!.push(c);
  }
  flush();
  return out;
}
/**
 * The update sheets of the community of Basel: a heading (often with a condition), then a table of product, weight and barcode.
 * The condition above a table is kept with every product in it, also when the table runs over several pages.
 */
export function parseSwissUpdate(lines: Line[], id: string, title: string): Item[] {
  const codesOf = (l: Line) => (lineText(l).match(/\b\d{8}\b|\b\d{12,13}\b/g) ?? []).filter(checkDigitOk);
  const top = (l: Line) => Math.max(...l.parts.map(p => p.h));
  const use = lines.filter(l => top(l) >= 9.5 && !/^\d{1,3}$/.test(lineText(l)) && !/^(Produkt|Product)\b.*(Barcode|EAN)/i.test(lineText(l)) && !/Koscherupdate vom|Es freut uns|^sind:$/i.test(lineText(l)));
  const coded = use.filter(l => codesOf(l).length); if (!coded.length) return [];
  const tableX = Math.min(...coded.map(l => l.parts[0].x)), weightX = lines.flatMap(l => l.parts).find(p => /^(Gewicht|Weight|Menge|Inhalt)/i.test(p.s.trim()))?.x;
  const out: Item[] = []; let head: string[] = [], st: Status = '', open = false; const near = new Map<Line, Line[]>();
  for (const l of use) if (!codesOf(l).length && l.parts[0].x >= tableX - 2) {
    const c = coded.filter(k => k.page === l.page && Math.abs(k.y - l.y) < 24).sort((a, b) => Math.abs(a.y - l.y) - Math.abs(b.y - l.y))[0];
    if (c) near.set(c, [...(near.get(c) ?? []), l]);
  }
  const joined = new Set([...near.values()].flat());
  for (const l of use) {
    if (joined.has(l)) continue;
    const t = lineText(l), codes = codesOf(l);
    if (!codes.length) {
      if (/^(Parve|Milchig)$/i.test(t)) { st = /^p/i.test(t) ? 'P' : 'D'; head = []; open = false; continue; }
      if (open) { head = []; open = false; } head.push(t); continue;
    }
    open = true;
    const all = [l, ...(near.get(l) ?? [])].sort((a, b) => b.y - a.y), note = head.join(' ');
    const col = (from: number, to: number) => all.flatMap(k => k.parts.filter(p => p.x >= from && p.x < to).map(p => p.s)).join(' ');
    const cx = l.parts.find(p => /\d{8}/.test(p.s))!.x, split = weightX != null && weightX < cx ? weightX - 3 : cx;
    const clean = (x: string) => x.replace(/\b\d{8,14}\b/g, '').replace(/ ?- (?=[A-ZÄÖÜa-z])/g, '-').replace(/\s+/g, ' ').trim();
    const name = clean(col(0, split)) || clean(all.map(lineText).join(' '));
    out.push(item('ch', `${id}-${out.length}`, { name, pack: split < cx ? clean(col(split, cx)) : undefined, cat: title, codes, st, note, page: l.page, y: l.y, neg: /nicht (mehr )?(koscher|erlaubt)|verboten/i.test(note) }));
  }
  return out;
}

const NEG = /\b(not kosher|non.?kosher|not permitted|forbidden|warning|avoid|aren.?t kosher|isn.?t kosher|do not|except|ikke|ei ole kosher|nie (są|jest) koszern|niekoszern|nie wolno|oprócz|z wyjątkiem|uwaga)\b/i;
export interface Doc { src: string; lines: Line[]; text: string[]; hay: string[] }
/** Other PDFs are not turned into a table: the search shows the printed lines and opens the page itself. */
export function makeDoc(src: string, lines: Line[]): Doc {
  const text = lines.map(lineText); return { src, lines, text, hay: text.map(t => makeHay(t)) };
}
/** `y` gap up to which neighbouring lines belong to the same entry. */
/** `mid`: words may also stand in the middle of a word, and only such entries are returned. */
export function searchDoc(doc: Doc, words: string[], cap = 25, mid = false): Item[] {
  const out: Item[] = []; const used = new Set<number>();
  const at = (h: string) => words.every(w => h.includes(' ' + w)), hit = mid ? (h: string) => words.every(w => h.includes(w)) && !at(h) : at;
  for (const span of mid ? [0] : [0, 1, 2]) for (let i = 0; i < doc.hay.length && out.length < cap; i++) {
    const j = Math.min(doc.hay.length - 1, i + span); if (doc.lines[i].page !== doc.lines[j].page) continue;
    let taken = false; for (let k = i; k <= j; k++) if (used.has(k)) taken = true; if (taken) continue;
    if (!hit(doc.hay.slice(i, j + 1).join(''))) continue;
    if (span && (hit(doc.hay.slice(i + 1, j + 1).join('')) || hit(doc.hay.slice(i, j).join('')))) continue;
    if (/\.{6,}/.test(doc.text[i])) continue;                      // table of contents
    for (let k = i; k <= j; k++) used.add(k);
    const pg = doc.lines[i].page, from = Math.max(0, i - 2), to = Math.min(doc.lines.length - 1, j + 2);
    const around: string[] = []; for (let k = from; k <= to; k++) if (doc.lines[k].page === pg) around.push(doc.text[k]);
    const o = item(doc.src, `p${pg}-${i}`, { name: doc.text.slice(i, j + 1).join(' ').slice(0, 220), page: pg, y: doc.lines[i].y, lines: around, neg: NEG.test(around.join(' ')) });
    out.push(o);
  }
  return out;
}
export function findCodeInDoc(doc: Doc, code: string): Item[] {
  const n = normCode(code); const out: Item[] = [];
  doc.text.forEach((t, i) => { if ((t.match(/\d{8,14}/g) ?? []).some(c => normCode(c) === n)) out.push(item(doc.src, `c${i}`, { name: t, page: doc.lines[i].page, y: doc.lines[i].y, lines: doc.text.slice(Math.max(0, i - 2), i + 3), codes: [code] })); });
  return out;
}

// ---- search

export const queryWords = (q: string) => fold(q).split(' ').filter(Boolean);
/** Every word must begin a word of the record. The closest names first, valid certificates before expired ones. */
export function searchItems(items: Item[], words: string[], today: string, cap = 300, mid = false): { list: Item[]; total: number } {
  if (!words.length) return { list: [], total: 0 };
  const joined = words.join(' '), at = words.map(w => ' ' + w), ws = mid ? words : at; const hits: { i: Item; s: number }[] = [];
  for (const i of items) {
    if (!ws.every(w => i.hay.includes(w)) || mid && at.every(w => i.hay.includes(w))) continue;
    const n = fold(i.name), a = fold(i.alt ?? ''), b = fold(i.brand ?? '');
    let s = n === joined || a === joined ? 0 : (' ' + n).includes(' ' + joined) || (' ' + a).includes(' ' + joined) ? 1 : `${b} ${n}`.includes(joined) ? 1 : 2;
    if (ws.some(w => !i.hay.includes(w + ' '))) s += 3;          // "oreo" before "oreochromis"
    s += expired(i, today) ? 10 : 0; s += Math.min(n.length, 200) / 1000;
    hits.push({ i, s });
  }
  hits.sort((x, y) => x.s - y.s);
  // the Rabbinate renews the approval of the same product again and again: shown once, the one valid longest
  const seen = new Map<string, Item>(), list: Item[] = [];
  for (const { i } of hits) {
    if (i.src !== 'il') { list.push(i); continue; }
    const k = [fold(i.name), fold(i.alt ?? ''), i.cert, i.importer, i.attrs].join('|'), prev = seen.get(k);
    if (prev) { if ((i.exp ?? '') > (prev.exp ?? '')) list[list.indexOf(prev)] = i, seen.set(k, i); continue; }
    seen.set(k, i); list.push(i);
  }
  return { list: list.slice(0, cap), total: list.length };
}
/** Also finds a code that a list mentions only in a remark ("… is not permitted"): marked, so that it is not taken for an approval. */
export function byCode(items: Item[], code: string): Item[] {
  const n = normCode(code); if (n.length < 6) return [];
  return items.flatMap(i => i.codes.some(c => normCode(c) === n) ? [i] : i.note?.includes(n) && (i.note.match(/\d{8,14}/g) ?? []).some(c => normCode(c) === n) ? [{ ...i, id: i.id + ':note', inNote: true }] : []);
}
/** Digits typed or read only in part ("7610 0087", the last six…): 4 to 14 digits and nothing else. */
export const partialCode = (q: string) => { const d = q.replace(/[\s-]/g, ''); return /^\d{4,14}$/.test(d) ? d : ''; };
export type CodePart = 'start' | 'end' | 'middle';
const partOf = (c: string, d: string): CodePart | null => c.startsWith(d) || normCode(c).startsWith(d) ? 'start' : c.endsWith(d) ? 'end' : c.includes(d) ? 'middle' : null;
/** Records with a barcode that contains these digits; the beginning and the end first. Never a proof of the product by itself. */
export function byPartialCode(items: Item[], doc: Doc | undefined, d: string, cap = 60): { i: Item; part: CodePart; code: string }[] {
  const out: { i: Item; part: CodePart; code: string }[] = []; if (d.length < 4) return out; const full = normCode(d);
  for (const i of items) for (const c of i.codes) { const part = normCode(c) === full ? null : partOf(c, d); if (part) { out.push({ i, part, code: c }); break; } }
  doc?.text.forEach((t, n) => { for (const c of t.match(/\d{8,14}/g) ?? []) { const part = normCode(c) === full ? null : partOf(c, d); if (part) { out.push({ i: item(doc.src, `c${n}`, { name: t, page: doc.lines[n].page, y: doc.lines[n].y, lines: doc.text.slice(Math.max(0, n - 2), n + 3), codes: [c] }), part, code: c }); break; } } });
  return out.sort((a, b) => 'sem'.indexOf(a.part[0]) - 'sem'.indexOf(b.part[0])).slice(0, cap);
}
/** Edits (a letter more, less, other, or two swapped) between two words, or `max` + 1 when there are more. */
export function distance(a: string, b: string, max = 2): number {
  if (Math.abs(a.length - b.length) > max) return max + 1; let p2: number[] = [], p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const c = [i]; let low = i;
    for (let j = 1; j <= b.length; j++) { const x = a[i - 1] === b[j - 1] ? 0 : 1; let v = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + x); if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1); c[j] = v; if (v < low) low = v; }
    if (low > max) return max + 1; p2 = p; p = c; }
  return p[b.length];
}
/** All words of the lists with the number of records they are in. */
export function vocabulary(hays: Iterable<string>): Map<string, number> { const m = new Map<string, number>(); for (const h of hays) for (const w of new Set(h.split(' '))) if (w.length > 2 && !/\d/.test(w)) m.set(w, (m.get(w) ?? 0) + 1); return m; }
/** "nutela" → "nutella". Only words that no list has are changed; null when nothing near was found. */
export function suggest(words: string[], voc: Map<string, number>, cap = 4): string[] {
  const alt = words.map(w => {
    if (w.length < 4 || /\d/.test(w) || voc.has(w)) return [w]; const max = w.length >= 8 ? 2 : 1, near: { v: string; s: number }[] = []; let begins = false;
    for (const [v, n] of voc) { if (v.startsWith(w)) { begins = true; break; } const d = distance(w, v, max); if (d <= max) near.push({ v, s: d * 10 + (v[0] === w[0] ? 0 : 4) - Math.min(3, Math.log10(n + 1)) }); }
    return begins ? [w] : near.sort((a, b) => a.s - b.s).slice(0, cap).map(x => x.v);
  });
  if (alt.some(a => !a.length)) return [];
  const out = new Set<string>(); for (let k = 0; k < cap; k++) out.add(alt.map(a => a[Math.min(k, a.length - 1)]).join(' ')); out.delete(words.join(' ')); return [...out];
}
/** Products of the same list with a similar name (other flavours or sizes, that may differ in status). */
export function variants(items: Item[], it: Item, cap = 8): Item[] {
  if (it.lines) return [];
  if (it.cat?.startsWith('עדכון')) return [];
  const w = queryWords(it.brand && fold(it.brand).length > 2 ? it.brand : it.name.replace(/[«»"]/g, '')).filter(x => x.length > 2 && !/^\d/.test(x)).slice(0, it.brand ? 3 : 1); if (!w.length) return [];
  const cat = it.cat;
  return items.filter(x => x.id !== it.id && x.src === it.src && (!cat || x.cat === cat) && w.every(k => x.hay.includes(' ' + k)) && !(fold(x.name) === fold(it.name) && x.st === it.st)).slice(0, cap);
}

// ---- meaning

export const expired = (i: Item, today: string) => !!i.exp && i.exp < today;
export const STATUS_LABEL: Record<Status, string> = { P: 'פרווה', D: 'חלבי', M: 'בשרי', F: 'דגים', '': 'לא צוין אם חלבי או פרווה' };
export interface Prefs { chalavYisrael: boolean; pesach: boolean; noKitniyot: boolean }
export interface SourceInfo { country: string; org: string; kind: SourceKind; date?: string; notForPesach?: boolean; allStam?: boolean; oldAfterDays?: number }
export interface Alert { level: 'bad' | 'warn' | 'info'; text: string }

/** What to check before relying on a record. `match`: how the record was found. */
export function alerts(i: Item, s: SourceInfo, today: string, prefs: Prefs, match: 'code' | 'name' | 'part'): Alert[] {
  const a: Alert[] = []; const add = (level: Alert['level'], text: string) => a.push({ level, text });
  if (i.exp === '0000-00-00' || (i.src === 'il' && !i.exp)) add('bad', 'לא צוין תוקף ברשימה. לא להסתמך בלי בדיקה מול גוף הכשרות.');
  else if (expired(i, today)) add('bad', `התוקף הרשום עבר (${fmt(i.exp!)}). לא להסתמך בלי בדיקה מול גוף הכשרות.`);
  else if (i.exp && +i.exp.slice(0, 4) > +today.slice(0, 4) + 10) add('bad', `התוקף הרשום במקור (${fmt(i.exp)}) נראה כטעות הקלדה. לא להסתמך עליו.`);
  else if (i.exp === today) add('warn', 'התוקף הרשום מסתיים היום.');
  if (i.cert && /\d{1,2}\/\d{1,2}\/\d{4}|^\d{4,}$|^\d+ *\|/.test(i.cert)) add('bad', `חשוד: במקום שם גוף הכשרות כתוב במקור "${i.cert.slice(0, 40)}". כנראה טעות ברשימה, ולכן לא ברור מי אישר.`);
  if (i.inNote) add('bad', 'הברקוד מוזכר רק בהערה ליד המוצר הזה, אולי דווקא כחריג. לקרוא את ההערה במלואה.');
  if (i.neg) add('bad', 'ברשימה כתובה ליד המוצר הסתייגות או אזהרה. לקרוא את הנוסח המקורי.');
  if (i.lines) add('warn', 'זו שורה מתוך מסמך, ולא רשומה מסודרת. לפתוח את העמוד ולוודא שהיא מדברת על המוצר שביד.');
  if (match === 'part') add('warn', 'התאמה חלקית: רק חלק מהברקוד הוקלד. להשוות את כל הספרות לברקוד שעל האריזה.');
  if (match === 'name') add('warn', i.codes.length ? 'נמצא לפי שם. להשוות את הברקוד שברשימה לברקוד שעל האריזה.' : 'נמצא לפי שם, וברשימה אין ברקוד. לוודא שזה בדיוק אותו מוצר.');
  if (i.symbol) add('warn', i.src === 'il' ? 'האישור דורש שסמל הכשרות יופיע על האריזה.' : i.src === 'it' ? 'ברשימה מסומן שיש סמל כשרות על האריזה. לוודא שהוא מופיע.' : 'לפי הרשימה, כשר רק עם סמל הכשרות על האריזה.');
  if (i.batch) add('warn', `באישור רשומים פרטי ייצור מסוימים, וייתכן שהוא תקף רק להם: ${i.batch}`);
  if (/יש לבדוק לפני השימוש/.test(i.attrs ?? '')) add('warn', 'כתוב באישור: יש לבדוק לפני השימוש.');
  if (/ללא פיקוח הלכתי מחרקים/.test(i.attrs ?? '')) add('warn', 'כתוב באישור: ללא פיקוח הלכתי מחרקים.');
  if (prefs.chalavYisrael && i.st !== 'P' && i.st !== 'M' && i.st !== 'F' && i.milk !== 'israel') {
    if (i.milk) add('bad', `לא מתאים להעדפה שלך: ${i.milk === 'powder' ? 'אבקת חלב נכרי' : 'לא חלב ישראל'}.`);
    else if (i.st === 'D') add(s.allStam ? 'bad' : 'warn', s.allStam ? 'לא מתאים להעדפה שלך: לפי הרשימה, כל מוצרי החלב בה אינם חלב ישראל.' : 'לא כתוב שזה חלב ישראל.');
    else add('warn', 'לא צוין אם המוצר חלבי, ולכן גם לא אם הוא חלב ישראל.');
  }
  if (prefs.pesach) {
    if (i.pesach === 'kitniyot') add(prefs.noKitniyot ? 'bad' : 'warn', prefs.noKitniyot ? 'לא מתאים להעדפה שלך: כשר לפסח לאוכלי קטניות בלבד.' : 'כשר לפסח לאוכלי קטניות בלבד.');
    else if (i.pesach !== 'yes') add('bad', i.pesach === 'no' ? 'רשום כחמץ, לא לפסח.' : s.notForPesach ? 'הרשימה הזו אינה תקפה לפסח.' : 'לא כתוב שהמוצר כשר לפסח.');
  }
  if (s.country !== 'ישראל') add('info', `הרשימה נכתבה עבור מוצרים שנמכרים ב${s.country}. אותו מוצר ממפעל או ממדינה אחרים יכול להיות שונה.`);
  return a.sort((x, y) => 'bwi'.indexOf(x.level[0]) - 'bwi'.indexOf(y.level[0]));
}
const fmt = (k: string) => k.split('-').reverse().map(x => String(+x)).join('.');
export const fmtDay = fmt;

/** One line that says what the record says, and nothing more. */
export function summary(i: Item): string {
  if (i.lines) return 'מופיע במסמך';
  if (i.inNote) return 'מוזכר בהערה';
  const milk = i.st === 'D' ? i.milk === 'israel' ? ', חלב ישראל' : i.milk === 'powder' ? ', אבקת חלב נכרי' : i.milk === 'stam' ? (i.src === 'il' ? ', חמאת נכרי' : ', לא חלב ישראל') : '' : '';
  const pes = i.pesach === 'yes' ? ' · כשר לפסח' : i.pesach === 'kitniyot' ? ' · לפסח לאוכלי קטניות' : '';
  return (i.st ? STATUS_LABEL[i.st] : 'מופיע ברשימה') + milk + pes;
}
/** Do the records disagree about something that matters? Shown above the results of a scanned product. */
export function disagreements(list: Item[]): string[] {
  const out: string[] = [], st = new Set(list.filter(i => !i.inNote).map(i => i.st).filter(Boolean)); if (st.has('P') && st.has('D')) out.push('מקור אחד כותב פרווה ומקור אחר חלבי');
  return out;
}

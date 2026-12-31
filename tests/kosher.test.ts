import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import * as K from '../src/engine/kosherLists';
import { SOURCES, safeUrl, sourceOf } from '../src/engine/kosherSources';
import { KOSHER_LINKS } from '../src/engine/kosherLinks';
import { AGENCIES } from '../src/engine/kosherAgencies';
import { swissUpdates, okIl, digestIl, nativeBytes } from '../src/services/kosherData';
import { expandUpcE } from '../src/services/barcode';
import { pack } from '../scripts/kosher/pack.mjs';

const T = '2026-06-15', none = { chalavYisrael: false, pesach: false, noKitniyot: false };
const texts = (i: K.Item, prefs = none, match: 'code' | 'name' = 'code') => K.alerts(i, sourceOf(i.src), T, prefs, match).map(a => a.text).join('\n');
const rec = (p: any = {}) => ({ name4: 'שוקולד לדוגמה', name5: 'Sample Bar 100g', name7: '1000', name1: 'יבואן לדוגמה', name3: "בד''צ לדוגמה", name8: '31/12/2026', name6: 'Maker', name2: 'שוויץ', name10: 'חלבי | כשר לפסח קטניות | לאוכלי אבקת חלב עכו"ם', name11: '', name12: '', name14: '', name15: '', description: 'נוסח תווית: כשר חלבי | הערות לתעודה: סמל הכשרות חייב להופיע על גבי האריזה המקורית', ...p });

describe('text and barcodes', () => {
  it('accents, quotes and case do not matter', () => { expect(K.fold('Häagen-Dazs')).toBe('haagen dazs'); expect(K.fold("בד''צ")).toBe('בדצ'); expect(K.fold('Śmietana ŁOWICZ')).toBe('smietana lowicz'); });
  it('check digit', () => { for (const c of ['4006381333931', '96385074', '036000291452']) expect(K.checkDigitOk(c)).toBe(true); expect(K.checkDigitOk('4006381333932')).toBe(false); expect(K.checkDigitOk('123')).toBe(false); });
  it('UPC-A and EAN-13 with a zero are the same product', () => { const i = K.parseItaly({ prodotti: [{ id: 1, nome: 'A', hekhsher: 'X', stato: 'P', codici: ['0036000291452'] }] }); expect(K.byCode(i, '036000291452')).toHaveLength(1); });
  it('UPC-E is expanded', () => { expect(expandUpcE('04252614')).toBe('042100005264'); expect(K.checkDigitOk(expandUpcE('04252614'))).toBe(true); expect(expandUpcE('4006381333931')).toBe('4006381333931'); });
  it('CSV with quotes, separators and line breaks inside a cell', () => expect(K.parseCsv('\uFEFFa;"b;""c""\nd";e\r\n;;\n1;2;3', ';')).toEqual([['a', 'b;"c" d', 'e'], ['1', '2', '3']]));
});

describe('the Chief Rabbinate list', () => {
  const items = K.parseIsrael(pack([rec(), rec({ name4: 'ישן', name5: 'Old', name8: '01/01/2025', name10: 'פרווה | חמץ' }), rec({ name4: 'גבינה', name5: 'Cheese', name10: 'חלבי | חלב ישראל משעת החליבה | כשר לפסח', name11: 'L1 | L2', name15: '01/02/2027' })], '2026-06-01T00:00:00') as any);
  it('fields are kept as published', () => { const i = items[0]; expect(i).toMatchObject({ name: 'שוקולד לדוגמה', alt: 'Sample Bar 100g', st: 'D', milk: 'powder', pesach: 'kitniyot', exp: '2026-12-31', importer: 'יבואן לדוגמה', symbol: true, certNo: '1000' }); expect(K.summary(i)).toBe('חלבי, אבקת חלב נכרי · לפסח לאוכלי קטניות'); });
  it('an expired approval is marked and comes last', () => { expect(texts(items[1])).toMatch(/התוקף הרשום עבר/); const r = K.searchItems([{ ...items[1], hay: items[0].hay }, items[0]], ['sample'], T); expect(r.list[0].id).toBe(items[0].id); });
  it('a missing or impossible date is not trusted', () => { expect(texts({ ...items[0], exp: undefined })).toMatch(/לא צוין תוקף/); expect(texts({ ...items[0], exp: '2226-05-07' })).toMatch(/טעות הקלדה/); });
  it('a certificate limited to batches says so', () => expect(texts(items[2])).toMatch(/L1 · L2/));
  it('preferences', () => {
    expect(texts(items[0], { ...none, chalavYisrael: true })).toMatch(/לא מתאים להעדפה שלך: אבקת חלב נכרי/); expect(texts(items[2], { ...none, chalavYisrael: true })).not.toMatch(/חלב ישראל/);
    expect(texts(items[0], { ...none, pesach: true })).toMatch(/קטניות בלבד/); expect(K.alerts(items[0], sourceOf('il'), T, { chalavYisrael: false, pesach: true, noKitniyot: true }, 'code')[0].level).toBe('bad');
    expect(texts(items[1], { ...none, pesach: true })).toMatch(/חמץ/); expect(texts(items[2], { ...none, pesach: true })).not.toMatch(/לפסח/);
  });
  it('a record found by name asks to verify', () => expect(texts(items[0], none, 'name')).toMatch(/נמצא לפי שם/));
  it('the shipped file is whole, matches its hash and is searched quickly', async () => {
    const ds = JSON.parse(fs.readFileSync('public/kosher-il.json', 'utf8')), meta = JSON.parse(fs.readFileSync('public/kosher-meta.json', 'utf8')); expect(okIl(ds)).toBe(true); expect(await digestIl(ds)).toBe(meta.il.hash);
    const all = K.parseIsrael(ds); expect(all.length).toBe(meta.il.n); expect(all.filter(i => !i.st).length / all.length).toBeLessThan(0.02); expect(all.every(i => !i.exp || /^2\d\d\d-\d\d-\d\d$/.test(i.exp))).toBe(true);
    const t = Date.now(); for (let k = 0; k < 10; k++) K.searchItems(all, ['chocolate'], T); expect(Date.now() - t).toBeLessThan(3000);
  });
});

describe('other lists', () => {
  it('Italy', () => { const [a, b] = K.parseItaly({ prodotti: [{ id: 7, sezione: '1 - Bevande', marca: 'Brand', nome: 'Juice', hekhsher: 'OU', stato: 'P Pesce', codici: ['4006381333931'], simbolo: true }, { id: 8, nome: 'Milk', hekhsher: '', stato: 'L' }] }); expect(a).toMatchObject({ id: 'it:7', st: 'F', cat: 'Bevande', symbol: true }); expect(b.st).toBe('D'); expect(() => K.parseItaly({ prodotti: [{ foo: 1 }] })).toThrow(); });
  it('Colombia', () => { const i = K.parseColombia('Nombre;Marca;Estatus;Categoria;Fábricante;Observaciones\nQueso;Marca;Lácteo;Quesos;F;Jalav Stam\nPan;M;Parve;P;F;'); expect(i.map(x => [x.st, x.milk])).toEqual([['D', 'stam'], ['P', '']]); expect(() => K.parseColombia('A;B\n1;2')).toThrow(/המבנה/); });
  it('Belgium: dates, and no date is never valid', () => {
    const h = 'Source,Product,Brand,Category,Article code,Document,Status,Certificate / list URL\n', i = K.parseBelgium(h + 'SH,Drink,B,C,,K1,Valid until 2026-12-31 (K1),https://x.example/a.pdf\nSH,Old,B,C,,K2,Expired 2020-12-31,\nSH,Odd,B,C,,K3,archive,javascript:alert(1)');
    expect(i.map(x => x.exp)).toEqual(['2026-12-31', '2020-12-31', '0000-00-00']); expect(texts(i[2])).toMatch(/לא צוין תוקף/); expect(i[2].url).toBeUndefined();
  });
  it('New Zealand', () => { const i = K.parseNewZealand(',,\nCategory,Brand ,Name,Status ,Symbol,Comments ,Referenced from \nA,B,C,D,,must have Kosher symbol.,KA\nA,B,E,P,Yes,,'); expect(i.map(x => [x.st, x.symbol])).toEqual([['D', true], ['P', true]]); });
  it('Cyprus', () => { const i = K.parseCyprus([['Product Name', 'Brand Name', 'Kosher Symbol', 'Note'], ['Ice', 'B', 'OU-D', 'Not chalav israel'], ['Milk', 'A', 'CK - chalav israel', ''], ['Pasta', 'C', 'OU', '']]); expect(i.map(x => [x.st, x.milk])).toEqual([['D', 'stam'], ['D', 'israel'], ['', '']]); });
  const L = (y: number, ...p: [number, string, number][]): K.Line => ({ page: 1, y, parts: p.map(([x, s, h]) => ({ x, s, h })) });
  it('the Swiss table: heading, producer, certifier, remark, wrapped name', () => {
    const i = K.parseSwiss([L(800, [36, 'Schokolade', 14]), L(785, [36, 'Fabrik', 12]), L(770, [36, 'IGFKL D', 9]), L(760, [36, 'Gilt fuer alle', 10]), L(745, [41, 'BAR DUNKEL', 11], [339, 'm', 12], [353, '4006381333931', 11], [438, 'Tafel', 11], [502, '100 g', 11]), L(732, [36, 'Achtung! Koscher nur mit dem OU-Logo', 10]),
      L(718, [41, 'Keks mit', 11], [353, '96385074', 11]), L(705, [41, 'zucker', 11]), L(690, [36, 'KLBD', 9]), L(676, [41, 'Sauce', 11]), L(660, [36, 'verboten mit Wein', 10]), L(640, [36, 'Saucen', 14]), L(620, [41, 'Senf', 11])]);
    expect(i.map(x => x.name)).toEqual(['BAR DUNKEL', 'Keks mit zucker', 'Sauce', 'Senf']);
    expect(i[0]).toMatchObject({ st: 'D', cert: 'IGFKL D', cat: 'Schokolade', maker: 'Fabrik', codes: ['4006381333931'], symbol: true, pack: 'Tafel 100 g' }); expect(i[0].note).toBe('Gilt fuer alle · Achtung! Koscher nur mit dem OU-Logo'); expect(i[1].note).toBe('Gilt fuer alle');
    expect(i[2]).toMatchObject({ cert: 'KLBD', neg: true }); expect(i[3]).toMatchObject({ cat: 'Saucen' }); expect(i[3].cert).toBeUndefined(); expect(K.disagreements([i[0], { ...i[0], st: 'P' }])).toHaveLength(1);
    expect(texts(i[0], { ...none, pesach: true })).toMatch(/אינה תקפה לפסח/);
  });
  it('an update sheet keeps its condition for every product, on every page', () => {
    const P = (page: number, l: K.Line) => ({ ...l, page });
    const i = K.parseSwissUpdate([L(700, [99, 'Parve', 16]), L(680, [99, 'Marke', 11]), L(660, [99, 'Nur mit Code A', 11]), L(640, [105, 'Produkt', 11], [317, 'Gewicht', 11], [386, 'Barcodenummer', 11]), L(600, [105, 'Drink', 11], [317, '1', 11], [325, 'l', 11], [386, '4006381333931', 11]),
      P(2, L(790, [320, 'Gemeinde', 8])), P(2, L(713, [105, 'Joghurt Natur mit', 11])), P(2, L(700, [317, '400 g', 11], [386, '96385074', 11])), P(2, L(687, [105, 'Kokos', 11])), P(2, L(640, [99, 'Andere', 11])), P(2, L(600, [105, 'Sirup', 11], [386, '036000291452', 11]))], 'u1', 'עדכון');
    expect(i.map(x => [x.name, x.note, x.st])).toEqual([['Drink', 'Marke Nur mit Code A', 'P'], ['Joghurt Natur mit Kokos', 'Marke Nur mit Code A', 'P'], ['Sirup', 'Andere', 'P']]); expect(i[0].pack).toBe('1 l');
  });
  it('only update sheets newer than the list, once each', () => { const u = (d: string) => `<a href="https://igb.ch/wp-content/uploads/2026/12/Koscherupdate_${d}.pdf">`; expect(swissUpdates(u('13.12.2026') + u('17.12.2026') + u('13.12.2026') + u('01.12.2025'), 'https://igb.ch/x/Koscherliste.IGB_.20260106.pdf').map(x => x.day)).toEqual(['20261217', '20261213']); });
  it('a word stored in touching pieces is one word; columns stay apart', () => { const l = K.toLines(1, [{ str: '202', x: 174, y: 17, h: 10, w: 14 }, { str: '6', x: 188.2, y: 17.4, h: 10, w: 5 }, { str: 'Januar', x: 148, y: 17, h: 10, w: 24 }, { str: 'next', x: 300, y: 17, h: 10, w: 20 }]); expect(l).toHaveLength(1); expect(K.lineText(l[0])).toBe('Januar 2026 next'); expect(l[0].parts).toHaveLength(3); });
  it('documents: a hit shows the lines around it; words over two lines; warnings', () => {
    const d = K.makeDoc('lv', [L(700, [60, 'BBQ Sauce', 11], [180, 'Brand', 11], [300, 'Sweet, only if produced in', 11]), L(687, [300, 'Holland', 11]), L(600, [60, 'WARNING! Cheese snack is not kosher!', 11]), L(500, [60, 'Tea .......... 5', 11])]);
    expect(K.searchDoc(d, ['brand', 'sauce'])[0].lines).toContain('Holland'); expect(K.searchDoc(d, ['brand', 'holland'])).toHaveLength(1); expect(K.searchDoc(d, ['tea'])).toHaveLength(0);
    const w = K.searchDoc(d, ['cheese'])[0]; expect(w.neg).toBe(true); expect(texts(w)).toMatch(/הסתייגות/); expect(K.summary(w)).toBe('מופיע במסמך'); expect(K.searchDoc(d, ['cheese'])).toHaveLength(1);
  });
});

describe('search', () => {
  it('a barcode that a remark excludes is never shown as approved', () => { const i = K.parseItaly({ prodotti: [{ id: 9, nome: 'Oil', hekhsher: '', stato: 'P', codici: ['96385074'], note: '4006381333931 ist nicht erlaubt!' }] }), [h] = K.byCode(i, '4006381333931'); expect(h.inNote).toBe(true); expect(K.summary(h)).toBe('מוזכר בהערה'); expect(K.alerts(h, sourceOf('it'), T, none, 'code')[0]).toMatchObject({ level: 'bad' }); expect(K.byCode(i, '96385074')[0].inNote).toBeUndefined(); });
  const [a, b, c] = K.parseItaly({ prodotti: [{ id: 1, sezione: 'x', marca: 'Brand', nome: 'Dark', hekhsher: '', stato: 'L' }, { id: 2, sezione: 'x', marca: 'Brand', nome: 'Dark vegan', hekhsher: '', stato: 'P' }, { id: 3, sezione: 'y', marca: 'Other', nome: 'Darkness', hekhsher: '', stato: 'P' }] });
  it('every word must start a word', () => { expect(K.searchItems([a, b, c], K.queryWords('brand dark'), T).list.map(i => i.id)).toEqual(['it:1', 'it:2']); expect(K.searchItems([a, b, c], ['ark'], T).total).toBe(0); expect(K.searchItems([a], [], T).total).toBe(0); });
  it('a similar product with another status is offered for comparison', () => expect(K.variants([a, b, c], a).map(i => i.id)).toEqual(['it:2']));
});

describe('sources', () => {
  it('files from the native bridge: base64 (also with line breaks), or JSON that was already parsed', () => { const t = (d: unknown) => new TextDecoder().decode(nativeBytes(d)); expect(t(btoa('hello world').replace(/(.{4})/g, '$1\n'))).toBe('hello world'); expect(JSON.parse(t({ a: 'א' }))).toEqual({ a: 'א' }); expect(nativeBytes(undefined)).toHaveLength(0); });
  it('an address can be corrected only within the same site', () => { const was = 'https://www.a.example/x.pdf'; expect(safeUrl('https://a.example/y.pdf', was)).toBe('https://a.example/y.pdf'); for (const u of ['https://evil.example/y.pdf', 'http://a.example/y.pdf', 'https://u:p@a.example/', undefined, 'x']) expect(safeUrl(u, was)).toBe(was); });
  it('only open data is shipped; every other list is downloaded by the phone', () => { expect(SOURCES.filter(s => s.via === 'repo').map(s => s.id)).toEqual(['il']); expect(fs.readdirSync('public').filter(f => f.startsWith('kosher'))).toEqual(['kosher-il.json', 'kosher-meta.json']); expect(new Set(SOURCES.map(s => s.id)).size).toBe(SOURCES.length); });
  it('links are complete', () => { for (const l of [...KOSHER_LINKS, ...AGENCIES.filter(a => a.url)]) expect(() => new URL(l.url!)).not.toThrow(); expect(new Set(KOSHER_LINKS.map(l => l.url)).size).toBe(KOSHER_LINKS.length); });
});

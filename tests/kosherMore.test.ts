import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { byPartialCode, distance, makeDoc, makeHay, parseIsrael, partialCode, queryWords, searchDoc, searchItems, suggest, vocabulary, alerts, type Item } from '../src/engine/kosherLists';
import { AGENCIES, agencyOf, badCert, isMine } from '../src/engine/kosherAgencies';
import { analyse, eNumbers } from '../src/engine/ingredients';
import { itemKey, refreshSaved, type Saved } from '../src/services/kosherMine';
import { sourceOf } from '../src/engine/kosherSources';
import { planNotifications } from '../src/services/notifyPlan';
import { settings } from '../src/data/store';
import { mergeData } from '../src/services/merge';
const I = (id: string, name: string, x: Partial<Item> = {}): Item => ({ id, src: 'ch', name, st: '', milk: '', pesach: '', codes: [], hay: makeHay(name, x.brand), ...x });
const T = '2027-01-10', keys = (t: string, o = {}) => analyse(t, o).filter(f => !f.trace).map(f => f.key);

describe('search by a part', () => {
  const L = [I('1', 'Samplella spread', { codes: ['7610000000011'] }), I('2', 'Ella crackers', { codes: ['00012345678905'] }), I('3', 'Other', { codes: ['8076101234567'] })];
  it('the middle of a word is a separate result', () => { expect(searchItems(L, queryWords('ella'), T).list.map(i => i.id)).toEqual(['2']); expect(searchItems(L, queryWords('ella'), T, 9, true).list.map(i => i.id)).toEqual(['1']); });
  it('in a document too', () => { const d = makeDoc('lv', [{ page: 1, y: 9, parts: [{ x: 0, s: 'Samplella 100 g' }] }, { page: 1, y: 2, parts: [{ x: 0, s: 'Ella 5' }] }] as any); expect(searchDoc(d, ['ella']).length).toBe(1); expect(searchDoc(d, ['ella'], 9, true).map(i => i.name)).toEqual(['Samplella 100 g']); });
  it('part of a barcode', () => {
    expect(partialCode('7610 00')).toBe('761000'); expect(partialCode('123')).toBe(''); expect(partialCode('a1234')).toBe(''); expect(partialCode('1664 beer')).toBe('');
    expect(byPartialCode(L, undefined, '7610').map(x => [x.i.id, x.part])).toEqual([['1', 'start'], ['3', 'middle']]); expect(byPartialCode(L, undefined, '0011').map(x => x.part)).toEqual(['end']); expect(byPartialCode(L, undefined, '1234567').map(x => [x.i.id, x.part])).toEqual([['2', 'start'], ['3', 'end']]);
    expect(byPartialCode(L, undefined, '7610000000011')).toEqual([]); expect(alerts(L[0], sourceOf('ch'), T, { chalavYisrael: false, pesach: false, noKitniyot: false }, 'part').some(a => /התאמה חלקית/.test(a.text))).toBe(true);
  });
  it('a mistyped name gets a suggestion, a known one does not', () => {
    const v = vocabulary(L.map(i => i.hay)); expect(suggest(['samplela'], v)).toEqual(['samplella']); expect(suggest(['smaplella'], v)).toEqual(['samplella']); expect(suggest(['crakers', 'ella'], v)).toEqual(['crackers ella']); expect(suggest(['samplella'], v)).toEqual([]); expect(suggest(['sampl'], v)).toEqual([]); expect(suggest(['zzzzzz'], v)).toEqual([]);
    expect(distance('abcd', 'abdc')).toBe(1); expect(distance('abc', 'abcdef')).toBe(3);
  });
});
describe('certifiers', () => {
  const of = (cert: string, src = 'il') => agencyOf({ cert, src })?.id;
  it('names as they are written in the lists', () => {
    for (const [c, id] of [['OU', 'ou'], ['OU D', 'ou'], ['OK D', 'ok'], ['סטאר K', 'stark'], ['Star K - D', 'stark'], ['כk', 'kofk'], ['Kof K - D', 'kofk'], ['משולש K', 'trik'], ['מועצת הרבנים שיקגו-cRc', 'crc'], ['התאחדות הרבנים דארה"ב וקנדה CRC', 'hisachdus'], ['בד"צ בית יוסף', 'beityosef'], ["BD'TZ Bet Yossef", 'beityosef'], ['בד"צ מחזיקי הדת בעלז', 'belz'], ['MK - Manchester Bet Din', 'mkm'], ['MK - Kosher Montreal', 'mk'], ['בית דין לונדון', 'klbd'], ['London Beit Din', 'klbd'], ['KA', 'ka'], ['ועד לענייני כשרות אוסטרליה KOSHER AUSTRALIA', 'kaus'], ['בד"צ חתם סופר ב"ב', 'chatambb'], ['חוג חתם סופר פ"ת', 'chatampt'], ['עדת יראים - פאריז', 'yereim'], ['בית דין פאריז', 'bdp'], ['Shomre Hadas', 'antwerp'], ['ועד הכשרות שע"י רבני מזרח אירופה E.E.K', 'eek'], ['OK (Circle K)', 'ok']] as const) expect(of(c), c).toBe(id);
    expect(of('מחזיקי הדת אנטווערפען')).toBeUndefined(); expect(of('KSA')).toBeUndefined(); expect(agencyOf({ src: 'co' })?.id).toBe('vkc'); expect(new Set(AGENCIES.map(a => a.id)).size).toBe(AGENCIES.length); expect(AGENCIES.find(a => a.id === 'lab')!.none).toBe(true);
  });
  it('most of the Israeli list has a badge', () => { const a = parseIsrael(JSON.parse(fs.readFileSync('public/kosher-il.json', 'utf8'))), n = a.filter(i => agencyOf(i)).length / a.length; expect(n).toBeGreaterThan(0.93); });
  it('a date instead of a certifier is suspicious', () => { expect(badCert('11/11/2026')).toBe(true); expect(badCert('KF')).toBe(false); expect(alerts(I('1', 'x', { src: 'il', cert: '11/11/2026', exp: '2028-01-01' }), sourceOf('il'), T, { chalavYisrael: false, pesach: false, noKitniyot: false }, 'name')[0].text).toMatch(/חשוד/); });
  it('mine: by certifier or by a whole list', () => { expect(isMine(I('1', 'x', { cert: 'OU' }), ['ou'])).toBe(true); expect(isMine(I('1', 'x'), ['src:ch'])).toBe(true); expect(isMine(I('1', 'x'), ['ou'])).toBe(false); expect(isMine(I('1', 'x'), [])).toBe(false); });
});
describe('ingredients', () => {
  it('numbers, also as a camera reads them', () => { expect(eNumbers('E120, E-471 (E 322) E47I E12O, £163 INS (471, 920) 500 g 1200').map(x => x.n)).toEqual([120, 471, 322, 471, 120, 163, 471, 920]); expect(eNumbers('(5120) (471=) (=904)').map(x => x.n)).toEqual([120, 471, 904]); expect(keys('(120g) (471 מל) (120%)')).toEqual([]); expect(analyse('E120')[0]).toMatchObject({ level: 'no' }); expect(analyse('E120')[0].src).toMatch(/פראג.*עמוד 33.*הלסינקי/); expect(keys('E330, E300, E202')).toEqual([]); });
  it('Hebrew', () => { expect(keys('סוכר, ג׳לטין, צבע מאכל (קרמין), מתחלב (E471), חומרי טעם וריח, אבקת חלב')).toEqual(expect.arrayContaining(['gelatin', 'carmine', 'e471', 'flavour', 'milk'])); expect(keys('ללא ג׳לטין')).toEqual([]); expect(keys('חלבון ביצה, חלב קוקוס, חמאת קקאו, מתחלב (לציטין סויה)')).toEqual([]); expect(keys('בשר בקר, שומן מן החי')).toEqual(expect.arrayContaining(['meat', 'fat'])); });
  it('other languages', () => {
    expect(keys('sugar, pork gelatine, milk')).toEqual(['pork', 'gelatin', 'milk']); expect(keys('Zucker, Speisegelatine (Schwein), Süßmolkenpulver')).toEqual(expect.arrayContaining(['pork', 'gelatin', 'cheese'])); expect(keys('sucre, gélatine de porc, présure, beurre')).toEqual(expect.arrayContaining(['pork', 'gelatin', 'rennet', 'milk'])); expect(keys('zucchero, strutto, caglio, latte')).toEqual(expect.arrayContaining(['pork', 'rennet', 'milk'])); expect(keys('azúcar, manteca de cerdo, suero de leche')).toEqual(expect.arrayContaining(['pork', 'cheese', 'milk'])); expect(keys('cukier, żelatyna wieprzowa')).toEqual(expect.arrayContaining(['pork', 'gelatin']));
    expect(keys('water, sugar, cocoa butter, coconut milk, sunflower oil, salt, wheat flour, soy lecithin')).toEqual([]); expect(keys('emulsifier (soya lecithin)')).toEqual([]); expect(keys('Traubenzucker, Meersalz')).toEqual([]); expect(keys('cream of tartar')).toEqual(['tartar']); expect(keys('thickener')).toEqual([]); expect(keys('gelatlne, cochineai')).toEqual(expect.arrayContaining(['gelatin', 'carmine']));
  });
  it('a negation covers only its own word', () => { expect(keys('gelatin free of sugar, no artificial flavours')).toEqual(['gelatin']); expect(keys('without sugar, gelatin')).toEqual(['gelatin']); });
  it('"may contain" is marked apart; Passover only when asked', () => { const a = analyse('Sugar, cocoa. May contain milk and shrimp.'); expect(a.map(f => [f.key, f.trace])).toEqual([['shell', true], ['milk', true]]); expect(analyse('milk. May contain milk')[0].trace).toBe(false); expect(keys('wheat flour')).toEqual([]); expect(keys('wheat flour', { pesach: true })).toEqual(['grain']); });
});
describe('saved products', () => {
  const i = I('il:5', 'דוגמה', { src: 'il', cert: 'OU', exp: '2027-02-01' }), p: Saved = { id: 'a', name: 'דוגמה', v: 'yes', alert: 14, src: 'il', key: itemKey(i), exp: i.exp, at: 1, updatedAt: 1 };
  it('a renewed approval updates the date; one that is gone is marked', () => { expect(refreshSaved([p], { il: { items: [i] } })).toBeNull(); expect(refreshSaved([p], { il: { items: [i, { ...i, id: 'il:9', exp: '2028-02-01' }] } })![0]).toMatchObject({ exp: '2028-02-01', change: 'renewed' }); expect(refreshSaved([p], { il: { items: [I('il:1', 'אחר', { src: 'il' })] } })![0].change).toBe('gone'); expect(refreshSaved([p], {})).toBeNull(); });
  it('reminders two weeks before and on the day', () => { const base = { events: [], tasks: [], specials: [], settings: { ...settings.value, notifications: { ...settings.value.notifications, enabled: true } }, place: { id: 'x', name: 'x', lat: 31.7, lon: 35.2, tz: 'Asia/Jerusalem' } as any }, now = new Date(2027, 0, 5, 9); const k = (s: Saved[]) => planNotifications({ ...base, kosher: s }, now).filter(x => x.key.startsWith('kosher:')).map(x => `${x.at.getDate()}.${x.at.getMonth() + 1} ${x.at.getHours()}`); expect(k([p])).toEqual(['18.1 10', '1.2 10']); expect(k([{ ...p, alert: 0 }])).toEqual([]); expect(k([{ ...p, exp: undefined }])).toEqual([]); });
  it('merging a backup keeps the newer of both sides', () => { const kv = (v: any) => ({ kv: [{ key: 'kosherMine', value: v }, { key: 'other', value: v.length }] }); const r = mergeData(kv([p]), kv([{ ...p, name: 'חדש', updatedAt: 5 }, { ...p, id: 'b' }]), new Set()).data.kv; expect(r.find(x => x.key === 'kosherMine').value.map((x: any) => [x.id, x.name])).toEqual([['a', 'חדש'], ['b', 'דוגמה']]); expect(r.find(x => x.key === 'other').value).toBe(1); });
});

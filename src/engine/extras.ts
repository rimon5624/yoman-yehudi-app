// Small calculators: mourning periods, gematria, Kiddush Levana window, challah shiurim, maaser balance.
import { HDate, HebrewCalendar, Molad } from '@hebcal/core';
import * as KZ from 'kosher-zmanim';
import type { Place } from './cities';
import type { ZmanimSettings } from './zmanim';
import { jewishRange } from './jewish';
import { dayKey, hebMonthName } from './hebrew';

// ------------------------------------------------------------------ Hebrew month arithmetic
/** Same day `n` Hebrew months later (clamped to the month length). */
export function addHebMonths(hd: HDate, n: number): HDate {
  let m = hd.getMonth(), y = hd.getFullYear();
  for (let i = 0; i < n; i++) {
    const first = new HDate(1, m, y).add(HDate.daysInMonth(m, y), 'd');
    m = first.getMonth(); y = first.getFullYear();
  }
  return new HDate(Math.min(hd.getDate(), HDate.daysInMonth(m, y)), m, y);
}

// ------------------------------------------------------------------ Mourning
export interface Mourning {
  burial: HDate; shivaEnd: HDate; sheloshimEnd: HDate;
  kaddishEnd?: HDate; twelveMonthsEnd?: HDate; firstYahrzeit: HDate;
  shabbatInShiva: HDate[]; warnings: string[];
}
/**
 * Basic mourning dates. Shiva: from the burial (day 1) until the morning of day 7. Sheloshim: until the morning of
 * day 30. For a parent: Kaddish for 11 months from the death and 12 months of mourning. A festival during the shiva
 * or sheloshim changes the count – flagged, not computed (ask a rav).
 */
export function mourning(death: HDate, burial: HDate, parent: boolean, place: Place, zs: ZmanimSettings): Mourning {
  const warnings: string[] = [];
  const shivaEnd = burial.add(6, 'd'), sheloshimEnd = burial.add(29, 'd');
  const r = jewishRange(burial.greg(), sheloshimEnd.greg(), place, zs);
  const festivalDays = [...r.entries()].filter(([, v]) => v.items.some(i => i.yomTov && /Yom Kippur|Rosh Hashana|Pesach|Shavuot|Sukkot|Shmini Atzeret|Simchat Torah/.test(i.desc)));
  const inRange = (a: HDate, b: HDate) => festivalDays.filter(([k]) => k >= dayKey(a.greg()) && k <= dayKey(b.greg()));
  const burialDay = r.get(dayKey(burial.greg()));
  const cholHamoed = burialDay?.items.some(i => /CH''M|Chol ha-Moed/.test(i.desc));
  if (burialDay?.yomTov || cholHamoed) warnings.push('הקבורה בחג או בחול המועד – השבעה מתחילה רק אחרי החג. יש לשאול רב לגבי הספירה.');
  else if (inRange(burial.next(), shivaEnd).length) warnings.push('חל חג בתוך השבעה – החג מפסיק את השבעה (ובדרך כלל גם משפיע על השלושים). יש לשאול רב.');
  else if (inRange(shivaEnd.next(), sheloshimEnd).length) warnings.push('חל חג בתוך השלושים – החג עשוי לבטל את גזירת השלושים. יש לשאול רב.');
  if (burial.abs() - death.abs() >= 3) warnings.push('הקבורה הייתה 3 ימים או יותר אחרי הפטירה – יש הנוהגים בשנה הראשונה לציין את היארצייט ביום הקבורה. יש לברר את המנהג.');
  const shabbatInShiva: HDate[] = [];
  for (let d = burial; d.abs() <= shivaEnd.abs(); d = d.next()) if (d.greg().getDay() === 6) shabbatInShiva.push(d);
  return {
    burial, shivaEnd, sheloshimEnd, shabbatInShiva, warnings,
    kaddishEnd: parent ? addHebMonths(death, 11).prev() : undefined,
    twelveMonthsEnd: parent ? addHebMonths(death, 12).prev() : undefined,
    firstYahrzeit: HebrewCalendar.getYahrzeit(death.getFullYear() + 1, death)!,
  };
}

// ------------------------------------------------------------------ Gematria
const LETTERS = 'אבגדהוזחטיכלמנסעפצקרשת';
const VALUES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 200, 300, 400];
const FINALS: Record<string, [string, number]> = { 'ך': ['כ', 500], 'ם': ['מ', 600], 'ן': ['נ', 700], 'ף': ['פ', 800], 'ץ': ['צ', 900] };
export interface Gematria { standard: number; gadol: number; katan: number; siduri: number; atbash: string; letters: number }
export function gematria(text: string): Gematria {
  let standard = 0, gadol = 0, katan = 0, siduri = 0, letters = 0, atbash = '';
  for (const ch0 of text.replace(/[֑-ׇ]/g, '')) {
    const fin = FINALS[ch0];
    const ch = fin ? fin[0] : ch0;
    const i = LETTERS.indexOf(ch);
    if (i < 0) { atbash += ch0; continue; }
    const v = VALUES[i];
    letters++; standard += v; gadol += fin ? fin[1] : v; siduri += i + 1;
    katan += v >= 100 ? v / 100 : v >= 10 ? v / 10 : v;
    atbash += LETTERS[21 - i];
  }
  return { standard, gadol, katan, siduri, atbash, letters };
}

// ------------------------------------------------------------------ Kiddush Levana
export interface Levana { monthName: string; molad: Date; moladText: string; start: Date; end: Date; start3: Date; start7: Date; endMoldos: Date; end15: Date }
/** Window for the Hebrew month of `hd`. Start after 3 or 7 days from the molad; end at half a lunar month or 15 days. */
export function levana(hd: HDate, startDays: 3 | 7, endRule: 'moldos' | '15'): Levana {
  const y = hd.getFullYear(), m = hd.getMonth();
  const jc: any = new (KZ as any).JewishCalendar(y, m, 1);
  const d = (x: any) => x.toJSDate() as Date;
  const r = { molad: d(jc.getMoladAsDate()), start3: d(jc.getTchilasZmanKidushLevana3Days()), start7: d(jc.getTchilasZmanKidushLevana7Days()), endMoldos: d(jc.getSofZmanKidushLevanaBetweenMoldos()), end15: d(jc.getSofZmanKidushLevana15Days()) };
  const mol = new Molad(y, m);
  return { ...r, monthName: hebMonthName(m, y), moladText: mol.render('he', { hour12: false }), start: startDays === 3 ? r.start3 : r.start7, end: endRule === 'moldos' ? r.endMoldos : r.end15 };
}

// ------------------------------------------------------------------ Challah
export type ChallahShiur = 'naeh' | 'ovadia' | 'chazonish';
export const CHALLAH_SHIUR: Record<ChallahShiur, { label: string; bracha: number }> = {
  naeh: { label: 'הגר״ח נאה – 1.666 ק״ג', bracha: 1.666 },
  ovadia: { label: 'הרב עובדיה יוסף – 1.56 ק״ג', bracha: 1.56 },
  chazonish: { label: 'החזון איש – 2.25 ק״ג', bracha: 2.25 },
};
export const CHALLAH_MIN_NO_BRACHA = 1.2;
export function challah(kg: number, shiur: ChallahShiur): 'none' | 'noBracha' | 'bracha' {
  if (kg >= CHALLAH_SHIUR[shiur].bracha) return 'bracha';
  if (kg >= CHALLAH_MIN_NO_BRACHA) return 'noBracha';
  return 'none';
}

// ------------------------------------------------------------------ Maaser kesafim
export interface MaaserEntry { id: string; date: string; kind: 'income' | 'donation'; amount: number; note: string }
export function maaserBalance(entries: MaaserEntry[], rate: number, from?: string, to?: string) {
  const inRange = entries.filter(e => (!from || e.date >= from) && (!to || e.date <= to));
  const income = inRange.filter(e => e.kind === 'income').reduce((s, e) => s + e.amount, 0);
  const donated = inRange.filter(e => e.kind === 'donation').reduce((s, e) => s + e.amount, 0);
  const owed = Math.round(income * rate * 100) / 100;
  return { income, donated, owed, remaining: Math.round((owed - donated) * 100) / 100 };
}

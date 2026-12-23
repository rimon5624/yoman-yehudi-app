// Hebrew calendar primitives built on @hebcal/core (HDate).
// All "day keys" are local civil dates in the form YYYY-MM-DD.
import { HDate, gematriya, months } from '@hebcal/core';

export { HDate, months };

export const HEB_WEEKDAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
export const HEB_WEEKDAYS_SHORT = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
export const GREG_MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];

/** Hebrew month numbers follow hebcal: 1=Nisan ... 12=Adar/Adar I, 13=Adar II, 7=Tishrei. */
export function hebMonthName(month: number, year: number): string {
  const leap = HDate.isLeapYear(year);
  switch (month) {
    case months.NISAN: return 'ניסן';
    case months.IYYAR: return 'אייר';
    case months.SIVAN: return 'סיון';
    case months.TAMUZ: return 'תמוז';
    case months.AV: return 'אב';
    case months.ELUL: return 'אלול';
    case months.TISHREI: return 'תשרי';
    case months.CHESHVAN: return 'חשון';
    case months.KISLEV: return 'כסלו';
    case months.TEVET: return 'טבת';
    case months.SHVAT: return 'שבט';
    case months.ADAR_I: return leap ? 'אדר א׳' : 'אדר';
    case months.ADAR_II: return 'אדר ב׳';
    default: return '?';
  }
}

/** Months of a Hebrew year in calendar order (Tishrei first). */
export function hebMonthsOfYear(year: number): number[] {
  const leap = HDate.isLeapYear(year);
  const list = [7, 8, 9, 10, 11, 12];
  if (leap) list.push(13);
  list.push(1, 2, 3, 4, 5, 6);
  return list;
}

export function daysInHebMonth(month: number, year: number): number {
  return HDate.daysInMonth(month, year);
}

export function gem(n: number): string {
  return gematriya(n);
}

/** e.g. "ט״ו בחשון תשפ״ז" (without the thousands). */
export function formatHeb(hd: HDate, withYear = true): string {
  const day = gem(hd.getDate());
  const m = hebMonthName(hd.getMonth(), hd.getFullYear());
  return withYear ? `${day} ב${m} ${gem(hd.getFullYear())}` : `${day} ב${m}`;
}

export function formatHebShort(hd: HDate): string {
  return gem(hd.getDate());
}

export function pad2(n: number) { return n < 10 ? '0' + n : '' + n; }

export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function fromDayKey(k: string): Date {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0); // noon avoids DST edge cases
}

export function addDays(d: Date, n: number): Date {
  const r = new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12);
  return r;
}

export function startOfDay(d: Date): Date { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }

export function formatGreg(d: Date, withWeekday = false): string {
  const s = `${d.getDate()} ב${GREG_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  return withWeekday ? `יום ${HEB_WEEKDAYS[d.getDay()]}, ${s}` : s;
}

export function formatGregNumeric(d: Date): string {
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
}

export function formatTime(d: Date | null | undefined): string {
  if (!d || isNaN(d.getTime())) return '—';
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/**
 * Halachic Hebrew date: the Hebrew day begins at sunset (shkia).
 * If `sunset` is given and `now` is after it, returns the next Hebrew day.
 */
export function halachicHDate(now: Date, sunset: Date | null): { hd: HDate; afterSunset: boolean } {
  const hd = new HDate(now);
  if (sunset && now.getTime() >= sunset.getTime()) return { hd: hd.next(), afterSunset: true };
  return { hd, afterSunset: false };
}

/** Parse a Hebrew numeral like "תשפ״ז" / "טו" into a number (gematriya). */
export function parseGematriya(s: string): number {
  const vals: Record<string, number> = {
    'א': 1, 'ב': 2, 'ג': 3, 'ד': 4, 'ה': 5, 'ו': 6, 'ז': 7, 'ח': 8, 'ט': 9, 'י': 10, 'כ': 20, 'ך': 20,
    'ל': 30, 'מ': 40, 'ם': 40, 'נ': 50, 'ן': 50, 'ס': 60, 'ע': 70, 'פ': 80, 'ף': 80, 'צ': 90, 'ץ': 90,
    'ק': 100, 'ר': 200, 'ש': 300, 'ת': 400,
  };
  let n = 0;
  for (const ch of s) n += vals[ch] ?? 0;
  return n;
}

/** Make a Hebrew year from a short year (e.g. 787 -> 5787) */
export function normalizeHebYear(n: number): number {
  return n < 1000 ? n + 5000 : n;
}

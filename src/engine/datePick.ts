// Helpers for entering a date when the year is not remembered:
//  • a Hebrew day + month with a GREGORIAN year ("15 Shevat, in 1974"),
//  • a Hebrew or Gregorian day + month with "how many years have passed" ("today they are 52").
import { HDate } from '@hebcal/core';
import { ageOn, type SpecialDateInput } from './anniversary';
import { dayKey, daysInHebMonth, addDays } from './hebrew';

/** Builds a Hebrew date in `year`, adapting the month to the year type and clamping a missing 30th.
 *  `adjusted` is set when the requested day/month does not exist as such in that year. */
export function hebDateIn(day: number, month: number, year: number): { hd: HDate; adjusted: boolean } {
  const leap = HDate.isLeapYear(year);
  let m = month, adjusted = false;
  if (m === 13 && !leap) { m = 12; adjusted = true; }          // Adar II asked, ordinary year → Adar
  const dim = daysInHebMonth(m, year);
  let d = day;
  if (d > dim) { d = dim; adjusted = true; }                     // 30 Cheshvan/Kislev/Adar I in a 29-day month
  return { hd: new HDate(d, m, year), adjusted };
}

/** Hebrew dates with this day/month whose civil date falls in Gregorian `gYear`.
 *  Usually exactly one; rarely two (late Tevet can fall in January and again in December) or none. */
export function hebDateInGregYear(day: number, month: number, gYear: number): { hd: HDate; adjusted: boolean }[] {
  const out: { hd: HDate; adjusted: boolean }[] = [];
  for (const hy of [gYear + 3760, gYear + 3761]) {
    const r = hebDateIn(day, month, hy);
    if (r.hd.greg().getFullYear() === gYear) out.push(r);
  }
  return out;
}

/** The original date such that, as of `today`, exactly `years` full years have passed
 *  (counted the way the app counts ages: by the Hebrew or the Gregorian anniversary). */
export function dateFromYearsAgo(
  input: { calendar: 'heb'; day: number; month: number } | { calendar: 'greg'; day: number; month: number },
  years: number, today: Date, kind: SpecialDateInput['kind'] = 'birthday',
): { date: string; hd: HDate; adjusted: boolean } | null {
  const todayKey = dayKey(today);
  const check = (gregDate: string, basis: 'heb' | 'greg') =>
    gregDate <= todayKey && ageOn({ kind, gregDate, afterSunset: false, basis }, todayKey) === years;
  if (input.calendar === 'heb') {
    const hy = new HDate(today).getFullYear();
    for (const y of [hy - years, hy - years - 1]) {
      const r = hebDateIn(input.day, input.month, y);
      const g = dayKey(r.hd.greg());
      if (check(g, 'heb')) return { date: g, hd: r.hd, adjusted: r.adjusted };
    }
    return null;
  }
  for (const y of [today.getFullYear() - years, today.getFullYear() - years - 1]) {
    let d = new Date(y, input.month - 1, input.day, 12);
    let adjusted = false;
    if (d.getMonth() !== input.month - 1) { d = new Date(y, input.month, 0, 12); adjusted = true; } // 29 Feb in an ordinary year
    const g = dayKey(d);
    if (check(g, 'greg')) return { date: g, hd: new HDate(d), adjusted };
  }
  return null;
}

/** Civil day to store for a picked Hebrew date when the event happened after sunset (Hebrew day began the evening before). */
export function civilForHeb(hd: HDate, afterSunset: boolean): string {
  return dayKey(afterSunset ? addDays(hd.greg(), -1) : hd.greg());
}

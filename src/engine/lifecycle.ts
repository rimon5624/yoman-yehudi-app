// Life-cycle date calculators: Bar/Bat Mitzvah (with the parsha), Brit Milah, Pidyon HaBen, Upsherin (Chalake).
// All dates are by the Hebrew calendar; a birth after sunset belongs to the next Hebrew day.
import { HDate, HebrewCalendar } from '@hebcal/core';
import type { Place } from './cities';
import type { ZmanimSettings } from './zmanim';
import { jewishRange } from './jewish';
import { dayKey, fromDayKey, formatHeb } from './hebrew';

/** Hebrew date of birth from the civil date and whether it was after sunset. */
export function hebrewBirth(civil: string, afterSunset: boolean): HDate {
  const hd = new HDate(fromDayKey(civil));
  return afterSunset ? hd.next() : hd;
}

/** The civil date on which a Hebrew day's daytime falls. */
export const civilOf = (hd: HDate) => dayKey(hd.greg());

export interface BarMitzvah {
  age: number;
  date: HDate;              // the Hebrew birthday at 13 (boy) / 12 (girl)
  civil: string;
  shabbat: HDate;           // first Shabbat on or after the birthday
  shabbatCivil: string;
  parsha?: string;          // regular weekly portion, if read that Shabbat
  special?: string;         // holiday / special Shabbat reading instead
  haftara?: string;
  movedFrom?: string;       // note when the birthday was moved (Adar / 30th of a short month)
}

/**
 * Bar Mitzvah (13) or Bat Mitzvah (12) – the Hebrew birthday, using the standard rules: born in Adar of an ordinary
 * year → Adar II in a leap year; born on 30 Cheshvan / Kislev / Adar I when that day does not exist → 1st of the
 * following month. The parsha is the one read on the first Shabbat on or after the birthday (Israel / diaspora).
 */
export function barMitzvah(birth: HDate, girl: boolean, place: Place, zs: ZmanimSettings, il = place.il): BarMitzvah {
  const age = girl ? 12 : 13;
  const date = HebrewCalendar.getBirthdayOrAnniversary(birth.getFullYear() + age, birth)!;
  let movedFrom: string | undefined;
  if (date.getDate() !== birth.getDate()) movedFrom = 'היום ה-30 אינו קיים בחודש זה בשנת המצווה – נדחה לראש החודש שאחריו';
  else if (date.getMonth() !== birth.getMonth()) movedFrom = HDate.isLeapYear(date.getFullYear()) ? 'נולד/ה באדר בשנה פשוטה – בשנה מעוברת חוגגים באדר ב׳' : 'נולד/ה באדר בשנה מעוברת – בשנה פשוטה חוגגים באדר';
  const shabbat = date.onOrAfter(6);
  const r = jewishRange(shabbat.greg(), shabbat.greg(), { ...place, il }, zs);
  const day = r.get(civilOf(shabbat));
  const special = day?.items.find(i => i.category === 'torah' || i.category === 'rabbinic' || i.category === 'special')?.title;
  return { age, date, civil: civilOf(date), shabbat, shabbatCivil: civilOf(shabbat), parsha: day?.parsha, special: day?.parsha ? (day.items.find(i => i.category === 'special')?.title) : special, haftara: day?.haftara, movedFrom };
}

export interface SimpleDate { date: HDate; civil: string; notes: string[] }

/** Brit Milah: the 8th day counting the day of birth as day 1. */
export function britMilah(birth: HDate, place: Place, zs: ZmanimSettings): SimpleDate {
  const date = birth.add(7, 'd');
  const notes: string[] = [];
  const dow = date.greg().getDay();
  const jd = jewishRange(date.greg(), date.greg(), place, zs).get(civilOf(date));
  if (dow === 6) notes.push('יוצא בשבת – ברית בשבת נערכת רק בלידה רגילה (לא בניתוח קיסרי) ושנולד ביום ולא בבין השמשות; יש להתייעץ עם המוהל.');
  if (jd?.items.some(i => /Yom Kippur/.test(i.desc))) notes.push('יוצא ביום כיפור – הברית נערכת בזמנה (בלי סעודה); יש להתייעץ עם המוהל.');
  else if (jd?.yomTov && dow !== 6) notes.push('יוצא ביום טוב – ברית בזמנה נערכת גם ביום טוב (בלידה רגילה); יש להתייעץ עם המוהל.');
  notes.push('הברית נערכת רק כשהתינוק בריא – המוהל והרופא קובעים. לידה סמוך לשקיעה (בין השמשות) – יש לברר מול המוהל איזה יום נחשב יום הלידה.');
  return { date, civil: civilOf(date), notes };
}

/**
 * Pidyon HaBen: on the 31st day (day of birth = day 1), i.e. 30 full days later. Not on Shabbat or Yom Tov – then
 * postponed to the next day that is neither (Chol HaMoed is fine).
 */
export function pidyonHaBen(birth: HDate, place: Place, zs: ZmanimSettings): SimpleDate {
  let date = birth.add(30, 'd');
  const notes: string[] = [];
  const r = jewishRange(date.greg(), date.add(5, 'd').greg(), place, zs);
  const blocked = (d: HDate) => d.greg().getDay() === 6 || !!r.get(civilOf(d))?.yomTov;
  if (blocked(date)) {
    const orig = date;
    while (blocked(date)) date = date.next();
    notes.push(`היום ה-31 (${formatHeb(orig)}) חל ב${orig.greg().getDay() === 6 ? 'שבת' : 'יום טוב'} – הפדיון נדחה ליום שאחריו.`);
  }
  notes.push('פדיון הבן נוהג בבכור לאם, שנולד בלידה רגילה, כשהאב אינו כהן או לוי והאם אינה בת כהן או לוי. יש לברר עם רב.');
  return { date, civil: civilOf(date), notes };
}

/** Upsherin / Chalake: the third Hebrew birthday (custom). */
export function upsherin(birth: HDate, place: Place, zs: ZmanimSettings): SimpleDate {
  const date = HebrewCalendar.getBirthdayOrAnniversary(birth.getFullYear() + 3, birth)!;
  const notes: string[] = [];
  const jd = jewishRange(date.greg(), date.greg(), place, zs).get(civilOf(date));
  if (date.greg().getDay() === 6 || jd?.yomTov) notes.push('יום ההולדת חל בשבת / יום טוב – את התספורת עושים ביום חול (לרוב למחרת). יש מנהגים שונים.');
  const omer = date.greg() >= new HDate(16, 1, date.getFullYear()).greg() && date.greg() < new HDate(18, 2, date.getFullYear()).greg();
  if (omer) notes.push('חל בימי ספירת העומר – רבים נוהגים לדחות את התספורת לל״ג בעומר או אחריו; לפי מנהג המשפחה.');
  const threeWeeks = date.greg() >= new HDate(17, 4, date.getFullYear()).greg() && date.greg() <= new HDate(9, 5, date.getFullYear()).greg();
  if (threeWeeks) notes.push('חל בבין המצרים – נוהגים לדחות את התספורת עד אחרי תשעה באב; לפי מנהג המשפחה.');
  return { date, civil: civilOf(date), notes };
}

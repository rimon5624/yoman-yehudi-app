// Picks a seasonal accent theme for today (purely cosmetic). Mourning days get a subdued palette.
import { HDate, months } from '@hebcal/core';
import { HebrewCalendar } from '@hebcal/core';

export function holidayTheme(d: Date): string {
  const h = new HDate(d);
  const m = h.getMonth(), day = h.getDate();
  const evs = HebrewCalendar.getHolidaysOnDate(h, true) ?? [];
  const desc = evs.map(e => e.getDesc()).join('|');
  if (/Tish'a B'Av|Yom HaShoah|Yom HaZikaron/.test(desc)) return 'mourning';
  if (/Yom HaAtzma'ut|Yom Yerushalayim/.test(desc)) return 'israel';
  if (/Chanukah/.test(desc)) return 'chanukah';
  if (/Purim/.test(desc) || (m === months.ADAR_II || (m === months.ADAR_I && !HDate.isLeapYear(h.getFullYear()))) && day >= 11 && day <= 15) return 'purim';
  if (m === months.NISAN && day >= 14 && day <= 22) return 'pesach';
  if (/Shavuot/.test(desc)) return 'shavuot';
  if (m === months.TISHREI && day >= 14 && day <= 23) return 'sukkot';
  if (m === months.TISHREI && day <= 10) return 'yamim-noraim';
  if (/Tu BiShvat/.test(desc)) return 'tubishvat';
  return '';
}

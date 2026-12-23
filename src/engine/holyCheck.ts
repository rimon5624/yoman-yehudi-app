// Does a planned event/task fall on Shabbat or Yom Tov (or shortly before it starts)?
// Timed items use device-local clock times (as everywhere in the app); which civil DAYS are holy is decided by the
// place's own calendar, so an all-day item is judged the same whatever time zone the phone is in.
import type { Place } from './cities';
import type { ZmanimSettings } from './zmanim';
import { holyWindows } from './trip';
import { jewishRange } from './jewish';
import { at } from '../data/agenda';
import { fromDayKey, addDays, dayKey } from './hebrew';

export interface HolyConflict {
  kind: 'inside' | 'overlap' | 'near' | 'day';   // starts during · runs into it · starts within `nearMins` before · all-day on such a day
  title: string;                       // "שבת", a Yom Tov name, or both ("שבת · ראש השנה")
  start: Date;                         // candle lighting
  end: Date;                           // havdalah
  /** a suggested new start: after havdalah, rounded up to 5 minutes */
  suggest: Date;
  /** the holy civil days (place calendar) of this window */
  days: string[];
}

const roundUp5 = (d: Date) => new Date(Math.ceil(d.getTime() / 300000) * 300000);
/** Civil date of instant `d` at the place. */
export function placeDay(d: Date, tz: string): string {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); }
  catch { return dayKey(d); }
}

interface Win { a: Date; b: Date; days: string[]; title: string }
function windows(place: Place, from: string, to: string, zs: ZmanimSettings): Win[] {
  return holyWindows(place, addDays(fromDayKey(from), -1), addDays(fromDayKey(to), 1), zs).map(([a, b]) => {
    const days: string[] = [];
    for (let d = addDays(fromDayKey(placeDay(a, place.tz)), 1); dayKey(d) <= placeDay(b, place.tz); d = addDays(d, 1)) days.push(dayKey(d));
    return { a, b, days, title: holyName(days, place, zs) };
  });
}

/** Checks [start, end] (timed) or whole civil days (all-day) against Shabbat/Yom Tov windows at `place`. */
export function holyConflict(
  ev: { date: string; endDate?: string; allDay: boolean; startTime?: string; endTime?: string },
  place: Place, zs: ZmanimSettings, nearMins = 60,
): HolyConflict | null {
  const endDate = ev.endDate && ev.endDate >= ev.date ? ev.endDate : ev.date;
  const wins = windows(place, ev.date, endDate, zs);
  const out = (w: Win, kind: HolyConflict['kind']): HolyConflict => ({ kind, title: w.title, start: w.a, end: w.b, suggest: roundUp5(w.b), days: w.days });
  if (ev.allDay) {
    for (const w of wins) if (w.days.some(d => d >= ev.date && d <= endDate)) return out(w, 'day');
    return null;
  }
  const s = at(ev.date, ev.startTime || '00:00');
  let e = at(endDate, ev.endTime || ev.startTime || '00:00');
  if (e < s) e = s;
  for (const w of wins) {
    if (s < w.b && (e > w.a || s >= w.a)) return out(w, s >= w.a ? 'inside' : 'overlap');
    if (s >= new Date(w.a.getTime() - nearMins * 60000) && s < w.a) return out(w, 'near');
  }
  return null;
}

/** Name of a holy period from its civil days (place calendar). */
export function holyName(days: string[], place: Place, zs: ZmanimSettings): string {
  if (!days.length) return 'שבת / חג';
  const names: string[] = [];
  const r = jewishRange(fromDayKey(days[0]), fromDayKey(days[days.length - 1]), place, zs);
  for (const k of days) {
    if (fromDayKey(k).getDay() === 6 && !names.includes('שבת')) names.push('שבת');
    for (const i of r.get(k)?.items ?? []) if (i.yomTov) {
      const n = i.title.replace(/\s*\d+$/, '').replace(/\s*[א-ת]׳$/, '').replace(/ (א|ב)$/, '').trim();
      if (!names.includes(n)) names.push(n);
    }
  }
  return names.join(' · ') || 'שבת / חג';
}

/** Civil day keys from..to inclusive. */
export function dayRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = fromDayKey(from); dayKey(d) <= to && out.length < 40; d = addDays(d, 1)) out.push(dayKey(d));
  return out;
}

// Trip planning: Shabbat / holiday times at the destination, flight vs. Shabbat checks, Israel ↔ diaspora notes.
import type { Place } from './cities';
import type { ZmanimSettings } from './zmanim';
import { jewishRange } from './jewish';
import { wallClock } from './shul';
import { dayKey, fromDayKey, addDays } from './hebrew';

export interface Trip { id: string; name: string; place: Place; from: string; to: string; departAt: string; arriveAt: string; returnAt: string; remind: boolean }
export interface TripDay { day: string; items: { title: string; time?: Date; kind?: string }[] }

/** Absolute time of a local wall-clock "YYYY-MM-DDTHH:mm" at a place. */
export function localAt(v: string, tz: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(v ?? '');
  if (!m) return null;
  return wallClock(new Date(+m[1], +m[2] - 1, +m[3], 12), +m[4], +m[5], tz);
}

/** Shabbat / Yom Tov windows (candle lighting → havdalah) at a place between two days. */
export function holyWindows(place: Place, from: Date, to: Date, zs: ZmanimSettings): [Date, Date, string][] {
  const r = jewishRange(addDays(from, -2), addDays(to, 2), place, zs);
  const items = [...r.values()].flatMap(v => v.items).filter(i => i.time && (i.timeKind === 'candles' || i.timeKind === 'havdalah')).sort((a, b) => a.time!.getTime() - b.time!.getTime());
  const out: [Date, Date, string][] = [];
  let open: { t: Date; title: string } | null = null;
  for (const i of items) {
    if (i.timeKind === 'candles' && !open) open = { t: i.time!, title: i.title };
    if (i.timeKind === 'havdalah' && open) { out.push([open.t, i.time!, open.title]); open = null; }
  }
  return out;
}

export function tripInfo(t: Trip, home: Place, zs: ZmanimSettings): { days: TripDay[]; warnings: string[] } {
  const days: TripDay[] = [];
  const r = jewishRange(fromDayKey(t.from), fromDayKey(t.to), t.place, zs);
  for (const [day, v] of [...r.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const items = v.items.filter(i => i.timeKind === 'candles' || i.timeKind === 'havdalah' || i.chag || i.category === 'parsha' || i.timeKind === 'fastStart' || i.timeKind === 'fastEnd')
      .map(i => ({ title: i.title, time: i.time, kind: i.timeKind }));
    if (items.length) days.push({ day, items });
  }
  const warnings: string[] = [];
  if (home.il !== t.place.il) warnings.push(home.il
    ? 'היעד בחוץ לארץ: חגים נוהגים בהם יום טוב שני של גלויות – לבני ארץ ישראל יש הלכות מיוחדות (מומלץ לשאול רב).'
    : 'היעד בארץ ישראל: אין יום טוב שני – לבני חוץ לארץ יש הלכות מיוחדות (מומלץ לשאול רב).');
  // flights / travel vs. Shabbat at both ends
  const legs: [string, Date | null, Place][] = [['היציאה', localAt(t.departAt, home.tz), home], ['ההגעה', localAt(t.arriveAt, t.place.tz), t.place], ['החזרה', localAt(t.returnAt, t.place.tz), t.place]];
  for (const [name, at, p] of legs) {
    if (!at) continue;
    for (const pl of [home, t.place]) for (const [a, b, title] of holyWindows(pl, addDays(at, -1), addDays(at, 1), zs)) {
      if (at.getTime() >= a.getTime() - 2 * 3600e3 && at.getTime() < b.getTime()) {
        const msg = at.getTime() >= a.getTime() ? `⚠ ${name} בזמן שבת/חג ב${pl.name} (${title})` : `⚠ ${name} פחות משעתיים לפני כניסת שבת/חג ב${pl.name}`;
        if (!warnings.includes(msg)) warnings.push(msg);
      }
    }
  }
  if (t.departAt && t.arriveAt) {
    const d = localAt(t.departAt, home.tz), a = localAt(t.arriveAt, t.place.tz);
    if (d && a && a.getTime() <= d.getTime()) warnings.push('זמן ההגעה לפני זמן היציאה – בדוק את השעות (כל שעה לפי השעון המקומי באותו מקום).');
  }
  return { days, warnings };
}

/** Halachic window note for Tefillat HaDerech. */
export const TEFILLAT_HADERECH = 'יהי רצון מלפניך ה׳ אלהינו ואלהי אבותינו, שתוליכנו לשלום ותצעידנו לשלום ותדריכנו לשלום, ותגיענו למחוז חפצנו לחיים ולשמחה ולשלום (ואם חוזר באותו יום: ותחזירנו לשלום), ותצילנו מכף כל אויב ואורב ולסטים וחיות רעות בדרך, ומכל מיני פורענויות המתרגשות לבוא לעולם, ותשלח ברכה בכל מעשה ידינו, ותתננו לחן ולחסד ולרחמים בעיניך ובעיני כל רואינו, ותשמע קול תחנונינו, כי אל שומע תפלה ותחנון אתה. ברוך אתה ה׳, שומע תפלה.';
export const daysBetween = (a: string, b: string) => Math.round((fromDayKey(b).getTime() - fromDayKey(a).getTime()) / 864e5);
export { dayKey };

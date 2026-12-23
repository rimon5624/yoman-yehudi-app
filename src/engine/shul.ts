// Synagogue schedule (user-entered) and the "what's next" moment list used by the smart bar and widgets.
import type { ShulTime } from '../data/types';
import type { Place } from './cities';
import { computeZmanim, type ZmanimSettings } from './zmanim';
import { jewishDay } from './jewish';

export const SHUL_ZMANIM: [string, string][] = [
  ['alos', 'עלות השחר'], ['misheyakir', 'משיכיר'], ['sunrise', 'הנץ החמה'], ['chatzot', 'חצות'], ['minchaGedola', 'מנחה גדולה'],
  ['minchaKetana', 'מנחה קטנה'], ['plag', 'פלג המנחה'], ['candle', 'הדלקת נרות'], ['sunset', 'שקיעה'], ['tzeit', 'צאת הכוכבים'],
];

export interface ShulOccurrence { id: string; name: string; time: Date }

/** Resolve the shul schedule for a civil date. Relative times are rounded DOWN to `roundTo` minutes. */
export function shulTimesFor(date: Date, list: ShulTime[], place: Place, zs: ZmanimSettings): ShulOccurrence[] {
  const dow = date.getDay();
  const todays = list.filter(t => t.days.includes(dow));
  if (!todays.length) return [];
  const z = computeZmanim(place, date, zs);
  const out: ShulOccurrence[] = [];
  for (const t of todays) {
    let time: Date | null = null;
    if (t.mode === 'fixed') {
      const [h, m] = t.time.split(':').map(Number);
      time = wallClock(date, h, m, place.tz);
    } else {
      const base = z.find(x => x.key === t.zman)?.time;
      if (base) {
        let ms = base.getTime() + t.offset * 60000;
        if (t.roundTo > 0) ms = Math.floor(ms / (t.roundTo * 60000)) * t.roundTo * 60000;
        time = new Date(ms);
      }
    }
    if (time) out.push({ id: t.id, name: t.name, time });
  }
  return out.sort((a, b) => a.time.getTime() - b.time.getTime());
}

/** A Date for wall-clock h:m on `date` in time-zone `tz`. */
export function wallClock(date: Date, h: number, m: number, tz: string): Date {
  const guess = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), h, m));
  const fmt = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  const parts = Object.fromEntries(fmt.formatToParts(guess).map(p => [p.type, p.value]));
  const asTz = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour % 24, +parts.minute);
  return new Date(guess.getTime() - (asTz - guess.getTime()));
}

export interface Moment { key: string; label: string; time: Date; kind: 'zman' | 'shabbat' | 'shul' | 'deadline' }

const BAR_ZMANIM: Record<string, string> = {
  alos: 'עלות השחר', misheyakir: 'זמן טלית ותפילין', sunrise: 'הנץ החמה', shma: 'סוף זמן קריאת שמע', tfila: 'סוף זמן תפילה',
  chatzot: 'חצות היום', minchaGedola: 'מנחה גדולה', minchaKetana: 'מנחה קטנה', plag: 'פלג המנחה', sunset: 'שקיעה', tzeit: 'צאת הכוכבים',
};

/** Upcoming moments for today and tomorrow, sorted. */
export function upcomingMoments(now: Date, place: Place, zs: ZmanimSettings, shul: ShulTime[], shulName: string): Moment[] {
  const out: Moment[] = [];
  for (const off of [0, 1]) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + off, 12);
    for (const z of computeZmanim(place, d, zs)) {
      if (!z.time || !BAR_ZMANIM[z.key]) continue;
      out.push({ key: `${off}:${z.key}`, label: BAR_ZMANIM[z.key], time: z.time, kind: z.key === 'shma' || z.key === 'tfila' ? 'deadline' : 'zman' });
    }
    for (const i of jewishDay(d, place, zs).items) {
      if (i.time && (i.timeKind === 'candles' || i.timeKind === 'havdalah' || i.timeKind === 'fastStart' || i.timeKind === 'fastEnd')) out.push({ key: `${off}:${i.timeKind}`, label: i.title, time: i.time, kind: 'shabbat' });
    }
    for (const s of shulTimesFor(d, shul, place, zs)) out.push({ key: `${off}:shul:${s.id}`, label: `${s.name}${shulName ? ' ב' + shulName : ' בבית הכנסת'}`, time: s.time, kind: 'shul' });
  }
  return out.filter(m => m.time.getTime() > now.getTime()).sort((a, b) => a.time.getTime() - b.time.getTime());
}

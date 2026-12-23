// Jewish calendar layer: holidays, fasts, Rosh Chodesh, Shabbat/Yom Tov times, parsha & haftara, omer.
// Source of truth: @hebcal/core + @hebcal/leyning (GPL-2.0, maintained by Michael J. Radwin / Hebcal.com).
import { HDate, HebrewCalendar, Location, flags, Event as HEvent } from '@hebcal/core';
import { getLeyningOnDate } from '@hebcal/leyning';
import type { Place } from './cities';
import { candleMinsFor, type ZmanimSettings } from './zmanim';
import { dayKey } from './hebrew';

export type JewishCategory = 'torah' | 'rabbinic' | 'fast' | 'roshchodesh' | 'modern' | 'minor' | 'shabbat' | 'omer' | 'times' | 'parsha' | 'special';

export interface JewishItem {
  dayKey: string;
  title: string;           // Hebrew title (nikud removed)
  desc: string;            // hebcal English key (stable id, used for info lookups)
  category: JewishCategory;
  time?: Date;             // for candle lighting / havdalah / fast start/end
  timeKind?: 'candles' | 'havdalah' | 'fastStart' | 'fastEnd' | 'chametz';
  yomTov?: boolean;        // assur bemelacha
  chag?: boolean;          // primary holiday (shown in calendar)
}

export interface Minhag { il: boolean; nusach: 'ashkenaz' | 'sephard' | 'edot' }

const NIKUD = /[\u0591-\u05BD\u05BF-\u05C2\u05C4-\u05C7]/g; // vowels & cantillation – keeps maqaf (U+05BE) and sof pasuq
/** Remove nikud; a maqaf between words (e.g. combined parshiyot "ויקהל־פקודי") becomes a normal hyphen. */
export function stripNikud(s: string) { return s.replace(NIKUD, '').replace(/\u05BE/g, '-'); }

export function toHebcalLocation(p: Place): Location {
  return new Location(p.lat, p.lon, p.il, p.tz, p.name, p.il ? 'IL' : undefined, undefined, p.elevation);
}

const TORAH = /^(Rosh Hashana|Yom Kippur|Sukkot|Shmini Atzeret|Simchat Torah|Pesach|Shavuot|Erev )/;
const RABBINIC = /^(Chanukah|Purim|Shushan Purim|Purim Katan|Shushan Purim Katan|Tu BiShvat|Tu B'Av|Lag BaOmer|Purim Meshulash|Chag HaBanot)/;

export function classify(ev: HEvent): JewishCategory {
  const f = ev.getFlags();
  const d = ev.getDesc();
  if (f & flags.CHANUKAH_CANDLES && /Chanukah/.test(d)) return 'rabbinic';
  if (f & flags.MAJOR_FAST || f & flags.MINOR_FAST) return d === 'Yom Kippur' ? 'torah' : 'fast';
  if (f & flags.ROSH_CHODESH) return 'roshchodesh';
  if (f & flags.MODERN_HOLIDAY) return 'modern';
  if (f & flags.SPECIAL_SHABBAT) return 'special';
  if (f & flags.OMER_COUNT) return 'omer';
  if (f & flags.PARSHA_HASHAVUA) return 'parsha';
  if (RABBINIC.test(d)) return 'rabbinic';
  if (TORAH.test(d)) return 'torah';
  if (f & flags.CHAG) return 'torah';
  return 'minor';
}

export interface DayJewish {
  items: JewishItem[];
  parsha?: string;
  haftara?: string;
  omer?: number;
  yomTov: boolean;
  shabbatOrChag: boolean;
}

export function jewishOptions(place: Place, s: ZmanimSettings) {
  const opts: any = {
    location: toHebcalLocation(place),
    il: place.il,
    candlelighting: true,
    candleLightingMins: candleMinsFor(place, s),
    sedrot: true,
    omer: true,
    shabbatMevarchim: true,
    useElevation: s.useElevation,
  };
  switch (s.shabbatEnd) {
    case '8.5deg': opts.havdalahDeg = 8.5; break;
    case '7.083deg': opts.havdalahDeg = 7.083; break;
    case 'min40': opts.havdalahMins = 40; break;
    case 'min42': opts.havdalahMins = 42; break;
    case 'min50': opts.havdalahMins = 50; break;
    case 'rt72': opts.havdalahMins = 72; break;
  }
  opts.fastEndDeg = parseFloat(s.tzeit);
  return opts;
}

const cache = new Map<string, Map<string, DayJewish>>();

/** All Jewish items between two civil dates (inclusive), keyed by YYYY-MM-DD. */
export function jewishRange(start: Date, end: Date, place: Place, s: ZmanimSettings): Map<string, DayJewish> {
  const ck = `${dayKey(start)}|${dayKey(end)}|${place.id}|${place.lat},${place.lon}|${place.il ? 'il' : 'd'}|${JSON.stringify(s)}`;
  const hit = cache.get(ck);
  if (hit) return hit;
  const map = new Map<string, DayJewish>();
  const get = (k: string) => {
    let v = map.get(k);
    if (!v) { v = { items: [], yomTov: false, shabbatOrChag: false }; map.set(k, v); }
    return v;
  };
  let events: HEvent[] = [];
  try {
    events = HebrewCalendar.calendar({ ...jewishOptions(place, s), start, end });
  } catch (e) {
    console.warn('hebcal calendar failed', e);
  }
  for (const ev of events) {
    const greg = ev.getDate().greg();
    const k = dayKey(greg);
    const day = get(k);
    const desc = ev.getDesc();
    const f = ev.getFlags();
    const anyEv = ev as any;
    let title = stripNikud(ev.render('he'));
    let time: Date | undefined = anyEv.eventTime instanceof Date ? anyEv.eventTime : undefined;
    let timeKind: JewishItem['timeKind'];
    if (desc === 'Candle lighting') {
      timeKind = 'candles'; title = 'הדלקת נרות';
    } else if (desc === 'Havdalah') {
      timeKind = 'havdalah'; title = 'צאת שבת / חג (הבדלה)';
    } else if (desc === 'Fast begins') { timeKind = 'fastStart'; title = 'תחילת הצום'; }
    else if (desc === 'Fast ends') { timeKind = 'fastEnd'; title = 'סיום הצום'; }
    else if (/chametz/i.test(desc)) { timeKind = 'chametz'; title = stripNikud(ev.render('he')).replace(/:.*$/, ''); }
    if (timeKind) {
      day.items.push({ dayKey: k, title, desc, category: 'times', time, timeKind });
      continue;
    }
    const category = classify(ev);
    if (category === 'omer') {
      const m = desc.match(/Omer (\d+)/);
      if (m) day.omer = Number(m[1]);
    }
    if (category === 'parsha') {
      day.parsha = title;
      try {
        const ley: any = getLeyningOnDate(ev.getDate(), place.il);
        if (ley) day.haftara = ley.haftara;
        (day as any).haftaraSeph = ley?.sephardic ?? ley?.haftara;
        (day as any).haftaraReason = ley?.reason?.haftara;
      } catch { /* ignore */ }
    }
    const yomTov = !!(f & flags.CHAG) && !(f & flags.CHOL_HAMOED) && !(f & flags.EREV);
    if (yomTov) day.yomTov = true;
    day.items.push({ dayKey: k, title, desc, category, yomTov, chag: category !== 'omer' && category !== 'parsha' });
  }
  for (const [k, v] of map) {
    const d = new Date(k + 'T12:00:00');
    v.shabbatOrChag = v.yomTov || d.getDay() === 6;
  }
  if (cache.size > 40) cache.clear();
  cache.set(ck, map);
  return map;
}

export function jewishDay(date: Date, place: Place, s: ZmanimSettings): DayJewish {
  const r = jewishRange(new Date(date.getFullYear(), date.getMonth(), 1), new Date(date.getFullYear(), date.getMonth() + 1, 0), place, s);
  return r.get(dayKey(date)) ?? { items: [], yomTov: false, shabbatOrChag: date.getDay() === 6 };
}

const BOOKS: Record<string, string> = {
  'Joshua': 'יהושע', 'Judges': 'שופטים', 'I Samuel': 'שמואל א', 'II Samuel': 'שמואל ב', 'I Kings': 'מלכים א', 'II Kings': 'מלכים ב',
  'Isaiah': 'ישעיהו', 'Jeremiah': 'ירמיהו', 'Ezekiel': 'יחזקאל', 'Hosea': 'הושע', 'Joel': 'יואל', 'Amos': 'עמוס', 'Obadiah': 'עובדיה',
  'Jonah': 'יונה', 'Micah': 'מיכה', 'Nahum': 'נחום', 'Habakkuk': 'חבקוק', 'Zephaniah': 'צפניה', 'Haggai': 'חגי', 'Zechariah': 'זכריה', 'Malachi': 'מלאכי',
};
/** Renders "II Kings 4:1-37" as "מלכים ב ד:א-לז"-like Hebrew (book translated, verse numbers kept). */
export function haftaraHe(s?: string): string | undefined {
  if (!s) return undefined;
  let out = s;
  for (const [en, he] of Object.entries(BOOKS).sort((a, b) => b[0].length - a[0].length)) out = out.split(en).join(he);
  return out;
}

/** Next Shabbat/Yom-Tov entry (candle lighting) and exit (havdalah) from `now`. */
export function nextShabbatTimes(now: Date, place: Place, s: ZmanimSettings) {
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 10);
  const r = jewishRange(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1), end, place, s);
  const all: JewishItem[] = [];
  for (const v of r.values()) all.push(...v.items);
  all.sort((a, b) => (a.time?.getTime() ?? 0) - (b.time?.getTime() ?? 0));
  const candles = all.find(i => i.timeKind === 'candles' && i.time && i.time.getTime() > now.getTime() - 26 * 3600e3);
  // If we're currently inside Shabbat (after candles, before havdalah), report the havdalah.
  const nextHav = all.find(i => i.timeKind === 'havdalah' && i.time && i.time.getTime() > now.getTime());
  const nextCandles = all.find(i => i.timeKind === 'candles' && i.time && i.time.getTime() > now.getTime());
  const inside = !!(nextHav && (!nextCandles || nextHav.time!.getTime() < nextCandles.time!.getTime()) && candles && candles.time!.getTime() <= now.getTime());
  return { nextCandles, nextHavdalah: nextHav, inside };
}

export function isLeapHebYear(y: number) { return HDate.isLeapYear(y); }

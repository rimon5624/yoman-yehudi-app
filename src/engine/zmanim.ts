// Daily zmanim engine. Primary implementation: kosher-zmanim (TypeScript port of KosherJava by Eliyahu Hershfeld).
// Every zman is computed from a named, documented opinion – nothing is hard-coded per city/date.
import * as KZ from 'kosher-zmanim';
import type { Place } from './cities';

const { ComplexZmanimCalendar, GeoLocation, Luxon } = KZ as any;

export type DayHoursMethod = 'GRA' | 'MGA72' | 'MGA16.1';
export type AlosMethod = '16.1' | '72' | '19.8' | '90';
export type TzeitMethod = '8.5' | '7.083' | '5.95' | '3.7';
export type MisheyakirMethod = '10.2' | '11' | '11.5';
export type ShabbatEndMethod = '8.5deg' | '7.083deg' | 'min40' | 'min42' | 'min50' | 'rt72';

export interface ZmanimSettings {
  dayHours: DayHoursMethod;     // basis for sof zman shma/tfila
  alos: AlosMethod;
  tzeit: TzeitMethod;
  misheyakir: MisheyakirMethod;
  useElevation: boolean;        // sunrise/sunset at elevation (visible) vs sea level
  candleMins: number | null;    // null = use place default
  shabbatEnd: ShabbatEndMethod;
}

export const DEFAULT_ZMANIM_SETTINGS: ZmanimSettings = {
  dayHours: 'GRA', alos: '16.1', tzeit: '8.5', misheyakir: '11', useElevation: false, candleMins: null, shabbatEnd: '8.5deg',
};

export const METHOD_LABELS = {
  dayHours: { GRA: 'גר״א (הנץ עד שקיעה)', MGA72: 'מגן אברהם (72 דק׳)', 'MGA16.1': 'מגן אברהם (16.1°)' },
  alos: { '16.1': '16.1° מתחת לאופק', '72': '72 דקות לפני הנץ', '19.8': '19.8° (90 דק׳ במעלות)', '90': '90 דקות לפני הנץ' },
  tzeit: { '8.5': '8.5° (גאונים, 3 כוכבים קטנים)', '7.083': '7.083° (3 כוכבים בינוניים)', '5.95': '5.95° (24 דק׳ בא״י)', '3.7': '3.7° (13.5 דק׳ זמניות)' },
  misheyakir: { '10.2': '10.2°', '11': '11°', '11.5': '11.5°' },
  shabbatEnd: { '8.5deg': '8.5° מתחת לאופק', '7.083deg': '7.083° מתחת לאופק', min40: '40 דקות אחרי שקיעה', min42: '42 דקות אחרי שקיעה', min50: '50 דקות אחרי שקיעה', rt72: 'רבנו תם (72 דקות)' },
} as const;

export interface ZmanItem {
  key: string;
  label: string;
  time: Date | null;
  method: string;
  note?: string;
}

function toDate(x: any): Date | null {
  if (!x) return null;
  if (x instanceof Date) return isNaN(x.getTime()) ? null : x;
  if (typeof x.toJSDate === 'function') {
    if (x.isValid === false) return null;
    const d = x.toJSDate();
    return isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export function makeCalendar(place: Place, date: Date, useElevation: boolean) {
  const geo = new GeoLocation(place.name, place.lat, place.lon, useElevation ? Math.max(0, place.elevation) : 0, place.tz);
  const czc = new ComplexZmanimCalendar(geo);
  czc.setDate(Luxon.DateTime.fromObject({ year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() }, { zone: place.tz }));
  if (typeof czc.setUseElevation === 'function') czc.setUseElevation(useElevation);
  return czc;
}

export function candleMinsFor(place: Place, s: ZmanimSettings): number {
  return s.candleMins ?? place.candleMins ?? (place.il ? 20 : 18);
}

/** Computes the full daily zmanim list. Items that cannot be computed (polar day/night) have time=null. */
export function computeZmanim(place: Place, date: Date, s: ZmanimSettings): ZmanItem[] {
  const c = makeCalendar(place, date, s.useElevation);
  const call = (m: string) => { try { return toDate(c[m]()); } catch { return null; } };
  const sunriseM = s.useElevation ? 'getSunrise' : 'getSeaLevelSunrise';
  const sunsetM = s.useElevation ? 'getSunset' : 'getSeaLevelSunset';
  const sunset = call(sunsetM);

  const alosM = { '16.1': 'getAlos16Point1Degrees', '72': 'getAlos72', '19.8': 'getAlos19Point8Degrees', '90': 'getAlos90' }[s.alos];
  const tzeitM = { '8.5': 'getTzaisGeonim8Point5Degrees', '7.083': 'getTzaisGeonim7Point083Degrees', '5.95': 'getTzaisGeonim5Point95Degrees', '3.7': 'getTzaisGeonim3Point7Degrees' }[s.tzeit];
  const misheyakirM = { '10.2': 'getMisheyakir10Point2Degrees', '11': 'getMisheyakir11Degrees', '11.5': 'getMisheyakir11Point5Degrees' }[s.misheyakir];

  let shmaM: string, tfilaM: string, gedolaM: string, ketanaM: string, plagM: string, chametzEatM: string, chametzBurnM: string;
  switch (s.dayHours) {
    case 'MGA72':
      shmaM = 'getSofZmanShmaMGA72Minutes'; tfilaM = 'getSofZmanTfilaMGA72Minutes';
      gedolaM = 'getMinchaGedola72Minutes'; ketanaM = 'getMinchaKetana72Minutes'; plagM = 'getPlagHamincha72Minutes';
      chametzEatM = 'getSofZmanAchilasChametzMGA72Minutes'; chametzBurnM = 'getSofZmanBiurChametzMGA72Minutes'; break;
    case 'MGA16.1':
      shmaM = 'getSofZmanShmaMGA16Point1Degrees'; tfilaM = 'getSofZmanTfilaMGA16Point1Degrees';
      gedolaM = 'getMinchaGedola16Point1Degrees'; ketanaM = 'getMinchaKetana16Point1Degrees'; plagM = 'getPlagHamincha16Point1Degrees';
      chametzEatM = 'getSofZmanAchilasChametzMGA16Point1Degrees'; chametzBurnM = 'getSofZmanBiurChametzMGA16Point1Degrees'; break;
    default:
      shmaM = 'getSofZmanShmaGRA'; tfilaM = 'getSofZmanTfilaGRA';
      gedolaM = 'getMinchaGedola'; ketanaM = 'getMinchaKetana'; plagM = 'getPlagHamincha';
      chametzEatM = 'getSofZmanAchilasChametzGRA'; chametzBurnM = 'getSofZmanBiurChametzGRA';
  }
  const dh = METHOD_LABELS.dayHours[s.dayHours];
  const candleMins = candleMinsFor(place, s);
  const candle = sunset ? new Date(sunset.getTime() - candleMins * 60000) : null;
  const elevNote = s.useElevation ? 'בגובה המקום' : 'בגובה פני הים';

  return [
    { key: 'alos', label: 'עלות השחר', time: call(alosM), method: METHOD_LABELS.alos[s.alos] },
    { key: 'misheyakir', label: 'זמן טלית ותפילין (משיכיר)', time: call(misheyakirM), method: METHOD_LABELS.misheyakir[s.misheyakir] },
    { key: 'sunrise', label: 'הנץ החמה', time: call(sunriseM), method: `זריחה ${elevNote}` },
    { key: 'shma', label: 'סוף זמן קריאת שמע', time: call(shmaM), method: dh },
    { key: 'shmaGRA', label: 'סוף זמן ק״ש (גר״א)', time: s.dayHours === 'GRA' ? null : call('getSofZmanShmaGRA'), method: 'גר״א', note: 'מוצג להשוואה' },
    { key: 'tfila', label: 'סוף זמן תפילה', time: call(tfilaM), method: dh },
    { key: 'chatzot', label: 'חצות היום', time: call('getChatzos'), method: 'אמצע הזמן בין זריחה לשקיעה' },
    { key: 'minchaGedola', label: 'מנחה גדולה', time: call(gedolaM), method: dh },
    { key: 'minchaKetana', label: 'מנחה קטנה', time: call(ketanaM), method: dh },
    { key: 'plag', label: 'פלג המנחה', time: call(plagM), method: dh },
    { key: 'sunset', label: 'שקיעה', time: sunset, method: `שקיעה ${elevNote}` },
    { key: 'candle', label: 'הדלקת נרות (ערב שבת)', time: candle, method: `${candleMins} דקות לפני השקיעה`, note: 'רלוונטי לערב שבת וחג' },
    { key: 'tzeit', label: 'צאת הכוכבים', time: call(tzeitM), method: METHOD_LABELS.tzeit[s.tzeit] },
    { key: 'rt', label: 'צאת הכוכבים לרבנו תם', time: call('getTzais72'), method: '72 דקות קבועות אחרי השקיעה' },
    { key: 'chatzotLayla', label: 'חצות הלילה', time: call('getSolarMidnight'), method: 'חצות אסטרונומית (אמצע הלילה)', note: 'משמש גם כזמן אכילת אפיקומן לכתחילה' },
    { key: 'chametzEat', label: 'סוף זמן אכילת חמץ', time: call(chametzEatM), method: `${dh} – 4 שעות זמניות`, note: 'רלוונטי לערב פסח' },
    { key: 'chametzBurn', label: 'סוף זמן ביעור חמץ', time: call(chametzBurnM), method: `${dh} – 5 שעות זמניות`, note: 'רלוונטי לערב פסח' },
  ];
}

export function getSunset(place: Place, date: Date, s: ZmanimSettings): Date | null {
  const c = makeCalendar(place, date, s.useElevation);
  try { return toDate(s.useElevation ? c.getSunset() : c.getSeaLevelSunset()); } catch { return null; }
}

export function getTzeit(place: Place, date: Date, s: ZmanimSettings): Date | null {
  return computeZmanim(place, date, s).find(z => z.key === 'tzeit')?.time ?? null;
}

/** Fast start (dawn) for minor fasts uses the selected alos; fast end uses selected tzeit. */
export function fastTimes(place: Place, date: Date, s: ZmanimSettings, majorFast: boolean) {
  const list = computeZmanim(place, date, s);
  const get = (k: string) => list.find(z => z.key === k)?.time ?? null;
  if (majorFast) {
    const prevSunset = getSunset(place, new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1, 12), s);
    return { start: prevSunset, end: get('tzeit'), startLabel: 'שקיעה בערב הצום', endLabel: 'צאת הכוכבים' };
  }
  return { start: get('alos'), end: get('tzeit'), startLabel: 'עלות השחר', endLabel: 'צאת הכוכבים' };
}

/** Sea-level sunrise, sunset and chatzot (independent of the elevation/method settings) – used for cross-checking. */
export function seaLevelTimes(place: Place, date: Date): { sunrise: Date | null; sunset: Date | null; chatzot: Date | null } {
  const c: any = makeCalendar(place, date, false);
  const call = (m: string) => { try { return toDate(c[m]()); } catch { return null; } };
  const sunrise = call('getSeaLevelSunrise'), sunset = call('getSeaLevelSunset');
  // chatzot as the midpoint of sea-level sunrise and sunset (the definition the external source uses)
  return { sunrise, sunset, chatzot: sunrise && sunset ? new Date((sunrise.getTime() + sunset.getTime()) / 2) : null };
}

// Taharat HaMishpacha helper: days of separation (onot perisha) after a period, and the earliest hefsek tahara,
// seven clean days and mikveh night. A calculation aid only – every case must be checked with a rav / kallah teacher.
//
// Conventions (as taught in the common guides):
//  • The day the period began is day 1. A "night" onah belongs to the Hebrew date that starts that evening.
//  • Veset HaChodesh – the same Hebrew date next month, same onah.
//  • Onah Beinonit – day 30 (start + 29 days), same onah; optionally also day 31 (full day), and optionally the
//    whole 24 hours of day 30 – both are customs some communities keep.
//  • Veset HaHaflagah – the interval from the previous period, counting both start days (N days), repeated from this
//    period: start + (N − 1) days, same onah.
//  • Or Zarua (optional custom) – the onah before each separation onah.
//  • Earliest hefsek tahara – on day `minDays` (5 for most Ashkenazim; some communities 4) before sunset; the seven
//    clean days follow; the mikveh night is the evening after the 7th clean day (after tzeit).
import { HDate } from '@hebcal/core';
import type { Place } from './cities';
import { computeZmanim, type ZmanimSettings } from './zmanim';
import { jewishRange } from './jewish';
import { dayKey } from './hebrew';

export type Onah = 'day' | 'night';
export interface TaharaOptions { orZarua: boolean; day31: boolean; beinonitFull: boolean; minDays: 4 | 5 }
export const DEFAULT_TAHARA: TaharaOptions = { orZarua: false, day31: false, beinonitFull: false, minDays: 5 };

export type SepKind = 'chodesh' | 'beinonit' | 'beinonit31' | 'haflaga' | 'orZarua';
export interface Separation { kind: SepKind; label: string; hd: HDate; onah: Onah | 'full'; note?: string; from?: Date; to?: Date }
export interface TaharaResult {
  separations: Separation[];
  haflaga?: number;
  hefsek: HDate;            // earliest day for the hefsek tahara (before sunset)
  cleanDays: HDate[];       // the seven clean days (if the hefsek is done on the earliest day)
  mikveh: HDate;            // Hebrew date whose evening (night) is the mikveh night
  mikvehNote?: string;
  warnings: string[];
}

const LABELS: Record<SepKind, string> = {
  chodesh: 'וסת החודש', beinonit: 'עונה בינונית (יום 30)', beinonit31: 'יום 31', haflaga: 'וסת ההפלגה', orZarua: 'אור זרוע',
};

function daysInMonth(m: number, y: number) { return HDate.daysInMonth(m, y); }
function nextMonth(hd: HDate): { m: number; y: number } {
  const first = new HDate(1, hd.getMonth(), hd.getFullYear());
  const n = first.add(daysInMonth(hd.getMonth(), hd.getFullYear()), 'd');
  return { m: n.getMonth(), y: n.getFullYear() };
}

/** Time window of an onah: night = sunset of the previous civil day → sunrise; day = sunrise → sunset. */
export function onahWindow(hd: HDate, onah: Onah | 'full', place: Place, zs: ZmanimSettings): { from?: Date; to?: Date } {
  const civil = hd.greg();
  const prev = new Date(civil); prev.setDate(prev.getDate() - 1);
  const z = computeZmanim(place, civil, zs), zp = computeZmanim(place, prev, zs);
  const g = (l: typeof z, k: string) => l.find(x => x.key === k)?.time ?? undefined;
  if (onah === 'night') return { from: g(zp, 'sunset'), to: g(z, 'sunrise') };
  if (onah === 'day') return { from: g(z, 'sunrise'), to: g(z, 'sunset') };
  return { from: g(zp, 'sunset'), to: g(z, 'sunset') };
}

export function calcTahara(start: HDate, onah: Onah, opts: TaharaOptions, place: Place, zs: ZmanimSettings, prevStart?: HDate): TaharaResult {
  const sep: Separation[] = [];
  const warnings: string[] = [];
  const add = (kind: SepKind, hd: HDate, o: Onah | 'full', note?: string) => sep.push({ kind, label: LABELS[kind], hd, onah: o, note, ...onahWindow(hd, o, place, zs) });

  // Veset HaChodesh
  const nm = nextMonth(start);
  if (start.getDate() <= daysInMonth(nm.m, nm.y)) add('chodesh', new HDate(start.getDate(), nm.m, nm.y), onah);
  else warnings.push('הווסת התחילה ביום ל׳, ובחודש הבא אין יום ל׳ – יש פוסקים המחמירים בא׳ בחודש שאחריו. יש לשאול רב.');

  // Onah Beinonit
  add('beinonit', start.add(29, 'd'), opts.beinonitFull ? 'full' : onah, opts.beinonitFull ? 'מעת לעת – לילה ויום' : undefined);
  if (opts.day31) add('beinonit31', start.add(30, 'd'), 'full', 'יום מלא – לילה ויום');

  // Veset HaHaflagah
  let haflaga: number | undefined;
  if (prevStart) {
    haflaga = start.abs() - prevStart.abs() + 1;
    if (haflaga < 2) warnings.push('תאריך הווסת הקודמת צריך להיות לפני התאריך הנוכחי.');
    else {
      if (haflaga < 10) warnings.push('הפלגה קצרה מאוד – ייתכן שמדובר בדימום שאינו וסת חדשה. יש לשאול רב.');
      add('haflaga', start.add(haflaga - 1, 'd'), onah, `הפלגה של ${haflaga} יום`);
    }
  }

  // Or Zarua – the onah before each separation onah
  if (opts.orZarua) for (const s of [...sep]) {
    if (s.onah === 'full' || s.kind === 'beinonit31') continue;
    const prevOnah: { hd: HDate; o: Onah } = s.onah === 'day' ? { hd: s.hd, o: 'night' } : { hd: s.hd.prev(), o: 'day' };
    sep.push({ kind: 'orZarua', label: `${LABELS.orZarua} – לפני ${s.label}`, hd: prevOnah.hd, onah: prevOnah.o, ...onahWindow(prevOnah.hd, prevOnah.o, place, zs) });
  }
  // merge identical onot (e.g. haflaga of 30 = onah beinonit)
  const seen = new Map<string, Separation>();
  for (const s of sep) {
    const k = `${s.hd.abs()}|${s.onah}`;
    const prev = seen.get(k);
    if (prev) prev.label = `${prev.label} + ${s.label}`; else seen.set(k, s);
  }
  const separations = [...seen.values()].sort((a, b) => a.hd.abs() - b.hd.abs() || (a.onah === 'night' ? -1 : 1));

  const hefsek = start.add(opts.minDays - 1, 'd');
  const cleanDays = Array.from({ length: 7 }, (_, i) => hefsek.add(i + 1, 'd'));
  const mikveh = hefsek.add(8, 'd');
  // mikveh night problems
  const jr = jewishRange(mikveh.greg(), mikveh.greg(), place, zs).get(dayKey(mikveh.greg()));
  let mikvehNote: string | undefined;
  const desc = jr?.items.map(i => i.desc).join('|') ?? '';
  if (/Yom Kippur|Tish'a B'Av/.test(desc)) mikvehNote = 'ליל הטבילה חל ביום כיפור / תשעה באב – אין טובלים; יש לשאול רב.';
  else if (mikveh.greg().getDay() === 6 || jr?.yomTov) mikvehNote = 'ליל הטבילה חל בליל שבת / יום טוב – יש הלכות מיוחדות להכנות; יש לתאם עם המקווה ולשאול רב.';
  return { separations, haflaga, hefsek, cleanDays, mikveh, mikvehNote, warnings };
}

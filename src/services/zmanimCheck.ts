// One-time cross-check of the zmanim engine (KosherJava port) against an independent source: the Hebcal zmanim API
// (https://www.hebcal.com/home/1663/zmanim-halachic-times-api), which uses its own NOAA-based implementation.
// Compares sea-level sunrise, sunset and chatzot (midpoint) for today at the selected place, with seconds precision
// (sec=1; no elevation parameter, so Hebcal returns sea-level times). Runs once per new place.
import type { Place } from '../engine/cities';
import { seaLevelTimes } from '../engine/zmanim';
import { dayKey } from '../engine/hebrew';
import { isNative } from './platform';

export interface ZmanimCheck { placeKey: string; at: number; ok: boolean; maxDiffSec: number; details: { name: string; ours: string; theirs: string; diffSec: number }[]; error?: string }

export const placeKey = (p: Place) => `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`;
export const TOLERANCE_SEC = 60;

/** Pure: compare our times with the Hebcal JSON response. */
export function compareWithHebcal(place: Place, date: Date, json: any): ZmanimCheck {
  const ours = seaLevelTimes(place, date);
  const t = json?.times ?? {};
  const pairs: [string, Date | null, string | undefined][] = [
    ['זריחה (גובה פני הים)', ours.sunrise, t.sunrise],
    ['שקיעה (גובה פני הים)', ours.sunset, t.sunset],
    ['חצות היום', ours.chatzot, t.chatzot],
  ];
  const details = pairs.filter(([, o, th]) => o && th).map(([name, o, th]) => {
    const theirs = new Date(th!);
    return { name, ours: o!.toISOString(), theirs: theirs.toISOString(), diffSec: Math.round(Math.abs(o!.getTime() - theirs.getTime()) / 1000) };
  });
  const maxDiffSec = details.reduce((m, d) => Math.max(m, d.diffSec), 0);
  return { placeKey: placeKey(place), at: Date.now(), ok: details.length === pairs.length && maxDiffSec <= TOLERANCE_SEC, maxDiffSec, details, error: details.length < pairs.length ? 'תשובה חלקית מהמקור החיצוני' : undefined };
}

export function hebcalUrl(place: Place, date: Date) {
  return `https://www.hebcal.com/zmanim?cfg=json&latitude=${place.lat}&longitude=${place.lon}&tzid=${encodeURIComponent(place.tz)}&date=${dayKey(date)}&sec=1`;
}

export async function runZmanimCheck(place: Place, date = new Date()): Promise<ZmanimCheck> {
  try {
    let json: any;
    if (isNative()) {
      const { CapacitorHttp } = await import('@capacitor/core');
      const r = await CapacitorHttp.get({ url: hebcalUrl(place, date), responseType: 'json', connectTimeout: 10000, readTimeout: 10000 });
      if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
      json = typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
    } else {
      const r = await fetch(hebcalUrl(place, date));
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      json = await r.json();
    }
    return compareWithHebcal(place, date, json);
  } catch (e: any) {
    return { placeKey: placeKey(place), at: Date.now(), ok: false, maxDiffSec: -1, details: [], error: `לא ניתן היה להתחבר למקור החיצוני (${e?.message ?? e})` };
  }
}

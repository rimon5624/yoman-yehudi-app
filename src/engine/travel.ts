// Is the phone somewhere else than the chosen place? Compared by the phone's time zone and, when known, its last position.
// Pure: the home screen shows the suggestion, nothing is switched without the user.
import type { Place } from './cities';

export const FAR_KM = 100;
const R = Math.PI / 180;
const km = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) =>
  12742 * Math.asin(Math.sqrt(Math.sin((b.lat - a.lat) * R / 2) ** 2 + Math.cos(a.lat * R) * Math.cos(b.lat * R) * Math.sin((b.lon - a.lon) * R / 2) ** 2));

/** Minutes east of UTC at that moment (names differ for the same zone, e.g. Asia/Tel_Aviv = Asia/Jerusalem). */
export function offsetAt(tz: string, t: Date): number | null {
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(t).map(x => [x.type, +x.value]));
    return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(t.getTime() / 60000) * 60000) / 60000);
  } catch { return null; }
}

export interface TravelHint { key: string; reason: 'zone' | 'far'; target?: Place; back: boolean }
/** `fix`: a recent position, if there is one. `home`: where the user came from (or their home place). */
export function travelHint(inp: { phoneTz: string; now: Date; place: Place; fix?: { lat: number; lon: number } | null; places: Place[]; home?: Place; dismissed?: string }): TravelHint | null {
  const { place, fix, now } = inp;
  const mine = offsetAt(inp.phoneTz, now), there = offsetAt(place.tz, now);
  const zone = mine !== null && there !== null && mine !== there;
  const list = inp.places.filter(p => p.id !== 'gps' && p.id !== place.id);
  let target: Place | undefined, reason: TravelHint['reason'];
  if (fix) {
    if (km(fix, place) < FAR_KM) return null;                       // the position decides over the clock
    reason = 'far';
    if (inp.home && inp.home.id !== place.id && km(fix, inp.home) < 40) target = inp.home;
    else { const near = list.map(p => ({ p, d: km(fix, p) })).sort((a, b) => a.d - b.d)[0]; if (near && near.d < 150) target = near.p; }
  } else if (zone) {
    reason = 'zone';
    if (inp.home && inp.home.id !== place.id && offsetAt(inp.home.tz, now) === mine) target = inp.home;
    else target = list.find(p => p.tz === inp.phoneTz);
  } else return null;
  const key = `${place.id}>${target?.id ?? inp.phoneTz}`;
  return key === inp.dismissed ? null : { key, reason, target, back: !!target && target.id === inp.home?.id };
}

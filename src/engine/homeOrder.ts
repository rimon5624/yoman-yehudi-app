// Home screen order by time of day: the user's own order, with the widgets that matter now moved to the top.
import type { HomeWidget, HomeWidgetId } from '../data/types';

export type DayPart = 'morning' | 'afternoon' | 'evening' | 'motzeiShabbat';

const BOOST: Record<DayPart, HomeWidgetId[]> = {
  morning: ['erevShabbat', 'smartbar', 'dates', 'zmanim', 'tasks', 'events'],
  afternoon: ['erevShabbat', 'smartbar', 'dates', 'events', 'tasks'],
  evening: ['erevShabbat', 'smartbar', 'dates', 'omer', 'events', 'learning'],
  motzeiShabbat: ['weekAhead', 'smartbar', 'dates', 'events'],
};

/**
 * `chatzot` and `sunset` are the day's times; `havdalah` is set only on Saturday (or Yom Tov) night after havdalah.
 * Motzei Shabbat lasts from havdalah until the next morning at 10:00.
 */
export function dayPart(now: Date, chatzot: Date | null, sunset: Date | null, motzei: boolean): DayPart {
  if (motzei) return 'motzeiShabbat';
  if (chatzot && now < chatzot) return 'morning';
  if (sunset && now < sunset) return 'afternoon';
  return 'evening';
}

export function orderHome(widgets: HomeWidget[], part: DayPart): HomeWidget[] {
  const boost = BOOST[part];
  const rank = (w: HomeWidget) => { const i = boost.indexOf(w.id); return i < 0 ? boost.length : i; };
  return widgets.map((w, i) => ({ w, i })).sort((a, b) => rank(a.w) - rank(b.w) || a.i - b.i).map(x => x.w);
}

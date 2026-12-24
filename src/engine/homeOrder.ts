// Home screen order by time of day: the user's own order, with the widgets that matter now moved to the top.
import type { HomeWidget, HomeWidgetId } from '../data/types';

export type DayPart = 'morning' | 'afternoon' | 'evening' | 'motzeiShabbat';

const BOOST: Record<DayPart, HomeWidgetId[]> = {
  morning: ['smartbar', 'erevShabbat', 'dates', 'zmanim', 'tasks', 'events'],
  afternoon: ['smartbar', 'erevShabbat', 'dates', 'events', 'tasks'],
  evening: ['smartbar', 'erevShabbat', 'dates', 'omer', 'events', 'learning'],
  motzeiShabbat: ['smartbar', 'weekAhead', 'dates', 'events'],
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

/** Cards that appear only on their day – never folded away. */
const TIMELY: HomeWidgetId[] = ['smartbar', 'erevShabbat', 'levana', 'weekAhead', 'omer', 'prep'];
/** The short home screen: "now", whatever is timely, and the first `n` other cards. The rest opens with a button. */
export function shortHome(widgets: HomeWidget[], n = 2): { shown: HomeWidget[]; folded: HomeWidget[] } {
  let left = n;
  const shown = widgets.filter(w => TIMELY.includes(w.id) || left-- > 0);
  return { shown, folded: widgets.filter(w => !shown.includes(w)) };
}

export function orderHome(widgets: HomeWidget[], part: DayPart): HomeWidget[] {
  const boost = BOOST[part];
  const rank = (w: HomeWidget) => { const i = boost.indexOf(w.id); return i < 0 ? boost.length : i; };
  return widgets.map((w, i) => ({ w, i })).sort((a, b) => rank(a.w) - rank(b.w) || a.i - b.i).map(x => x.w);
}

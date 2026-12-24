import type { CalEvent } from './types';
import { eventInstances, type Instance } from './agenda';
import { shiftDay } from './eventEdit';

/** Timed events of others that share time with (the first occurrence of) this one. Touching ends do not count. */
export function overlaps(e: CalEvent, all: CalEvent[]): Instance[] {
  if (e.allDay) return [];
  const a = new Date(`${e.date}T${e.startTime}:00`).getTime(), b = new Date(`${e.endDate}T${e.endTime}:00`).getTime();
  if (!(b > a)) return [];
  const seen = new Set<string>();
  // the other events around these days; the day before is included for events that run past midnight
  return eventInstances(all.filter(x => x.id !== e.id && !x.allDay), shiftDay(e.date, -1), e.endDate, []).filter(i => {
    const k = `${i.refId}@${i.occurrence}`;
    if (seen.has(k) || !i.start || !i.end || i.start.getTime() >= b || i.end.getTime() <= a) return false;
    seen.add(k); return true;
  }).sort((x, y) => x.start!.getTime() - y.start!.getTime());
}

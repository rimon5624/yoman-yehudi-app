// What is written to an external calendar for one of our events. Pure – no plugin calls – so every value can be tested.
// Android stores whole-day events as UTC midnights with an EXCLUSIVE end, and repeating events with a duration
// instead of an end. The native side (CalendarWriter.java) writes these values as they are and computes nothing.
import type { CalEvent } from '../data/types';
import type { Recurrence } from '../engine/recurrence';
import { expand } from '../engine/recurrence';
import { addDays, dayKey, fromDayKey } from '../engine/hebrew';
import { shiftDay, spanOf } from '../data/eventEdit';

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const localMs = (day: string, time: string) => new Date(`${day}T${time}:00`).getTime();
const utcDay = (day: string) => Date.parse(`${day}T00:00:00Z`);
const utcStamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');

/** RFC-5545 rule, or undefined for no repetition / a Hebrew-date rule (external calendars cannot hold those). */
export function toRRule(r: Recurrence, anchor: string, allDay: boolean): string | undefined {
  const freq = ({ daily: 'DAILY', weekly: 'WEEKLY', monthly: 'MONTHLY', yearly: 'YEARLY' } as Record<string, string>)[r.freq];
  if (!freq) return undefined;
  const a = fromDayKey(anchor), nth = Math.ceil(a.getDate() / 7);
  const p = [`FREQ=${freq}`];
  if (r.interval > 1) p.push(`INTERVAL=${r.interval}`);
  if (r.until) p.push(`UNTIL=${allDay ? r.until.replace(/-/g, '') : utcStamp(localMs(r.until, '23:59'))}`);
  else if (r.count) p.push(`COUNT=${r.count}`);
  if (r.freq === 'weekly') p.push('WKST=SU', `BYDAY=${(r.byWeekday?.length ? r.byWeekday : [a.getDay()]).map(d => DAYS[d]).join(',')}`);
  if (r.freq === 'monthly' && r.monthlyMode === 'nthWeekday') p.push(`BYDAY=${nth === 5 ? -1 : nth}${DAYS[a.getDay()]}`);
  if (r.freq === 'monthly' && r.monthlyMode === 'lastWeekday') p.push(`BYDAY=-1${DAYS[a.getDay()]}`);
  return p.join(';');
}

export interface DeviceException { instance: number; deleted: boolean; title?: string; notes?: string; location?: string; start?: number; end?: number }
export interface DeviceEvent {
  calendarId: string; eventId?: string; title: string; notes: string; location: string; allDay: boolean;
  start: number; end: number; duration?: string; rrule?: string; timezone: string; alerts: number[]; exceptions: DeviceException[];
}

/** First day the rule really produces (a weekly rule may skip the anchor day); external calendars count from it. */
export function firstOccurrence(e: CalEvent): string {
  if (e.recurrence.freq === 'none') return e.date;
  return expand(e.recurrence, e.date, e.date, dayKey(addDays(fromDayKey(e.date), 800)))[0] ?? e.date;
}

export function deviceEvent(e: CalEvent): DeviceEvent {
  const span = spanOf(e), first = firstOccurrence(e);
  const start = (day: string, t = e.startTime) => e.allDay ? utcDay(day) : localMs(day, t);
  const end = (day: string, t = e.endTime) => e.allDay ? utcDay(shiftDay(day, span + 1)) : localMs(shiftDay(day, span), t);
  const s = start(first), en = Math.max(s, end(first));
  const rrule = toRRule(e.recurrence, first, e.allDay);
  const out: DeviceEvent = {
    calendarId: e.calendarId.slice('device:'.length), eventId: e.ext?.device?.eventId, title: e.title, notes: e.notes, location: e.location, allDay: e.allDay,
    start: s, end: en, timezone: e.allDay ? 'UTC' : Intl.DateTimeFormat().resolvedOptions().timeZone, alerts: [...new Set(e.alerts.filter(m => m >= 0))], exceptions: [],
  };
  if (!rrule) return out;
  out.rrule = rrule;
  out.duration = e.allDay ? `P${span + 1}D` : `PT${Math.round((en - s) / 1000)}S`;
  const days = new Set([...e.exdates, ...Object.keys(e.overrides)]);
  for (const d of [...days].sort()) {
    if (!expand(e.recurrence, e.date, d, d).length) continue;      // not a day of this series (any more)
    const ov = e.overrides[d];
    if (e.exdates.includes(d) || ov?.deleted) { out.exceptions.push({ instance: start(d), deleted: true }); continue; }
    out.exceptions.push({ instance: start(d), deleted: false, title: ov.title ?? e.title, notes: ov.notes ?? e.notes, location: ov.location ?? e.location,
      start: start(d, ov.startTime ?? e.startTime), end: Math.max(start(d, ov.startTime ?? e.startTime), end(d, ov.endTime ?? e.endTime)) });
  }
  return out;
}

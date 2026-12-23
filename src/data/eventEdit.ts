// Pure helpers for changing events without surprises: the length of an event is kept when its start moves, a change to
// one occurrence of a series is never lost, and a change to the whole series never carries one-off values with it.
import type { CalEvent, Override } from './types';
import type { Recurrence } from '../engine/recurrence';
import { expand } from '../engine/recurrence';
import { addDays, dayKey, fromDayKey } from '../engine/hebrew';

export const shiftDay = (k: string, n: number) => dayKey(addDays(fromDayKey(k), n));
export const diffDays = (a: string, b: string) => Math.round((fromDayKey(b).getTime() - fromDayKey(a).getTime()) / 864e5);
export const hmMins = (x: string) => { const [h, m] = x.split(':').map(Number); return h * 60 + m; };
export const minsHm = (n: number) => { const m = ((n % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };

/** Days between the start and end dates as stored (0 = same day). */
export const spanOf = (e: Pick<CalEvent, 'date' | 'endDate'>) => Math.max(0, diffDays(e.date, e.endDate || e.date));

/** Days the event visibly covers after its first day: an end at 00:00 means "until the end of the previous day". */
export function visibleSpan(e: Pick<CalEvent, 'date' | 'endDate' | 'endTime' | 'allDay' | 'zman'>): number {
  const n = spanOf(e);
  return n > 0 && !e.allDay && !e.zman && e.endTime === '00:00' ? n - 1 : n;
}

/** New start date – the end date moves with it, so a one-day event stays a one-day event. */
export function withStartDate<T extends Pick<CalEvent, 'date' | 'endDate'>>(e: T, date: string): T {
  return { ...e, date, endDate: shiftDay(date, spanOf(e)) };
}

/** End time for a new event starting at `start`: an hour later, but never rolling into the next day by itself. */
export const defaultEnd = (start: string, mins = 60) => minsHm(Math.min(23 * 60 + 59, hmMins(start) + mins));

/** Start time from a zman; the duration is kept and the end date is always recomputed from it. */
export function withZmanStart(cur: CalEvent, start: Date): CalEvent {
  const dur = Math.max(0, hmMins(cur.endTime) - hmMins(cur.startTime) + spanOf(cur) * 1440);
  const s = start.getHours() * 60 + start.getMinutes(), end = s + dur;
  return { ...cur, startTime: minsHm(s), endTime: minsHm(end), endDate: shiftDay(cur.date, Math.floor(end / 1440)) };
}

/** The occurrence as the editor shows it: its own date and its one-off values. */
export function occurrenceView(series: CalEvent, occ: string): CalEvent {
  const ov = series.overrides[occ] ?? {};
  const copy: CalEvent = JSON.parse(JSON.stringify(series));
  return {
    ...copy, date: occ, endDate: shiftDay(occ, spanOf(series)),
    title: ov.title ?? copy.title, startTime: ov.startTime ?? copy.startTime, endTime: ov.endTime ?? copy.endTime,
    notes: ov.notes ?? copy.notes, location: ov.location ?? copy.location,
  };
}

/** Fields of `next` that differ from `base`. */
export function changedFields(base: CalEvent, next: CalEvent): Partial<CalEvent> {
  const out: any = {};
  for (const k of new Set([...Object.keys(base), ...Object.keys(next)]) as Set<keyof CalEvent>) {
    if (k === 'updatedAt' || k === 'createdAt') continue;
    if (JSON.stringify(base[k]) !== JSON.stringify(next[k])) out[k] = next[k];
  }
  return out;
}

const OVERRIDE_KEYS = ['title', 'startTime', 'endTime', 'notes', 'location'] as const;

/** Recurrence rule after the whole series moved by `days` (explicit weekdays and the end date move too). */
export function shiftRecurrence(r: Recurrence, days: number): Recurrence {
  const out = { ...r };
  if (r.byWeekday?.length) out.byWeekday = r.byWeekday.map(d => (((d + days) % 7) + 7) % 7).sort();
  if (r.until) out.until = shiftDay(r.until, days);
  return out;
}

/** The event (with its whole series, exceptions included) moved by a number of days. */
export function shiftedEvent(e: CalEvent, days: number): CalEvent {
  return {
    ...e, date: shiftDay(e.date, days), endDate: shiftDay(e.endDate, days), recurrence: shiftRecurrence(e.recurrence, days),
    exdates: e.exdates.map(d => shiftDay(d, days)),
    overrides: Object.fromEntries(Object.entries(e.overrides).map(([k, v]) => [shiftDay(k, days), v])),
  };
}

const NONE: Recurrence = { freq: 'none', interval: 1 };

/** Take one occurrence out of the series as an event of its own. */
export function detachOccurrence(series: CalEvent, occ: string, single: CalEvent, id: string): { series: CalEvent; single: CalEvent } {
  const { [occ]: _gone, ...overrides } = series.overrides;
  return {
    series: { ...series, exdates: series.exdates.includes(occ) ? series.exdates : [...series.exdates, occ], overrides },
    single: { ...single, id, ext: undefined, recurrence: { ...NONE }, exdates: [], overrides: {}, createdAt: Date.now() },
  };
}

/**
 * "This occurrence only". Text and time changes stay inside the series; anything the series cannot hold for a single
 * day (another date, length, colour, alerts…) turns the occurrence into a separate event, so nothing is lost.
 */
export function editOne(series: CalEvent, occ: string, base: CalEvent, next: CalEvent, id: string): { series: CalEvent; single?: CalEvent } {
  const ch = changedFields(base, next);
  delete ch.recurrence;
  const keys = Object.keys(ch).filter(k => k !== 'attachments');   // attached files belong to the whole series
  const zmanRemoved = 'zman' in ch && !next.zman;
  const simple = keys.every(k => (OVERRIDE_KEYS as readonly string[]).includes(k) || (k === 'zman' && zmanRemoved));
  if (!simple) return detachOccurrence(series, occ, next, id);
  const ov: Override = { ...series.overrides[occ] };
  for (const k of OVERRIDE_KEYS) if (k in ch) ov[k] = next[k];
  // a time is stored as a pair, so a later change of the series' time cannot give this day an end before its start
  if ('startTime' in ch || 'endTime' in ch || zmanRemoved) { ov.startTime = next.startTime; ov.endTime = next.endTime; }
  return { series: { ...series, attachments: next.attachments, overrides: Object.keys(ov).length ? { ...series.overrides, [occ]: ov } : series.overrides } };
}

/** Occurrences the rule produced before `occ` (deleted ones included – they are part of the count). */
export function occurrencesBefore(series: CalEvent, occ: string): number {
  return expand(series.recurrence, series.date, series.date, shiftDay(occ, -1)).length;
}

/** "This and all following": the old series ends the day before, a new one starts here with what is left of the count. */
export function editFollowing(series: CalEvent, occ: string, base: CalEvent, next: CalEvent, id: string): { series: CalEvent; following: CalEvent } {
  const ruleChanged = JSON.stringify(series.recurrence) !== JSON.stringify(next.recurrence);
  const delta = diffDays(occ, next.date);
  let rec = ruleChanged ? { ...next.recurrence } : shiftRecurrence(next.recurrence, delta);
  if (rec.count && rec.count === series.recurrence.count) rec = { ...rec, count: Math.max(1, rec.count - occurrencesBefore(series, occ)) };
  // the values shown came from this day's one-off change; later occurrences get only what was changed now
  const own = changedFields(base, next);
  const merged: CalEvent = { ...next };
  for (const k of OVERRIDE_KEYS) if (!(k in own) && !next.zman) merged[k] = series[k];
  const later = Object.entries(series.overrides).filter(([k]) => k > occ).map(([k, v]) => [shiftDay(k, delta), v] as const);
  const own1: Override = {};
  for (const k of OVERRIDE_KEYS) if (merged[k] !== next[k]) own1[k] = next[k];
  return {
    series: { ...series, recurrence: { ...series.recurrence, until: shiftDay(occ, -1), count: undefined },
      exdates: series.exdates.filter(d => d < occ), overrides: Object.fromEntries(Object.entries(series.overrides).filter(([k]) => k < occ)) },
    following: { ...merged, id, ext: undefined, recurrence: rec, exdates: series.exdates.filter(d => d > occ).map(d => shiftDay(d, delta)),
      overrides: Object.fromEntries([...later, ...(Object.keys(own1).length ? [[next.date, own1] as const] : [])]), createdAt: Date.now() },
  };
}

/** "The whole series": only what was changed in the editor is applied, so one-off values of this day do not spread. */
export function editAll(series: CalEvent, occ: string, base: CalEvent, next: CalEvent): CalEvent {
  const { date: _d, endDate: _e, ...ch } = changedFields(base, next);
  const delta = diffDays(occ, next.date);
  let out: CalEvent = delta ? shiftedEvent(series, delta) : { ...series };
  if ('recurrence' in ch && delta && JSON.stringify(next.recurrence) === JSON.stringify(series.recurrence)) delete ch.recurrence;
  // with a zman the shown time belongs to this day only; the series keeps its own first-day time
  if (next.zman && !('zman' in ch)) { delete ch.startTime; delete ch.endTime; }
  out = { ...out, ...ch };
  if ('zman' in ch && !next.zman) delete out.zman;
  out.endDate = shiftDay(out.date, spanOf(next));
  return out;
}

// ---- clean-up of stretched events --------------------------------------------------------------
/** Events that cover two or more days and can be shortened here (whole-day, or timed ones longer than 24 hours). */
export function multiDayEvents(list: CalEvent[]): CalEvent[] {
  return list.filter(e => !e.readOnly && !e.calendarId.startsWith('ics:') && visibleSpan(e) > 0 && (e.allDay || (!e.zman && e.endTime !== '00:00' && e.endTime > e.startTime)))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}
/** The event cut (from its end) to the given number of days. */
export const withDays = (e: CalEvent, days: number): CalEvent => ({ ...e, endDate: shiftDay(e.date, Math.max(1, days) - 1) });

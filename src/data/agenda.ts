// Merges every layer (personal events, tasks, special dates, Jewish calendar) into dated instances.
import { expand } from '../engine/recurrence';
import { occurrencesBetween } from '../engine/anniversary';
import { jewishRange, type JewishItem } from '../engine/jewish';
import { dayKey, fromDayKey, addDays } from '../engine/hebrew';
import type { CalEvent, SpecialDate, Task, Settings, Category } from './types';
import { visibleSpan } from './eventEdit';
import type { Place } from '../engine/cities';

export type InstanceKind = 'event' | 'task' | 'birthday' | 'anniversary' | 'yahrzeit' | 'other' | 'jewish' | 'times';

export interface Instance {
  key: string;
  kind: InstanceKind;
  day: string;
  title: string;
  start?: Date;
  end?: Date;
  allDay: boolean;
  color: string;
  refId?: string;
  occurrence?: string;
  sub?: string;
  jewish?: JewishItem;
  overdue?: boolean;
  done?: boolean;
  external?: boolean;
  span?: 'single' | 'start' | 'mid' | 'end';
  readOnly?: boolean;
  recurring?: boolean;
  /** number of attached files (events) */
  files?: number;
  calendarId?: string;
}

export const KIND_COLORS: Record<string, string> = {
  event: '#3b6fd8', task: '#c77a1a', birthday: '#d0457a', anniversary: '#e0a400', yahrzeit: '#6b7280', other: '#0e9aa7',
  torah: '#7b4fd0', rabbinic: '#2f9e6b', fast: '#8b5e3c', roshchodesh: '#0e9aa7', modern: '#2563eb', minor: '#64748b', special: '#9333ea', times: '#b45309', parsha: '#7b4fd0', omer: '#64748b',
};

export function at(day: string, hm: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  const [h, mi] = (hm || '00:00').split(':').map(Number);
  return new Date(y, m - 1, d, h || 0, mi || 0);
}

/** Zmanim an event time can follow. */
export const EVENT_ZMANIM: [string, string][] = [
  ['alos', 'עלות השחר'], ['misheyakir', 'משיכיר'], ['sunrise', 'הנץ החמה'], ['shma', 'סוף זמן ק״ש'], ['tfila', 'סוף זמן תפילה'],
  ['chatzot', 'חצות היום'], ['minchaGedola', 'מנחה גדולה'], ['minchaKetana', 'מנחה קטנה'], ['plag', 'פלג המנחה'],
  ['candle', 'הדלקת נרות'], ['sunset', 'שקיעה'], ['tzeit', 'צאת הכוכבים'], ['chatzotLayla', 'חצות הלילה'],
];
export function describeZman(z: { key: string; offset: number; roundTo: number }): string {
  const n = EVENT_ZMANIM.find(x => x[0] === z.key)?.[1] ?? z.key;
  const o = Math.abs(z.offset);
  return `${o ? `${o} דק׳ ${z.offset < 0 ? 'לפני' : 'אחרי'} ` : 'ב'}${o ? n : n}${z.roundTo ? ` (מעוגל ל-${z.roundTo} דק׳)` : ''}`;
}
/** Resolves a zman (key) on a civil day → Date; set by the store with the current place and zmanim settings. */
export type ZmanResolver = (day: string, key: string) => Date | null;
let zmanResolver: ZmanResolver | null = null;
export function setZmanResolver(f: ZmanResolver | null) { zmanResolver = f; }
/** Start of a zman-anchored event on `day` (offset, rounded down to roundTo minutes); null if the zman does not exist. */
export function zmanStart(day: string, z: { key: string; offset: number; roundTo: number }): Date | null {
  const base = zmanResolver?.(day, z.key);
  if (!base) return null;
  let ms = base.getTime() + z.offset * 60000;
  if (z.roundTo > 0) ms = Math.floor(ms / (z.roundTo * 60000)) * z.roundTo * 60000;
  return new Date(ms);
}
const mins = (s: string) => { const [h, m] = (s || '0:0').split(':').map(Number); return h * 60 + m; };

export function eventInstances(list: CalEvent[], from: string, to: string, cats: Category[]): Instance[] {
  const out: Instance[] = [];
  for (const e of list) {
    // multi-day events: expand from (from - duration) so spans crossing the range start are included
    const spanDays = Math.max(0, Math.round((fromDayKey(e.endDate || e.date).getTime() - fromDayKey(e.date).getTime()) / 864e5));
    const qFrom = spanDays ? dayKey(addDays(fromDayKey(from), -spanDays)) : from;
    const days = expand(e.recurrence, e.date, qFrom, to);
    const color = e.color || cats.find(c => c.id === e.categoryId)?.color || KIND_COLORS.event;
    for (const occ of days) {
      if (e.exdates.includes(occ)) continue;
      const ov = e.overrides[occ];
      if (ov?.deleted) continue;
      const startT = ov?.startTime ?? e.startTime, endT = ov?.endTime ?? e.endTime;
      const endDay = dayKey(addDays(fromDayKey(occ), spanDays));
      let start = e.allDay ? undefined : at(occ, startT), end = e.allDay ? undefined : at(endDay, endT);
      if (e.zman && !e.allDay && !ov?.startTime) {
        const z = zmanStart(occ, e.zman);
        if (z) { const dur = Math.max(0, mins(e.endTime) - mins(e.startTime) + spanDays * 1440); start = z; end = new Date(z.getTime() + dur * 60000); }
      }
      const base: Instance = {
        key: `e:${e.id}:${occ}`, kind: 'event', day: occ, title: ov?.title ?? e.title, allDay: e.allDay, color, refId: e.id, occurrence: occ,
        start, end, sub: ov?.location ?? e.location,
        external: e.calendarId !== 'local', readOnly: !!e.readOnly, recurring: e.recurrence.freq !== 'none', files: e.attachments?.length || undefined, calendarId: e.calendarId,
      };
      // an event that ends exactly at 00:00 belongs to the days before midnight only
      const shown = visibleSpan({ ...e, endTime: endT });
      for (let i = 0; i <= shown; i++) {
        const d = dayKey(addDays(fromDayKey(occ), i));
        if (d < from || d > to) continue;
        const span = shown === 0 ? 'single' : i === 0 ? 'start' : i === shown ? 'end' : 'mid';
        out.push({ ...base, key: base.key + (i ? `:${i}` : ''), day: d, allDay: e.allDay || shown > 0, span });
      }
    }
  }
  return out;
}

export function taskInstances(list: Task[], from: string, to: string, today: string): Instance[] {
  const out: Instance[] = [];
  for (const t of list) {
    if (t.archived || !t.dueDate) continue;
    if (t.dueDate < from || t.dueDate > to) continue;
    out.push({
      key: `t:${t.id}`, kind: 'task', day: t.dueDate, title: t.title, allDay: !t.dueTime, start: t.dueTime ? at(t.dueDate, t.dueTime) : undefined,
      color: KIND_COLORS.task, refId: t.id, done: t.done, overdue: !t.done && t.dueDate < today,
    });
  }
  return out;
}

export function specialInstances(list: SpecialDate[], from: string, to: string): Instance[] {
  const out: Instance[] = [];
  for (const s of list) {
    if (s.archived || s.disabled) continue;
    for (const o of occurrencesBetween(s, from, to)) {
      const label = s.kind === 'birthday' ? `יום הולדת ${o.years} ל${s.name}` : s.kind === 'anniversary' ? `${o.years} שנות נישואין – ${s.name}` : s.kind === 'yahrzeit' ? `אזכרה (${o.years}) – ${s.name}` : s.name;
      out.push({ key: `s:${s.id}:${o.date}`, kind: s.kind, day: o.date, title: label + (o.note ? ` (${o.note})` : ''), allDay: true, color: KIND_COLORS[s.kind], refId: s.id, occurrence: o.date });
    }
  }
  return out;
}

export function jewishInstances(from: string, to: string, place: Place, s: Settings): Instance[] {
  const out: Instance[] = [];
  const r = jewishRange(fromDayKey(from), fromDayKey(to), place, s.zmanim);
  for (const [day, info] of r) {
    for (const j of info.items) {
      if (j.category === 'times') { if (!s.layers.shabbat) continue; }
      else if (j.category === 'roshchodesh') { if (!s.layers.roshchodesh || !s.layers.holidays) continue; }
      else if (j.category === 'modern') { if (!s.layers.modern || !s.showModernHolidays || !s.layers.holidays) continue; }
      else if (j.category === 'omer') { if (!s.layers.omer) continue; }
      else if (j.category === 'parsha') { if (!s.showParsha || !s.layers.holidays) continue; }
      else if (!s.layers.holidays) continue;
      out.push({
        key: `j:${day}:${j.desc}`, kind: j.category === 'times' ? 'times' : 'jewish', day, title: j.title, allDay: !j.time, start: j.time,
        color: KIND_COLORS[j.category] ?? '#64748b', jewish: j,
      });
    }
  }
  return out;
}

export interface AgendaInput { events: CalEvent[]; tasks: Task[]; specials: SpecialDate[]; categories: Category[]; settings: Settings; place: Place; today: string }

export function agenda(inp: AgendaInput, from: string, to: string): Map<string, Instance[]> {
  const L = inp.settings.layers;
  const mf = inp.settings.memberFilter;   // one family member's items only
  const all: Instance[] = [];
  if (L.events) all.push(...eventInstances(inp.events.filter(e => (L.synced || e.calendarId === 'local') && (!mf || e.members?.includes(mf))), from, to, inp.categories));
  if (L.tasks) all.push(...taskInstances(mf ? inp.tasks.filter(t => t.assignee === mf) : inp.tasks, from, to, inp.today));
  all.push(...specialInstances(inp.specials.filter(s => (s.kind === 'birthday' || s.kind === 'anniversary' || s.kind === 'other') ? L.birthdays : L.yahrzeits), from, to));
  all.push(...jewishInstances(from, to, inp.place, inp.settings));
  const map = new Map<string, Instance[]>();
  for (const i of all) {
    let arr = map.get(i.day);
    if (!arr) { arr = []; map.set(i.day, arr); }
    arr.push(i);
  }
  const rank = (i: Instance) => (i.kind === 'jewish' ? 0 : i.allDay ? 1 : 2);
  for (const arr of map.values()) arr.sort((a, b) => rank(a) - rank(b) || (a.start?.getTime() ?? 0) - (b.start?.getTime() ?? 0) || a.title.localeCompare(b.title, 'he'));
  return map;
}

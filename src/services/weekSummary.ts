// The Friday reminder: Shabbat times, open tasks and next week's events, in one notification.
import { HDate, HebrewCalendar, flags } from '@hebcal/core';
import { agenda } from '../data/agenda';
import { jewishRange } from '../engine/jewish';
import { addDays, dayKey, HEB_WEEKDAYS } from '../engine/hebrew';
import type { SummaryInput } from './daySummary';

/** No work, no phone: Yom Tov itself (not Chol HaMoed and not the eve). */
export function isYomTov(d: Date, il: boolean): boolean {
  return (HebrewCalendar.getHolidaysOnDate(new HDate(d), il) ?? []).some(e => { const f = e.getFlags(); return !!(f & flags.CHAG) && !(f & flags.CHOL_HAMOED); });
}
/** The day the reminder of this Friday is shown on: Friday, or the last day before it that is not Yom Tov. */
export function summaryDay(friday: Date, il: boolean): Date {
  let d = friday; for (let i = 0; i < 3 && isYomTov(d, il); i++) d = addDays(d, -1);
  return d;
}

export function weekSummary(inp: SummaryInput, friday: Date): { title: string; body: string } {
  const tz = inp.place.tz, phone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const hm = (d: Date, z: string) => new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: z }).format(d);
  const items = [...jewishRange(friday, addDays(friday, 1), inp.place, inp.settings.zmanim).values()].flatMap(v => v.items);
  const c = items.find(i => i.timeKind === 'candles' && i.time)?.time, h = items.filter(i => i.timeKind === 'havdalah' && i.time).pop()?.time;
  const times = [c && `הדלקת נרות ${hm(c, tz)}`, h && `צאת שבת ${hm(h, tz)}`].filter(Boolean).join(' · ');
  const k = dayKey(friday);
  const open = inp.tasks.filter(t => !t.done && !t.archived && t.dueDate && t.dueDate <= k).sort((a, b) => b.priority - a.priority || a.dueDate.localeCompare(b.dueDate));
  const from = dayKey(addDays(friday, 2)), to = dayKey(addDays(friday, 7));
  const evs = [...agenda({ ...inp, today: k }, from, to).values()].flat().filter(i => i.kind === 'event' && i.day === i.occurrence);
  const hidden = new Set(inp.events.filter(e => e.isPrivate).map(e => e.id));
  const more = (n: number) => n > 3 ? ` ועוד ${n - 3}` : '';
  const lines = [times,
    open.length ? `${open.length === 1 ? 'משימה פתוחה' : `${open.length} משימות פתוחות`}: ${open.slice(0, 3).map(t => t.title).join(', ')}${more(open.length)}` : 'אין משימות פתוחות',
    evs.length ? `בשבוע הבא: ${evs.slice(0, 3).map(i => `${HEB_WEEKDAYS[new Date(i.day + 'T12:00').getDay()]}${i.start ? ' ' + hm(i.start, phone) : ''} ${hidden.has(i.refId!) ? 'אירוע פרטי' : i.title}`).join(', ')}${more(evs.length)}` : 'אין אירועים בשבוע הבא'];
  return { title: 'לקראת שבת והשבוע הבא', body: lines.filter(Boolean).join('\n') };
}

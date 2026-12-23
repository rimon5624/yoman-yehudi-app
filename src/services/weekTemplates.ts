// "Typical week" templates: save the timed and all-day personal events of a week, apply them to another week.
import type { CalEvent, WeekTemplate, WeekTemplateItem } from '../data/types';
import { events, settings, saveSettings, saveEvent, deleteEvent, newEvent, showToast, uid } from '../data/store';
import { eventInstances } from '../data/agenda';
import { addDays, dayKey, fromDayKey } from '../engine/hebrew';

const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/** Pure: the template items for the events of the week [weekStart .. +6] (one item per single-day occurrence). */
export function templateItems(list: CalEvent[], weekStart: string): WeekTemplateItem[] {
  const end = dayKey(addDays(fromDayKey(weekStart), 6));
  const out: WeekTemplateItem[] = [];
  for (const i of eventInstances(list.filter(e => !e.readOnly && !e.calendarId.startsWith('ics:')), weekStart, end, [])) {
    const e = list.find(x => x.id === i.refId)!;
    if (i.day !== i.occurrence || e.date !== e.endDate) continue; // skip multi-day events
    out.push({ weekday: fromDayKey(i.day).getDay(), title: i.title, allDay: i.allDay, startTime: i.start && !i.allDay ? hhmm(i.start) : '', endTime: i.end && !i.allDay ? hhmm(i.end) : '', categoryId: e.categoryId, location: e.location, alerts: e.alerts });
  }
  return out.sort((a, b) => a.weekday - b.weekday || a.startTime.localeCompare(b.startTime));
}

/** Pure: events to create for a template in the week starting at `weekStart` (weekStart may be Sunday or Monday). */
export function templateEvents(t: WeekTemplate, weekStart: string): CalEvent[] {
  const ws = fromDayKey(weekStart);
  return t.items.map(it => {
    const date = dayKey(addDays(ws, (it.weekday - ws.getDay() + 7) % 7));
    return newEvent(date, { title: it.title, allDay: it.allDay, startTime: it.startTime || '09:00', endTime: it.endTime || '10:00', endDate: date, categoryId: it.categoryId, location: it.location, alerts: it.alerts, calendarId: 'local' });
  });
}

export async function saveWeekAsTemplate(weekStart: string, name: string) {
  const items = templateItems(events.value, weekStart);
  if (!items.length) { showToast('אין בשבוע הזה אירועים לשמירה', 'error'); return; }
  await saveSettings({ weekTemplates: [...settings.value.weekTemplates, { id: uid(), name, items, createdAt: Date.now() }] });
  showToast(`התבנית "${name}" נשמרה (${items.length} אירועים)`, 'ok');
}

export async function applyTemplate(t: WeekTemplate, weekStart: string) {
  const list = templateEvents(t, weekStart);
  for (const e of list) await saveEvent(e);
  showToast(`נוספו ${list.length} אירועים מהתבנית "${t.name}"`, 'ok', { label: 'ביטול', fn: async () => { for (const e of list) await deleteEvent(e.id, { noTrash: true }); showToast('ההחלה בוטלה', 'ok'); } });
}

// Move an event to another day (drag in month view). Keeps the time and duration.
import { events, saveEvent, showToast, uid } from '../data/store';
import type { CalEvent } from '../data/types';
import { fromDayKey } from '../engine/hebrew';
import { shiftedEvent, shiftDay, diffDays, occurrenceView, detachOccurrence, withStartDate } from '../data/eventEdit';
import { chooseDialog } from '../ui/ui';

export { shiftedEvent };

export async function moveEventDays(id: string, occ: string | undefined, from: string, to: string) {
  const e = events.value.find(x => x.id === id);
  if (!e) return;
  if (e.readOnly) { showToast('אירוע מיומן לקריאה בלבד – לא ניתן להזיז', 'error'); return; }
  const delta = diffDays(from, to);
  if (!delta) return;
  const before = { ...e };
  if (e.recurrence.freq !== 'none') {
    const pick = await chooseDialog('הזזת אירוע חוזר', [
      { id: 'one', label: 'הזזת מופע זה בלבד', hint: 'המופע יוסר מהסדרה וייווצר אירוע נפרד ביום החדש' },
      { id: 'all', label: 'הזזת כל הסדרה', hint: `כל המופעים יזוזו ב-${Math.abs(delta)} ימים` },
    ]);
    if (!pick) return;
    if (pick === 'all') await saveEvent(shiftedEvent(e, delta));
    else {
      const o = occ ?? from;
      const { series, single } = detachOccurrence(e, o, withStartDate(occurrenceView(e, o), shiftDay(o, delta)), uid());
      single.calendarId = e.calendarId.startsWith('ics:') ? 'local' : e.calendarId;
      await saveEvent(series);
      await saveEvent(single);
    }
  } else await saveEvent(shiftedEvent(e, delta));
  showToast(`"${e.title}" הוזז ל-${fromDayKey(to).toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'numeric' })}`, 'ok',
    e.calendarId === 'local' ? { label: 'ביטול', fn: () => { saveEvent(before); } } : undefined);
}

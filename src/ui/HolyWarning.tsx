// Non-blocking warning when an event/task falls on Shabbat or Yom Tov, with a one-tap move to after havdalah.
import { currentPlace, settings } from '../data/store';
import { holyConflict } from '../engine/holyCheck';
import { dayKey, addDays } from '../engine/hebrew';
import { fmtGreg, fmtTime } from './ui';

export function HolyWarning({ date, endDate, allDay, startTime, endTime, onMove, what = 'האירוע' }: {
  date: string; endDate?: string; allDay: boolean; startTime?: string; endTime?: string;
  /** move to a new date (and start time for timed items) */
  onMove?: (date: string, time?: string) => void;
  what?: string;
}) {
  if (!date) return null;
  const c = holyConflict({ date, endDate, allDay, startTime, endTime }, currentPlace.value, settings.value.zmanim);
  if (!c) return null;
  const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const msg = c.kind === 'day' ? `${what} חל ב${c.title}.`
    : c.kind === 'inside' ? `${what} חל בזמן ${c.title} (כניסה ${fmtTime(c.start)}, יציאה ${fmtTime(c.end)}).`
      : c.kind === 'overlap' ? `${what} נמשך לתוך ${c.title} – כניסה ב-${fmtTime(c.start)}.`
        : `${what} מתחיל פחות משעה לפני כניסת ${c.title} (${fmtTime(c.start)}).`;
  const target = c.kind === 'day' ? dayKey(addDays(c.end, 1)) : dayKey(c.suggest);
  return (
    <div class={`banner ${c.kind === 'near' ? 'info' : ''}`} style={{ flexDirection: 'column' }} role="status" data-holy-warning={c.kind}>
      <div>{c.kind === 'near' ? '' : '⚠ '}{msg} <span class="faint small">(לפי {currentPlace.value.name})</span></div>
      {onMove && c.kind !== 'near' && (
        <button type="button" class="btn secondary small" style={{ marginTop: 6 }} onClick={() => onMove(target, allDay ? undefined : hhmm(c.suggest))}>
          {allDay ? `העברה ל${fmtGreg(addDays(c.end, 1), { weekday: true })}` : `העברה למוצאי ${c.title.split(' · ')[0]} (${hhmm(c.suggest)})`}
        </button>
      )}
    </div>
  );
}

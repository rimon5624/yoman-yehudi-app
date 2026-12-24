// Two short lines about an event: does it overlap another one, and has it reached the synced calendar.
import { events, syncQueue, settings } from '../data/store';
import type { CalEvent } from '../data/types';
import { overlaps } from '../data/overlap';
import { syncStateOf } from '../data/syncState';
import { fmtTime } from './ui';

const deviceTz = Intl.DateTimeFormat().resolvedOptions().timeZone;

export function OverlapNote({ e }: { e: CalEvent }) {
  const list = overlaps(e, events.value);
  if (!list.length) return null;
  return (
    <div class="banner note" role="status" data-overlap><div>
      ⚠️ חופף ל{list.length === 1 ? 'אירוע אחר' : `־${list.length} אירועים`}: {list.slice(0, 3).map((i, n) => <>{n > 0 && ' · '}<b>{i.title || '(ללא כותרת)'}</b> <span class="num" style={{ whiteSpace: 'nowrap' }}>{fmtTime(i.start, deviceTz)}–{fmtTime(i.end, deviceTz)}</span></>)}
      {list.length > 3 && ` ועוד ${list.length - 3}`}
      <div class="faint small">אפשר לשמור בכל זאת.{e.recurrence.freq !== 'none' && ' נבדק המופע הראשון בלבד.'}</div>
    </div></div>
  );
}

/** For the list rows: only states that need attention. */
export function SyncBadge({ id }: { id: string }) {
  const s = syncStateOf(id, syncQueue.value);
  return s === 'waiting' ? <span class="badge" data-sync="waiting">⏳ ממתין לסנכרון</span> : s === 'failed' ? <span class="badge danger" data-sync="failed">⚠️ הסנכרון נכשל</span> : null;
}

/** For the event itself: where it is kept and whether it got there. */
export function SyncLine({ e, onRetry }: { e: CalEvent; onRetry: () => void }) {
  if (e.calendarId === 'local' || e.calendarId.startsWith('ics:')) return null;
  const s = settings.value, op = syncQueue.value.find(q => q.eventId === e.id && q.op !== 'delete'), state = syncStateOf(e.id, syncQueue.value);
  const id = e.calendarId.slice(e.calendarId.indexOf(':') + 1);
  const name = s.device.calendars.find(c => c.id === id)?.title ?? s.google.calendars.find(c => c.id === id)?.summary ?? 'היומן המסונכרן';
  return (
    <div class={`small sync-line ${state === 'failed' ? 'danger-text' : 'faint'}`} data-sync-line={state ?? (e.ext ? 'sent' : 'new')}>
      {state === 'failed' ? <>⚠️ לא נשמר ב-{name}: {op?.lastError}. <button class="linkbtn small" onClick={onRetry}>נסה שוב</button></>
        : state === 'waiting' ? <>⏳ ממתין לשליחה ל-{name}{op?.lastError ? ` (${op.lastError})` : ''}</>
        : e.ext ? <>✓ נשמר ב-{name}</> : <>יישמר ב-{name}</>}
    </div>
  );
}

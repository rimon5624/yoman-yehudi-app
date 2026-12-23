// Clean-up of events that cover more days than intended (older versions could stretch a one-day event into the next
// day, also in the synced Google calendar). Nothing is shortened by itself: the user sets the days and confirms.
import { useState } from 'preact/hooks';
import { events, saveEvent, showToast } from '../data/store';
import { multiDayEvents, withDays, spanOf, shiftDay } from '../data/eventEdit';
import { describeRecurrence } from '../engine/recurrence';
import { fromDayKey, dayKey } from '../engine/hebrew';
import { TopBar, Card, Empty, nav, confirmDialog, fmtGreg } from '../ui/ui';
import { syncNow } from '../services/sync';

const range = (a: string, days: number) => days <= 1 ? fmtGreg(fromDayKey(a), { weekday: true }) : `${fmtGreg(fromDayKey(a), { weekday: true })} – ${fmtGreg(fromDayKey(shiftDay(a, days - 1)), { weekday: true })}`;

export function FixDaysScreen() {
  const [want, setWant] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [past, setPast] = useState(false);
  const today = dayKey(new Date());
  const all = multiDayEvents(events.value);
  const recent = all.filter(e => e.endDate >= today || e.recurrence.freq !== 'none');
  const list = past ? all : recent;
  const cur = (id: string, days: number) => Math.min(days, want[id] ?? days);
  const changed = all.filter(e => cur(e.id, spanOf(e) + 1) !== spanOf(e) + 1);

  const apply = async () => {
    if (!(await confirmDialog(`לקצר ${changed.length === 1 ? 'אירוע אחד' : `${changed.length} אירועים`}?`, { detail: changed.some(e => e.calendarId !== 'local') ? 'השינוי יישלח גם ליומן המסונכרן (Google או יומן אחר בטלפון).' : undefined, ok: 'קיצור' }))) return;
    setBusy(true);
    for (const e of changed) await saveEvent(withDays(e, cur(e.id, spanOf(e) + 1)));
    const n = changed.length;
    setWant({});
    await syncNow().catch(() => { });
    setBusy(false);
    showToast(n === 1 ? 'האירוע קוצר' : `${n} אירועים קוצרו`, 'ok');
  };

  return (
    <div class="screen">
      <TopBar title="אירועים של כמה ימים" backTo={true} actions={<button class="btn small" disabled={!changed.length || busy} onClick={apply}>{busy ? 'שומר…' : changed.length ? `שמירה (${changed.length})` : 'שמירה'}</button>} />
      <p class="muted">בגרסאות קודמות אירוע של יום אחד יכול היה לגלוש ליום הבא, גם ביומן Google. כאן רואים את כל האירועים שנמשכים יותר מיום ומתקנים את אלה שגלשו. אירוע שלא תשנה – יישאר כמו שהוא.</p>
      {all.length > recent.length && <button class={`chip ${past ? 'on' : ''}`} aria-pressed={past} onClick={() => setPast(!past)}>גם אירועים שעברו ({all.length - recent.length})</button>}
      {!list.length ? <Empty>אין אירועים שנמשכים יותר מיום אחד</Empty> : (
        <Card>
          <div class="list">{list.map(e => {
            const orig = spanOf(e) + 1, days = cur(e.id, orig);
            const set = (n: number) => setWant({ ...want, [e.id]: Math.max(1, Math.min(orig, n)) });
            return (
              <div class="item fixdays" data-fix={e.id}>
                <div class="grow">
                  <button class="t linklike" onClick={() => nav(`/event/${e.id}`)}>{e.title || '(ללא כותרת)'}</button>
                  <div class="s">{range(e.date, days)}{days !== orig && <> <span class="badge primary">היה {orig} ימים</span></>}</div>
                  <div class="s">{e.calendarId !== 'local' && <span class="badge" title="אירועים מסונכרנים הם אלה שגלשו בגרסאות הקודמות">מסונכרן – כדאי לבדוק</span>} {e.recurrence.freq !== 'none' && describeRecurrence(e.recurrence, e.date)}</div>
                </div>
                <div class="stepper" role="group" aria-label={`ימים: ${e.title}`}>
                  <button class="iconbtn" aria-label="פחות יום" disabled={days <= 1} onClick={() => set(days - 1)}>−</button>
                  <b class="num">{days}</b>
                  <button class="iconbtn" aria-label="עוד יום" disabled={days >= orig} onClick={() => set(days + 1)}>+</button>
                </div>
              </div>
            );
          })}</div>
        </Card>
      )}
    </div>
  );
}

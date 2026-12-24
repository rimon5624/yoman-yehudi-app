import { MemberChips } from './Family';
import { sendInvite } from '../services/invite';
import { useEffect, useRef, useState } from 'preact/hooks';
import { currentPlace, events, settings, saveSettings, categories, saveEvent, deleteEvent, newEvent, uid, showToast, tasks, restoreFromTrash } from '../data/store';
import type { CalEvent } from '../data/types';
import { TopBar, useUnsavedGuard, clearUnsavedGuard, Field, Toggle, Swatches, DualDateInput, AlertsEditor, nav, back, parseRoute, route, chooseDialog, confirmDialog, Select, fmtGreg } from '../ui/ui';
import { RecurrenceEditor } from '../ui/RecurrenceEditor';
import { describeRecurrence } from '../engine/recurrence';
import { Icon } from '../ui/icons';
import { dayKey, fromDayKey, addDays, formatHeb } from '../engine/hebrew';
import { HDate } from '@hebcal/core';
import { EVENT_ZMANIM, zmanStart, describeZman } from '../data/agenda';
import { estimateTravel } from '../services/travelTime';
import { OverlapNote, SyncLine } from '../ui/EventNotes';
import { HolyWarning } from '../ui/HolyWarning';
import { AttachmentsField } from '../ui/Attachments';
import { occurrenceView, withStartDate, withZmanStart, defaultEnd, editOne, editFollowing, editAll, changedFields, spanOf, shiftDay } from '../data/eventEdit';

export function calendarOptions(): [string, string][] {
  const s = settings.value;
  const opts: [string, string][] = [['local', 'יומן האפליקציה (מקומי)']];
  for (const c of s.google.calendars) if (c.selected && (c.accessRole === 'owner' || c.accessRole === 'writer')) opts.push([`google:${c.id}`, `Google: ${c.summary}`]);
  for (const c of s.device.calendars) if (c.selected && c.writable) opts.push([`device:${c.id}`, `מכשיר: ${c.title}`]);
  return opts;
}

const travelOpts = (cur: number): [number, string][] => {
  const base: [number, string][] = [[0, 'ללא'], [5, '5'], [10, '10'], [15, '15'], [20, '20'], [30, '30'], [45, '45'], [60, 'שעה'], [90, 'שעה וחצי'], [120, 'שעתיים']];
  return base.some(b => b[0] === cur) ? base : [...base, [cur, `${cur} דק׳`] as [number, string]].sort((a, b) => a[0] - b[0]);
};

/** The event with a zman anchor; startTime follows the zman on the event's date, the duration is kept. */
function anchored(cur: CalEvent, z: CalEvent['zman']): CalEvent {
  if (!z) { const { zman, ...rest } = cur; return rest as CalEvent; }
  const s = zmanStart(cur.date, z);
  return s ? { ...withZmanStart(cur, s), zman: z } : { ...cur, zman: z };
}

/** What is filled in under "more options", so nothing set there is hidden without a sign. */
function extras(e: CalEvent): string {
  return [e.recurrence.freq !== 'none' && 'חוזר: ' + describeRecurrence(e.recurrence, e.date), e.location && `📍 ${e.location}`, e.alerts.length && `🔔 ${e.alerts.length === 1 ? 'התראה' : `${e.alerts.length} התראות`}`,
    e.attachments?.length && `📎 ${e.attachments.length === 1 ? 'קובץ' : `${e.attachments.length} קבצים`}`, e.url && 'קישור', e.notes && 'הערות', e.attendees.length && `${e.attendees.length} משתתפים`, e.members?.length && 'בני משפחה', e.isPrivate && 'פרטי'].filter(Boolean).join(' · ');
}

export function EventEditor({ id }: { id: string }) {
  const [calc, setCalc] = useState(false);
  const { query } = parseRoute(route.value);
  const existing = id !== 'new' ? events.value.find(e => e.id === id) : undefined;
  const occ = query.occ;
  /** Set / clear the zman anchor */
  const setZ = (z: CalEvent['zman']) => {
    if (z && !zmanStart(e.date, z)) showToast('הזמן הזה לא קיים בתאריך שנבחר', 'error');
    setE(cur => anchored(cur, z));
  };
  const [e, setE] = useState<CalEvent>(() => {
    if (existing) {
      // one occurrence of a series is shown with its own date and its one-off values
      const copy: CalEvent = occ && existing.recurrence.freq !== 'none' ? occurrenceView(existing, occ) : JSON.parse(JSON.stringify(existing));
      return copy.zman && !(occ && existing.overrides[occ]?.startTime) ? anchored(copy, copy.zman) : copy;
    }
    const date = query.date || dayKey(new Date());
    const ev = newEvent(date);
    if (query.time) { ev.startTime = query.time; ev.endTime = defaultEnd(query.time); }
    if (query.title) ev.title = query.title;
    if (query.endDate && query.endDate >= date) ev.endDate = query.endDate;
    if (query.allDay === '1') ev.allDay = true;
    return ev;
  });
  const [endOpen, setEndOpen] = useState(e.endDate > e.date);
  const more = settings.value.eventMore;
  const shared = calendarOptions().some(o => o[0] === settings.value.sharedCalendarId && o[0] !== 'local') ? settings.value.sharedCalendarId : '';
  const s0 = useRef(e.calendarId);           // the calendar it opened with
  const base = useRef(e);                    // what the editor opened with
  useUnsavedGuard(() => !ro && Object.keys(changedFields(base.current, e)).length > 0);
  const [attendee, setAttendee] = useState('');
  useEffect(() => { if (id !== 'new' && !existing) { showToast('האירוע לא נמצא', 'error'); nav('/calendar', true); } }, []);
  const firstDate = useRef(true);
  useEffect(() => { if (firstDate.current) { firstDate.current = false; return; } if (e.zman) setZ(e.zman); }, [e.date]);
  const set = (p: Partial<CalEvent>) => setE(x => ({ ...x, ...p }));
  const isSeries = !!existing && existing.recurrence.freq !== 'none';
  const ro = !!existing?.readOnly;

  const save = async () => {
    if (!e.title.trim()) { showToast('יש להזין כותרת', 'error'); return; }
    if (!e.allDay && e.endDate === e.date && e.endTime < e.startTime) { showToast('שעת הסיום לפני שעת ההתחלה', 'error'); return; }
    if (e.endDate < e.date) { showToast('תאריך הסיום לפני תאריך ההתחלה', 'error'); return; }
    let note = 'האירוע נשמר';
    if (existing && isSeries && occ) {
      const scope = await chooseDialog('לאילו מופעים להחיל את השינוי?', [
        { id: 'one', label: 'למופע זה בלבד', hint: fmtGreg(fromDayKey(occ)) },
        { id: 'following', label: 'למופע זה ולכל הבאים' },
        { id: 'all', label: 'לכל הסדרה' },
      ]);
      if (!scope) return;
      if (scope === 'one') {
        const r = editOne(existing, occ, base.current, e, uid());
        await saveEvent(r.series);
        if (r.single) { await saveEvent(r.single); note = 'המופע נשמר כאירוע נפרד'; }
      } else if (scope === 'following' && occ !== existing.date) {
        const r = editFollowing(existing, occ, base.current, e, uid());
        await saveEvent(r.series);
        await saveEvent(r.following);
      } else await saveEvent(editAll(existing, occ, base.current, e));
    } else {
      await saveEvent(e);
    }
    showToast(note, 'ok');
    clearUnsavedGuard();
    back('/calendar');
  };

  const remove = async () => {
    if (!existing) { back('/calendar'); return; }
    const ext = existing.calendarId !== 'local';
    const extNote = ext ? 'האירוע קיים גם ביומן חיצוני מסונכרן ויימחק גם שם בסנכרון הבא.' : undefined;
    if (isSeries && occ) {
      const scope = await chooseDialog('מחיקת אירוע חוזר', [
        { id: 'one', label: 'מחק מופע זה בלבד', hint: fmtGreg(fromDayKey(occ)) },
        { id: 'following', label: 'מחק מופע זה וכל הבאים' },
        { id: 'all', label: 'מחק את כל הסדרה', hint: extNote },
      ]);
      if (!scope) return;
      if (scope === 'one') await saveEvent({ ...existing, exdates: [...existing.exdates, occ] });
      else if (scope === 'following' && occ !== existing.date) await saveEvent({ ...existing, recurrence: { ...existing.recurrence, until: dayKey(addDays(fromDayKey(occ), -1)), count: undefined } });
      else await deleteEvent(existing.id);
    } else {
      if (!(await confirmDialog('למחוק את האירוע?', { detail: extNote, ok: 'מחיקה', danger: true }))) return;
      await deleteEvent(existing.id);
    }
    clearUnsavedGuard();
    const linked = tasks.value.filter(t => t.eventId === existing.id).length;
    const snapshot = existing;
    showToast(linked ? `האירוע נמחק (${linked} משימות היו מקושרות אליו)` : 'האירוע נמחק', 'ok',
      ext ? undefined : { label: 'ביטול', fn: async () => { if (!(await restoreFromTrash(snapshot.id))) await saveEvent({ ...snapshot }); showToast('האירוע שוחזר', 'ok'); } });
    back('/calendar');
  };

  const navUrl = e.location ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(e.location)}` : '';
  const catColor = categories.value.find(c => c.id === e.categoryId)?.color;

  return (
    <div class="screen">
      <TopBar title={existing ? 'עריכת אירוע' : 'אירוע חדש'} backTo={true} actions={<>
        {existing && <button class="iconbtn" aria-label="שיתוף ככרטיס" onClick={async () => { const m = await import('../services/shareCard'); const c = m.eventCard(existing.id, occ); if (c) m.shareCard(c); }}><Icon name="share" /></button>}
        {existing && <button class="iconbtn" aria-label="שכפול" onClick={async () => {
          const target = await chooseDialog('שכפול האירוע', [{ id: 'same', label: 'עותק באותו תאריך' }, { id: 'next', label: 'עותק ביום הבא' }, { id: 'week', label: 'עותק בעוד שבוע' }, { id: 'pick', label: 'עותק ופתיחה לעריכה' }]);
          if (!target) return;
          const shift = target === 'next' ? 1 : target === 'week' ? 7 : 0;
          const base = occ ?? existing.date;
          const span = Math.round((fromDayKey(existing.endDate).getTime() - fromDayKey(existing.date).getTime()) / 864e5);
          const nd = dayKey(addDays(fromDayKey(base), shift));
          const copy: CalEvent = { ...JSON.parse(JSON.stringify(existing)), id: uid(), ext: undefined, readOnly: false, date: nd, endDate: dayKey(addDays(fromDayKey(nd), span)), recurrence: { freq: 'none', interval: 1 }, exdates: [], overrides: {}, title: existing.title, calendarId: existing.readOnly ? 'local' : existing.calendarId, createdAt: Date.now() };
          await saveEvent(copy);
          showToast(`נוצר עותק ב-${fmtGreg(fromDayKey(nd))}`, 'ok');
          nav(`/event/${copy.id}`, target !== 'pick');
        }}><Icon name="dup" /></button>}
        {existing && <button class="iconbtn" aria-label="מחיקה" onClick={remove}><Icon name="delete" /></button>}
        <button class="btn small" onClick={save} disabled={ro}>שמירה</button>
      </>} />
      {ro && <div class="banner">אירוע זה מיומן לקריאה בלבד ואינו ניתן לעריכה.</div>}
      {isSeries && occ && <div class="banner info">עורך מופע של אירוע חוזר ({fmtGreg(fromDayKey(occ))}). {describeRecurrence(existing!.recurrence, existing!.date)}</div>}
      <div class="card">
        <Field label="כותרת"><input class="input" value={e.title} placeholder="לדוגמה: ארוחת שבת אצל ההורים" onInput={x => set({ title: (x.target as HTMLInputElement).value })} /></Field>
        <Toggle label="אירוע של יום שלם" checked={e.allDay} onChange={v => set({ allDay: v })} />
        <DualDateInput label="תאריך התחלה" value={e.date} onChange={k => setE(cur => withStartDate(cur, k))} />
        {!e.allDay && e.zman && <div class="zman-row">
          <div class="zman-pick">
            <input class="input" type="number" min={0} max={600} aria-label="דקות" value={Math.abs(e.zman.offset)} onInput={x => setZ({ ...e.zman!, offset: (e.zman!.offset < 0 ? -1 : 1) * Math.abs(+(x.target as HTMLInputElement).value || 0) })} />
            <span>דק׳</span>
            <Select value={e.zman.offset < 0 ? 'before' : 'after'} options={[['before', 'לפני'], ['after', 'אחרי']]} onChange={v => setZ({ ...e.zman!, offset: (v === 'before' ? -1 : 1) * Math.abs(e.zman!.offset) })} />
            <Select value={e.zman.key} options={EVENT_ZMANIM} onChange={v => setZ({ ...e.zman!, key: v })} />
            <Select value={e.zman.roundTo} options={[[0, 'בלי עיגול'], [5, 'עיגול ל-5 דק׳'], [10, 'עיגול ל-10 דק׳']]} onChange={v => setZ({ ...e.zman!, roundTo: +v })} />
          </div>
          <div class="faint small">{describeZman(e.zman)} · ב-{fmtGreg(fromDayKey(e.date))}: <b>{e.startTime}</b>{e.recurrence.freq !== 'none' ? ' · בימים אחרים השעה תתעדכן' : ''}</div>
        </div>}
        <div class={e.allDay || e.zman ? '' : 'two-times'}>
        {!e.allDay && !e.zman && <Field label="שעת התחלה"><input class="input" type="time" value={e.startTime} onInput={x => {
          // moving the start keeps the event's duration (end follows), as in most calendar apps
          const v = (x.target as HTMLInputElement).value; if (!v) return;
          const m = (s: string) => { const [h, mm] = s.split(':').map(Number); return h * 60 + mm; };
          const dur = e.endDate === e.date ? m(e.endTime) - m(e.startTime) : -1;
          if (dur >= 0) { const end = Math.min(23 * 60 + 59, m(v) + dur); set({ startTime: v, endTime: `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}` }); }
          else set({ startTime: v });
        }} /></Field>}
        {!e.allDay && <Field label="שעת סיום"><input class="input" type="time" value={e.endTime} onInput={x => set({ endTime: (x.target as HTMLInputElement).value })} /></Field>}
        </div>
        {!endOpen && <button type="button" class="linkbtn small" data-end-other onClick={() => setEndOpen(true)}>{e.allDay ? 'נמשך כמה ימים?' : 'מסתיים ביום אחר?'}</button>}
        {endOpen && <DualDateInput label="תאריך סיום" value={e.endDate} onChange={k => set({ endDate: k })} />}
        {e.endDate > e.date && <div class="span-note" data-span={spanOf(e)}>
          <span>{e.allDay ? `האירוע נמשך ${spanOf(e) + 1} ימים` : 'האירוע מסתיים ביום אחר'}</span>
          {(e.allDay || e.endTime >= e.startTime) && <button type="button" class="chip" onClick={() => set({ endDate: e.date })}>יום אחד בלבד</button>}
        </div>}
        <HolyWarning date={e.date} endDate={e.endDate} allDay={e.allDay} startTime={e.startTime} endTime={e.endTime}
          onMove={ro ? undefined : (d, t) => {
            const m = (x: string) => { const [h, mm] = x.split(':').map(Number); return h * 60 + mm; };
            const span = Math.round((fromDayKey(e.endDate).getTime() - fromDayKey(e.date).getTime()) / 864e5);
            if (!t) { set({ date: d, endDate: dayKey(addDays(fromDayKey(d), span)) }); return; }
            const dur = Math.max(0, m(e.endTime) - m(e.startTime) + span * 1440), end = m(t) + dur;
            const hm = (n: number) => `${String(Math.floor(n / 60) % 24).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
            const { zman, ...rest } = e;
            setE({ ...(rest as CalEvent), date: d, startTime: t, endTime: hm(end), endDate: dayKey(addDays(fromDayKey(d), Math.floor(end / 1440))) });
            if (zman) showToast('השעה כבר לא צמודה לזמני היום', 'ok');
          }} />
        {!ro && shared && <Toggle label="👥 ביומן המשותף" checked={e.calendarId === shared} onChange={v => { if (v && e.zman) { setZ(undefined); showToast('ביומן חיצוני השעה קבועה – הקישור לזמני היום בוטל'); } set({ calendarId: v ? shared : e.calendarId === shared && s0.current !== shared ? s0.current : 'local' }); }} />}
        {!ro && <OverlapNote e={e} />}
        <SyncLine e={existing && existing.calendarId === e.calendarId ? { ...e, ext: existing.ext } : { ...e, ext: undefined }} onRetry={async () => { const m = await import('../services/sync'); await m.retryFailed(e.id); m.syncNow({ interactive: true }); }} />
      </div>
      <button type="button" class="btn secondary block more-opts" aria-expanded={more} data-more onClick={() => { saveSettings({ eventMore: !more }); }}>
        {more ? 'פחות אפשרויות' : 'עוד אפשרויות'}{!more && <span class="faint small">{extras(e) || 'חזרה, מיקום, קבצים, התראות, יומן, משתתפים'}</span>}
      </button>
      {more && <>
      {!e.allDay && <div class="card" style={{ marginTop: 12 }}>
        <Toggle label="שעה לפי זמני היום" hint={e.calendarId === 'local' ? 'השעה תשתנה כל יום לפי הזמן שנבחר (למשל מנחה 15 דק׳ לפני השקיעה)' : 'זמין רק ביומן האפליקציה (יומנים חיצוניים שומרים שעה קבועה)'}
          checked={!!e.zman} onChange={v => { if (e.calendarId !== 'local') { showToast('אפשרי רק ביומן האפליקציה', 'error'); return; } setZ(v ? { key: 'sunset', offset: -15, roundTo: 0 } : undefined); }} />
      </div>}
      <div class="section-title">חזרה</div>
      <div class="card">
        {isSeries && occ ? <p class="muted small">לשינוי כלל החזרה ערוך את הסדרה כולה (בחר "לכל הסדרה" בשמירה).</p> : null}
        <RecurrenceEditor value={e.recurrence} onChange={r => set({ recurrence: r })} anchor={e.date} />
      </div>
      <div class="section-title">פרטים</div>
      <div class="card">
        <Field label="מיקום">
          <div class="row"><input class="input grow" value={e.location} onInput={x => set({ location: (x.target as HTMLInputElement).value })} />
            {navUrl && <a class="btn secondary small" href={navUrl} target="_blank" rel="noopener"><Icon name="map" size={18} /> ניווט</a>}</div>
        </Field>
        <Field label="זמן נסיעה (דקות)" hint="תתקבל התראה 'הגיע הזמן לצאת' לפני האירוע לפי זמן הנסיעה (ניתן לכבות בהגדרות ההתראות)">
          <div class="row">
            <Select value={e.travelMins ?? 0} options={travelOpts(e.travelMins ?? 0)} onChange={v => set({ travelMins: +v })} />
            <button class="btn secondary small" disabled={!e.location.trim() || calc} onClick={async () => {
              setCalc(true);
              try { const r = await estimateTravel(e.location, currentPlace.value); set({ travelMins: r.mins }); showToast(`${r.km} ק״מ, כ-${r.mins} דק׳ כולל מרווח (${r.from === 'gps' ? 'מהמיקום הנוכחי' : 'מהעיר שנבחרה'})`, 'ok'); }
              catch (err: any) { showToast(String(err?.message ?? err), 'error'); }
              setCalc(false);
            }}>{calc ? 'מחשב…' : 'חישוב לפי מסלול'}</button>
          </div>
        </Field>
        <Field label="תיאור והערות"><textarea class="input" value={e.notes} onInput={x => set({ notes: (x.target as HTMLTextAreaElement).value })} /></Field>
        <Field label="קישור (מסמך, הזמנה, שיחת וידאו)"><input class="input ltr" type="url" value={e.url} placeholder="https://" onInput={x => set({ url: (x.target as HTMLInputElement).value })} /></Field>
        {e.url && /^https?:\/\//.test(e.url) && <a href={e.url} target="_blank" rel="noopener" class="small">פתיחת הקישור</a>}
        <AttachmentsField value={e.attachments ?? []} onChange={v => set({ attachments: v })} readOnly={ro} external={e.calendarId !== 'local'} />
        <Field label="קטגוריה">
          <Select value={e.categoryId} options={categories.value.map(c => [c.id, c.name] as [string, string])} onChange={v => set({ categoryId: v })} />
        </Field>
        <div class="field"><span class="lbl">צבע {catColor && !e.color ? '(לפי הקטגוריה)' : ''}</span><Swatches value={e.color} onChange={c => set({ color: c })} /></div>
        <Field label="יומן">
          <Select value={e.calendarId} options={calendarOptions()} onChange={v => { set({ calendarId: v }); if (v !== 'local' && e.zman) { setZ(undefined); showToast('ביומן חיצוני השעה קבועה – הקישור לזמני היום בוטל'); } }} />
        </Field>
        <div class="field"><span class="lbl">בני משפחה</span><MemberChips value={e.members ?? []} onChange={v => set({ members: v })} /></div>
        <Toggle label="אירוע פרטי" hint="מוסתר בווידג'ט ובהתראות על מסך נעול" checked={e.isPrivate} onChange={v => set({ isPrivate: v })} />
      </div>
      <div class="section-title">התראות</div>
      <div class="card">
        <AlertsEditor value={e.alerts} onChange={a => set({ alerts: a })} />
        {e.allDay && <p class="faint">באירוע של יום שלם ההתראה מחושבת משעה 09:00 ביום האירוע.</p>}
      </div>
      <div class="section-title">משתתפים</div>
      <div class="card">
        <div class="row">
          <input class="input grow ltr" type="email" placeholder="email@example.com" value={attendee} onInput={x => setAttendee((x.target as HTMLInputElement).value)} />
          <button class="btn secondary small" onClick={() => { if (/\S+@\S+\.\S+/.test(attendee)) { set({ attendees: [...e.attendees, attendee.trim()] }); setAttendee(''); } else showToast('כתובת דוא״ל לא תקינה', 'error'); }}>הוספה</button>
        </div>
        <div class="chips" style={{ marginTop: 8 }}>{e.attendees.map(a => <button class="chip" onClick={() => set({ attendees: e.attendees.filter(x => x !== a) })}>{a} ✕</button>)}</div>
        <button class="btn secondary block" style={{ marginTop: 10 }} disabled={!e.attendees.length} onClick={() => sendInvite(e)}><Icon name="share" size={18} /> שליחת הזמנה במייל</button>
        <p class="faint">פותח את אפליקציית הדוא״ל עם כתובות המשתתפים, פרטי האירוע וקובץ הזמנה מצורף (‎.ics) – אתה בודק ושולח. האפליקציה לא שולחת מיילים בעצמה.</p>
      </div>
      </>}
      <p class="faint center">{formatHeb(new HDate(fromDayKey(e.date)))}</p>
    </div>
  );
}

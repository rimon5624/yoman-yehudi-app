import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { HDate } from '@hebcal/core';
import { parseQuickAdd, type QuickDraft } from '../engine/quickAdd';
import { zmanStart } from '../data/agenda';
import { describeRecurrence } from '../engine/recurrence';
import { settings, saveEvent, newEvent, saveTask, newTask, saveSpecial, newSpecial, showToast, now } from '../data/store';
import type { EventTemplate } from '../data/types';
import { TopBar, Field, Select, DualDateInput, back, nav, parseRoute, route } from '../ui/ui';
import { Icon } from '../ui/icons';
import { listenOnce, voiceSupported } from '../services/speech';
import { formatHeb, fromDayKey, dayKey } from '../engine/hebrew';

const KINDS: [QuickDraft['kind'], string][] = [['event', 'אירוע'], ['task', 'משימה'], ['birthday', 'יום הולדת'], ['anniversary', 'יום נישואין'], ['yahrzeit', 'אזכרה']];
const EXAMPLES = ['מחר ב-17:30 רופא שיניים לחצי שעה', 'יום שלישי ב-8 בערב אסיפת הורים @בית הספר', 'אזכרה לסבא י״ד אייר', 'שיעור גמרא כל יום רביעי ב-21:00', 'משימה: לקנות נרות שבת', 'יום הולדת לאמא 3/2'];

export function QuickAddScreen() {
  const { query } = parseRoute(route.value);
  const [text, setText] = useState(query.text ?? '');
  const [over, setOver] = useState<Partial<QuickDraft>>({});
  const [tpl, setTpl] = useState<EventTemplate | null>(null);
  const inp = useRef<HTMLInputElement>(null);
  useEffect(() => { inp.current?.focus(); if (query.voice) mic(); }, []);
  const parsed = useMemo(() => {
    const p = parseQuickAdd(text, now.value);
    if (query.date && !p.matched.some(m => /תאריך|היום|מחר|יום |בעוד|כל /.test(m))) p.date = query.date;
    return p;
  }, [text]);
  const d: QuickDraft = { ...parsed, ...over };
  if (tpl && !over.title && !text.trim()) d.title = tpl.title;

  async function mic() {
    const r = await listenOnce();
    if (r) { setText(t => (t ? t + ' ' : '') + r); setOver({}); }
  }
  function applyTemplate(t: EventTemplate) {
    setTpl(t);
    const time = d.time || t.startTime;
    const [h, m] = time.split(':').map(Number);
    const e = Math.min(1439, h * 60 + m + t.durationMins);
    setOver(o => ({ ...o, kind: 'event', time: t.allDay ? '' : time, endTime: t.allDay ? '' : `${String(Math.floor(e / 60)).padStart(2, '0')}:${String(e % 60).padStart(2, '0')}`, durationMins: t.durationMins, title: text.trim() ? undefined : t.title }));
  }

  async function save(openFull = false) {
    const title = (d.title || '').trim();
    if (!title) { showToast('לא זוהתה כותרת', 'error'); return; }
    if (d.kind === 'task') {
      const t = newTask({ title, dueDate: d.date, dueTime: d.time, recurrence: d.date ? d.recurrence : { freq: 'none', interval: 1 } });
      await saveTask(t);
      showToast('המשימה נוספה', 'ok');
      return openFull ? nav(`/task/${t.id}`, true) : back('/tasks');
    }
    if (d.kind === 'birthday' || d.kind === 'anniversary' || d.kind === 'yahrzeit') {
      const s = newSpecial(d.kind);
      s.name = title; s.gregDate = d.date || dayKey(new Date());
      // if the user typed a future Hebrew date for a birthday we keep it as the anniversary date; they can fix the original year in the editor
      await saveSpecial(s);
      showToast('נשמר. כדאי לוודא את שנת התאריך המקורי.', 'ok');
      return nav(`/special/${s.id}`, true);
    }
    const allDay = tpl ? tpl.allDay : !d.time;
    const e = newEvent(d.date, {
      title, allDay, startTime: d.time || '09:00', endTime: d.endTime || '10:00', endDate: d.date, recurrence: d.recurrence, location: d.location,
      ...(tpl ? { alerts: tpl.alerts, categoryId: tpl.categoryId, travelMins: tpl.travelMins } : {}),
    });
    if (d.zman && !allDay) {
      // time follows the zman: first occurrence's clock time from the zman, duration kept
      e.zman = d.zman;
      const s = zmanStart(e.date, d.zman);
      if (s) { const hh = (x: Date) => `${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`; e.startTime = hh(s); e.endTime = hh(new Date(s.getTime() + d.durationMins * 60000)); }
    }
    await saveEvent(e);
    showToast('האירוע נוסף', 'ok');
    return openFull ? nav(`/event/${e.id}`, true) : back('/calendar');
  }

  return (
    <div class="screen">
      <TopBar title="הוספה מהירה" backTo={true} actions={<button class="btn small" onClick={() => save()} disabled={!d.title}>שמירה</button>} />
      <div class="card">
        <div class="row">
          <input ref={inp} class="input grow" value={text} placeholder="כתוב או אמור: מחר ב-8 בערב אסיפת הורים" onInput={e => { setText((e.target as HTMLInputElement).value); setOver({}); }} onKeyDown={e => e.key === 'Enter' && save()} aria-label="טקסט חופשי" />
          {voiceSupported() && <button class="btn secondary" aria-label="הקלטה קולית" onClick={mic}><Icon name="mic" /></button>}
        </div>
        {d.matched.length > 0 && <div class="chips" style={{ marginTop: 8 }}>{d.matched.map(m => <span class="badge primary">{m}</span>)}</div>}
        {!text && <div class="faint" style={{ marginTop: 8 }}>דוגמאות: {EXAMPLES.map(x => <button class="chip" style={{ margin: 2 }} onClick={() => setText(x)}>{x}</button>)}</div>}
      </div>
      {settings.value.templates.length > 0 && (
        <>
          <div class="section-title">תבניות</div>
          <div class="chips">{settings.value.templates.map(t => <button class="chip" aria-pressed={tpl?.id === t.id} onClick={() => applyTemplate(t)}>{t.name}</button>)}</div>
        </>
      )}
      <div class="section-title">תצוגה מקדימה – אפשר לתקן</div>
      <div class="card">
        <Field label="סוג"><Select value={d.kind} options={KINDS} onChange={k => setOver(o => ({ ...o, kind: k }))} /></Field>
        <Field label="כותרת"><input class="input" value={d.title} onInput={e => setOver(o => ({ ...o, title: (e.target as HTMLInputElement).value }))} /></Field>
        <DualDateInput label={d.kind === 'yahrzeit' ? 'תאריך האזכרה הקרובה / הפטירה' : 'תאריך'} value={d.date} allowEmpty={d.kind === 'task'} onChange={k => setOver(o => ({ ...o, date: k }))} />
        {(d.kind === 'event' || d.kind === 'task') && (
          <div class="row">
            <Field label="שעה"><input class="input" type="time" value={d.time} onInput={e => setOver(o => ({ ...o, time: (e.target as HTMLInputElement).value }))} /></Field>
            {d.kind === 'event' && <Field label="עד"><input class="input" type="time" value={d.endTime} onInput={e => setOver(o => ({ ...o, endTime: (e.target as HTMLInputElement).value }))} /></Field>}
          </div>
        )}
        {d.location && <div class="faint">📍 {d.location}</div>}
        {d.recurrence.freq !== 'none' && d.date && <div class="banner info">{describeRecurrence(d.recurrence, d.date)}</div>}
        {d.date && <div class="faint">{formatHeb(new HDate(fromDayKey(d.date)))}</div>}
        <div class="row" style={{ marginTop: 10 }}>
          <button class="btn" onClick={() => save()} disabled={!d.title}>שמירה</button>
          <button class="btn ghost" onClick={() => save(true)} disabled={!d.title}>שמירה ופתיחת פרטים מלאים</button>
        </div>
      </div>
    </div>
  );
}

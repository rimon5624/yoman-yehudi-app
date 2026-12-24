import { useRef, useState } from 'preact/hooks';
import { AttachmentsField } from '../ui/Attachments';
import { HDate } from '@hebcal/core';
import { specials, saveSpecial, deleteSpecial, newSpecial, showToast, now, events, saveEvent, newEvent, settings, restoreFromTrash } from '../data/store';
import type { SpecialDate } from '../data/types';
import { nextOccurrence, ageOn, originalHDate, occurrencesBetween } from '../engine/anniversary';
import { formatHeb, dayKey, fromDayKey, addDays } from '../engine/hebrew';
import { matches } from '../engine/search';
import { dateFromYearsAgo, civilForHeb } from '../engine/datePick';
import { TopBar, useUnsavedGuard, clearUnsavedGuard, Field, Toggle, Seg, Select, DualDateInput, nav, back, confirmDialog, Empty, relDay, fmtGreg, parseRoute, route, chooseDialog } from '../ui/ui';
import { Icon } from '../ui/icons';

const KIND_NAMES = { birthday: 'יום הולדת', anniversary: 'יום נישואין', yahrzeit: 'אזכרה', other: 'תאריך מיוחד' };
const AGO_LABEL = { birthday: 'גיל היום', anniversary: 'שנות נישואין היום', yahrzeit: 'שנים מהפטירה', other: 'שנים שעברו' };

/** "How many years have passed" – shown from the current date and editable: changing it moves the year
 *  (by the Hebrew anniversary unless the item is Gregorian-only). */
function YearsField({ s, today, onDate }: { s: SpecialDate; today: string; onDate: (k: string) => void }) {
  const cal: 'heb' | 'greg' = s.basis === 'greg' ? 'greg' : 'heb';
  const cur = ageOn({ ...s, basis: cal }, today);
  const [txt, setTxt] = useState<string | null>(null);
  const apply = (v: string) => {
    setTxt(v);
    const n = parseInt(v, 10);
    if (!Number.isFinite(n) || n < 0 || n > 149) return;
    const o = originalHDate(s), g = fromDayKey(s.gregDate);
    const r = dateFromYearsAgo(cal === 'heb' ? { calendar: 'heb', day: o.getDate(), month: o.getMonth() } : { calendar: 'greg', day: g.getDate(), month: g.getMonth() + 1 }, n, fromDayKey(today), s.kind);
    if (r) { onDate(cal === 'heb' ? civilForHeb(r.hd, s.afterSunset) : r.date); setTxt(null); }
  };
  return (
    <label class="field"><span class="lbl">{AGO_LABEL[s.kind]} ({cal === 'heb' ? 'לפי התאריך העברי' : 'לפי התאריך הלועזי'})</span>
      <input class="input" type="number" inputMode="numeric" min={0} max={149} value={txt ?? String(cur)} data-years-field onInput={e => apply((e.target as HTMLInputElement).value)} onBlur={() => setTxt(null)} />
      <span class="faint small">יודעים רק את היום והחודש? בחרו אותם למעלה (עם שנה כלשהי) והזינו כאן את מספר השנים – השנה תתעדכן לבד.</span>
    </label>
  );
}

const KIND_ICONS = { birthday: 'cake', anniversary: 'heart', yahrzeit: 'memorial', other: 'star' };

export function SpecialList() {
  const [kind, setKind] = useState<'all' | SpecialDate['kind']>('all');
  const [q, setQ] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const today = dayKey(now.value);
  let list = specials.value.filter(s => showArchived ? s.archived : !s.archived);
  if (kind !== 'all') list = list.filter(s => s.kind === kind);
  if (q) list = list.filter(s => matches(`${s.name} ${s.relation} ${s.notes}`, q));
  const rows = list.map(s => ({ s, o: nextOccurrence(s, today) })).sort((a, b) => (a.o?.date ?? '9999').localeCompare(b.o?.date ?? '9999'));
  const add = async () => {
    const k = await chooseDialog('מה להוסיף?', [{ id: 'birthday', label: 'יום הולדת' }, { id: 'anniversary', label: 'יום נישואין' }, { id: 'yahrzeit', label: 'אזכרה / יום פטירה' }, { id: 'other', label: 'תאריך מיוחד אחר' }]);
    if (k) nav(`/special/new?kind=${k}`);
  };
  return (
    <div class="screen">
      <TopBar title="ימים מיוחדים" sub="ימי הולדת, נישואין ואזכרות" backTo="/more" actions={<button class="btn ghost small" onClick={() => nav("/import-birthdays")}>ייבוא מאנשי קשר</button>} />
      <Seg value={kind} onChange={setKind} options={[['all', 'הכול'], ['birthday', 'ימי הולדת'], ['anniversary', 'נישואין'], ['yahrzeit', 'אזכרות'], ['other', 'אחר']]} />
      <div class="row" style={{ margin: '10px 0' }}>
        <input class="input grow" placeholder="חיפוש לפי שם" value={q} onInput={e => setQ((e.target as HTMLInputElement).value)} />
      </div>
      <div class="card">
        {rows.length ? <div class="list">{rows.map(({ s, o }) => (
          <a class="item" href={`#/special/${s.id}`} style={{ opacity: s.disabled ? 0.5 : 1 }}>
            <span style={{ color: 'var(--primary)' }}><Icon name={KIND_ICONS[s.kind]} /></span>
            <div class="grow">
              <div class="t">{s.name} {s.disabled && <span class="badge">מושבת</span>}</div>
              <div class="s">{KIND_NAMES[s.kind]} · {s.basis === 'heb' ? formatHeb(originalHDate(s)) : s.basis === 'greg' ? fmtGreg(fromDayKey(s.gregDate)) : `${formatHeb(originalHDate(s))} · ${fmtGreg(fromDayKey(s.gregDate))}`}
                {s.kind === 'birthday' && ` · גיל ${ageOn(s, today)}`}</div>
              {o && <div class="s">הבא: <b>{relDay(o.date, today)}</b> · {fmtGreg(fromDayKey(o.date), { weekday: true })}{o.note ? ` (${o.note})` : ''}</div>}
            </div>
          </a>
        ))}</div> : <Empty actions={showArchived ? undefined : [{ label: '+ יום הולדת', to: '/special/new?kind=birthday' }, { label: '+ אזכרה', to: '/special/new?kind=yahrzeit', secondary: true }, { label: 'ייבוא מאנשי הקשר', to: '/import-birthdays', secondary: true }]}>{showArchived ? 'אין פריטים בארכיון' : 'אין עדיין ימים מיוחדים. הוסף יום הולדת, יום נישואין או אזכרה.'}</Empty>}
      </div>
      <button class="btn ghost" style={{ marginTop: 8 }} onClick={() => setShowArchived(!showArchived)}><Icon name="archive" size={18} /> {showArchived ? 'חזרה לרשימה' : 'ארכיון'}</button>
      <button class="fab" aria-label="הוספה" onClick={add}><Icon name="add" size={28} /></button>
    </div>
  );
}

export function SpecialEditor({ id }: { id: string }) {
  const { query } = parseRoute(route.value);
  const existing = id !== 'new' ? specials.value.find(s => s.id === id) : undefined;
  const [s, setS] = useState<SpecialDate>(() => existing ? JSON.parse(JSON.stringify(existing)) : { ...newSpecial((query.kind as any) || 'birthday'), ...(query.date ? { gregDate: query.date } : {}), ...(query.name ? { name: query.name } : {}) });
  const opened = useRef(JSON.stringify(s));
  useUnsavedGuard(() => JSON.stringify(s) !== opened.current);
  const set = (p: Partial<SpecialDate>) => setS(x => ({ ...x, ...p }));
  const today = dayKey(now.value);
  const hd = originalHDate(s);
  const plainAdar = hd.getMonth() === 12 && !HDate.isLeapYear(hd.getFullYear());
  const upcoming = occurrencesBetween(s, today, dayKey(addDays(new Date(), 365 * 5))).slice(0, 5);

  const save = async () => {
    if (!s.name.trim()) { showToast('יש להזין שם', 'error'); return; }
    if (s.gregDate > today && s.kind !== 'other') { showToast('התאריך המקורי בעתיד – בדוק את התאריך', 'error'); return; }
    await saveSpecial(s);
    clearUnsavedGuard();
    showToast('נשמר', 'ok');
    back('/special');
  };
  const remove = async () => {
    if (!existing) return back('/special');
    const linked = events.value.filter(e => e.notes.includes(`#special:${s.id}`));
    if (!(await confirmDialog(`למחוק את "${s.name}"?`, { detail: linked.length ? `${linked.length} אירועי תזכורת שנוצרו מפריט זה יישארו ביומן ואפשר למחוק אותם בנפרד.` : 'אפשר לשחזר מסל המחזור במשך 30 יום. אפשר גם להשבית או להעביר לארכיון.', danger: true, ok: 'מחיקה' }))) return;
    clearUnsavedGuard();
    await deleteSpecial(s.id);
    showToast(`"${s.name}" נמחק`, 'ok', { label: 'ביטול', fn: async () => { await restoreFromTrash(s.id); showToast('שוחזר', 'ok'); } });
    back('/special');
  };
  const addExtraEvent = async (title: string, daysBefore: number) => {
    const o = nextOccurrence(s, today);
    if (!o) return;
    const date = dayKey(addDays(fromDayKey(o.date), -daysBefore));
    await saveEvent(newEvent(date, { title: `${title} – ${s.name}`, allDay: true, notes: `נוצר מהאזכרה #special:${s.id}`, categoryId: 'family', alerts: [] }));
    showToast(`נוסף ליומן ב-${fmtGreg(fromDayKey(date))}`, 'ok');
  };

  return (
    <div class="screen">
      <TopBar title={existing ? s.name || KIND_NAMES[s.kind] : `${KIND_NAMES[s.kind]} חדש`} backTo={true} actions={<>
        {existing && <button class="iconbtn" aria-label="כרטיס אדם" onClick={() => nav(`/person/${encodeURIComponent(s.name)}`)}><Icon name="person" /></button>}
        {existing && <button class="iconbtn" aria-label={s.kind === 'yahrzeit' ? 'שיתוף ככרטיס' : 'כרטיס ברכה'} onClick={async () => { if (s.kind !== 'yahrzeit') { nav(`/greeting/${s.id}`); return; } const m = await import('../services/shareCard'); const c = m.specialCard(s.id); if (c) m.shareCard(c); }}><Icon name="share" /></button>}
        {existing && <button class="iconbtn" aria-label="מחיקה" onClick={remove}><Icon name="delete" /></button>}
        <button class="btn small" onClick={save}>שמירה</button>
      </>} />
      <div class="card">
        <Field label="סוג"><Select value={s.kind} options={Object.entries(KIND_NAMES) as any} onChange={(k: any) => set({ kind: k })} /></Field>
        <Field label={s.kind === 'yahrzeit' ? 'שם הנפטר/ת' : s.kind === 'anniversary' ? 'שמות בני הזוג' : s.kind === 'birthday' ? 'שם' : 'כותרת'}>
          <input class="input" value={s.name} onInput={e => set({ name: (e.target as HTMLInputElement).value })} />
        </Field>
        {s.kind !== 'other' && <Field label="קרבה (רשות)"><input class="input" value={s.relation} placeholder="לדוגמה: סבא, אחות, חבר" onInput={e => set({ relation: (e.target as HTMLInputElement).value })} /></Field>}
        <DualDateInput label={s.kind === 'yahrzeit' ? 'תאריך הפטירה (לועזי)' : s.kind === 'birthday' ? 'תאריך הלידה (לועזי)' : 'התאריך המקורי'} value={s.gregDate} onChange={k => set({ gregDate: k })}
          agoLabel={AGO_LABEL[s.kind]} kind={s.kind} afterSunset={s.afterSunset} />
        <Toggle label="האירוע היה אחרי השקיעה" hint="אחרי השקיעה התאריך העברי הוא של היום הבא" checked={s.afterSunset} onChange={v => set({ afterSunset: v })} />
        <div class="banner info">התאריך העברי: <b>{formatHeb(hd)}</b></div>
        {s.gregDate <= today && <YearsField s={s} today={today} onDate={k => set({ gregDate: k })} />}
        <div class="field"><span class="lbl">לציין ולהזכיר לפי התאריך</span>
          <Seg value={s.basis} onChange={v => set({ basis: v })} options={[['heb', 'עברי'], ['greg', 'לועזי'], ['both', 'שניהם']]} />
          {s.basis === 'both' && <p class="faint small" style={{ margin: '4px 0 0' }}>תזכורת ותצוגה ביומן גם ביום השנה העברי וגם ביום השנה הלועזי (כשהם חלים באותו יום – פעם אחת).</p>}
        </div>
        {s.kind === 'yahrzeit' && (
          <>
            <Field label="מין הנפטר/ת"><Select value={s.gender ?? ''} options={[['', 'לא צוין'], ['m', 'זכר'], ['f', 'נקבה']]} onChange={v => set({ gender: v as any })} /></Field>
            <Field label="שם האב / האם (לתפילת אל מלא רחמים)"><input class="input" value={s.parentName ?? ''} placeholder="לדוגמה: אברהם" onInput={e => set({ parentName: (e.target as HTMLInputElement).value })} /></Field>
            <Field label="מנהג המשפחה / הקהילה (רשות)"><input class="input" value={s.minhag} onInput={e => set({ minhag: (e.target as HTMLInputElement).value })} /></Field>
            {plainAdar && s.basis !== 'greg' && (
              <Field label="נפטר/ה באדר בשנה פשוטה – בשנה מעוברת לציין ב:" hint="לפי הרמ״א – אדר א׳; לפי השולחן ערוך (מחבר) – אדר ב׳; יש הנוהגים בשניהם. שאל את הרב לפי מנהגך.">
                <Select value={s.adarRule ?? 'adar1'} options={[['adar1', 'אדר א׳'], ['adar2', 'אדר ב׳'], ['both', 'שני האדרים']]} onChange={v => set({ adarRule: v })} />
              </Field>
            )}
            {hd.getDate() === 30 && (hd.getMonth() === 8 || hd.getMonth() === 9) && s.basis !== 'greg' && <p class="faint">פטירה בל׳ בחשון/כסלו: בשנה שבה החודש בן 29 יום, האזכרה נקבעת לפי שנת האזכרה הראשונה (לפי שיטת "חשבונות לוח השנה" – Reingold & Dershowitz). מומלץ לאמת מול רב.</p>}
          </>
        )}
        {s.kind === 'birthday' && <p class="faint">יום הולדת עברי בל׳ שאינו קיים בשנה מסוימת – נדחה לא׳ בחודש הבא. נולד באדר בשנה פשוטה או באדר ב׳ – יום ההולדת בשנה מעוברת באדר ב׳.</p>}
      </div>

      <div class="section-title">תזכורות</div>
      <div class="card">
        <div class="chips">{[0, 1, 2, 3, 7, 14, 30].map(d => (
          <button class="chip" aria-pressed={s.alertDaysBefore.includes(d)} onClick={() => set({ alertDaysBefore: s.alertDaysBefore.includes(d) ? s.alertDaysBefore.filter(x => x !== d) : [...s.alertDaysBefore, d].sort((a, b) => b - a) })}>
            {d === 0 ? 'ביום עצמו' : d === 1 ? 'יום לפני' : d === 7 ? 'שבוע לפני' : d === 14 ? 'שבועיים לפני' : d === 30 ? 'חודש לפני' : `${d} ימים לפני`}
          </button>
        ))}</div>
        {s.kind === 'yahrzeit' && (
          <>
            <hr class="sep" />
            <div class="lbl faint">הוספת תזכורת ליומן לקראת האזכרה הקרובה:</div>
            <div class="row wrap" style={{ marginTop: 6 }}>
              <button class="btn secondary small" onClick={() => addExtraEvent('עלייה לקבר', 0)}>עלייה לקבר</button>
              <button class="btn secondary small" onClick={() => addExtraEvent('לימוד לעילוי נשמה', 7)}>לימוד לעילוי נשמה (שבוע לפני)</button>
              <button class="btn secondary small" onClick={() => addExtraEvent('אמירת קדיש', 0)}>אמירת קדיש</button>
              <button class="btn secondary small" onClick={() => addExtraEvent('סעודת מצווה / תיקון', 0)}>סעודת מצווה</button>
            </div>
            <p class="faint">אמירת קדיש ותפילה לעמוד מתחילות בערב שלפני יום האזכרה (אחרי השקיעה).</p>
          </>
        )}
      </div>
      {s.kind === 'yahrzeit' && s.name.trim() && existing && <div class="card" style={{ marginTop: 12 }}>
        <b>סדר אזכרה ולימוד לעילוי נשמה</b>
        <p class="muted" style={{ margin: '4px 0 8px' }}>אל מלא רחמים, קדיש יתום, פרקי תהילים ופרק קי״ט לפי אותיות השם ו"נשמה" – עם השם של {s.name}.</p>
        <a class="btn block" href={`#/azkara/${s.id}${upcoming[0] ? `?date=${upcoming[0].date}` : ''}`}>פתיחת סדר האזכרה</a>
      </div>}

      <div class="section-title">המועדים הבאים (לאימות)</div>
      <div class="card">
        <div class="faint">התאריך המקורי: {fmtGreg(fromDayKey(s.gregDate))}{s.afterSunset ? ' (אחרי השקיעה)' : ''} = {formatHeb(hd)}</div>
        <div class="list">{upcoming.map(o => (
          <div class="item"><div class="grow"><div class="t">{fmtGreg(fromDayKey(o.date), { weekday: true })}</div><div class="s">{formatHeb(o.hd)}{o.note ? ` · ${o.note}` : ''} · {s.kind === 'birthday' ? `גיל ${o.years}` : s.kind === 'anniversary' ? `${o.years} שנים` : s.kind === 'yahrzeit' ? `אזכרה ${o.years}` : ''}</div></div></div>
        ))}</div>
        {s.kind === 'yahrzeit' && <p class="faint">האזכרה מתחילה בערב שלפני התאריך הלועזי המוצג.</p>}
      </div>

      <div class="section-title">פרטי קשר והערות</div>
      <div class="card">
        <Field label="טלפון"><input class="input ltr" type="tel" value={s.phone} onInput={e => set({ phone: (e.target as HTMLInputElement).value })} /></Field>
        {s.phone && <div class="row"><a class="btn secondary small" href={`tel:${s.phone}`}>חיוג</a><a class="btn secondary small" href={`https://wa.me/${s.phone.replace(/\D/g, '').replace(/^0/, '972')}`} target="_blank" rel="noopener">וואטסאפ</a></div>}
        <Field label="דוא״ל"><input class="input ltr" type="email" value={s.email} onInput={e => set({ email: (e.target as HTMLInputElement).value })} /></Field>
        <Field label="הערות"><textarea class="input" value={s.notes} onInput={e => set({ notes: (e.target as HTMLTextAreaElement).value })} /></Field>
        <AttachmentsField value={s.attachments ?? []} onChange={v => set({ attachments: v })} hint="הזמנה, תמונה, נוסח המצבה…" />
        <Toggle label="השבתה (ללא תזכורות והצגה בלוח)" checked={s.disabled} onChange={v => set({ disabled: v })} />
        <Toggle label="העברה לארכיון" checked={s.archived} onChange={v => set({ archived: v })} />
      </div>
    </div>
  );
}


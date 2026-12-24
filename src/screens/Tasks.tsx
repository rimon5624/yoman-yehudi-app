import { ShareMenu } from '../ui/ShareMenu';
import { MemberChips } from './Family';
import { useRef, useState } from 'preact/hooks';
import { useKept } from '../ui/kept';
import { AttachmentsField } from '../ui/Attachments';
import { tasks, lists, events, saveTask, deleteTask, newTask, uid, showToast, now, saveList, deleteList, settings, saveSettings, restoreFromTrash } from '../data/store';
import type { Task } from '../data/types';
import { expand, describeRecurrence } from '../engine/recurrence';
import { dayKey, addDays, fromDayKey, formatHeb } from '../engine/hebrew';
import { matches } from '../engine/search';
import { TopBar, useUnsavedGuard, clearUnsavedGuard, StickyHead, Field, Seg, Select, DualDateInput, AlertsEditor, nav, back, parseRoute, route, confirmDialog, Empty, relDay, priorityLabel, priorityClass, Sheet, Swatches, COLORS } from '../ui/ui';
import { RecurrenceEditor } from '../ui/RecurrenceEditor';
import { Icon } from '../ui/icons';
import { HolyWarning } from '../ui/HolyWarning';
import { HDate } from '@hebcal/core';

/** Completing a recurring task advances it to its next due date (the rule stays with the task). */
export async function completeTask(t: Task) {
  if (t.recurrence.freq !== 'none' && t.dueDate) {
    const next = expand(t.recurrence, (t as any).recurrenceAnchor ?? t.dueDate, dayKey(addDays(fromDayKey(t.dueDate), 1)), dayKey(addDays(fromDayKey(t.dueDate), 800)))[0];
    // log the completed instance as an archived copy
    await saveTask({ ...t, id: uid(), done: true, doneAt: Date.now(), recurrence: { freq: 'none', interval: 1 }, archived: false });
    if (next) {
      await saveTask({ ...t, dueDate: next, done: false, doneAt: null, subtasks: t.subtasks.map(s => ({ ...s, done: false })), recurrenceAnchor: (t as any).recurrenceAnchor ?? t.dueDate } as any);
      showToast(`הושלם. המופע הבא: ${relDay(next, dayKey(new Date()))}`, 'ok');
    } else {
      await deleteTask(t.id, { noTrash: true }); // the completed copy was saved above
      showToast('הושלם – זה היה המופע האחרון בסדרה', 'ok');
    }
    return;
  }
  const done = { ...t, done: true, doneAt: Date.now() };
  await saveTask(done);
  showToast('המשימה הושלמה', 'ok', { label: 'ביטול', fn: () => saveTask({ ...done, done: false, doneAt: null }) });
}

type Filter = 'today' | 'upcoming' | 'all' | 'nodate' | 'done';

export function TasksScreen() {
  const [filter, setFilter] = useKept<Filter>('tasks/filter', 'today');
  const [listId, setListId] = useKept<string>('tasks/list', 'all');
  const [member, setMember] = useState('');
  const [prio, setPrio] = useState<number>(-1);
  const [q, setQ] = useState('');
  const [quick, setQuick] = useState('');
  const [listsOpen, setListsOpen] = useState(false);
  const today = dayKey(now.value);

  let list = tasks.value.filter(t => !t.archived);
  if (listId !== 'all') list = list.filter(t => t.listId === listId);
  if (member) list = list.filter(t => t.assignee === member);
  if (prio >= 0) list = list.filter(t => t.priority === prio);
  if (q) list = list.filter(t => matches(`${t.title} ${t.notes} ${t.subtasks.map(s => s.title).join(' ')}`, q));
  switch (filter) {
    case 'today': list = list.filter(t => !t.done && t.dueDate && t.dueDate <= today); break;
    case 'upcoming': list = list.filter(t => !t.done && t.dueDate && t.dueDate > today); break;
    case 'nodate': list = list.filter(t => !t.done && !t.dueDate); break;
    case 'done': list = list.filter(t => t.done); break;
    default: list = list.filter(t => !t.done);
  }
  list.sort((a, b) => filter === 'done' ? (b.doneAt ?? 0) - (a.doneAt ?? 0) : (a.dueDate || '9999').localeCompare(b.dueDate || '9999') || b.priority - a.priority || (a.dueTime || '').localeCompare(b.dueTime || ''));
  const overdue = tasks.value.filter(t => !t.archived && !t.done && t.dueDate && t.dueDate < today).length;

  const addQuick = async () => {
    const title = quick.trim();
    if (!title) return;
    await saveTask(newTask({ title, dueDate: filter === 'nodate' ? '' : filter === 'upcoming' ? dayKey(addDays(new Date(), 1)) : today, listId: listId === 'all' ? 'inbox' : listId }));
    setQuick('');
  };

  return (
    <div class="screen">
      <StickyHead>
      <TopBar title="משימות" sub={overdue ? `${overdue} משימות באיחור` : undefined} actions={<><ShareMenu label="" doc={() => ({ title: 'משימות', fileBase: 'tasks', footer: 'נוצר ביומן יהודי',
        sections: [{ heading: 'משימות', columns: ['משימה', 'תאריך יעד', 'רשימה', 'באחריות', 'בוצע'], rows: list.map(t => [t.title, t.dueDate ? new Date(fromDayKey(t.dueDate)).toLocaleDateString('he-IL') : '', lists.value.find(l => l.id === t.listId)?.name ?? '', settings.value.family?.find(m => m.id === t.assignee)?.name ?? '', t.done ? '✓' : '']) }] })} />
        <button class="iconbtn" aria-label="ניהול רשימות" onClick={() => setListsOpen(true)}><Icon name="filter" /></button></>} />
      <div class="card" style={{ marginBottom: 10 }}>
        <div class="row">
          <input class="input grow" placeholder="משימה מהירה…" value={quick} onInput={e => setQuick((e.target as HTMLInputElement).value)} onKeyDown={e => e.key === 'Enter' && addQuick()} aria-label="הוספת משימה מהירה" />
          <button class="btn" onClick={addQuick} aria-label="הוסף"><Icon name="add" /></button>
        </div>
      </div>
      <Seg value={filter} onChange={setFilter} label="סינון" options={[['today', 'היום'], ['upcoming', 'בהמשך'], ['nodate', 'ללא תאריך'], ['all', 'הכול'], ['done', 'הושלמו']]} />
      </StickyHead>
      <div class="row wrap" style={{ margin: '10px 0' }}>
        <div class="chips">
          <button class="chip" aria-pressed={listId === 'all'} onClick={() => setListId('all')}>כל הרשימות</button>
          {lists.value.map(l => <button class="chip" aria-pressed={listId === l.id} onClick={() => setListId(l.id)}><span class="dot" style={{ background: l.color }} />{l.name}</button>)}
          {(settings.value.family ?? []).map(m => <button class="chip" aria-pressed={member === m.id} onClick={() => setMember(member === m.id ? '' : m.id)}>👤 {m.name}</button>)}
        </div>
      </div>
      <div class="row" style={{ marginBottom: 10 }}>
        <input class="input grow" placeholder="חיפוש במשימות" value={q} onInput={e => setQ((e.target as HTMLInputElement).value)} />
        <select class="input" style={{ width: 130 }} value={prio} onChange={e => setPrio(+(e.target as HTMLSelectElement).value)} aria-label="עדיפות">
          <option value={-1}>כל העדיפויות</option>{[3, 2, 1, 0].map(p => <option value={p}>{priorityLabel(p)}</option>)}
        </select>
      </div>
      <div class="card">
        {list.length ? <div class="list">{list.map(t => <TaskRow t={t} today={today} />)}</div> : <Empty actions={[{ label: '+ משימה חדשה', to: '/task/new' }, { label: 'הוספה מהירה בדיבור / טקסט', to: '/quick', secondary: true }]}>{filter === 'today' ? 'אין משימות להיום' : 'אין משימות'}</Empty>}
      </div>
      {filter === 'done' && list.length > 0 && (
        <button class="btn ghost block" style={{ marginTop: 10 }} onClick={async () => {
          if (!(await confirmDialog('להעביר לארכיון את כל המשימות שהושלמו?'))) return;
          for (const t of list) await saveTask({ ...t, archived: true });
          showToast('הועברו לארכיון', 'ok');
        }}><Icon name="archive" size={18} /> העברה לארכיון</button>
      )}
      <ArchiveLink />
      <button class="fab" aria-label="משימה חדשה" onClick={() => nav(`/task/new?date=${filter === 'nodate' ? '' : today}`)}><Icon name="add" size={28} /></button>
      <ListsManager open={listsOpen} onClose={() => setListsOpen(false)} />
    </div>
  );
}

function ArchiveLink() {
  const [open, setOpen] = useState(false);
  const arch = tasks.value.filter(t => t.archived).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0));
  if (!arch.length) return null;
  return (
    <details style={{ marginTop: 12 }} open={open} onToggle={e => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary>ארכיון ({arch.length})</summary>
      <div class="card"><div class="list">{arch.slice(0, 200).map(t => (
        <div class="item done"><div class="grow"><div class="t">{t.title}</div><div class="s">{t.doneAt ? `הושלם ${new Date(t.doneAt).toLocaleDateString('he-IL')}` : ''}</div></div>
          <button class="btn ghost small" onClick={() => saveTask({ ...t, archived: false, done: false, doneAt: null })}>שחזור</button>
          <button class="iconbtn" aria-label="מחיקה" onClick={() => deleteTaskWithUndo(t)}><Icon name="delete" size={18} /></button></div>
      ))}</div></div>
    </details>
  );
}

function TaskRow({ t, today }: { t: Task; today: string }) {
  const l = lists.value.find(x => x.id === t.listId);
  const subDone = t.subtasks.filter(s => s.done).length;
  return (
    <div class={`item ${t.done ? 'done' : ''}`}>
      <button class="iconbtn" aria-label={t.done ? `בטל השלמה: ${t.title}` : `סמן כהושלם: ${t.title}`} aria-pressed={t.done}
        onClick={() => t.done ? saveTask({ ...t, done: false, doneAt: null }) : completeTask(t)}>
        <span style={{ width: 22, height: 22, borderRadius: 7, border: `2px solid ${t.priority === 3 ? 'var(--danger)' : t.priority === 2 ? 'var(--accent)' : 'var(--text-3)'}`, display: 'grid', placeItems: 'center', background: t.done ? 'var(--ok)' : 'transparent', color: '#fff' }}>{t.done && <Icon name="check" size={16} />}</span>
      </button>
      <a class="grow" href={`#/task/${t.id}`} style={{ color: 'inherit', textDecoration: 'none', minWidth: 0 }}>
        <div class="t ellipsis">{t.title}</div>
        <div class="s row wrap" style={{ gap: 6 }}>
          {t.dueDate && <span class={!t.done && t.dueDate < today ? 'badge danger' : ''}>{relDay(t.dueDate, today)}{t.dueTime ? ` ${t.dueTime}` : ''}</span>}
          {t.priority >= 2 && <span class={`badge ${priorityClass(t.priority)}`}>{priorityLabel(t.priority)}</span>}
          {t.subtasks.length > 0 && <span class="badge">{subDone}/{t.subtasks.length}</span>}
          {t.recurrence.freq !== 'none' && <span class="badge primary">חוזרת</span>}
          {l && <span><span class="dot" style={{ background: l.color }} /> {l.name}</span>}
        </div>
      </a>
    </div>
  );
}

function ListsManager({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [name, setName] = useState('');
  return (
    <Sheet open={open} onClose={onClose} title="רשימות משימות">
      <div class="list">{lists.value.map(l => (
        <div class="item"><span class="dot" style={{ background: l.color }} />
          <input class="input grow" value={l.name} onChange={e => saveList({ ...l, name: (e.target as HTMLInputElement).value })} aria-label="שם הרשימה" />
          {l.id !== 'inbox' && <button class="iconbtn" aria-label="מחיקת רשימה" onClick={async () => {
            const n = tasks.value.filter(t => t.listId === l.id).length;
            if (!(await confirmDialog(`למחוק את הרשימה "${l.name}"?`, { detail: n ? `${n} משימות יועברו לרשימה "כללי".` : undefined, danger: true, ok: 'מחיקה' }))) return;
            for (const t of tasks.value.filter(t => t.listId === l.id)) await saveTask({ ...t, listId: 'inbox' });
            await deleteList(l.id);
          }}><Icon name="delete" size={18} /></button>}
        </div>
      ))}</div>
      <div class="row" style={{ marginTop: 10 }}>
        <input class="input grow" placeholder="רשימה חדשה" value={name} onInput={e => setName((e.target as HTMLInputElement).value)} />
        <button class="btn" onClick={() => { if (name.trim()) { saveList({ id: uid(), name: name.trim(), color: COLORS[lists.value.length % COLORS.length] }); setName(''); } }}>הוספה</button>
      </div>
      <p class="faint">רשימות משותפות למשפחה דורשות שרת סנכרון ויתווספו בגרסה עתידית.</p>
      <button class="btn block" onClick={onClose}>סיום</button>
    </Sheet>
  );
}

export function TaskEditor({ id }: { id: string }) {
  const { query } = parseRoute(route.value);
  const existing = id !== 'new' ? tasks.value.find(t => t.id === id) : undefined;
  const [t, setT] = useState<Task>(() => existing ? JSON.parse(JSON.stringify(existing)) : newTask({ dueDate: query.date ?? dayKey(new Date()), eventId: query.event ?? '' }));
  const [sub, setSub] = useState('');
  const opened = useRef(JSON.stringify(t));
  useUnsavedGuard(() => JSON.stringify(t) !== opened.current);
  const set = (p: Partial<Task>) => setT(x => ({ ...x, ...p }));
  const save = async () => {
    if (!t.title.trim()) { showToast('יש להזין כותרת', 'error'); return; }
    if (t.recurrence.freq !== 'none' && !t.dueDate) { showToast('משימה חוזרת דורשת תאריך יעד', 'error'); return; }
    await saveTask(t);
    clearUnsavedGuard();
    showToast('המשימה נשמרה', 'ok');
    back('/tasks');
  };
  const postpone = (days: number) => {
    const base = t.dueDate && t.dueDate > dayKey(new Date()) ? fromDayKey(t.dueDate) : new Date();
    set({ dueDate: dayKey(addDays(base, days)) });
  };
  const linked = t.eventId ? events.value.find(e => e.id === t.eventId) : undefined;
  return (
    <div class="screen">
      <TopBar title={existing ? 'עריכת משימה' : 'משימה חדשה'} backTo={true} actions={<>
        {existing && <button class="iconbtn" aria-label="מחיקה" onClick={async () => { if (await confirmDialog('למחוק את המשימה?', { danger: true, ok: 'מחיקה' })) { clearUnsavedGuard(); await deleteTaskWithUndo(t); back('/tasks'); } }}><Icon name="delete" /></button>}
        <button class="btn small" onClick={save}>שמירה</button>
      </>} />
      <div class="card">
        <Field label="כותרת"><input class="input" value={t.title} onInput={e => set({ title: (e.target as HTMLInputElement).value })} /></Field>
        <Field label="פירוט"><textarea class="input" value={t.notes} onInput={e => set({ notes: (e.target as HTMLTextAreaElement).value })} /></Field>
        <DualDateInput label="תאריך יעד" value={t.dueDate} allowEmpty onChange={k => set({ dueDate: k })} />
        {(settings.value.family ?? []).length > 0 && <div class="field"><span class="lbl">באחריות</span><MemberChips single value={t.assignee ? [t.assignee] : []} onChange={v => set({ assignee: v[0] })} /></div>}
        <div class="row wrap" style={{ marginTop: -6, marginBottom: 10 }}>
          <button class="chip" onClick={() => set({ dueDate: dayKey(new Date()) })}>היום</button>
          <button class="chip" onClick={() => postpone(1)}>דחייה ביום</button>
          <button class="chip" onClick={() => postpone(7)}>דחייה בשבוע</button>
          <button class="chip" onClick={() => set({ dueDate: '', dueTime: '' })}>ללא תאריך</button>
        </div>
        {t.dueDate && <Field label="שעת יעד (רשות)"><input class="input" type="time" value={t.dueTime} onInput={e => set({ dueTime: (e.target as HTMLInputElement).value })} /></Field>}
        {t.dueDate && <HolyWarning what="מועד היעד" date={t.dueDate} allDay={!t.dueTime} startTime={t.dueTime} endTime={t.dueTime} onMove={(d, tm) => set({ dueDate: d, ...(tm ? { dueTime: tm } : {}) })} />}
        <div class="field"><span class="lbl">עדיפות</span>
          <Seg value={String(t.priority) as any} onChange={(v: string) => set({ priority: +v as any })} options={[['0', 'נמוכה'], ['1', 'רגילה'], ['2', 'גבוהה'], ['3', 'דחופה']]} />
        </div>
        <AttachmentsField value={t.attachments ?? []} onChange={v => set({ attachments: v })} hint="קבלה, טופס, תמונה…" />
        <Field label="רשימה"><Select value={t.listId} options={lists.value.map(l => [l.id, l.name] as [string, string])} onChange={v => set({ listId: v })} /></Field>
      </div>
      <div class="section-title">תתי-משימות</div>
      <div class="card">
        <div class="list">{t.subtasks.map(s => (
          <div class={`item ${s.done ? 'done' : ''}`}>
            <input type="checkbox" checked={s.done} aria-label={s.title} onChange={e => set({ subtasks: t.subtasks.map(x => x.id === s.id ? { ...x, done: (e.target as HTMLInputElement).checked } : x) })} style={{ width: 20, height: 20 }} />
            <span class="grow t">{s.title}</span>
            <button class="iconbtn" aria-label="הסרה" onClick={() => set({ subtasks: t.subtasks.filter(x => x.id !== s.id) })}><Icon name="close" size={18} /></button>
          </div>
        ))}</div>
        <div class="row"><input class="input grow" placeholder="פריט ברשימת הבדיקה" value={sub} onInput={e => setSub((e.target as HTMLInputElement).value)} onKeyDown={e => { if (e.key === 'Enter' && sub.trim()) { set({ subtasks: [...t.subtasks, { id: uid(), title: sub.trim(), done: false }] }); setSub(''); } }} />
          <button class="btn secondary small" onClick={() => { if (sub.trim()) { set({ subtasks: [...t.subtasks, { id: uid(), title: sub.trim(), done: false }] }); setSub(''); } }}>הוספה</button></div>
      </div>
      <div class="section-title">חזרה</div>
      <div class="card">
        {t.dueDate ? <RecurrenceEditor value={t.recurrence} onChange={r => set({ recurrence: r })} anchor={t.dueDate} /> : <p class="faint">כדי להגדיר חזרה יש לבחור תאריך יעד.</p>}
        {t.recurrence.freq !== 'none' && <p class="faint">בסימון "הושלם" המשימה תעבור למופע הבא ({describeRecurrence(t.recurrence, t.dueDate)}).</p>}
      </div>
      <div class="section-title">התראות</div>
      <div class="card">
        {t.dueDate ? <>
          <AlertsEditor value={t.alerts} onChange={a => set({ alerts: a })} />
          <Field label="תזכורת חוזרת כל עוד המשימה באיחור">
            <Select value={t.repeatAlertMins} options={[[0, 'כבוי'], [60, 'כל שעה'], [180, 'כל 3 שעות'], [1440, 'כל יום']]} onChange={v => set({ repeatAlertMins: v })} />
          </Field>
          {!t.dueTime && <p class="faint">ללא שעת יעד ההתראה מחושבת מ-09:00 בתאריך היעד.</p>}
        </> : <p class="faint">ללא תאריך יעד אין התראות.</p>}
      </div>
      <div class="section-title">תזכורת לפי מקום</div>
      <div class="card"><PlaceReminder value={t.placeId ?? ''} onChange={v => set({ placeId: v || undefined, placeNotified: undefined })} /></div>
      <div class="section-title">קישור לאירוע</div>
      <div class="card">
        <Select label="אירוע מקושר" value={t.eventId} options={[['', 'ללא'], ...events.value.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 300).map(e => [e.id, `${e.title} (${e.date.split('-').reverse().join('/')})`] as [string, string])]} onChange={v => set({ eventId: v })} />
        {linked && <a class="small" href={`#/event/${linked.id}`}>פתיחת האירוע</a>}
      </div>
      {t.dueDate && <p class="faint center">{formatHeb(new HDate(fromDayKey(t.dueDate)))}</p>}
    </div>
  );
}

/** Delete a task and offer "undo" in the toast. */
async function deleteTaskWithUndo(t: Task) {
  const copy = { ...(tasks.value.find(x => x.id === t.id) ?? t) };
  await deleteTask(t.id);
  showToast('המשימה נמחקה (נשמרת 30 יום בסל המחזור)', 'ok', { label: 'ביטול', fn: async () => { if (!(await restoreFromTrash(copy.id))) await saveTask(copy); showToast('המשימה שוחזרה', 'ok'); } });
}

/** Choose (or save the current location as) a place; the task is shown/notified when you arrive there. */
function PlaceReminder({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const places = settings.value.savedPlaces ?? [];
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const addHere = async () => {
    setBusy(true);
    const { currentPosition } = await import('../services/placeTasks');
    const pos = await currentPosition();
    setBusy(false);
    if (!pos) { showToast('לא התקבל מיקום. בדוק שהרשאת המיקום פעילה.', 'error'); return; }
    const p = { id: uid(), name: name.trim() || 'מקום', lat: pos.lat, lng: pos.lng, radius: 200 };
    await saveSettings({ savedPlaces: [...places, p] });
    onChange(p.id); setName('');
  };
  return (
    <>
      <Select label="מקום לתזכורת" value={value} options={[['', 'ללא'], ...places.map(p => [p.id, p.name] as [string, string])]} onChange={v => onChange(v)} />
      <div class="row" style={{ marginTop: 8 }}>
        <input class="input grow" value={name} placeholder="שם למקום הנוכחי (סופר, בית כנסת…)" onInput={e => setName((e.target as HTMLInputElement).value)} />
        <button class="btn secondary" disabled={busy} onClick={addHere}>{busy ? 'מאתר…' : 'שמירת המיקום הנוכחי'}</button>
      </div>
      <p class="faint">התזכורת מופיעה כשמגיעים לטווח של כ-200 מ׳ מהמקום, פעם ביום, בזמן שהאפליקציה פתוחה או כשחוזרים אליה. כשהאפליקציה סגורה לגמרי המיקום לא נבדק.</p>
    </>
  );
}

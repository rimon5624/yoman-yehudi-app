import { useEffect, useMemo, useState } from 'preact/hooks';
import { sefariaRef, fetchSefaria, otherReaders, type TextResult } from '../services/texts';
import { HDate } from '@hebcal/core';
import { settings, saveSettings, currentPlace, now, learningLog, setLearningDone, bookmarks, saveBookmark, deleteBookmark, uid, showToast } from '../data/store';
import { PROGRAMS, GROUP_NAMES, learningFor, weeklyTehillim, dafYomiCycleEnd, videoLink, type LearningItem } from '../engine/learning';
import { dayKey, fromDayKey, addDays, formatHeb, gem } from '../engine/hebrew';
import { TANAKH, sefariaChapter } from '../engine/tanakh';
import { TopBar, Card, Sheet, Toggle, Seg, Field, fmtGreg, Empty } from '../ui/ui';
import { Icon } from '../ui/icons';
import { dafYomiProgress, missedDafim, goalPlan, MASECHTOT, hebName, dafLabel, sefariaDaf } from '../engine/shas';
import type { LearningGoal } from '../data/types';

export function LearningScreen() {
  const [reading, setReading] = useState<{ ref: string; title: string; url: string } | null>(null);
  const s = settings.value, il = currentPlace.value.il;
  const [day, setDay] = useState(dayKey(now.value));
  const [cfg, setCfg] = useState(false);
  const [bmOpen, setBmOpen] = useState(false);
  const d = fromDayKey(day);
  const items: LearningItem[] = s.learningPrograms.map(p => p === 'psalms' && s.tehillimMode === 'weekly' ? weeklyTehillim(d) : learningFor(d, p, il));
  const cycleEnd = useMemo(() => s.learningPrograms.includes('dafyomi') ? dafYomiCycleEnd(now.value) : null, [s.learningPrograms.join()]);
  const done = (pid: string) => learningLog.value.some(l => l.program === pid && l.date === day && l.done);
  const streak = (pid: string) => {
    let n = 0; let k = dayKey(now.value);
    if (!learningLog.value.some(l => l.program === pid && l.date === k)) k = dayKey(addDays(fromDayKey(k), -1));
    while (learningLog.value.some(l => l.program === pid && l.date === k && l.done)) { n++; k = dayKey(addDays(fromDayKey(k), -1)); }
    return n;
  };
  const total = learningLog.value.filter(l => l.done).length;
  const last30 = learningLog.value.filter(l => l.done && l.date >= dayKey(addDays(now.value, -29))).length;

  return (
    <div class="screen">
      <TopBar title="לימוד יומי" backTo="/more" actions={<button class="iconbtn" aria-label="בחירת תוכניות לימוד" onClick={() => setCfg(true)}><Icon name="settings" /></button>} />
      <div class="card" style={{ marginBottom: 12 }}>
        <div class="row between">
          <button class="iconbtn" aria-label="יום קודם" onClick={() => setDay(dayKey(addDays(d, -1)))}><Icon name="prev" /></button>
          <div class="center"><b>{fmtGreg(d, { weekday: true })}</b><div class="muted small">{formatHeb(new HDate(d))}</div></div>
          <button class="iconbtn" aria-label="יום הבא" onClick={() => setDay(dayKey(addDays(d, 1)))}><Icon name="next" /></button>
        </div>
        <div class="row" style={{ justifyContent: 'center', marginTop: 6 }}>
          <button class="chip" aria-pressed={day === dayKey(now.value)} onClick={() => setDay(dayKey(now.value))}>היום</button>
          <button class="chip" onClick={() => setDay(dayKey(addDays(now.value, 1)))}>מחר</button>
          <button class="chip" onClick={() => setDay(dayKey(addDays(now.value, -1)))}>אתמול</button>
        </div>
      </div>
      <div class="grid two">
        {items.map(i => (
          <Card title={i.program.name} action={streak(i.program.id) > 1 ? <span class="badge ok">רצף {streak(i.program.id)} ימים</span> : undefined}>
            <div class="big">{i.title}</div>
            <div class="row wrap" style={{ marginTop: 10 }}>
              {i.url && sefariaRef(i.url) && <button class="btn small" onClick={() => setReading({ ref: sefariaRef(i.url!)!, title: i.title, url: i.url! })}><Icon name="book" size={18} /> קריאה כאן</button>}
              {i.url && <a class="btn secondary small" href={i.url} target="_blank" rel="noopener">בספריא</a>}
              {s.learningProvider !== 'sefaria' && videoLink(s.learningProvider, i) && <a class="btn secondary small" href={videoLink(s.learningProvider, i)} target="_blank" rel="noopener">שיעור</a>}
              {i.available && <button class={`btn small ${done(i.program.id) ? '' : 'ghost'}`} aria-pressed={done(i.program.id)} onClick={() => { if (i.program.id === 'dafyomi' && !s.dafTrackingStart) saveSettings({ dafTrackingStart: day }); setLearningDone(i.program.id, day, !done(i.program.id)); }}>
                <Icon name="check" size={18} /> {done(i.program.id) ? 'הושלם' : 'סמן כהושלם'}
              </button>}
            </div>
            {i.program.id === 'dafyomi' && cycleEnd && <div class="faint" style={{ marginTop: 6 }}>סיום מחזור הדף היומי הנוכחי (סיום הש״ס): {fmtGreg(fromDayKey(cycleEnd))}</div>}
          </Card>
        ))}
      </div>
      {!items.length && <Empty actions={[{ label: 'בחירת תוכניות לימוד', onClick: () => setCfg(true) }]}>לא נבחרו תוכניות לימוד</Empty>}
      <TextReader open={!!reading} r={reading} onClose={() => setReading(null)} />
      {s.learningPrograms.includes('dafyomi') && <DafProgress />}
      <Goals />
      <div class="section-title">סטטיסטיקה</div>
      <div class="card"><div class="row wrap" style={{ gap: 18 }}><span>סה״כ לימודים שסומנו: <b>{total}</b></span><span>ב-30 הימים האחרונים: <b>{last30}</b></span></div></div>
      <div class="section-title">קישורים שמורים</div>
      <div class="card">
        {bookmarks.value.length ? <div class="list">{bookmarks.value.map(b => (
          <div class="item"><a class="grow" href={b.url} target="_blank" rel="noopener">{b.title}</a><button class="iconbtn" aria-label="מחיקה" onClick={() => deleteBookmark(b.id)}><Icon name="delete" size={18} /></button></div>
        ))}</div> : <Empty>אין קישורים שמורים</Empty>}
        <button class="btn secondary small" onClick={() => setBmOpen(true)}><Icon name="add" size={18} /> הוספת קישור</button>
      </div>
      <p class="faint">לוחות הלימוד מחושבים במכשיר (ספריית ‎@hebcal/learning‎) ופועלים גם ללא אינטרנט. הטקסטים עצמם אינם מועתקים לאפליקציה – הקישורים מובילים לספריא (Sefaria), שם הם זמינים ברישיונות פתוחים.</p>
      <LearningSettings open={cfg} onClose={() => setCfg(false)} />
      <BookmarkSheet open={bmOpen} onClose={() => setBmOpen(false)} />
    </div>
  );
}

function LearningSettings({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = settings.value;
  const toggle = (id: string, v: boolean) => saveSettings({ learningPrograms: v ? [...s.learningPrograms, id] : s.learningPrograms.filter(x => x !== id) });
  const groups = Object.keys(GROUP_NAMES) as (keyof typeof GROUP_NAMES)[];
  return (
    <Sheet open={open} onClose={onClose} title="תוכניות לימוד">
      {groups.map(g => (
        <div><div class="section-title">{GROUP_NAMES[g]}</div>
          {PROGRAMS.filter(p => p.group === g).map(p => <Toggle label={p.name} checked={s.learningPrograms.includes(p.id)} onChange={v => toggle(p.id, v)} />)}
        </div>
      ))}
      <div class="section-title">תהילים</div>
      <Seg value={s.tehillimMode} onChange={v => saveSettings({ tehillimMode: v })} options={[['monthly', 'לפי ימי החודש (30 יום)'], ['weekly', 'לפי ימי השבוע']]} />
      <div class="section-title">ספק שיעורים</div>
      <Seg value={s.learningProvider} onChange={v => saveSettings({ learningProvider: v })} options={[['sefaria', 'טקסט בלבד'], ['youtube', 'חיפוש ביוטיוב'], ['kolhalashon', 'קול הלשון']]} />
      <button class="btn block" style={{ marginTop: 14 }} onClick={onClose}>סיום</button>
    </Sheet>
  );
}

function BookmarkSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  return (
    <Sheet open={open} onClose={onClose} title="קישור חדש">
      <Field label="כותרת"><input class="input" value={title} onInput={e => setTitle((e.target as HTMLInputElement).value)} /></Field>
      <Field label="כתובת"><input class="input ltr" type="url" value={url} placeholder="https://" onInput={e => setUrl((e.target as HTMLInputElement).value)} /></Field>
      <button class="btn block" onClick={() => {
        if (!/^https?:\/\/\S+/.test(url)) { showToast('כתובת לא תקינה', 'error'); return; }
        saveBookmark({ id: uid(), title: title.trim() || url, url, createdAt: Date.now() }); setTitle(''); setUrl(''); onClose();
      }}>שמירה</button>
    </Sheet>
  );
}


function DafProgress() {
  const s = settings.value;
  const t = now.value;
  const p = useMemo(() => dafYomiProgress(t), [dayKey(t)]);
  const isDone = (k: string) => learningLog.value.some(l => l.program === 'dafyomi' && l.date === k && l.done);
  const missed = useMemo(() => missedDafim(s.dafTrackingStart, t, isDone), [s.dafTrackingStart, learningLog.value, dayKey(t)]);
  const [showMissed, setShowMissed] = useState(false);
  if (!p) return null;
  const extra = missed.length <= 7 ? 1 : 2;
  return (
    <>
      <div class="section-title">התקדמות בדף היומי</div>
      <div class="card">
        <div class="row between"><b>מסכת {p.heb}</b><span class="muted small">עד {fmtGreg(fromDayKey(p.masechetEnd))} ({p.masechetDaysLeft} ימים)</span></div>
        <div class="progress" style={{ margin: '6px 0 10px' }}><div style={{ width: `${Math.round(p.masechetPct * 100)}%` }} /></div>
        <div class="row between"><span>מחזור הש״ס: יום {p.cycleDay.toLocaleString('he-IL')} מתוך {p.cycleLength.toLocaleString('he-IL')}</span><span class="muted small">{Math.round(p.cyclePct * 100)}%</span></div>
        <div class="progress" style={{ margin: '6px 0 4px' }}><div style={{ width: `${Math.round(p.cyclePct * 100)}%` }} /></div>
        <hr class="sep" />
        {!s.dafTrackingStart ? <p class="faint" style={{ margin: 0 }}>סמן "הושלם" על הדף היומי כדי להתחיל מעקב השלמות.</p> : missed.length === 0
          ? <p style={{ margin: 0 }}>✓ אין חוסרים מאז {fmtGreg(fromDayKey(s.dafTrackingStart))}. כל הכבוד!</p>
          : <>
              <div class="banner"><span>פספסת <b>{missed.length}</b> דפים מאז {fmtGreg(fromDayKey(s.dafTrackingStart))}. הצעה: עוד {extra} {extra === 1 ? 'דף' : 'דפים'} ביום במשך {Math.ceil(missed.length / extra)} ימים, ותדביק את הקצב.</span></div>
              <button class="btn ghost small" onClick={() => setShowMissed(!showMissed)}>{showMissed ? 'הסתרת הרשימה' : 'רשימת הדפים להשלמה'}</button>
              {showMissed && <div class="list">{missed.slice(0, 60).map(m => (
                <div class="item"><div class="grow"><div class="t">{m.heb} {dafLabel(m.daf)}</div><div class="s">{fmtGreg(fromDayKey(m.date))}</div></div>
                  <a class="btn ghost small" href={sefariaDaf(m.masechet, m.daf)} target="_blank" rel="noopener">טקסט</a>
                  <button class="btn secondary small" onClick={() => setLearningDone('dafyomi', m.date, true)}>הושלם</button></div>
              ))}</div>}
            </>}
        {s.dafTrackingStart && <button class="btn ghost small" onClick={() => saveSettings({ dafTrackingStart: dayKey(t) })}>איפוס מעקב מהיום</button>}
      </div>
    </>
  );
}

function Goals() {
  const s = settings.value, t = now.value;
  const [adding, setAdding] = useState<null | 'masechet' | 'custom'>(null);
  const [mas, setMas] = useState('Berachot');
  const [src, setSrc] = useState('book:Proverbs');
  const [freeName, setFreeName] = useState('');
  const [freeUnit, setFreeUnit] = useState('פרק');
  const [freeTotal, setFreeTotal] = useState(10);
  const [target, setTarget] = useState(dayKey(addDays(t, 90)));
  const upd = (g: LearningGoal[]) => saveSettings({ learningGoals: g });
  const last = MASECHTOT.find(m => m[0] === mas)?.[2] ?? 2;
  const daysTo = Math.max(1, Math.round((fromDayKey(target).getTime() - fromDayKey(dayKey(t)).getTime()) / 864e5) + 1);
  const book = src.startsWith('book:') ? TANAKH.find(b => b[1] === src.slice(5)) : undefined;
  const customTotal = book ? book[2] : Math.max(1, freeTotal);
  const unitLabel = (g: LearningGoal, n: number) => g.kind === 'custom' ? `${g.unit || 'יחידה'} ${gem(n)}` : `דף ${dafLabel(n)}`;
  const unitsWord = (g: LearningGoal, n: number) => g.kind === 'custom' ? (n === 1 ? (g.unit || 'יחידה') : `${g.unit === 'פרק' ? 'פרקים' : g.unit === 'דף' ? 'דפים' : g.unit === 'עמוד' ? 'עמודים' : (g.unit || 'יחידות')}`) : (n === 1 ? 'דף' : 'דפים');
  const createCustom = () => {
    const name = book ? book[0] : freeName.trim();
    if (!name) return;
    upd([...s.learningGoals, { id: uid(), kind: 'custom', masechet: '', name, unit: book ? 'פרק' : freeUnit.trim() || 'יחידה', book: book?.[1], fromDaf: 1, toDaf: customTotal, startDate: dayKey(t), targetDate: target, done: [], createdAt: Date.now() }]);
    setAdding(null);
  };
  return (
    <>
      <div class="section-title">יעדים אישיים</div>
      <div class="grid">
        {s.learningGoals.map(g => {
          const p = goalPlan(g, t);
          const toggle = (daf: number) => upd(s.learningGoals.map(x => x.id === g.id ? { ...x, done: x.done.includes(daf) ? x.done.filter(d => d !== daf) : [...x.done, daf] } : x));
          const link = g.kind === 'custom' ? (g.book && p.todays[0] ? sefariaChapter(g.book, p.todays[0]) : '') : sefariaDaf(g.masechet, p.todays[0]);
          return (
            <div class="card">
              <div class="row between"><b>{g.kind === 'custom' ? g.name : `מסכת ${hebName(g.masechet)}`}</b>
                <button class="iconbtn" aria-label="מחיקת יעד" onClick={() => upd(s.learningGoals.filter(x => x.id !== g.id))}><Icon name="delete" size={18} /></button></div>
              <div class="muted small">{p.total - p.remaining.length}/{p.total} {unitsWord(g, p.total)} · יעד: {fmtGreg(fromDayKey(g.targetDate))} {p.overdue && <span class="badge danger">עבר היעד</span>}</div>
              <div class="progress" style={{ margin: '6px 0 10px' }}><div style={{ width: `${Math.round(p.pct * 100)}%` }} /></div>
              {p.remaining.length ? <>
                <div>להיום ({p.perDay} {unitsWord(g, p.perDay)} ביום כדי לעמוד ביעד):</div>
                <div class="chips" style={{ marginTop: 6 }}>{p.todays.map(d => <button class="chip" onClick={() => toggle(d)}>☐ {unitLabel(g, d)}</button>)}
                  {link && <a class="chip" href={link} target="_blank" rel="noopener">לטקסט</a>}</div>
              </> : <div>🎉 {g.kind === 'custom' ? `סיימת את ${g.name}!` : 'סיימת את המסכת! זה הזמן לסיום ולסעודת מצווה.'}</div>}
              <details><summary class="small">{g.kind === 'custom' ? 'כל היחידות' : 'כל הדפים'}</summary>
                <div class="chips">{Array.from({ length: g.toDaf - g.fromDaf + 1 }, (_, i) => g.fromDaf + i).map(d => <button class="chip" aria-pressed={g.done.includes(d)} onClick={() => toggle(d)}>{g.kind === 'custom' ? gem(d) : dafLabel(d)}</button>)}</div>
              </details>
            </div>
          );
        })}
        {adding === 'masechet' && (
          <div class="card">
            <Field label="מסכת"><select class="input" value={mas} onChange={e => setMas((e.target as HTMLSelectElement).value)}>{MASECHTOT.map(m => <option value={m[0]}>{m[1]} ({m[2] - 1} דפים)</option>)}</select></Field>
            <Field label="תאריך יעד לסיום"><input class="input" type="date" value={target} min={dayKey(addDays(t, 1))} onInput={e => setTarget((e.target as HTMLInputElement).value)} /></Field>
            <div class="faint">≈ {Math.ceil((last - 1) / daysTo)} דפים ביום</div>
            <div class="row" style={{ marginTop: 8 }}>
              <button class="btn" onClick={() => { upd([...s.learningGoals, { id: uid(), masechet: mas, fromDaf: 2, toDaf: last, startDate: dayKey(t), targetDate: target, done: [], createdAt: Date.now() }]); setAdding(null); }}>יצירת יעד</button>
              <button class="btn ghost" onClick={() => setAdding(null)}>ביטול</button>
            </div>
          </div>
        )}
        {adding === 'custom' && (
          <div class="card">
            <Field label="מה ללמוד"><select class="input" value={src} onChange={e => setSrc((e.target as HTMLSelectElement).value)}>
              <optgroup label="תנ״ך">{TANAKH.map(b => <option value={`book:${b[1]}`}>{b[0]} ({b[2]} פרקים)</option>)}</optgroup>
              <option value="free">יעד חופשי (ספר אחר, משניות, הלכה…)</option>
            </select></Field>
            {!book && <>
              <Field label="שם היעד"><input class="input" value={freeName} placeholder="לדוגמה: משנה ברורה חלק א" onInput={e => setFreeName((e.target as HTMLInputElement).value)} /></Field>
              <div class="row wrap">
                <Field label="כמות"><input class="input" type="number" min={1} max={3000} value={freeTotal} onInput={e => setFreeTotal(+(e.target as HTMLInputElement).value || 1)} style={{ maxWidth: 110 }} /></Field>
                <Field label="יחידה"><select class="input" value={freeUnit} onChange={e => setFreeUnit((e.target as HTMLSelectElement).value)}>{['פרק', 'דף', 'עמוד', 'סימן', 'משנה', 'שיעור'].map(u => <option value={u}>{u}</option>)}</select></Field>
              </div>
            </>}
            <Field label="תאריך יעד לסיום"><input class="input" type="date" value={target} min={dayKey(addDays(t, 1))} onInput={e => setTarget((e.target as HTMLInputElement).value)} /></Field>
            <div class="faint">{customTotal} {book ? 'פרקים' : freeUnit} · ≈ {Math.ceil(customTotal / daysTo)} ביום עד היעד</div>
            <div class="row" style={{ marginTop: 8 }}>
              <button class="btn" disabled={!book && !freeName.trim()} onClick={createCustom}>יצירת יעד</button>
              <button class="btn ghost" onClick={() => setAdding(null)}>ביטול</button>
            </div>
          </div>
        )}
        {!adding && <div class="row wrap">
          <button class="btn secondary" onClick={() => setAdding('masechet')}><Icon name="add" size={18} /> יעד: סיום מסכת</button>
          <button class="btn secondary" onClick={() => setAdding('custom')}><Icon name="add" size={18} /> יעד: ספר תנ״ך / יעד חופשי</button>
        </div>}
      </div>
    </>
  );
}


/** In-app reader for the day's text (Sefaria API, cached on the device). */
export function TextReader({ open, r, onClose }: { open: boolean; r: { ref: string; title: string; url: string } | null; onClose: () => void }) {
  const [res, setRes] = useState<TextResult | null>(null);
  const [err, setErr] = useState('');
  const [size, setSize] = useState(1.15);
  useEffect(() => { if (!r) return; setRes(null); setErr(''); fetchSefaria(r.ref).then(setRes).catch(e => setErr(String(e?.message ?? e))); }, [r?.ref]);
  return (
    <Sheet open={open} onClose={onClose} title={r?.title ?? ''} class="reader-sheet">
      <div class="row" style={{ gap: 6, marginBottom: 6 }}>
        <button class="btn ghost small" onClick={() => setSize(x => Math.max(0.9, x - 0.1))} aria-label="הקטנת כתב">א-</button>
        <button class="btn ghost small" onClick={() => setSize(x => Math.min(2, x + 0.1))} aria-label="הגדלת כתב">א+</button>
      </div>
      {!res && !err && <Empty>טוען את הטקסט…</Empty>}
      {err && <div class="banner">לא ניתן לטעון את הטקסט ({err}). <a href={r?.url} target="_blank" rel="noopener">פתיחה בספריא</a></div>}
      {res && <div class="text-reader" style={{ fontSize: `${size}rem` }}>
        <div class="faint small">{res.heRef}</div>
        {res.paragraphs.map(p => <p>{p}</p>)}
        <p class="faint small">מקור: Sefaria – {res.version}{res.license ? ` (${res.license})` : ''}</p>
      </div>}
      {r && <div class="row wrap" style={{ gap: 6 }}>{otherReaders(r.title).map(o => <a class="chip" href={o.url} target="_blank" rel="noopener">{o.label}</a>)}</div>}
    </Sheet>
  );
}

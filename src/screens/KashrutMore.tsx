// The user's side of the kosher check: certifier badges and the ones he relies on, saved products, history, scanning product after
// product, and marking ingredients that call for a question.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { settings, saveSettings, showToast } from '../data/store';
import { Card, Empty, Field, Seg, Sheet, Toggle, confirmDialog } from '../ui/ui';
import { Icon } from '../ui/icons';
import { useKept } from '../ui/kept';
import { shareText } from '../services/share';
import { dayKey } from '../engine/hebrew';
import { alerts, byCode, disagreements, expired, findCodeInDoc, fmtDay, fold, summary, type Item } from '../engine/kosherLists';
import { AGENCIES, agencyOf, badgeColor, isMine, type Agency } from '../engine/kosherAgencies';
import { LETTERS } from '../engine/kosherLinks';
import { SOURCES, sourceOf, type SrcId } from '../engine/kosherSources';
import { analyse, type Finding } from '../engine/ingredients';
import { identify, type Loaded, type ProductId } from '../services/kosherData';
import { clearLog, itemKey, kosherLog, logCheck, marks, removeProduct, restoreProduct, saved, saveProduct, setMark, shrink, VERDICT, type Saved, type Verdict } from '../services/kosherMine';

export type Lists = Partial<Record<SrcId, Loaded>>;
export type Hit = { i: Item; match: 'code' | 'name' | 'part'; /** where the typed digits stand in the barcode */ part?: string };
const today = () => dayKey(new Date());
export const mineOf = () => settings.value.kashrut.mine ?? [];
const setMine = (id: string, on: boolean) => saveSettings({ kashrut: { ...settings.value.kashrut, mine: on ? [...new Set([...mineOf(), id])] : mineOf().filter(x => x !== id) } });
/** Everything the lists on the phone say about a full barcode. */
export function codeHits(lists: Lists, code: string, use = SOURCES): Hit[] {
  return use.flatMap(s => { const l = lists[s.id]; return l ? [...byCode(l.items, code), ...(l.doc ? findCodeInDoc(l.doc, code) : [])].map(i => ({ i, match: 'code' as const })) : []; });
}
const fullName = (i: Item) => (i.brand && !fold(i.name).includes(fold(i.brand)) ? `${i.brand}, ` : '') + i.name;

// ---- badges

export function Badge({ i, onOpen }: { i: Item; onOpen?: (a: Agency) => void }) {
  const a = agencyOf(i); if (!a) return i.cert ? <span class="tag" dir="auto">{i.cert}</span> : null;
  const pic = marks.value[a.id], inner = <>{pic && <img src={pic} alt="" />}<span dir="auto">{a.badge}</span></>, st = { '--badge': badgeColor(a.id) } as any;
  return onOpen ? <button class={`kosher-badge ${a.none ? 'none' : ''}`} style={st} data-badge={a.id} aria-label={`${a.name}, פרטים`} onClick={e => { e.stopPropagation(); onOpen(a); }}>{inner}</button> : <span class={`kosher-badge ${a.none ? 'none' : ''}`} style={st} data-badge={a.id}>{inner}</span>;
}
export function AgencySheet({ a, lists, onClose }: { a: Agency; lists?: Lists | null; onClose: () => void }) {
  const pic = marks.value[a.id], n = useMemo(() => lists ? Object.values(lists).reduce((s, l) => s + (l?.items ?? []).filter(i => agencyOf(i)?.id === a.id).length, 0) : 0, [a, lists]);
  const add = async (e: Event) => { const t = e.target as HTMLInputElement, f = t.files?.[0]; t.value = ''; if (!f) return; try { await setMark(a.id, await shrink(f, 240)); showToast('התמונה נשמרה בטלפון', 'ok'); } catch { showToast('התמונה לא נקראה', 'error'); } };
  return (
    <Sheet open onClose={onClose} title={a.badge}>
      <div data-agency={a.id}>
        {pic && <img class="kosher-mark-photo" src={pic} alt={`הסמל שצילמת, ${a.name}`} />}
        <div class="zman kosher-field"><span>גוף</span><span dir="auto">{a.name}</span></div>
        <div class="zman kosher-field"><span>מקום</span><span>{a.place}</span></div>
        {a.mark && <div class="zman kosher-field"><span>הסמל במילים</span><span>{a.mark}</span></div>}
        {n > 0 && <div class="zman kosher-field"><span>ברשימות שבטלפון</span><span>{n.toLocaleString('he-IL')} רשומות</span></div>}
        {a.none ? <div class="banner">זו לא השגחה של גוף כשרות. כך כתוב בעמודת הגוף המאשר ברשימה הישראלית.</div>
          : <Toggle label="בין הכשרויות שלי" hint="מוצרים שלו יופיעו ראשונים ויודגשו" checked={mineOf().includes(a.id)} onChange={v => setMine(a.id, v)} />}
        <div class="row wrap" style={{ marginTop: 8 }}>
          {a.url && <a class="btn secondary small" href={a.url} target="_blank" rel="noopener">הסמל באתר הגוף</a>}
          <label class="btn secondary small">{pic ? 'תמונה אחרת' : 'צילום הסמל מאריזה'}<input type="file" accept="image/*" data-mark-photo hidden onChange={add} /></label>
          {pic && <button class="btn ghost small" onClick={() => setMark(a.id, null)}>הסרת התמונה</button>}</div>
        <p class="faint small">התג הוא קיצור שלנו, ולא הסמל עצמו. הסמלים הם סימנים מסחריים של הגופים, ולכן האפליקציה לא מצרפת אותם. תמונה שצילמת נשמרת בטלפון ובקובץ הגיבוי שלך בלבד.</p>
      </div>
    </Sheet>
  );
}
/** All certifiers: marking the ones the user relies on, and what the letters mean. */
export function MineSheet({ open, lists, onClose, onOpen }: { open: boolean; lists: Lists | null; onClose: () => void; onOpen: (a: Agency) => void }) {
  const [f, setF] = useState(''), w = fold(f), mine = mineOf(), all = AGENCIES.filter(a => !a.none && (!w || fold(`${a.badge} ${a.name} ${a.place} ${a.mark ?? ''}`).includes(w))), places = [...new Set(all.map(a => a.place))].sort((x, y) => +(y === 'ישראל') - +(x === 'ישראל'));
  const own = SOURCES.filter(s => s.id !== 'il' && lists?.[s.id] && (!w || fold(`${s.country} ${s.org}`).includes(w)));
  return (
    <Sheet open={open} onClose={onClose} title="הכשרויות שלי ומדריך">
      <p class="faint small" style={{ marginTop: 0 }}>מסמנים על מי סומכים, והמוצרים שלהם מופיעים ראשונים. הרשימה חלקית: הופעה כאן אינה המלצה, והיעדר ממנה אינו פסילה.</p>
      <input class="input" value={f} placeholder="חיפוש גוף או מדינה" aria-label="חיפוש גוף או מדינה" onInput={e => setF((e.target as HTMLInputElement).value)} />
      <div data-mine-list>{places.map(p => <div key={p}><div class="section-title">{p}</div><div class="list">{all.filter(a => a.place === p).map(a => { const on = mine.includes(a.id), pic = marks.value[a.id]; return (
        <div class="item" key={a.id}><button class={`iconbtn kosher-star ${on ? 'on' : ''}`} aria-pressed={on} aria-label={`${a.name}, בין הכשרויות שלי`} data-star={a.id} onClick={() => setMine(a.id, !on)}>{on ? '★' : '☆'}</button>
          <button class="kosher-open grow" onClick={() => onOpen(a)}><span class="kosher-badge" style={{ '--badge': badgeColor(a.id) } as any}>{pic && <img src={pic} alt="" />}<span dir="auto">{a.badge}</span></span><span class="s">{a.name}{a.mark ? ` · ${a.mark}` : ''}</span></button></div>); })}</div></div>)}</div>
      {own.length > 0 && <><div class="section-title">רשימות שלמות</div><p class="faint small" style={{ marginTop: 0 }}>רשימה שהמפרסם שלה עומד מאחורי כל מה שכתוב בה.</p><div class="list">{own.map(s => { const id = `src:${s.id}`, on = mine.includes(id); return (
        <div class="item" key={id}><button class={`iconbtn kosher-star ${on ? 'on' : ''}`} aria-pressed={on} aria-label={`${s.org}, בין הכשרויות שלי`} data-star={id} onClick={() => setMine(id, !on)}>{on ? '★' : '☆'}</button><div class="grow"><div class="t">{s.country}</div><div class="s">{s.org}</div></div></div>); })}</div></>}
      {!all.length && !own.length && <Empty>לא נמצא גוף כזה ברשימה</Empty>}
      <div class="section-title">אותיות ליד הסמל</div>
      {LETTERS.map(([k, v]) => <div class="zman kosher-field"><span>{k}</span><span>{v}</span></div>)}
    </Sheet>
  );
}

// ---- saved products

export type Draft = Omit<Saved, 'id' | 'at' | 'updatedAt'> & { id?: string; at?: number };
export const draftOf = (h: Hit | null, p: ProductId | null, code: string): Draft => ({
  name: h && !h.i.lines ? fullName(h.i).slice(0, 120) : p ? [p.brand, p.name].filter(Boolean).join(', ') : h ? h.i.name.slice(0, 80) : '', v: 'ask', alert: 14, code: code || (h?.i.codes.length === 1 ? h.i.codes[0] : undefined) || undefined,
  ...(h && { src: h.i.src, cert: h.i.cert, key: itemKey(h.i), sum: summary(h.i), exp: h.i.exp && h.i.exp > '1' && +h.i.exp.slice(0, 4) < new Date().getFullYear() + 11 ? h.i.exp : undefined }),
});
export function SavedEditor({ d, onClose }: { d: Draft; onClose: () => void }) {
  const [x, setX] = useState<Draft>(d), set = (p: Partial<Draft>) => setX(o => ({ ...o, ...p })), n = settings.value.notifications;
  const photo = async (e: Event) => { const t = e.target as HTMLInputElement, f = t.files?.[0]; t.value = ''; if (f) try { set({ photo: await shrink(f, 640) }); } catch { showToast('התמונה לא נקראה', 'error'); } };
  return (
    <Sheet open onClose={onClose} title={d.id ? 'המוצר השמור' : 'שמירה במוצרים שלי'}>
      <div data-saved-editor>
        <Field label="שם"><input class="input" dir="auto" data-saved-name value={x.name} onInput={e => set({ name: (e.target as HTMLInputElement).value })} /></Field>
        <Field label="ההחלטה שלי"><Seg<Verdict> value={x.v} label="ההחלטה שלי" options={[['yes', VERDICT.yes], ['ask', VERDICT.ask], ['no', VERDICT.no]]} onChange={v => set({ v })} /></Field>
        <Field label="הערה או תשובה שקיבלתי"><textarea class="input" dir="auto" rows={3} data-saved-note value={x.note ?? ''} onInput={e => set({ note: (e.target as HTMLTextAreaElement).value })} /></Field>
        <Field label="מי ענה"><input class="input" dir="auto" value={x.who ?? ''} onInput={e => set({ who: (e.target as HTMLInputElement).value })} /></Field>
        <Field label="ברקוד"><input class="input" dir="ltr" inputMode="numeric" value={x.code ?? ''} onInput={e => set({ code: (e.target as HTMLInputElement).value.replace(/\D/g, '') || undefined })} /></Field>
        <Field label="תוקף האישור" hint={x.src ? `מהרשימה של ${sourceOf(x.src).country}. מתעדכן כשהרשימה מתעדכנת.` : undefined}><input class="input" type="date" data-saved-exp value={x.exp ?? ''} onInput={e => set({ exp: (e.target as HTMLInputElement).value || undefined })} /></Field>
        {x.exp && <><Toggle label="תזכורת לפני שהתוקף נגמר" hint={n.enabled ? 'שבועיים לפני, וגם ביום עצמו' : 'התזכורות של האפליקציה כבויות. אפשר להפעיל אותן בהגדרות.'} checked={x.alert > 0} onChange={v => set({ alert: v ? 14 : 0 })} /></>}
        {x.photo && <img class="kosher-photo" src={x.photo} alt="תמונת המוצר" />}
        <div class="row wrap"><label class="btn secondary small">{x.photo ? 'תמונה אחרת' : 'צילום המוצר'}<input type="file" accept="image/*" data-saved-photo hidden onChange={photo} /></label>{x.photo && <button class="btn ghost small" onClick={() => set({ photo: undefined })}>הסרת התמונה</button>}</div>
        <div class="row" style={{ marginTop: 14 }}><button class="btn grow" data-saved-save disabled={!x.name.trim()} onClick={async () => { try { await saveProduct({ ...x, name: x.name.trim() }); showToast('נשמר במוצרים שלי', 'ok'); onClose(); } catch { showToast('השמירה נכשלה', 'error'); } }}>שמירה</button>
          {d.id && <button class="btn ghost" onClick={async () => { const p = saved.value.find(s => s.id === d.id); await removeProduct(d.id!); onClose(); showToast('המוצר נמחק', 'info', p ? { label: 'ביטול', fn: () => { restoreProduct(p); } } : undefined); }}>מחיקה</button>}</div>
      </div>
    </Sheet>
  );
}
const expText = (p: Saved) => p.exp ? `${p.exp < today() ? 'התוקף עבר' : 'בתוקף עד'} ${fmtDay(p.exp)}` : '';
export function SavedRow({ p, onEdit, onCheck }: { p: Saved; onEdit: () => void; onCheck?: () => void }) {
  const old = !!p.exp && p.exp < today();
  return (
    <div class={`card poi kosher-row kosher-v-${p.v}`} data-saved={p.id}>
      <button class="kosher-main row" style={{ alignItems: 'flex-start' }} onClick={onEdit}>{p.photo && <img src={p.photo} alt="" width={56} />}<span class="grow"><b dir="auto">{p.name}</b><span class="small" style={{ display: 'block' }}>ההחלטה שלך: {VERDICT[p.v]}{p.who ? ` · ענה: ${p.who}` : ''}</span>{p.note && <span class="small" dir="auto" style={{ display: 'block' }}>{p.note}</span>}{p.exp && <span class="muted small" style={{ display: 'block' }}>{expText(p)}</span>}</span></button>
      {old && <div class="poi-suspect">⚠️ תוקף האישור שלפיו שמרת עבר. לבדוק אם חודש.</div>}
      {p.change === 'renewed' && !old && <div class="small">האישור חודש ברשימה מאז ששמרת.</div>}
      {p.change === 'gone' && <div class="poi-suspect">⚠️ המוצר כבר לא מופיע ברשימה שממנה שמרת. לבדוק שוב.</div>}
      {onCheck && <div class="row wrap"><button class="btn ghost small" onClick={onCheck}>בדיקה חוזרת</button><button class="btn ghost small" onClick={() => shareText(p.name, [p.name, p.code && `ברקוד ${p.code}`, `ההחלטה שלי: ${VERDICT[p.v]}`, p.note, p.who && `ענה: ${p.who}`, p.sum && `ברשימה: ${p.sum}${p.cert ? `, ${p.cert}` : ''}`, expText(p)].filter(Boolean).join('\n'))}>שיתוף</button></div>}
    </div>
  );
}
export function SavedSheet({ open, onClose, onEdit, onCheck }: { open: boolean; onClose: () => void; onEdit: (d: Draft) => void; onCheck: (q: string) => void }) {
  const [f, setF] = useState(''), w = fold(f), a = saved.value.filter(p => !w || fold([p.name, p.note, p.who, p.code].join(' ')).includes(w));
  return (
    <Sheet open={open} onClose={onClose} title="המוצרים שלי">
      <div class="row"><input class="input grow" value={f} placeholder="חיפוש" aria-label="חיפוש במוצרים שלי" onInput={e => setF((e.target as HTMLInputElement).value)} /><button class="btn small" data-saved-new onClick={() => onEdit(draftOf(null, null, ''))}>הוספה</button></div>
      <div class="grid" style={{ marginTop: 10 }}>{a.map(p => <SavedRow key={p.id} p={p} onEdit={() => onEdit(p)} onCheck={() => onCheck(p.code || p.name)} />)}</div>
      {!a.length && <Empty>{w ? 'לא נמצא' : 'עוד לא שמרת מוצרים. שומרים מתוך תוצאה, או ב"הוספה".'}</Empty>}
      <p class="faint small">נשמר בטלפון ובקובץ הגיבוי שלך. ההחלטה היא שלך, ולא של האפליקציה.</p>
    </Sheet>
  );
}

// ---- history

export function HistorySheet({ open, onClose, onCheck }: { open: boolean; onClose: () => void; onCheck: (q: string) => void }) {
  const a = kosherLog.value, days = [...new Set(a.map(r => dayKey(new Date(r.at))))];
  return (
    <Sheet open={open} onClose={onClose} title="היסטוריית בדיקות">
      <Toggle label="שמירת היסטוריה" checked={settings.value.kashrut.history} onChange={v => saveSettings({ kashrut: { ...settings.value.kashrut, history: v } })} />
      {days.map(d => <div key={d}><div class="section-title">{d === today() ? 'היום' : fmtDay(d)}</div><div class="list">{a.filter(r => dayKey(new Date(r.at)) === d).map(r => (
        <div class="item" key={r.id} data-log><button class="kosher-open grow" onClick={() => onCheck(r.code || r.name)}><span class="t" dir="auto">{r.name}</span><span class="s">{new Date(r.at).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })} · {r.sum}</span></button><button class="iconbtn" aria-label={`מחיקת ${r.name}`} onClick={() => clearLog(r.id)}><Icon name="close" size={16} /></button></div>))}</div></div>)}
      {!a.length && <Empty>אין עדיין בדיקות. כל ברקוד שנבדק ומוצר שנפתח נרשמים כאן.</Empty>}
      {a.length > 0 && <button class="btn ghost block" onClick={async () => { if (await confirmDialog('למחוק את כל ההיסטוריה?', { ok: 'מחיקה', danger: true })) clearLog(); }}>מחיקת הכול</button>}
    </Sheet>
  );
}

// ---- one product after another

interface BatchRow { code: string; name: string; at: number }
/** One line on what the lists say, never more than that. */
export function verdictLine(hits: Hit[], mine: string[]): { text: string; warn: string; best?: Hit } {
  if (!hits.length) return { text: 'לא נמצא ברשימות', warn: '' }; const t = today();
  const best = [...hits].sort((a, b) => +expired(a.i, t) - +expired(b.i, t) || +isMine(b.i, mine) - +isMine(a.i, mine) || +!!a.i.inNote - +!!b.i.inNote)[0], c = disagreements(hits.map(h => h.i));
  const bad = alerts(best.i, sourceOf(best.i.src), t, settings.value.kashrut, 'code').find(x => x.level === 'bad');
  return { best, text: `${summary(best.i)} · ${sourceOf(best.i.src).country}${hits.length > 1 ? ` ועוד ${hits.length - 1}` : ''}`, warn: c.length ? 'המקורות אינם מסכימים' : bad?.text ?? '' };
}
export function BatchSheet({ open, lists, onClose, onCheck }: { open: boolean; lists: Lists | null; onClose: () => void; onCheck: (q: string) => void }) {
  const [rows, setRows] = useKept<BatchRow[]>('kashrut:batch', []), v = useRef<HTMLVideoElement>(null), [state, setState] = useState<'open' | 'on' | 'err'>('open'), [run, setRun] = useState(true), have = useRef(rows); have.current = rows;
  const L = useRef(lists); L.current = lists;
  const add = (code: string) => {
    navigator.vibrate?.(60); if (have.current.some(r => r.code === code)) { showToast('המוצר כבר ברשימה', 'info'); return; }
    const h = L.current ? codeHits(L.current, code) : [], known = saved.value.find(p => p.code === code)?.name ?? (h[0] && !h[0].i.lines ? fullName(h[0].i) : ''), put = (name: string) => { have.current = have.current.map(r => r.code === code ? { ...r, name } : r); setRows(have.current); };
    have.current = [{ code, name: known, at: Date.now() }, ...have.current]; setRows(have.current); const log = (n: string) => logCheck({ code, name: n || code, sum: verdictLine(h, mineOf()).text, found: h.length });
    if (!known && settings.value.kashrut.identify) identify(code).then(p => { const n = p && typeof p === 'object' ? [p.brand, p.name].filter(Boolean).join(', ') : ''; if (n) put(n); log(n); }); else log(known);
  };
  useEffect(() => {
    if (!open || !run) return; let on = true, cam: { stop: () => void } | null = null; setState('open');
    import('../services/barcode').then(m => m.openCamera(v.current!, add, true)).then(c => { if (!on) c.stop(); else { cam = c; setState('on'); } }).catch(() => on && setState('err'));
    return () => { on = false; cam?.stop(); };
  }, [open, run]);
  const line = (r: BatchRow) => verdictLine(lists ? codeHits(lists, r.code) : [], mineOf());
  const text = () => ['סיכום בדיקת מוצרים. כך כתוב ברשימות, ואין בזה פסיקה.', ...rows.map(r => { const x = line(r), a = x.best && (agencyOf(x.best.i)?.name ?? x.best.i.cert); return `${r.name || 'מוצר לא מזוהה'} (${r.code}): ${x.text}${a ? `, ${a}` : ''}${x.warn ? `. ${x.warn}` : ''}`; })].join('\n');
  return (
    <Sheet open={open} onClose={onClose} title="סריקה רצופה">
      {run && state !== 'err' && <div class="kosher-cam"><video ref={v} muted playsInline autoPlay /><div class="kosher-frame" /></div>}
      {run && <p class="faint small" style={{ textAlign: 'center' }}>{state === 'on' ? 'לכוון ברקוד אחרי ברקוד. כל מוצר נוסף לרשימה.' : state === 'open' ? 'פותח את המצלמה…' : 'המצלמה לא נפתחה. אפשר לאשר אותה בהגדרות הטלפון.'}</p>}
      <div class="row wrap" style={{ justifyContent: 'center' }}><button class="btn secondary small" data-batch-run onClick={() => setRun(!run)}>{run ? 'סיום הסריקה' : 'המשך סריקה'}</button>{rows.length > 0 && <button class="btn ghost small" data-batch-share onClick={() => shareText('סיכום מוצרים', text())}><Icon name="share" size={16} /> שיתוף</button>}{rows.length > 0 && <button class="btn ghost small" onClick={async () => { if (await confirmDialog('לנקות את הרשימה?', { ok: 'ניקוי' })) setRows([]); }}>ניקוי</button>}</div>
      <div class="section-title" data-batch-count>{rows.length === 1 ? 'מוצר אחד' : `${rows.length} מוצרים`}</div>
      <div class="list">{rows.map(r => { const x = line(r); return (
        <div class="item" key={r.code} data-batch={r.code}><button class="kosher-open grow" onClick={() => onCheck(r.code)}><span class="t" dir="auto">{r.name || 'מוצר לא מזוהה'}</span><span class="s">{x.text}</span>{x.warn && <span class="s danger-text">⚠️ {x.warn}</span>}<span class="s" dir="ltr">{r.code}</span></button>{x.best && <Badge i={x.best.i} />}<button class="iconbtn" aria-label={`הסרת ${r.name || r.code}`} onClick={() => setRows(rows.filter(y => y.code !== r.code))}><Icon name="close" size={16} /></button></div>); })}</div>
      {rows.length > 0 && <p class="faint small">כאן מופיע רק מה שכתוב ברשימות. "לא נמצא" אין פירושו לא כשר. נגיעה במוצר פותחת את הפירוט.</p>}
    </Sheet>
  );
}

// ---- ingredients

const LEVEL: Record<Finding['level'], [string, string]> = { no: ['לא כשר בלי השגחה', 'danger'], ask: ['צריך בירור', ''], milk: ['חלבי', 'info'], pesach: ['לפסח', 'info'] };
export function Findings({ text, others = [] }: { text: string; /** other readings of the same picture: what only they show is marked as such */ others?: string[] }) {
  const a = useMemo(() => { const opt = { pesach: settings.value.kashrut.pesach }, m = analyse(text, opt).map(f => ({ ...f, second: false })); for (const o of others) for (const f of analyse(o, opt)) if (!m.some(x => x.key === f.key)) m.push({ ...f, second: true }); return m; }, [text, others, settings.value.kashrut.pesach]);
  if (!text.trim()) return null;
  return (
    <div data-findings={a.length}>
      {(['no', 'ask', 'milk', 'pesach'] as const).map(l => { const f = a.filter(x => x.level === l); return f.length ? <div key={l}><div class="section-title">{LEVEL[l][0]}</div>{f.map(x => <div class={`banner ${LEVEL[l][1]}`} data-finding={x.key} key={x.key}><div><b>{x.label}</b>{x.trace ? ' (בשורת "עלול להכיל")' : ''}. {x.why}.<div class="small">כתוב: <span dir="auto">{x.found}</span>{x.second ? ' · זוהה בקריאה נוספת של התמונה ולא מופיע בטקסט למעלה. לבדוק על האריזה' : ''}{x.src ? ` · ${x.src}` : ''}</div></div></div>)}</div> : null; })}
      {!a.length && <div class="banner" data-none>לא זיהיתי מילה מהרשימה שלנו. זה לא אומר שהמוצר כשר: ייתכן שהצילום לא נקרא היטב, ורכיב תקין יכול להיות מיוצר בציוד לא כשר.</div>}
      <p class="faint small">זה סימון של מילים, לא פסיקה. מוצר בהשגחה יכול להכיל רכיב כזה ממקור כשר. מספרי E לפי הטבלאות של רבנות פראג והלסינקי. שאר המילים הן כללי זהירות כלליים שלנו.</p>
    </div>
  );
}
export function IngredientsSheet({ open, initial, onClose }: { open: boolean; initial?: string; onClose: () => void }) {
  const [t, setT] = useKept('kashrut:ingredients', ''), [prog, setProg] = useState<number | null>(null), [conf, setConf] = useState<number | null>(null), [err, setErr] = useState(''), [others, setOthers] = useState<string[]>([]), gen = useRef(0);
  useEffect(() => { if (open && initial) { setT(initial); setConf(null); setOthers([]); } }, [open, initial]);
  useEffect(() => { if (!open) { gen.current++; setProg(null); import('../services/ocr').then(m => m.stopOcr()); } }, [open]);
  const read = async (e: Event) => {
    const i = e.target as HTMLInputElement, f = i.files?.[0]; i.value = ''; if (!f) return; const g = ++gen.current; setErr(''); setProg(0); setConf(null); setOthers([]);
    try { const { readText } = await import('../services/ocr'), r = await readText(f, p => g === gen.current && setProg(p)); if (g !== gen.current) return; if (r.text.length < 5) setErr('לא נקרא טקסט מהתמונה. כדאי לצלם קרוב, ישר ובאור טוב.'); else { setT(r.text); setConf(r.confidence); setOthers(r.others); } }
    catch { if (g === gen.current) setErr('קריאת הטקסט נכשלה. אפשר להקליד או להדביק את הרכיבים.'); } finally { if (g === gen.current) setProg(null); }
  };
  return (
    <Sheet open={open} onClose={onClose} title="בדיקת רכיבים">
      <p class="faint small" style={{ marginTop: 0 }}>מצלמים את רשימת הרכיבים מקרוב, או מדביקים אותה. הקריאה בטלפון, בלי רשת, והתמונה לא נשמרת. עברית ואנגלית נקראות הכי טוב.</p>
      <div class="row wrap" style={{ marginBottom: 10 }}><label class={`btn ${prog != null ? 'disabled' : ''}`}>צילום<input type="file" accept="image/*" capture="environment" hidden disabled={prog != null} onChange={read} /></label><label class={`btn secondary ${prog != null ? 'disabled' : ''}`}>מתמונה<input type="file" accept="image/*" data-ocr hidden disabled={prog != null} onChange={read} /></label></div>
      {prog != null && <div class="banner info" data-ocr-progress>קורא את הטקסט… {Math.round(prog * 100)}%</div>}
      {err && <div class="banner">{err}</div>}
      {conf != null && <div class={`banner ${conf < 75 ? 'danger' : 'info'}`} data-ocr-conf={Math.round(conf)}>{conf < 75 ? 'הקריאה חלשה וכנראה חסרות בה מילים. כדאי לצלם שוב מקרוב.' : 'הטקסט נקרא מהתמונה, אבל גם בקריאה טובה מילה יכולה להישמט. להשוות לאריזה ולתקן.'}</div>}
      <textarea class="input" rows={6} dir="auto" value={t} placeholder="הרכיבים יופיעו כאן" aria-label="רשימת הרכיבים" data-ingredients onInput={e => setT((e.target as HTMLTextAreaElement).value)} />
      {t && <button class="btn ghost small" onClick={() => { setT(''); setConf(null); setOthers([]); }}>ניקוי</button>}
      <Findings text={t} others={others} />
    </Sheet>
  );
}

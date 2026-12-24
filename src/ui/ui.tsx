import type { ComponentChildren } from 'preact';
import { render } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { signal } from '@preact/signals';
import { Icon } from './icons';
import { HDate } from '@hebcal/core';
import { formatHeb, GREG_MONTHS, hebMonthName, hebMonthsOfYear, daysInHebMonth, gem, dayKey, fromDayKey, pad2 } from '../engine/hebrew';
import { settings, currentPlace } from '../data/store';
import { hebDateInGregYear, dateFromYearsAgo, civilForHeb } from '../engine/datePick';

// ---------------- routing ----------------
export const route = signal(location.hash.slice(1) || '/');
// ---- unsaved changes: one editor at a time may ask before it is left ----
let leaveGuard: (() => boolean) | null = null;      // true = there are unsaved changes
let asking = false;
/** Asks before leaving the screen while `dirty()` is true. Every way out goes through the address: the back button of
 *  the phone, the arrow, the bottom bar and links. */
export function useUnsavedGuard(dirty: () => boolean) {
  const ref = useRef(dirty); ref.current = dirty;
  useEffect(() => {
    const g = () => ref.current();
    leaveGuard = g;
    return () => { if (leaveGuard === g) leaveGuard = null; };
  }, []);
}
/** Call right before leaving on purpose (saved, deleted). */
export function clearUnsavedGuard() { leaveGuard = null; }
window.addEventListener('beforeunload', (e) => { if (leaveGuard?.()) e.preventDefault(); });

// Going back returns to where the screen was scrolled. Lists can arrive a moment later, so it is tried for one second,
// and stops at the first touch.
const scrolls = new Map<string, number>();
function restoreScroll(target: string) {
  const y = scrolls.get(target) ?? 0; if (y < 40) return;
  const until = Date.now() + 1000; let stop = false;
  const cancel = () => { stop = true; };
  window.addEventListener('touchstart', cancel, { once: true, passive: true }); window.addEventListener('wheel', cancel, { once: true, passive: true });
  const step = () => {
    if (stop || route.value !== target) return;
    if (document.documentElement.scrollHeight - window.innerHeight >= y - 2) { window.scrollTo(0, y); if (Math.abs(window.scrollY - y) < 3) return; }
    if (Date.now() < until) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

const historyIndex = (): number | undefined => (window as any).navigation?.currentEntry?.index;
let lastIndex = historyIndex();
window.addEventListener('hashchange', async () => {
  const target = location.hash.slice(1) || '/';
  const idx = historyIndex(), forward = idx !== undefined && lastIndex !== undefined && idx > lastIndex;
  if (target === route.value) { lastIndex = idx; return; }
  if (leaveGuard?.()) {
    // the address already changed: put the editor's address back, then ask
    if (forward) history.back(); else { history.pushState(null, '', '#' + route.value); lastIndex = historyIndex(); }
    if (asking) return;
    asking = true;
    const ok = await confirmDialog('לצאת בלי לשמור?', { detail: 'יש שינויים שעדיין לא נשמרו.', ok: 'יציאה בלי שמירה', cancel: 'המשך עריכה', danger: true });
    asking = false;
    if (!ok) return;
    leaveGuard = null;
    if (forward) location.hash = target; else history.back();
    return;
  }
  const goingBack = idx !== undefined && lastIndex !== undefined && idx < lastIndex;
  scrolls.set(route.value, window.scrollY);
  lastIndex = idx;
  route.value = target; window.scrollTo(0, 0);
  if (goingBack) restoreScroll(target);
});
export function nav(path: string, replace = false) {
  if (replace) location.replace('#' + path); else location.hash = path;
}
export function back(fallback = '/') {
  if (history.length > 1) history.back(); else nav(fallback, true);
}
export function parseRoute(r: string) {
  const [path, q = ''] = r.split('?');
  const parts = path.split('/').filter(Boolean);
  const query = Object.fromEntries(new URLSearchParams(q));
  return { parts, query };
}

// ---------------- time formatting ----------------
/** Formats a time in the selected place's time zone (or device time zone when configured). */
export function fmtTime(d?: Date | null, tz?: string): string {
  if (!d || isNaN(d.getTime())) return '—';
  const zone = tz ?? (settings.value.timeZoneMode === 'place' ? currentPlace.value.tz : undefined);
  try {
    return new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: zone }).format(d);
  } catch {
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }
}
export function fmtGreg(d: Date, opts: { weekday?: boolean; year?: boolean } = {}) {
  const s = `${d.getDate()} ב${GREG_MONTHS[d.getMonth()]}${opts.year === false ? '' : ' ' + d.getFullYear()}`;
  return opts.weekday ? `יום ${['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'][d.getDay()]}, ${s}` : s;
}
export function fmtNumeric(k: string) {
  const [y, m, d] = k.split('-');
  return settings.value.dateFormat === 'mdy' ? `${m}/${d}/${y}` : `${d}/${m}/${y}`;
}
export function fmtDuration(ms: number): string {
  if (ms < 0) ms = 0;
  const m = Math.floor(ms / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24);
  if (d >= 1) return `${d} ימים ו-${h % 24} שעות`;
  if (h >= 1) return `${h}:${pad2(m % 60)} שעות`;
  return `${m} דקות`;
}
export function relDay(k: string, today: string): string {
  const diff = Math.round((fromDayKey(k).getTime() - fromDayKey(today).getTime()) / 864e5);
  if (diff === 0) return 'היום';
  if (diff === 1) return 'מחר';
  if (diff === 2) return 'מחרתיים';
  if (diff === -1) return 'אתמול';
  if (diff > 0 && diff < 7) return `בעוד ${diff} ימים`;
  if (diff < 0) return `לפני ${-diff} ימים`;
  return fmtNumeric(k);
}

// ---------------- primitives ----------------
/** Wraps a screen's top bar and main controls; pinned while scrolling when the "sticky header" setting is on. */
export function StickyHead({ children }: { children: ComponentChildren }) {
  return <div class={`sticky-head ${settings.value.stickyHeader ? 'on' : ''}`}>{children}</div>;
}

export function TopBar({ title, sub, backTo, actions }: { title: string; sub?: string; backTo?: string | true; actions?: ComponentChildren }) {
  return (
    <header class="topbar">
      {backTo && <button class="iconbtn" aria-label="חזרה" onClick={() => (backTo === true ? back() : nav(backTo))}><Icon name="back" /></button>}
      <div class="grow">
        <h1>{title}</h1>
        {sub && <div class="sub">{sub}</div>}
      </div>
      {actions}
    </header>
  );
}

export function Card({ title, action, children, class: cls = '', id }: { title?: ComponentChildren; action?: ComponentChildren; children: ComponentChildren; class?: string; id?: string }) {
  return (
    <section class={`card ${cls}`} id={id}>
      {title && <h2>{title}{action && <span class="act">{action}</span>}</h2>}
      {children}
    </section>
  );
}

export function Field({ label, children, hint }: { label: string; children: ComponentChildren; hint?: ComponentChildren }) {
  return (
    <label class="field">
      <span class="lbl">{label}</span>
      {children}
      {hint && <span class="faint">{hint}</span>}
    </label>
  );
}

export function Toggle({ label, checked, onChange, hint }: { label: ComponentChildren; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <label class="toggle">
      <span class="col" style={{ gap: 0 }}><span>{label}</span>{hint && <span class="faint">{hint}</span>}</span>
      <input type="checkbox" role="switch" checked={checked} onChange={e => onChange((e.target as HTMLInputElement).checked)} />
    </label>
  );
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label?: string }) {
  return (
    <div class="seg" role="group" aria-label={label}>
      {options.map(([v, l]) => <button type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{l}</button>)}
    </div>
  );
}

export function Select<T extends string | number>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label?: string }) {
  return (
    <select class="input" value={String(value)} aria-label={label} onChange={e => {
      const raw = (e.target as HTMLSelectElement).value;
      const found = options.find(([v]) => String(v) === raw);
      if (found) onChange(found[0]);
    }}>
      {options.map(([v, l]) => <option value={String(v)}>{l}</option>)}
    </select>
  );
}

/** Open overlays, top-most last. The Android back button closes the top one before navigating. */
const overlayStack: { close: () => void }[] = [];
export function closeTopOverlay(): boolean {
  const top = overlayStack[overlayStack.length - 1];
  if (!top) return false;
  top.close();
  return true;
}

/** Draws its content directly under <body>: inside a pinned header a sheet would be confined to the header.
 *  (Not preact/compat's createPortal – importing compat turns every text field's onChange into onInput app-wide.) */
function Portal({ children }: { children: ComponentChildren }) {
  const host = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const el = host.current = document.createElement('div');
    document.body.appendChild(el);
    return () => { render(null, el); el.remove(); };
  }, []);
  useLayoutEffect(() => { render(children as any, host.current!); });
  return null;
}

export function Sheet({ open, onClose, title, children, class: cls = '', head }: { open: boolean; onClose: () => void; title?: string; children: ComponentChildren; class?: string; head?: ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const [dy, setDy] = useState(0);
  useEffect(() => {
    if (!open) return;
    const entry = { close: () => closeRef.current() };
    overlayStack.push(entry);
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape' && overlayStack[overlayStack.length - 1] === entry) closeRef.current(); };
    window.addEventListener('keydown', h);
    ref.current?.querySelector<HTMLElement>('input:not([type=date]):not([type=time]),button:not(.sheet-close),select,textarea')?.focus({ preventScroll: true } as any);
    return () => { window.removeEventListener('keydown', h); const i = overlayStack.indexOf(entry); if (i >= 0) overlayStack.splice(i, 1); };
  }, [open]);
  // swipe down to dismiss (only when the sheet is scrolled to its top)
  const drag = useRef<{ y: number; x: number; active: boolean } | null>(null);
  const onTouchStart = (e: TouchEvent) => {
    if ((ref.current?.scrollTop ?? 0) > 0 || (e.target as HTMLElement).closest('input,textarea,select,.no-sheet-drag')) { drag.current = null; return; }
    drag.current = { y: e.touches[0].clientY, x: e.touches[0].clientX, active: false };
  };
  const onTouchMove = (e: TouchEvent) => {
    const d = drag.current; if (!d) return;
    const ddy = e.touches[0].clientY - d.y, ddx = e.touches[0].clientX - d.x;
    if (!d.active) { if (ddy > 10 && ddy > Math.abs(ddx) * 1.5) d.active = true; else if (Math.abs(ddx) > 10 || ddy < -10) { drag.current = null; return; } else return; }
    setDy(Math.max(0, ddy));
  };
  const onTouchEnd = () => { const d = drag.current; drag.current = null; if (d?.active && dy > 90) { setDy(0); onClose(); } else setDy(0); };
  if (!open) return null;
  return <Portal>
    <div class="backdrop" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div class={`sheet ${cls}`} role="dialog" aria-modal="true" aria-label={title} ref={ref}
        onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={onTouchEnd}
        style={dy ? { transform: `translateY(${dy}px)`, transition: 'none' } : undefined}>
        <div class="grab" />
        <button class="sheet-close" aria-label="סגירה" onClick={onClose}><Icon name="close" size={20} /></button>
        {head ?? (title && <h3>{title}</h3>)}
        {children}
      </div>
    </div>
  </Portal>;
}

const confirmState = signal<{ msg: string; detail?: string; ok: string; cancel: string; danger?: boolean; resolve: (v: boolean) => void } | null>(null);
export function confirmDialog(msg: string, opts: { detail?: string; ok?: string; cancel?: string; danger?: boolean } = {}): Promise<boolean> {
  return new Promise(resolve => { confirmState.value = { msg, detail: opts.detail, ok: opts.ok ?? 'אישור', cancel: opts.cancel ?? 'ביטול', danger: opts.danger, resolve }; });
}
const promptState = signal<{ msg: string; detail?: string; label: string; password?: boolean; ok: string; resolve: (v: string | null) => void } | null>(null);
/** Asks for one line of text; null when cancelled. */
export function promptDialog(msg: string, opts: { detail?: string; label: string; password?: boolean; ok?: string }): Promise<string | null> {
  return new Promise(resolve => { promptState.value = { msg, detail: opts.detail, label: opts.label, password: opts.password, ok: opts.ok ?? 'אישור', resolve }; });
}
export function PromptHost() {
  const [v, setV] = useState(''), [show, setShow] = useState(false);
  const c = promptState.value;
  if (!c) return null;
  const done = (x: string | null) => { promptState.value = null; setV(''); setShow(false); c.resolve(x); };
  return (
    <Sheet open onClose={() => done(null)} title={c.msg}>
      {c.detail && <p class="muted">{c.detail}</p>}
      <Field label={c.label}><input class="input" autoFocus type={(c.password && !show ? 'password' : 'text') as 'text'} autocomplete="off" value={v} onInput={e => setV((e.target as HTMLInputElement).value)} onKeyDown={e => { if (e.key === 'Enter' && v) done(v); }} /></Field>
      {c.password && <label class="row small"><input type="checkbox" checked={show} onChange={() => setShow(!show)} /> הצגת הסיסמה</label>}
      <div class="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
        <button class="btn ghost" onClick={() => done(null)}>ביטול</button>
        <button class="btn" disabled={!v} onClick={() => done(v)}>{c.ok}</button>
      </div>
    </Sheet>
  );
}
export function ConfirmHost() {
  const c = confirmState.value;
  if (!c) return null;
  const done = (v: boolean) => { confirmState.value = null; c.resolve(v); };
  return (
    <Sheet open onClose={() => done(false)} title={c.msg}>
      {c.detail && <p class="muted">{c.detail}</p>}
      <div class="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
        <button class="btn ghost" onClick={() => done(false)}>{c.cancel}</button>
        <button class={`btn ${c.danger ? 'danger' : ''}`} onClick={() => done(true)}>{c.ok}</button>
      </div>
    </Sheet>
  );
}

const choiceState = signal<{ title: string; options: { id: string; label: string; hint?: string }[]; resolve: (v: string | null) => void } | null>(null);
export function chooseDialog(title: string, options: { id: string; label: string; hint?: string }[]): Promise<string | null> {
  return new Promise(resolve => { choiceState.value = { title, options, resolve }; });
}
export function ChoiceHost() {
  const c = choiceState.value;
  if (!c) return null;
  const done = (v: string | null) => { choiceState.value = null; c.resolve(v); };
  return (
    <Sheet open onClose={() => done(null)} title={c.title}>
      <div class="list">
        {c.options.map(o => (
          <button class="item" onClick={() => done(o.id)}>
            <div class="grow"><div class="t">{o.label}</div>{o.hint && <div class="s">{o.hint}</div>}</div>
          </button>
        ))}
      </div>
      <button class="btn ghost block" onClick={() => done(null)}>ביטול</button>
    </Sheet>
  );
}

export const COLORS = ['#3b6fd8', '#2f9e6b', '#c77a1a', '#d0457a', '#7b4fd0', '#0e9aa7', '#b3261e', '#e0a400', '#64748b', '#1d1b18'];
export function Swatches({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div class="swatches" role="radiogroup" aria-label="צבע">
      <button type="button" class="swatch" aria-pressed={!value} aria-label="ברירת מחדל" style={{ background: 'linear-gradient(135deg,#ccc 50%,#eee 50%)' }} onClick={() => onChange('')} />
      {COLORS.map(c => <button type="button" class="swatch" aria-pressed={value === c} aria-label={c} style={{ background: c }} onClick={() => onChange(c)} />)}
    </div>
  );
}

/** Date input with a Hebrew-date companion: shows the Hebrew date and lets the user pick by Hebrew date
 *  (with a Hebrew or Gregorian year, or – when `agoLabel` is given – by how many years have passed). */
export function DualDateInput({ value, onChange, label, allowEmpty, agoLabel, kind, afterSunset }: {
  value: string; onChange: (k: string) => void; label: string; allowEmpty?: boolean;
  /** e.g. "גיל היום" – enables "by years passed" in the picker and the Gregorian years helper */
  agoLabel?: string; kind?: 'birthday' | 'anniversary' | 'yahrzeit' | 'other';
  /** the original event was after sunset → a picked Hebrew date is stored as the previous civil day */
  afterSunset?: boolean;
}) {
  const [hebOpen, setHebOpen] = useState(false);
  const [gAgo, setGAgo] = useState(false);
  const hd = value ? new HDate(fromDayKey(value)) : null;
  return (
    <div class="field">
      <span class="lbl">{label}</span>
      <div class="row">
        <input class="input grow" type="date" aria-label={label} value={value} onInput={e => {
          const v = (e.target as HTMLInputElement).value;
          if (v || allowEmpty) onChange(v);
        }} />
        <button type="button" class="btn secondary small" onClick={() => setHebOpen(true)}>לפי תאריך עברי</button>
      </div>
      {agoLabel && <button type="button" class="btn ghost small" style={{ alignSelf: 'flex-start' }} onClick={() => setGAgo(true)}>לא זוכר את השנה? לפי מספר שנים</button>}
      {hd && <span class="faint">{formatHeb(hd)} · יום {['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'][fromDayKey(value).getDay()]}</span>}
      <HebDatePicker open={hebOpen} initial={hd ? (afterSunset ? hd.next() : hd) : new HDate()} agoLabel={agoLabel} kind={kind}
        onClose={() => setHebOpen(false)} onPick={h => { onChange(civilForHeb(h, !!afterSunset)); setHebOpen(false); }} />
      {agoLabel && <GregAgoSheet open={gAgo} initial={value} agoLabel={agoLabel} kind={kind} onClose={() => setGAgo(false)} onPick={k => { onChange(k); setGAgo(false); }} />}
    </div>
  );
}

/** Gregorian day + month + "years passed" → full date. */
function GregAgoSheet({ open, initial, agoLabel, kind, onClose, onPick }: { open: boolean; initial: string; agoLabel: string; kind?: SpecialKindArg; onClose: () => void; onPick: (k: string) => void }) {
  const init = initial ? fromDayKey(initial) : new Date();
  const [d, setD] = useState(init.getDate());
  const [m, setM] = useState(init.getMonth() + 1);
  const [n, setN] = useState('');
  useEffect(() => { if (open) { const i = initial ? fromDayKey(initial) : new Date(); setD(i.getDate()); setM(i.getMonth() + 1); setN(''); } }, [open]);
  const years = parseInt(n, 10);
  const res = Number.isFinite(years) && years >= 0 && years < 150 ? dateFromYearsAgo({ calendar: 'greg', day: d, month: m }, years, new Date(), kind) : null;
  return (
    <Sheet open={open} onClose={onClose} title="תאריך לועזי לפי מספר שנים">
      <div class="row">
        <label class="field grow"><span class="lbl">יום</span>
          <select class="input" value={d} onChange={e => setD(+(e.target as HTMLSelectElement).value)}>
            {Array.from({ length: 31 }, (_, i) => <option value={i + 1}>{i + 1}</option>)}
          </select>
        </label>
        <label class="field grow"><span class="lbl">חודש</span>
          <select class="input" value={m} onChange={e => setM(+(e.target as HTMLSelectElement).value)}>
            {GREG_MONTHS.map((nm, i) => <option value={i + 1}>{nm}</option>)}
          </select>
        </label>
        <label class="field grow"><span class="lbl">{agoLabel}</span>
          <input class="input" type="number" inputMode="numeric" min={0} max={149} value={n} data-ago-greg onInput={e => setN((e.target as HTMLInputElement).value)} />
        </label>
      </div>
      {res ? <p>= <b>{fmtGreg(fromDayKey(res.date), { weekday: true })}</b> · {formatHeb(res.hd)}{res.adjusted ? <><br /><span class="warn-text">התאריך לא קיים בשנה זו (29 בפברואר בשנה פשוטה) – הותאם ל-28 בפברואר. בדוק.</span></> : null}</p>
        : <p class="faint">{n ? 'לא נמצא תאריך מתאים – בדוק את הנתונים' : `הזן ${agoLabel} כפי שהוא היום – השנה תחושב לבד`}</p>}
      <div class="row" style={{ justifyContent: 'flex-end' }}>
        <button class="btn ghost" onClick={onClose}>ביטול</button>
        <button class="btn" disabled={!res} onClick={() => res && onPick(res.date)}>בחירה</button>
      </div>
    </Sheet>
  );
}

type SpecialKindArg = 'birthday' | 'anniversary' | 'yahrzeit' | 'other';
const HEB_ALL_MONTHS = [7, 8, 9, 10, 11, 12, 13, 1, 2, 3, 4, 5, 6];
const hebMonthGeneric = (m: number) => m === 12 ? 'אדר / אדר א׳' : m === 13 ? 'אדר ב׳' : hebMonthName(m, 5785);

/** Pick a Hebrew date: year as a Hebrew year, as a Gregorian year, or (with `agoLabel`) by years passed until today. */
export function HebDatePicker({ open, initial, onClose, onPick, agoLabel, kind }: { open: boolean; initial: HDate; onClose: () => void; onPick: (h: HDate) => void; agoLabel?: string; kind?: SpecialKindArg }) {
  const [mode, setMode] = useState<'heb' | 'greg' | 'ago'>('heb');
  const [y, setY] = useState(initial.getFullYear());
  const [gy, setGy] = useState(initial.greg().getFullYear());
  const [ago, setAgo] = useState('');
  const [m, setM] = useState(initial.getMonth());
  const [d, setD] = useState(initial.getDate());
  const [alt, setAlt] = useState(0);
  useEffect(() => { if (open) { setMode('heb'); setY(initial.getFullYear()); setGy(initial.greg().getFullYear()); setAgo(''); setM(initial.getMonth()); setD(initial.getDate()); setAlt(0); } }, [open]);
  useEffect(() => setAlt(0), [gy, m, d, mode]);

  let res: HDate | null = null, note = '', choices: HDate[] = [];
  let monthList: number[], dim: number;
  if (mode === 'heb') {
    monthList = hebMonthsOfYear(y);
    const month = monthList.includes(m) ? m : (m === 13 ? 12 : monthList[0]);
    dim = daysInHebMonth(month, y);
    res = new HDate(Math.min(d, dim), month, y);
  } else {
    monthList = HEB_ALL_MONTHS;
    dim = 30;
    if (mode === 'greg') {
      const list = gy > 0 && gy < 2740 ? hebDateInGregYear(d, m, gy) : [];
      choices = list.map(r => r.hd);
      res = choices[Math.min(alt, choices.length - 1)] ?? null;
      if (!list.length) note = `${gem(d)} ב${hebMonthGeneric(m)} לא חל בשנת ${gy} (הוא חל בסוף השנה הקודמת ובתחילת השנה הבאה). בדוק את השנה.`;
      else if (list[Math.min(alt, list.length - 1)].adjusted) note = 'התאריך לא קיים בדיוק כך בשנה זו – הותאם. בדוק את התוצאה.';
    } else {
      const n = parseInt(ago, 10);
      const r = Number.isFinite(n) && n >= 0 && n < 150 ? dateFromYearsAgo({ calendar: 'heb', day: d, month: m }, n, new Date(), kind) : null;
      res = r?.hd ?? null;
      if (r?.adjusted) note = 'התאריך לא קיים בדיוק כך בשנה שחושבה (חודש בן 29 יום / שנה פשוטה) – הותאם. בדוק את התוצאה.';
      else if (!r && ago) note = 'לא נמצא תאריך מתאים – בדוק את הנתונים';
    }
    if (res && res.getMonth() === 12 && HDate.isLeapYear(res.getFullYear()) && m === 12) note = (note ? note + ' ' : '') + 'בשנה זו יש שני אדרים – נבחר אדר א׳. אם הכוונה לאדר ב׳, בחר "אדר ב׳".';
  }
  const day = Math.min(d, dim);
  return (
    <Sheet open={open} onClose={onClose} title="בחירת תאריך עברי">
      <div class="field"><span class="lbl">השנה לפי</span>
        <Seg value={mode} onChange={setMode} options={[['heb', 'שנה עברית'], ['greg', 'שנה לועזית'], ...(agoLabel ? [['ago', 'מספר שנים'] as [string, string]] : [])] as any} />
      </div>
      <div class="row">
        <label class="field grow"><span class="lbl">יום</span>
          <select class="input" value={day} onChange={e => setD(+(e.target as HTMLSelectElement).value)}>
            {Array.from({ length: dim }, (_, i) => <option value={i + 1}>{gem(i + 1)}</option>)}
          </select>
        </label>
        <label class="field grow"><span class="lbl">חודש</span>
          <select class="input" value={mode === 'heb' ? (monthList.includes(m) ? m : (m === 13 ? 12 : monthList[0])) : m} onChange={e => setM(+(e.target as HTMLSelectElement).value)}>
            {monthList.map(mm => <option value={mm}>{mode === 'heb' ? hebMonthName(mm, y) : hebMonthGeneric(mm)}</option>)}
          </select>
        </label>
        {mode === 'heb' && <label class="field grow"><span class="lbl">שנה</span>
          <input class="input" type="number" min={3762} max={6500} value={y} onInput={e => { const v = +(e.target as HTMLInputElement).value; if (v > 3761 && v < 6500) setY(v); }} />
        </label>}
        {mode === 'greg' && <label class="field grow"><span class="lbl">שנה לועזית</span>
          <input class="input" type="number" inputMode="numeric" min={1} max={2739} value={gy} data-greg-year onInput={e => { const v = +(e.target as HTMLInputElement).value; if (v > 0 && v < 2740) setGy(v); }} />
        </label>}
        {mode === 'ago' && <label class="field grow"><span class="lbl">{agoLabel}</span>
          <input class="input" type="number" inputMode="numeric" min={0} max={149} value={ago} data-ago-heb onInput={e => setAgo((e.target as HTMLInputElement).value)} />
        </label>}
      </div>
      {mode === 'heb' && <div class="faint">{gem(y)} {HDate.isLeapYear(y) ? '· שנה מעוברת' : '· שנה פשוטה'}</div>}
      {mode === 'ago' && !ago && <div class="faint">הזן {agoLabel} כפי שהוא היום (לפי התאריך העברי) – השנה העברית תחושב לבד.</div>}
      {choices.length > 1 && <div class="field"><span class="lbl">התאריך חל פעמיים בשנת {gy}</span>
        <Seg value={String(alt)} onChange={v => setAlt(+v)} options={choices.map((c, i) => [String(i), fmtGreg(c.greg())]) as any} />
      </div>}
      {res && <p>= <b>{formatHeb(res)}</b> · {fmtGreg(res.greg(), { weekday: true })}</p>}
      {note && <p class="warn-text" data-date-note>{note}</p>}
      <div class="row" style={{ justifyContent: 'flex-end' }}>
        <button class="btn ghost" onClick={onClose}>ביטול</button>
        <button class="btn" disabled={!res} onClick={() => res && onPick(res)}>בחירה</button>
      </div>
    </Sheet>
  );
}

export function useTick(ms = 30000) {
  const [, set] = useState(0);
  useEffect(() => { const t = setInterval(() => set(x => x + 1), ms); return () => clearInterval(t); }, [ms]);
}

/** Empty state; `actions` turn it into a starting point (e.g. "add the first …"). */
export function Empty({ children, actions }: { children: ComponentChildren; actions?: { label: string; to?: string; onClick?: () => void; secondary?: boolean }[] }) {
  return <div class="empty">{children}{actions?.length ? <div class="row wrap empty-actions">{actions.map(a => a.to
    ? <a class={`btn small ${a.secondary ? 'secondary' : ''}`} href={'#' + a.to}>{a.label}</a>
    : <button class={`btn small ${a.secondary ? 'secondary' : ''}`} onClick={a.onClick}>{a.label}</button>)}</div> : null}</div>;
}

export function priorityLabel(p: number) { return ['נמוכה', 'רגילה', 'גבוהה', 'דחופה'][p] ?? 'רגילה'; }
export function priorityClass(p: number) { return ['', '', 'accent', 'danger'][p] ?? ''; }

export function alertLabel(min: number): string {
  if (min === 0) return 'בזמן';
  if (min < 60) return `${min} דק׳ לפני`;
  if (min < 1440) return `${min / 60} שע׳ לפני`;
  if (min % 10080 === 0) return `${min / 10080} שב׳ לפני`;
  return `${Math.round(min / 1440)} ימים לפני`;
}
export const ALERT_OPTIONS = [0, 5, 10, 15, 30, 60, 120, 180, 1440, 2880, 10080];

export function AlertsEditor({ value, onChange, options = ALERT_OPTIONS, labelFn = alertLabel }: { value: number[]; onChange: (v: number[]) => void; options?: number[]; labelFn?: (n: number) => string }) {
  return (
    <div class="chips" role="group">
      {options.map(o => (
        <button type="button" class="chip" aria-pressed={value.includes(o)} onClick={() => onChange(value.includes(o) ? value.filter(x => x !== o) : [...value, o].sort((a, b) => a - b))}>
          {labelFn(o)}
        </button>
      ))}
    </div>
  );
}

/**
 * Swipeable list row (touch). Swipe right → `onRight` (e.g. complete), swipe left → `onLeft` (e.g. postpone).
 * Buttons inside the row keep working; vertical scrolling is never captured.
 */
export function SwipeRow({ children, onRight, onLeft, rightLabel = '✓ בוצע', leftLabel = 'למחר ⏭' }: { children: ComponentChildren; onRight?: () => void; onLeft?: () => void; rightLabel?: string; leftLabel?: string }) {
  const [dx, setDx] = useState(0);
  const st = useRef<{ x: number; y: number; lock: '' | 'h' | 'v' } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const start = (e: TouchEvent) => { st.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, lock: '' }; };
    const move = (e: TouchEvent) => {
      const s = st.current; if (!s) return;
      const mx = e.touches[0].clientX - s.x, my = e.touches[0].clientY - s.y;
      if (!s.lock && (Math.abs(mx) > 8 || Math.abs(my) > 8)) s.lock = Math.abs(mx) > Math.abs(my) * 1.3 ? 'h' : 'v';
      if (s.lock === 'h') { e.preventDefault(); e.stopPropagation(); setDx(Math.max(-140, Math.min(140, mx))); }
    };
    const end = (e: TouchEvent) => {
      const s = st.current; st.current = null;
      if (s?.lock === 'h') { e.stopPropagation(); }
      setDx(d => {
        if (d > 80 && onRight) { navigator.vibrate?.(10); setTimeout(onRight, 0); }
        else if (d < -80 && onLeft) { navigator.vibrate?.(10); setTimeout(onLeft, 0); }
        return 0;
      });
    };
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    return () => { el.removeEventListener('touchstart', start); el.removeEventListener('touchmove', move); el.removeEventListener('touchend', end); el.removeEventListener('touchcancel', end); };
  }, [onRight, onLeft]);
  return (
    <div class="swipe-row" ref={ref}>
      {dx !== 0 && <div class={`swipe-bg ${dx > 0 ? 'right' : 'left'}`}><span>{dx > 0 ? rightLabel : leftLabel}</span></div>}
      <div class="swipe-fg" style={{ transform: dx ? `translateX(${dx}px)` : undefined, transition: dx ? 'none' : 'transform .2s' }}>{children}</div>
    </div>
  );
}

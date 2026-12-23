// Calendar view components: month grid (multi-day bars, heat map, Shabbat row, long-press menu),
// year overview, and the time grid used by the 1-day and 3-day views (drag to move/resize, pinch to zoom).
import { useEffect, useRef, useState } from 'preact/hooks';
import { HDate } from '@hebcal/core';
import type { Instance } from '../data/agenda';
import { occurrenceView, editAll, editOne, shiftDay } from '../data/eventEdit';
import type { CalEvent } from '../data/types';
import { events, saveEvent, settings, saveSettings, showToast, uid, currentPlace } from '../data/store';
import { dayKey, fromDayKey, addDays, formatHeb, gem, GREG_MONTHS, HEB_WEEKDAYS, HEB_WEEKDAYS_SHORT, hebMonthName, daysInHebMonth, hebMonthsOfYear } from '../engine/hebrew';
import { jewishRange } from '../engine/jewish';
import { fmtGreg, fmtTime, nav, chooseDialog } from '../ui/ui';

const deviceTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
const pad = (n: number) => String(n).padStart(2, '0');
const personal = (i: Instance) => i.kind !== 'jewish' && i.kind !== 'times';

/** Long-press (or right-click) helper returning handlers for an element. */
export function useLongPress(onLong: () => void, onClick?: () => void, ms = 450) {
  const t = useRef<number | undefined>(undefined);
  const fired = useRef(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const clear = () => { clearTimeout(t.current); t.current = undefined; };
  return {
    onPointerDown: (e: PointerEvent) => {
      fired.current = false; start.current = { x: e.clientX, y: e.clientY };
      clear();
      t.current = window.setTimeout(() => { fired.current = true; navigator.vibrate?.(15); onLong(); }, ms);
    },
    onPointerMove: (e: PointerEvent) => { if (start.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 10) clear(); },
    onPointerUp: () => clear(),
    onPointerCancel: () => clear(),
    onContextMenu: (e: Event) => { e.preventDefault(); clear(); fired.current = true; onLong(); },
    onClick: (e: Event) => { if (fired.current) { e.preventDefault(); fired.current = false; return; } onClick?.(); },
  };
}

export async function dayMenu(day: string) {
  const d = fromDayKey(day);
  const id = await chooseDialog(`${fmtGreg(d, { weekday: true })} · ${formatHeb(new HDate(d))}`, [
    { id: 'quick', label: '⚡ הוספה מהירה ליום זה' },
    { id: 'event', label: 'אירוע חדש' },
    { id: 'task', label: 'משימה חדשה' },
    { id: 'special', label: 'יום הולדת / אזכרה בתאריך זה' },
    { id: 'zmanim', label: 'זמני היום של התאריך' },
    { id: 'free', label: 'מתי אני פנוי? (חלונות זמן פנויים)' },
    { id: 'day', label: 'פרטי היום המלאים' },
    { id: 'share', label: 'שיתוף כרטיס של היום' },
  ]);
  if (id === 'quick') nav(`/quick?date=${day}`);
  else if (id === 'event') nav(`/event/new?date=${day}`);
  else if (id === 'task') nav(`/task/new?date=${day}`);
  else if (id === 'special') nav(`/special/new?kind=birthday&date=${day}`);
  else if (id === 'zmanim') nav(`/zmanim?date=${day}`);
  else if (id === 'free') nav('/free');
  else if (id === 'day') nav(`/day/${day}`);
  else if (id === 'share') { const { shareDayCard } = await import('../services/shareCard'); shareDayCard(day); }
}

// ---------------------------------------------------------------------------------------------- Month
/**
 * Month-grid gestures (touch and mouse):
 *  - long-press an event title, then drag it to another day → move the event;
 *  - long-press a day, then drag across days → create a multi-day event for that range;
 *  - long-press a day and release without moving → day actions menu.
 * While a gesture is active the page does not scroll (it auto-scrolls near the top/bottom edge instead).
 */
function useMonthGestures(ref: { current: HTMLElement | null }, h: { onMenu: (k: string) => void; onRange: (a: string, b: string) => void; onMove: (id: string, occ: string | undefined, from: string, to: string) => void }) {
  const hr = useRef(h); hr.current = h;
  useEffect(() => {
    const grid = ref.current; if (!grid) return;
    type St = { x: number; y: number; day: string; ev?: { id: string; occ?: string; title: string; color: string }; timer: number; active: boolean; cur: string; ghost?: HTMLElement; w: number; h: number; y0: number };
    let st: St | null = null, suppress = false, lastTouch = 0, scrollRaf = 0, lastY = 0;
    const dayAt = (x: number, y: number) => (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>('[data-day]')?.dataset.day;
    const clearMarks = () => grid.querySelectorAll('.in-range,.drop-target,.drag-src').forEach(e => e.classList.remove('in-range', 'drop-target', 'drag-src'));
    const mark = () => {
      if (!st) return;
      clearMarks();
      if (st.ev) {
        grid.querySelector(`[data-day="${st.day}"]`)?.classList.add('drag-src');
        if (st.cur !== st.day) grid.querySelector(`[data-day="${st.cur}"]`)?.classList.add('drop-target');
      } else {
        const [a, b] = st.day < st.cur ? [st.day, st.cur] : [st.cur, st.day];
        grid.querySelectorAll<HTMLElement>('[data-day]').forEach(e => { const k = e.dataset.day!; if (k >= a && k <= b) e.classList.add('in-range'); });
      }
    };
    const autoScroll = () => {
      cancelAnimationFrame(scrollRaf);
      if (!st?.active) return;
      const edge = 90, dy = lastY < edge + 120 ? -12 : lastY > window.innerHeight - edge ? 12 : 0;
      if (dy) { window.scrollBy(0, dy); scrollRaf = requestAnimationFrame(autoScroll); }
    };
    const start = (x: number, y: number, target: HTMLElement) => {
      const dayEl = target.closest<HTMLElement>('[data-day]'); if (!dayEl) return;
      const evEl = target.closest<HTMLElement>('.ev[data-ev]');
      st = { x, y, day: dayEl.dataset.day!, cur: dayEl.dataset.day!, active: false, timer: 0, w: dayEl.offsetWidth, h: dayEl.offsetHeight, y0: y + window.scrollY,
        ev: evEl ? { id: evEl.dataset.ev!, occ: evEl.dataset.occ || undefined, title: evEl.textContent || '', color: evEl.style.background } : undefined };
      st.timer = window.setTimeout(() => {
        if (!st) return;
        st.active = true; navigator.vibrate?.(15);
        document.body.dataset.tgActive = '1';
        if (st.ev) {
          const g = document.createElement('div');
          g.className = 'drag-ghost'; g.textContent = st.ev.title; g.style.background = st.ev.color || 'var(--primary)';
          document.body.appendChild(g); st.ghost = g; place(st.x, st.y);
        }
        mark();
      }, 420);
    };
    const place = (x: number, y: number) => { if (st?.ghost) { st.ghost.style.left = `${x}px`; st.ghost.style.top = `${y - 28}px`; } };
    const move = (x: number, y: number, e: Event) => {
      if (!st) return;
      if (!st.active) { if (Math.hypot(x - st.x, y - st.y) > 10) { clearTimeout(st.timer); st = null; } return; }
      e.preventDefault();
      lastY = y; place(x, y);
      let k = dayAt(x, y);
      // A finger resting near the edge of a day drifts over the border by itself. Another day counts only after a clear
      // move – half a cell from where the press began – so a long press on one day never becomes two days.
      if (k && st.cur === st.day && k !== st.day && Math.abs(x - st.x) < st.w * 0.5 && Math.abs(y + window.scrollY - st.y0) < st.h * 0.5) k = st.day;
      if (k && k !== st.cur) { st.cur = k; mark(); }
      autoScroll();
    };
    const end = () => {
      if (!st) return;
      clearTimeout(st.timer); cancelAnimationFrame(scrollRaf);
      const s0 = st; st = null;
      delete document.body.dataset.tgActive;
      s0.ghost?.remove(); clearMarks();
      if (!s0.active) return;
      suppress = true; setTimeout(() => { suppress = false; }, 400);
      if (s0.ev) { if (s0.cur !== s0.day) hr.current.onMove(s0.ev.id, s0.ev.occ, s0.day, s0.cur); }
      else if (s0.cur !== s0.day) hr.current.onRange(s0.day < s0.cur ? s0.day : s0.cur, s0.day < s0.cur ? s0.cur : s0.day);
      else hr.current.onMenu(s0.day);
    };
    const ts = (e: TouchEvent) => { lastTouch = Date.now(); if (e.touches.length !== 1) { if (st) { clearTimeout(st.timer); if (!st.active) st = null; } return; } start(e.touches[0].clientX, e.touches[0].clientY, e.target as HTMLElement); };
    const tm = (e: TouchEvent) => move(e.touches[0].clientX, e.touches[0].clientY, e);
    const md = (e: MouseEvent) => { if (e.button !== 0 || Date.now() - lastTouch < 800) return; start(e.clientX, e.clientY, e.target as HTMLElement); window.addEventListener('mousemove', mm); window.addEventListener('mouseup', mu); };
    const mm = (e: MouseEvent) => move(e.clientX, e.clientY, e);
    const mu = () => { window.removeEventListener('mousemove', mm); window.removeEventListener('mouseup', mu); end(); };
    const click = (e: Event) => { if (suppress) { e.stopPropagation(); e.preventDefault(); suppress = false; } };
    const ctx = (e: MouseEvent) => { const k = (e.target as HTMLElement).closest<HTMLElement>('[data-day]')?.dataset.day; if (k) { e.preventDefault(); if (st) { clearTimeout(st.timer); st = null; } hr.current.onMenu(k); } };
    grid.addEventListener('touchstart', ts, { passive: true });
    grid.addEventListener('touchmove', tm, { passive: false });
    grid.addEventListener('touchend', end);
    grid.addEventListener('touchcancel', end);
    grid.addEventListener('mousedown', md);
    grid.addEventListener('click', click, true);
    grid.addEventListener('contextmenu', ctx);
    return () => {
      grid.removeEventListener('touchstart', ts); grid.removeEventListener('touchmove', tm); grid.removeEventListener('touchend', end); grid.removeEventListener('touchcancel', end);
      grid.removeEventListener('mousedown', md); grid.removeEventListener('click', click, true); grid.removeEventListener('contextmenu', ctx);
      window.removeEventListener('mousemove', mm); window.removeEventListener('mouseup', mu);
    };
  }, []);
}

/** First day (YYYY-MM-DD) of the Gregorian or Hebrew month containing `k`. */
export function monthStartOf(k: string, basis: 'greg' | 'heb'): string {
  const d = fromDayKey(k);
  if (basis === 'greg') return dayKey(new Date(d.getFullYear(), d.getMonth(), 1, 12));
  const h = new HDate(d);
  return dayKey(new HDate(1, h.getMonth(), h.getFullYear()).greg());
}
/** Last day of the month containing `k`. */
export function monthEndOf(k: string, basis: 'greg' | 'heb'): string {
  const d = fromDayKey(k);
  if (basis === 'greg') return dayKey(new Date(d.getFullYear(), d.getMonth() + 1, 0, 12));
  const h = new HDate(d);
  return dayKey(new HDate(daysInHebMonth(h.getMonth(), h.getFullYear()), h.getMonth(), h.getFullYear()).greg());
}
/** First day of the month `n` months after the month containing `k` (n may be negative). */
export function addMonthsKey(k: string, n: number, basis: 'greg' | 'heb'): string {
  if (basis === 'greg') { const d = fromDayKey(k); return dayKey(new Date(d.getFullYear(), d.getMonth() + n, 1, 12)); }
  let cur = monthStartOf(k, basis);
  for (let i = 0; i < Math.abs(n); i++) cur = n > 0 ? dayKey(addDays(fromDayKey(monthEndOf(cur, basis)), 1)) : monthStartOf(dayKey(addDays(fromDayKey(cur), -1)), basis);
  return cur;
}
/** "נובמבר 2026" / "חשון תשפ״ז" plus the other calendar's months as a subtitle. */
export function monthTitle(k: string, basis: 'greg' | 'heb'): { title: string; subtitle: string } {
  const first = fromDayKey(monthStartOf(k, basis)), last = fromDayKey(monthEndOf(k, basis));
  if (basis === 'heb') {
    const h = new HDate(first);
    return { title: `${hebMonthName(h.getMonth(), h.getFullYear())} ${gem(h.getFullYear())}`, subtitle: `${GREG_MONTHS[first.getMonth()]}${first.getMonth() !== last.getMonth() ? '–' + GREG_MONTHS[last.getMonth()] : ''} ${last.getFullYear()}` };
  }
  const h1 = new HDate(first), h2 = new HDate(last);
  return { title: `${GREG_MONTHS[first.getMonth()]} ${first.getFullYear()}`, subtitle: h1.getMonth() === h2.getMonth() ? `${hebMonthName(h1.getMonth(), h1.getFullYear())} ${gem(h1.getFullYear())}` : `${hebMonthName(h1.getMonth(), h1.getFullYear())}–${hebMonthName(h2.getMonth(), h2.getFullYear())} ${gem(h2.getFullYear())}` };
}

function ShabbatRow({ week, ag }: { week: string[]; ag: Map<string, Instance[]> }) {
  if (!settings.value.layers.shabbatRow) return null;
  const fri = week.find(k => fromDayKey(k).getDay() === 5), sat = week.find(k => fromDayKey(k).getDay() === 6);
  const fItems = fri ? ag.get(fri) ?? [] : [], sItems = sat ? ag.get(sat) ?? [] : [];
  const candles = fItems.find(i => i.jewish?.timeKind === 'candles');
  const hav = sItems.find(i => i.jewish?.timeKind === 'havdalah');
  const parsha = sItems.find(i => i.jewish?.category === 'parsha')?.title ?? sItems.find(i => i.jewish?.category === 'special')?.title;
  if (!candles && !hav && !parsha) return null;
  return (
    <div class="shabbat-row" role="note">
      {parsha && <span class="p">{parsha.replace(/^פרשת /, '')}</span>}
      {candles && <span>🕯 <b class="num">{fmtTime(candles.start)}</b></span>}
      {hav && <span>✨ <b class="num">{fmtTime(hav.start)}</b></span>}
    </div>
  );
}

/** Titles that fit in a cell of the given height (titles mode), 3 in dots mode. */
export function titlesFor(cellH: number): number {
  if (settings.value.monthCells === 'dots') return 3;
  if (settings.value.calendarCompact !== false) return cellH ? Math.max(2, Math.min(7, Math.floor((cellH - 20) / 15))) : 4; // ~1.4 lines per title
  if (!cellH) return 4;
  return Math.max(1, Math.min(6, Math.floor((cellH - 22) / 13)));
}

/**
 * Month grid. In paged mode `cells` is one month; in continuous mode (`continuous`) it is many weeks and a
 * month label row is inserted before the week that contains each month's first day.
 */
export function MonthGrid({ cells, ag, sel, today, onSel, hebFirst, basisMonth, basis, cellH = 0, continuous = false, onRange, onMoveEvent }: { cells: string[]; ag: Map<string, Instance[]>; sel: string; today: string; onSel: (k: string) => void; weekStart?: number; hebFirst: boolean; basisMonth: number; basis: 'greg' | 'heb'; cellH?: number; continuous?: boolean; onRange?: (a: string, b: string) => void; onMoveEvent?: (id: string, occ: string | undefined, from: string, to: string) => void }) {
  const s = settings.value;
  const gridRef = useRef<HTMLDivElement>(null);
  useMonthGestures(gridRef, { onMenu: k => dayMenu(k), onRange: (a, b) => onRange?.(a, b), onMove: (id, occ, f, to) => onMoveEvent?.(id, occ, f, to) });
  const tw = new Set<string>();
  { const td = fromDayKey(today); const ws = addDays(td, -((td.getDay() - s.weekStart + 7) % 7)); for (let i = 0; i < 7; i++) tw.add(dayKey(addDays(ws, i))); }
  const maxCount = Math.max(1, ...cells.map(k => (ag.get(k) ?? []).filter(personal).length));
  const weeks: string[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  const maxTitles = titlesFor(cellH);
  const style = cellH ? { '--cell-h': `${cellH}px` } as any : undefined;
  return (
    <div ref={gridRef} class={`month ${s.monthCells === 'dots' ? 'dots-mode' : 'titles-mode'} ${continuous ? 'continuous' : ''} ${s.calendarCompact !== false ? 'compact' : ''}`} role="group" aria-label="לוח חודשי" style={style}>
      {weeks.map(week => {
        const first = continuous ? week.find(k => monthStartOf(k, basis) === k) : undefined;
        const mt = first ? monthTitle(first, basis) : null;
        return (
          <>
            {mt && <div class="month-label" data-mstart={first}><b>{mt.title}</b><span>{mt.subtitle}</span></div>}
            {week.map(k => <DayCell k={k} items={ag.get(k) ?? []} sel={sel} today={today} onSel={onSel} hebFirst={hebFirst} basis={basis} basisMonth={continuous ? -1 : basisMonth} maxCount={maxCount} heat={!!s.layers.heatmap} maxTitles={maxTitles} thisWeek={tw.has(k)} />)}
            <ShabbatRow week={week} ag={ag} />
          </>
        );
      })}
    </div>
  );
}

function DayCell({ k, items, sel, today, onSel, hebFirst, basis, basisMonth, maxCount, heat, maxTitles, thisWeek }: { k: string; items: Instance[]; sel: string; today: string; onSel: (k: string) => void; hebFirst: boolean; basis: 'greg' | 'heb'; basisMonth: number; maxCount: number; heat: boolean; maxTitles: number; thisWeek: boolean }) {
  const d = fromDayKey(k);
  const h = new HDate(d);
  const other = basisMonth >= 0 && (basis === 'heb' ? h.getMonth() !== basisMonth : d.getMonth() !== basisMonth);
  const chag = items.some(i => i.jewish?.yomTov);
  const shab = d.getDay() === 6;
  const visible = items.filter(i => i.kind !== 'times');
  // multi-day events first (stable order keeps bars aligned across days), then the rest
  visible.sort((a, b) => (a.span && a.span !== 'single' ? 0 : 1) - (b.span && b.span !== 'single' ? 0 : 1));
  const count = items.filter(personal).length;
  const label = `${fmtGreg(d, { weekday: true })}, ${formatHeb(h)}${items.length ? `, ${items.length} פריטים` : ''}`;
  const style = heat && count ? { boxShadow: `inset 0 0 0 999px color-mix(in srgb, var(--primary) ${Math.round(8 + 42 * count / maxCount)}%, transparent)` } : undefined;
  return (
    <button data-day={k} class={`day ${thisWeek ? 'this-week' : ''} ${other ? 'other' : ''} ${k === today ? 'today' : ''} ${k === sel ? 'sel' : ''} ${chag ? 'chag' : shab ? 'shab' : ''}`} onClick={() => onSel(k)} onDblClick={() => nav(`/event/new?date=${k}`)} aria-label={label} aria-pressed={k === sel} style={style}>
      <div class="n">
        <span class="p">{hebFirst ? gem(h.getDate()) : d.getDate()}</span>
        <span class="s">{hebFirst ? d.getDate() : gem(h.getDate())}</span>
      </div>
      {visible.slice(0, maxTitles).map(i => {
        const spanCls = i.span && i.span !== 'single' ? `span span-${i.span}` : '';
        const showTitle = !i.span || i.span === 'single' || i.span === 'start' || d.getDay() === settings.value.weekStart;
        const movable = i.kind === 'event' && !i.readOnly && i.refId;
        return <div data-ev={movable ? i.refId : undefined} data-occ={movable ? i.occurrence : undefined} class={`ev ${i.kind === 'jewish' ? 'soft' : ''} ${spanCls}`} style={i.kind === 'jewish' ? { borderInlineStartColor: i.color } : { background: i.color }} title={i.title}>{showTitle ? (settings.value.calendarCompact !== false && i.kind === 'jewish' ? i.title.replace(/^פרשת /, '') : i.title) : ' '}</div>;
      })}
      {visible.length > maxTitles && <div class="more">+{visible.length - maxTitles}</div>}
      <div class="dots">{visible.slice(0, 5).map(i => <span class="dot" style={{ background: i.color }} />)}</div>
    </button>
  );
}

// ---------------------------------------------------------------------------------------------- Year
export function YearView({ year, basis, ag, today, onPickMonth, onPickDay }: { year: number; basis: 'greg' | 'heb'; ag: Map<string, Instance[]>; today: string; onPickMonth: (k: string) => void; onPickDay: (k: string) => void }) {
  const s = settings.value;
  const months: { key: string; title: string; days: string[]; lead: number }[] = [];
  if (basis === 'greg') {
    for (let m = 0; m < 12; m++) {
      const first = new Date(year, m, 1, 12);
      const n = new Date(year, m + 1, 0).getDate();
      months.push({ key: dayKey(first), title: GREG_MONTHS[m], days: Array.from({ length: n }, (_, i) => dayKey(new Date(year, m, i + 1, 12))), lead: (first.getDay() - s.weekStart + 7) % 7 });
    }
  } else {
    for (const m of hebMonthsOfYear(year)) {
      const n = daysInHebMonth(m, year);
      const first = new HDate(1, m, year).greg();
      months.push({ key: dayKey(first), title: hebMonthName(m, year), days: Array.from({ length: n }, (_, i) => dayKey(new HDate(i + 1, m, year).greg())), lead: (first.getDay() - s.weekStart + 7) % 7 });
    }
  }
  const maxCount = Math.max(1, ...[...ag.values()].map(a => a.filter(personal).length));
  return (
    <div class="year-grid">
      {months.map(mo => (
        <div class="mini-month">
          <button class="mini-title" onClick={() => onPickMonth(mo.key)}>{mo.title}</button>
          <div class="mini-days">
            {Array.from({ length: mo.lead }, () => <span />)}
            {mo.days.map(k => {
              const items = ag.get(k) ?? [];
              const c = items.filter(personal).length;
              const chag = items.some(i => i.jewish?.yomTov || i.jewish?.category === 'torah' || i.jewish?.category === 'rabbinic' || i.jewish?.category === 'fast');
              const d = fromDayKey(k);
              const label = basis === 'greg' ? String(d.getDate()) : gem(new HDate(d).getDate());
              return (
                <button class={`md ${k === today ? 'today' : ''} ${chag ? 'chag' : ''} ${d.getDay() === 6 ? 'shab' : ''}`} onClick={() => onPickDay(k)}
                  aria-label={`${fmtGreg(d)}${c ? `, ${c} פריטים` : ''}`}
                  style={c ? { background: `color-mix(in srgb, var(--primary) ${Math.round(15 + 55 * c / maxCount)}%, transparent)`, color: c / maxCount > 0.5 ? 'var(--on-primary)' : undefined } : undefined}>
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------- Time grid
interface Drag { key: string; mode: 'move' | 'resize'; startY: number; startX: number; dMin: number; dDay: number; inst: Instance }

export function TimeGrid({ days, ag, today }: { days: string[]; ag: Map<string, Instance[]>; today: string }) {
  const s = settings.value;
  const [hourH, setHourH] = useState(s.dayHourHeight || 52);
  const [drag, setDrag] = useState<Drag | null>(null);
  const lastDrag = useRef(0);
  const gridRef = useRef<HTMLDivElement>(null);
  const pinch = useRef<{ d0: number; h0: number } | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const lpTimer = useRef<number | undefined>(undefined);
  const pending = useRef<{ inst: Instance; mode: 'move' | 'resize'; x: number; y: number; id: number } | null>(null);
  const [nowMin, setNowMin] = useState(() => { const n = new Date(); return n.getHours() * 60 + n.getMinutes(); });
  useEffect(() => { const t = setInterval(() => { const n = new Date(); setNowMin(n.getHours() * 60 + n.getMinutes()); }, 60000); return () => clearInterval(t); }, []);
  // While dragging or pinching, stop the page from scrolling (non-passive touchmove keeps the gesture ours).
  const activeRef = useRef(false);
  activeRef.current = !!drag || !!pinch.current || pointers.current.size > 1;
  document.body.dataset.tgActive = activeRef.current ? '1' : '';
  useEffect(() => {
    const el = gridRef.current;
    if (!el) return;
    const tm = (e: TouchEvent) => { if (activeRef.current || e.touches.length > 1 || pending.current) { if (e.cancelable && (activeRef.current || e.touches.length > 1)) e.preventDefault(); } };
    el.addEventListener('touchmove', tm, { passive: false });
    return () => el.removeEventListener('touchmove', tm);
  }, []);
  // scroll to ~1 hour before now (or 07:00) on first render
  useEffect(() => {
    const el = gridRef.current;
    if (!el) return;
    const target = days.includes(today) ? Math.max(0, nowMin - 60) : 7 * 60;
    const top = el.getBoundingClientRect().top + window.scrollY + target / 60 * hourH - 120;
    window.scrollTo({ top: Math.max(0, top) });
  }, [days.join()]);

  const allDay = days.map(k => (ag.get(k) ?? []).filter(i => i.allDay || i.kind === 'times' || !i.start));
  const timed = days.map(k => (ag.get(k) ?? []).filter(i => !i.allDay && i.kind !== 'times' && i.start));
  const minutesOf = (d?: Date) => d ? d.getHours() * 60 + d.getMinutes() : 0;
  /** End as minutes of the start's day: exactly 00:00 of the next day is 24:00, not 0. */
  const endMinutes = (i: Instance) => i.end && i.start && i.end > i.start && i.end.getDate() !== i.start.getDate() ? 1440 : minutesOf(i.end);
  const snap = (m: number) => Math.round(m / 15) * 15;
  const colW = () => (gridRef.current?.querySelector('.tg-col') as HTMLElement | null)?.offsetWidth ?? 100;

  // --- pinch zoom ---
  const onPointerDown = (e: PointerEvent) => {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      clearTimeout(lpTimer.current); pending.current = null;
      const [a, b] = [...pointers.current.values()];
      pinch.current = { d0: Math.abs(a.y - b.y) || 1, h0: hourH };
    }
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && pointers.current.size === 2) {
      e.preventDefault();
      const [a, b] = [...pointers.current.values()];
      const d = Math.abs(a.y - b.y) || 1;
      setHourH(Math.round(Math.max(28, Math.min(160, pinch.current.h0 * d / pinch.current.d0))));
      return;
    }
    if (pending.current && Math.hypot(e.clientX - pending.current.x, e.clientY - pending.current.y) > 8 && !drag) { clearTimeout(lpTimer.current); pending.current = null; }
    if (drag) {
      e.preventDefault();
      const dMin = snap((e.clientY - drag.startY) / hourH * 60);
      const rtl = getComputedStyle(gridRef.current!).direction === 'rtl';
      const dDay = days.length > 1 ? Math.round((e.clientX - drag.startX) / colW()) * (rtl ? -1 : 1) : 0;
      setDrag({ ...drag, dMin, dDay: drag.mode === 'move' ? dDay : 0 });
    }
  };
  const onPointerUp = (e: PointerEvent) => {
    pointers.current.delete(e.pointerId);
    clearTimeout(lpTimer.current);
    pending.current = null;
    if (pinch.current && pointers.current.size < 2) { pinch.current = null; saveSettings({ dayHourHeight: hourH }); }
    if (drag) { const d = drag; lastDrag.current = Date.now(); setDrag(null); if (d.dMin || d.dDay) applyDrag(d); }
  };
  const startBlock = (e: PointerEvent, inst: Instance, mode: 'move' | 'resize') => {
    if (inst.kind !== 'event' || inst.readOnly) return;
    e.stopPropagation();
    onPointerDown(e);
    pending.current = { inst, mode, x: e.clientX, y: e.clientY, id: e.pointerId };
    clearTimeout(lpTimer.current);
    const delay = mode === 'resize' ? 120 : 380;
    lpTimer.current = window.setTimeout(() => {
      const p = pending.current; if (!p) return;
      navigator.vibrate?.(12);
      try { (e.target as HTMLElement).setPointerCapture?.(p.id); } catch { /* ignore */ }
      setDrag({ key: p.inst.key, mode: p.mode, startY: p.y, startX: p.x, dMin: 0, dDay: 0, inst: p.inst });
    }, delay);
  };

  async function applyDrag(d: Drag) {
    const e = events.value.find(x => x.id === d.inst.refId);
    if (!e || !d.inst.start || !d.inst.end) return;
    const toHM = (m: number) => `${pad(Math.floor(((m % 1440) + 1440) % 1440 / 60))}:${pad(((m % 60) + 60) % 60)}`;
    let sMin = minutesOf(d.inst.start), eMin = endMinutes(d.inst);
    if (d.mode === 'move') { sMin += d.dMin; eMin += d.dMin; } else eMin = Math.max(sMin + 15, eMin + d.dMin);
    if (sMin < 0 || eMin > 24 * 60) { showToast('לא ניתן להזיז אל מחוץ ליום', 'error'); return; }
    const occ = d.inst.occurrence!;
    const newDay = dayKey(addDays(fromDayKey(occ), d.dDay));
    const toMidnight = endMinutes(d.inst) === 1440;
    if (eMin === 1440 && !toMidnight) eMin = 1439;           // stay inside the day
    const startT = toHM(sMin), endT = toHM(eMin);
    const series = e.recurrence.freq !== 'none';
    const base = series ? occurrenceView(e, occ) : e;
    const next: CalEvent = { ...base, date: newDay, endDate: shiftDay(newDay, eMin >= 1440 ? 1 : 0), startTime: startT, endTime: endT };
    if (d.dMin) delete next.zman;                             // moved to a fixed hour
    if (series) {
      const scope = await chooseDialog('אירוע חוזר – מה לשנות?', [{ id: 'one', label: 'מופע זה בלבד' }, { id: 'all', label: 'כל הסדרה' }]);
      if (!scope) return;
      if (scope === 'all') await saveEvent(editAll(e, occ, base, next));
      else {
        const r = editOne(e, occ, base, next, uid());
        await saveEvent(r.series);
        if (r.single) await saveEvent(r.single);
      }
    } else await saveEvent(next);
    showToast(`הועבר ל-${startT}–${endT}${newDay !== occ ? ' · ' + fmtGreg(fromDayKey(newDay), { year: false }) : ''}`, 'ok');
  }

  const hours = Array.from({ length: 24 }, (_, h) => h);
  return (
    <div class="tg" style={{ ['--hh' as any]: `${hourH}px` }}>
      <div class="tg-head" style={{ gridTemplateColumns: `44px repeat(${days.length}, minmax(0, 1fr))` }}>
        <span />
        {days.map(k => {
          const d = fromDayKey(k);
          return <button class={`tg-dh ${k === today ? 'today' : ''}`} onClick={() => nav(`/day/${k}`)}><b>{HEB_WEEKDAYS[d.getDay()]} {d.getDate()}/{d.getMonth() + 1}</b><span class="faint">{formatHeb(new HDate(d), false)}</span></button>;
        })}
      </div>
      {allDay.some(a => a.length) && (
        <div class="tg-allday" style={{ gridTemplateColumns: `44px repeat(${days.length}, minmax(0, 1fr))` }}>
          <span class="faint small">כל היום</span>
          {allDay.map((list, i) => <div>{list.map(it => (
            <a class={`chipev ${it.kind === 'jewish' || it.kind === 'times' ? 'soft' : ''}`} style={{ background: it.kind === 'jewish' || it.kind === 'times' ? undefined : it.color }} href={hrefOf(it)}>
              {it.title}{it.kind === 'times' && it.start ? ` ${fmtTime(it.start)}` : ''}
            </a>
          ))}</div>)}
        </div>
      )}
      <div class="tg-body" ref={gridRef} style={{ gridTemplateColumns: `44px repeat(${days.length}, minmax(0, 1fr))`, touchAction: drag || pinch.current ? 'none' : 'pan-y' }}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
        <div class="tg-hours">{hours.map(h => <div class="tg-h num">{pad(h)}:00</div>)}</div>
        {days.map((k, ci) => (
          <div class="tg-col" onDblClick={(e) => {
            const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
            const m = snap(((e as MouseEvent).clientY - r.top) / hourH * 60);
            nav(`/event/new?date=${k}&time=${pad(Math.floor(m / 60))}:${pad(m % 60)}`);
          }}>
            {hours.map(() => <div class="tg-slot" />)}
            {k === today && <div class="tg-now" style={{ top: `${nowMin / 60 * hourH}px` }} />}
            {layout(timed[ci]).map(({ it, col, cols }) => {
              const isDrag = drag?.key === it.key;
              let top = minutesOf(it.start) / 60 * hourH;
              let height = Math.max(22, (Math.max(15, endMinutes(it) - minutesOf(it.start) || 60)) / 60 * hourH);
              let tx = 0;
              if (isDrag) {
                if (drag!.mode === 'move') { top += drag!.dMin / 60 * hourH; tx = drag!.dDay; } else height = Math.max(hourH / 4, height + drag!.dMin / 60 * hourH);
              }
              const w = 100 / cols;
              return (
                <div class={`tg-ev ${isDrag ? 'dragging' : ''} ${it.kind !== 'event' || it.readOnly ? 'locked' : ''}`}
                  style={{ top: `${top}px`, height: `${height}px`, insetInlineStart: `${col * w}%`, width: `calc(${w}% - 2px)`, background: it.color, transform: tx ? `translateX(calc(${-tx} * 100% * ${cols}))` : undefined }}
                  onPointerDown={(e) => startBlock(e as any, it, 'move')}
                  onClick={() => { if (!drag && Date.now() - lastDrag.current > 500) nav(hrefOf(it).slice(1)); }}
                  role="button" aria-label={`${it.title} ${fmtTime(it.start, deviceTz)}`}>
                  <b>{it.title || '(ללא כותרת)'}</b>
                  <span class="num">{fmtTime(it.start, deviceTz)}{it.end ? '–' + fmtTime(it.end, deviceTz) : ''}</span>
                  {it.kind === 'event' && !it.readOnly && <span class="tg-resize" onPointerDown={(e) => startBlock(e as any, it, 'resize')} aria-hidden="true" />}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <p class="faint center">לחיצה ארוכה על אירוע וגרירה – הזזה · גרירת הפס התחתון – שינוי משך · צביטה בשתי אצבעות – הגדלה/הקטנה</p>
    </div>
  );
}

function hrefOf(i: Instance): string {
  if (i.kind === 'event') return `#/event/${i.refId}?occ=${i.occurrence}`;
  if (i.kind === 'task') return `#/task/${i.refId}`;
  if (['birthday', 'anniversary', 'yahrzeit', 'other'].includes(i.kind)) return `#/special/${i.refId}`;
  if (i.jewish) return `#/holiday/${encodeURIComponent(i.jewish.desc)}?date=${i.day}`;
  return '#/calendar';
}

/** Side-by-side layout for overlapping events (greedy column assignment per overlap cluster). */
function layout(list: Instance[]) {
  const items = list.slice().sort((a, b) => a.start!.getTime() - b.start!.getTime());
  const out: { it: Instance; col: number; cols: number }[] = [];
  let cluster: { it: Instance; col: number; end: number }[] = [];
  let clusterEnd = -1;
  const flush = () => { const cols = Math.max(1, ...cluster.map(c => c.col + 1)); for (const c of cluster) out.push({ it: c.it, col: c.col, cols }); cluster = []; };
  for (const it of items) {
    const s = it.start!.getTime(), e = Math.max(s + 15 * 60000, it.end?.getTime() ?? s + 3600000);
    if (s >= clusterEnd && cluster.length) flush();
    const used = new Set(cluster.filter(c => c.end > s).map(c => c.col));
    let col = 0; while (used.has(col)) col++;
    cluster.push({ it, col, end: e });
    clusterEnd = Math.max(clusterEnd, e);
  }
  if (cluster.length) flush();
  return out;
}

export function shabbatTimesForRange(from: string, to: string) {
  return jewishRange(fromDayKey(from), fromDayKey(to), currentPlace.value, settings.value.zmanim);
}

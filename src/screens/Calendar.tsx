import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { HDate } from '@hebcal/core';
import { settings, events, tasks, specials, categories, currentPlace, now, saveSettings, saveTask, saveEvent, newTask, newEvent, showToast } from '../data/store';
import { parseQuickAdd } from '../engine/quickAdd';
import { moveEventDays } from '../services/moveEvent';
import { saveWeekAsTemplate, applyTemplate } from '../services/weekTemplates';
import { agenda, type Instance } from '../data/agenda';
import { dayKey, fromDayKey, addDays, formatHeb, hebMonthName, gem, GREG_MONTHS, HEB_WEEKDAYS, HEB_WEEKDAYS_SHORT, daysInHebMonth } from '../engine/hebrew';
import { chooseDialog, confirmDialog, TopBar, StickyHead, Seg, Sheet, Toggle, fmtTime, fmtGreg, nav, parseRoute, route, HebDatePicker, Empty, relDay } from '../ui/ui';
import { Icon } from '../ui/icons';
import { SyncBadge } from '../ui/EventNotes';
import { MonthGrid, YearView, TimeGrid, dayMenu, monthStartOf, monthEndOf, addMonthsKey, monthTitle } from './calendarViews';

type View = 'month' | 'week' | 'day' | 'agenda' | 'year' | '3day';
const deviceTz = Intl.DateTimeFormat().resolvedOptions().timeZone;

let basisOverride: { setting: string; basis: 'greg' | 'heb' } | null = null;

export function CalendarScreen() {
  const s = settings.value;
  const { query } = parseRoute(route.value);
  const today = dayKey(now.value);
  const [sel, setSel] = useState<string>(query.date || today);
  const [printOpen, setPrintOpen] = useState(false);
  const [view, setViewState] = useState<View>(s.calendarView);
  // Month basis follows the "primary date" setting; a manual toggle sticks for this session until that setting changes.
  const defBasis: 'greg' | 'heb' = s.dateDisplay === 'hebFirst' ? 'heb' : 'greg';
  const [basis, setBasisState] = useState<'greg' | 'heb'>(basisOverride?.setting === s.dateDisplay ? basisOverride.basis : defBasis);
  const setBasis = (b: 'greg' | 'heb') => {
    basisOverride = { setting: s.dateDisplay, basis: b }; setBasisState(b);
    // keep the selected day in view if it is in the month being looked at, otherwise that month's start
    if (vertical) goMonth(sel >= visMonth && sel <= monthEndOf(visMonth, basis) ? sel : visMonth, b, true);
  };
  const [layersOpen, setLayersOpen] = useState(false);
  const [jumpOpen, setJumpOpen] = useState(false);
  const [hebJump, setHebJump] = useState(false);
  const [peek, setPeek] = useState<string | null>(null);
  // continuous (vertical) month mode: the loaded range of months and the month currently at the top
  const vertical = view === 'month' && s.monthScroll === 'vertical';
  const contAround = (k: string, b = basis) => ({ from: addMonthsKey(k, -3, b), to: monthEndOf(addMonthsKey(k, 8, b), b) });
  const [cont, setCont] = useState(() => contAround(sel));
  const [visMonth, setVisMonth] = useState(() => monthStartOf(sel, basis));
  const scrollReq = useRef<string | null>(vertical ? monthStartOf(sel, basis) : null);
  const ready = useRef(false);
  const prepend = useRef<number | null>(null);
  const [cellH, setCellH] = useState(0);
  const [agendaDays, setAgendaDays] = useState(60);
  const [slide, setSlide] = useState<'' | 'next' | 'prev'>('');
  const setView = (v: View) => { setViewState(v); saveSettings({ calendarView: v }); };
  const selDate = fromDayKey(sel);
  const place = currentPlace.value;

  // range for the current view
  const range = useMemo(() => vertical ? continuousRange(cont.from, cont.to, s.weekStart) : buildRange(view, basis, selDate, s.weekStart, agendaDays), [view, vertical, basis, sel, s.weekStart, agendaDays, cont.from, cont.to]);
  const { from, to, cells } = range;
  const { title, subtitle } = vertical ? monthTitle(visMonth, basis) : range;
  const ag = useMemo(() => agenda({ events: events.value, tasks: tasks.value, specials: specials.value, categories: categories.value, settings: s, place, today }, from, to),
    [events.value, tasks.value, specials.value, categories.value, s, place.id, from, to, today]);

  const [scrollTick, setScrollTick] = useState(0);
  /** Continuous mode: scroll so that the month containing `k` starts right under the pinned header. */
  const goMonth = (k: string, b = basis, force = false) => {
    const ms = monthStartOf(k, b);
    if (force || ms < cont.from || ms > cont.to) setCont(contAround(k, b));
    scrollReq.current = ms; setVisMonth(ms); setScrollTick(n => n + 1);
  };
  const jumpTo = (k: string) => { setSel(k); if (vertical) goMonth(k); };
  const step = (dir: number) => {
    if (vertical) { goMonth(addMonthsKey(visMonth, dir, basis)); return; }
    let d: Date;
    if (view === 'month') {
      if (basis === 'heb') {
        const h = new HDate(selDate);
        const n = dir > 0 ? new HDate(daysInHebMonth(h.getMonth(), h.getFullYear()), h.getMonth(), h.getFullYear()).next() : new HDate(1, h.getMonth(), h.getFullYear()).prev();
        d = new HDate(1, n.getMonth(), n.getFullYear()).greg();
      } else d = new Date(selDate.getFullYear(), selDate.getMonth() + dir, 1, 12);
    } else if (view === 'year') {
      if (basis === 'heb') { const h = new HDate(selDate); d = new HDate(1, 7, h.getFullYear() + dir).greg(); }
      else d = new Date(selDate.getFullYear() + dir, 0, 1, 12);
    } else if (view === '3day') d = addDays(selDate, 3 * dir);
    else if (view === 'week') d = addDays(selDate, 7 * dir);
    else if (view === 'day') d = addDays(selDate, dir);
    else d = addDays(selDate, 30 * dir);
    setSlide(dir > 0 ? 'next' : 'prev');
    setSel(dayKey(d));
  };
  useEffect(() => { if (slide) { const t = setTimeout(() => setSlide(''), 260); return () => clearTimeout(t); } }, [slide, sel]);
  useEffect(() => { setAgendaDays(60); }, [view]);

  // ---- continuous month mode: initial position, title tracking, loading more months on both ends
  const pinnedHeight = () => {
    const head = document.querySelector('.sticky-head') as HTMLElement | null;
    if (head && getComputedStyle(head).position === 'sticky') return head.offsetHeight;
    return (document.querySelector('.topbar') as HTMLElement | null)?.offsetHeight ?? 0;
  };
  const firstVertical = useRef(true);
  useEffect(() => {
    if (!vertical) { firstVertical.current = true; return; }
    if (firstVertical.current) { firstVertical.current = false; return; }
    goMonth(sel, basis, true);
  }, [vertical]);
  useEffect(() => {
    if (!vertical || !scrollReq.current) return;
    const el = document.querySelector(`.month-label[data-mstart="${scrollReq.current}"]`) as HTMLElement | null;
    if (!el) return;
    scrollReq.current = null;
    ready.current = false;
    window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - pinnedHeight() - 2);
    setTimeout(() => { ready.current = true; }, 350);
  });
  // cell height settles after the first layout – keep the current month aligned under the header
  useEffect(() => { if (vertical && cellH) { scrollReq.current = visMonth; setScrollTick(n => n + 1); } }, [cellH]);
  useLayoutEffect(() => {
    if (prepend.current == null) return;
    window.scrollBy(0, document.documentElement.scrollHeight - prepend.current);
    prepend.current = null;
    setTimeout(() => { ready.current = true; }, 100);
  }, [cont.from]);
  useEffect(() => {
    if (!vertical) return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const top = pinnedHeight() + 60;
        let cur: string | null = null;
        for (const l of document.querySelectorAll<HTMLElement>('.month-label')) { if (l.getBoundingClientRect().top <= top) cur = l.dataset.mstart!; else break; }
        if (cur) setVisMonth(v => (v === cur ? v : cur!));
        if (!ready.current) return;
        const doc = document.documentElement;
        if (doc.scrollHeight - window.scrollY - window.innerHeight < 900) { ready.current = false; setCont(c => ({ ...c, to: monthEndOf(addMonthsKey(c.to, 6, basis), basis) })); setTimeout(() => { ready.current = true; }, 300); }
        else if (window.scrollY < 300) { ready.current = false; prepend.current = doc.scrollHeight; setCont(c => ({ ...c, from: addMonthsKey(c.from, -6, basis) })); }
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(raf); };
  }, [vertical, basis]);

  // ---- fit the month to the screen: day cell height from the space left under the header and above the bottom bar
  useLayoutEffect(() => {
    if (view !== 'month') return;
    const measure = () => {
      const nav = document.querySelector('.bottomnav') as HTMLElement | null;
      const navH = nav && nav.getBoundingClientRect().top > window.innerHeight / 2 ? nav.offsetHeight : 0;
      const days = document.querySelectorAll<HTMLElement>('.month .day');
      if (days.length < 14) return;
      // per-week overhead (Shabbat row, grid gaps) measured from the real layout
      const pitch = days[7].getBoundingClientRect().top - days[0].getBoundingClientRect().top;
      const overhead = Math.max(2, pitch - days[0].offsetHeight);
      let avail: number, weeks: number;
      if (vertical) {
        const label = document.querySelector('.month-label') as HTMLElement | null;
        // the label of the next month usually sits inside the last week block, so two labels are on screen
        avail = window.innerHeight - pinnedHeight() - navH - 2 * (label ? label.offsetHeight + 2 : 0) - 6; weeks = 5;
      } else {
        const m = document.querySelector('.month') as HTMLElement;
        avail = window.innerHeight - (m.getBoundingClientRect().top + window.scrollY) - navH - 6; weeks = Math.ceil(cells.length / 7);
      }
      const h = Math.max(50, Math.min(150, Math.floor(avail / weeks - overhead)));
      setCellH(old => (Math.abs(old - h) > 1 ? h : old));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [view, vertical, cells.length, s.layers.shabbatRow, s.stickyHeader, s.periodStrip, s.monthCells, cellH]);
  // keyboard navigation (tablets / desktop): in RTL the "next" period is to the left
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input,textarea,select,[role=dialog]')) return;
      if (e.key === 'ArrowLeft') step(1); else if (e.key === 'ArrowRight') step(-1);
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  });
  const swipe = useSwipe(dir => step(dir), view !== 'agenda' && !vertical);
  // pinch: spread fingers on month → that week; on week → that day; pinch together on week → month
  useEffect(() => {
    if (view !== 'month' && view !== 'week') return;
    const el = document.querySelector('.swipe-area') as HTMLElement | null; if (!el) return;
    let d0 = 0, mid: [number, number] = [0, 0], done = false;
    const dist = (e: TouchEvent) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    const ts = (e: TouchEvent) => { if (e.touches.length === 2) { d0 = dist(e); done = false; mid = [(e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2]; } };
    const tm = (e: TouchEvent) => {
      if (e.touches.length !== 2 || !d0 || done) return;
      e.preventDefault();
      const r = dist(e) / d0;
      const dayUnder = (document.elementFromPoint(mid[0], mid[1]) as HTMLElement | null)?.closest<HTMLElement>('[data-day],[data-wkday]');
      const k = dayUnder?.dataset.day ?? dayUnder?.dataset.wkday;
      if (r > 1.35) { done = true; if (k) setSel(k); setView(view === 'month' ? 'week' : 'day'); }
      else if (r < 0.7 && view === 'week') { done = true; setView('month'); }
    };
    const te = (e: TouchEvent) => { if (e.touches.length < 2) d0 = 0; };
    el.addEventListener('touchstart', ts, { passive: true });
    el.addEventListener('touchmove', tm, { passive: false });
    el.addEventListener('touchend', te);
    return () => { el.removeEventListener('touchstart', ts); el.removeEventListener('touchmove', tm); el.removeEventListener('touchend', te); };
  }, [view]);

  return (
    <div class="screen">
      <StickyHead>
      <header class="topbar cal-top">
        <button class="iconbtn" aria-label="הקודם" onClick={() => step(-1)}><Icon name="prev" /></button>
        <button class="cal-title grow" aria-label={`${title}. קפיצה לתאריך`} onClick={() => setJumpOpen(true)}><div class="a">{title}</div><div class="b">{subtitle}</div></button>
        <button class="iconbtn" aria-label="הבא" onClick={() => step(1)}><Icon name="next" /></button>
        <button class="iconbtn" aria-label="היום" title="היום" onClick={() => jumpTo(today)}><Icon name="today" /></button>
        {(view === 'month' || view === 'year') && <button class="chip basis-chip" aria-label={`בסיס החודש: ${basis === 'heb' ? 'עברי' : 'לועזי'} – החלפה`} onClick={() => setBasis(basis === 'heb' ? 'greg' : 'heb')}>{basis === 'heb' ? 'עברי' : 'לועזי'}</button>}
        <button class="iconbtn" aria-label="שכבות תצוגה" onClick={() => setLayersOpen(true)}><Icon name="filter" /></button>
        <button class="iconbtn" aria-label="חיפוש" onClick={() => nav('/search')}><Icon name="search" /></button>
        <button class="iconbtn" aria-label="הדפסה / PDF" onClick={() => setPrintOpen(true)}><Icon name="download" /></button>
      </header>
      <Seg value={view} onChange={setView} label="תצוגה" options={[['year', 'שנה'], ['month', 'חודש'], ['week', 'שבוע'], ['3day', '3 ימים'], ['day', 'יום'], ['agenda', 'רשימה']]} />
      {s.periodStrip && (view === 'month' || view === 'week') && <PeriodStrip view={view} basis={basis} sel={vertical ? visMonth : sel} today={today} onPick={k => { if (vertical) goMonth(k); else { setSlide(k > sel ? 'next' : 'prev'); setSel(k); } }} />}
      {view === 'month' && <div class="month-wd" aria-hidden="true">{Array.from({ length: 7 }, (_, i) => <div>{HEB_WEEKDAYS_SHORT[(i + s.weekStart) % 7]}</div>)}</div>}
      </StickyHead>

      <div class={`swipe-area ${slide ? 'slide-' + slide : ''}`} ref={swipe.ref} style={swipe.style}>
      {view === 'month' && <MonthGrid cells={cells} ag={ag} sel={sel} today={today} onSel={k => { setSel(k); setPeek(k); }} weekStart={s.weekStart} hebFirst={basis === 'heb'} basisMonth={basis === 'heb' ? new HDate(selDate).getMonth() : selDate.getMonth()} basis={basis} cellH={cellH} continuous={vertical}
        onRange={(a, b) => nav(`/event/new?date=${a}&endDate=${b}&allDay=1`)} onMoveEvent={(id, occ, f, to) => moveEventDays(id, occ, f, to)} />}
      {view === 'week' && <WeekList cells={cells} ag={ag} today={today} onOpen={k => { setSel(k); setView('day'); }} />}
      {view === 'day' && <TimeGrid days={[sel]} ag={ag} today={today} />}
      {view === '3day' && <TimeGrid days={cells} ag={ag} today={today} />}
      {view === 'year' && <YearView year={basis === 'heb' ? new HDate(selDate).getFullYear() : selDate.getFullYear()} basis={basis} ag={ag} today={today}
        onPickMonth={k => { setSel(k); setView('month'); }} onPickDay={k => { setSel(k); setPeek(k); }} />}
      {view === 'agenda' && <AgendaList ag={ag} from={from} to={to} today={today} onMore={() => setAgendaDays(n => Math.min(n + 60, 730))} onEarlier={() => { setSel(dayKey(addDays(selDate, -30))); setAgendaDays(n => n + 30); }} />}
      </div>
      {view !== 'agenda' && !vertical && <p class="faint center" style={{ margin: '6px 0 0' }}>החלק ימינה או שמאלה כדי לעבור {({ month: 'חודש', week: 'שבוע', day: 'יום', '3day': '3 ימים', year: 'שנה' } as any)[view]}{view === 'month' ? ' · הקשה על יום – תצוגה מהירה, לחיצה ארוכה – פעולות' : ''}</p>}

      {view === 'month' && !vertical && <div style={{ marginTop: 14 }}><DayPanel day={sel} items={ag.get(sel) ?? []} today={today} /></div>}

      <button class="fab" aria-label="אירוע חדש" onClick={() => nav(`/event/new?date=${sel}`)}><Icon name="add" size={28} /></button>

      <Sheet open={layersOpen} onClose={() => setLayersOpen(false)} title="שכבות בלוח">
        {([['events', 'אירועים אישיים'], ['synced', 'יומנים מסונכרנים'], ['tasks', 'משימות'], ['holidays', 'חגים ומועדים'], ['roshchodesh', 'ראשי חודשים'], ['modern', 'ימים לאומיים'], ['shabbat', 'זמני שבת וחג'], ['omer', 'ספירת העומר'], ['birthdays', 'ימי הולדת ונישואין'], ['yahrzeits', 'אזכרות']] as const).map(([k, l]) => (
          <Toggle label={l} checked={!!s.layers[k]} onChange={v => saveSettings({ layers: { ...s.layers, [k]: v } })} />
        ))}
        {(s.family ?? []).length > 0 && <div class="field"><span class="lbl">הצגה לפי בן משפחה</span><div class="chips">
          <button class="chip" aria-pressed={!s.memberFilter} onClick={() => saveSettings({ memberFilter: '' })}>כולם</button>
          {s.family.map(m => <button class="chip" aria-pressed={s.memberFilter === m.id} onClick={() => saveSettings({ memberFilter: m.id })}><span class="dot" style={{ background: m.color }} /> {m.name}</button>)}</div></div>}
        <Toggle label="מפת עומס (צביעת ימים עמוסים)" checked={!!s.layers.heatmap} onChange={v => saveSettings({ layers: { ...s.layers, heatmap: v } })} />
        <Toggle label="שורת שבת מתחת לכל שבוע (פרשה, כניסה ויציאה)" checked={!!s.layers.shabbatRow} onChange={v => saveSettings({ layers: { ...s.layers, shabbatRow: v } })} />
        <Toggle label="חודש עברי כברירת מחדל" hint="התאריך המודגש בכל יום נקבע לפי סוג החודש שמוצג (עברי/לועזי)" checked={s.dateDisplay === 'hebFirst'} onChange={v => saveSettings({ dateDisplay: v ? 'hebFirst' : 'gregFirst' })} />
        <button class="btn secondary block" style={{ marginBottom: 8 }} onClick={() => { setLayersOpen(false); nav('/free'); }}>מתי אני פנוי? – חלונות זמן פנויים</button>
        <button class="btn secondary block" style={{ marginBottom: 8 }} onClick={() => { setLayersOpen(false); nav('/fix-days'); }}>אירועים שגלשו ליום נוסף – בדיקה ותיקון</button>
        <button class="btn block" onClick={() => setLayersOpen(false)}>סיום</button>
      </Sheet>
      <PrintSheet open={printOpen} onClose={() => setPrintOpen(false)} start={sel} basis={basis} />
      <Sheet open={jumpOpen} onClose={() => setJumpOpen(false)} title="קפיצה לתאריך">
        <label class="field"><span class="lbl">תאריך לועזי</span>
          <input class="input" type="date" value={sel} onInput={e => { const v = (e.target as HTMLInputElement).value; if (v) { jumpTo(v); setJumpOpen(false); } }} />
        </label>
        <button class="btn secondary block" onClick={() => { setJumpOpen(false); setHebJump(true); }}>בחירה לפי תאריך עברי</button>
      </Sheet>
      {peek && <DayPeek hebFirst={basis === 'heb'} day={peek} today={today} onDay={k => { setPeek(k); setSel(k); }} onClose={() => setPeek(null)} onFullDay={k => { setPeek(null); setSel(k); setView('day'); }} />}
      <HebDatePicker open={hebJump} initial={new HDate(selDate)} onClose={() => setHebJump(false)} onPick={h => { jumpTo(dayKey(h.greg())); setHebJump(false); }} />
    </div>
  );
}

/** All whole weeks from the week containing `from` to the week containing `to`. */
function continuousRange(from: string, to: string, weekStart: number) {
  const f = fromDayKey(from);
  let x = addDays(f, -((f.getDay() - weekStart + 7) % 7));
  const cells: string[] = [];
  while (true) { const k = dayKey(x); cells.push(k); x = addDays(x, 1); if (cells.length % 7 === 0 && k >= to) break; }
  return { from: cells[0], to: cells[cells.length - 1], cells, title: '', subtitle: '' };
}

function buildRange(view: View, basis: 'greg' | 'heb', d: Date, weekStart: number, agendaDays = 60) {
  const ws = (x: Date) => addDays(x, -((x.getDay() - weekStart + 7) % 7));
  if (view === 'month') {
    let first: Date, last: Date, title: string, subtitle: string;
    if (basis === 'heb') {
      const h = new HDate(d);
      const f = new HDate(1, h.getMonth(), h.getFullYear());
      const l = new HDate(daysInHebMonth(h.getMonth(), h.getFullYear()), h.getMonth(), h.getFullYear());
      first = f.greg(); last = l.greg();
      title = `${hebMonthName(h.getMonth(), h.getFullYear())} ${gem(h.getFullYear())}`;
      subtitle = `${GREG_MONTHS[first.getMonth()]}${first.getMonth() !== last.getMonth() ? '–' + GREG_MONTHS[last.getMonth()] : ''} ${last.getFullYear()}`;
    } else {
      first = new Date(d.getFullYear(), d.getMonth(), 1, 12); last = new Date(d.getFullYear(), d.getMonth() + 1, 0, 12);
      const h1 = new HDate(first), h2 = new HDate(last);
      title = `${GREG_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
      subtitle = h1.getMonth() === h2.getMonth() ? `${hebMonthName(h1.getMonth(), h1.getFullYear())} ${gem(h1.getFullYear())}` : `${hebMonthName(h1.getMonth(), h1.getFullYear())}–${hebMonthName(h2.getMonth(), h2.getFullYear())} ${gem(h2.getFullYear())}`;
    }
    const start = ws(first);
    const cells: string[] = [];
    for (let x = start; cells.length < 42; x = addDays(x, 1)) { cells.push(dayKey(x)); if (cells.length % 7 === 0 && dayKey(x) >= dayKey(last)) break; }
    return { from: cells[0], to: cells[cells.length - 1], cells, title, subtitle };
  }
  if (view === 'week') {
    const start = ws(d);
    const cells = Array.from({ length: 7 }, (_, i) => dayKey(addDays(start, i)));
    const a = fromDayKey(cells[0]), b = fromDayKey(cells[6]);
    return { from: cells[0], to: cells[6], cells, title: `${a.getDate()}–${b.getDate()} ${GREG_MONTHS[b.getMonth()]} ${b.getFullYear()}`, subtitle: `${formatHeb(new HDate(a), false)} – ${formatHeb(new HDate(b))}` };
  }
  if (view === '3day') {
    const cells = [0, 1, 2].map(i => dayKey(addDays(d, i)));
    const a = fromDayKey(cells[0]), b = fromDayKey(cells[2]);
    return { from: cells[0], to: cells[2], cells, title: `${a.getDate()}–${b.getDate()} ${GREG_MONTHS[b.getMonth()]}`, subtitle: `${formatHeb(new HDate(a), false)} – ${formatHeb(new HDate(b), false)}` };
  }
  if (view === 'year') {
    if (basis === 'heb') {
      const y = new HDate(d).getFullYear();
      const f = new HDate(1, 7, y).greg(), l = new HDate(29, 6, y).greg();
      return { from: dayKey(f), to: dayKey(l), cells: [], title: `שנת ${gem(y)}`, subtitle: `${f.getFullYear()}–${l.getFullYear()}${HDate.isLeapYear(y) ? ' · שנה מעוברת' : ''}` };
    }
    const y = d.getFullYear();
    return { from: `${y}-01-01`, to: `${y}-12-31`, cells: [], title: String(y), subtitle: `${gem(new HDate(new Date(y, 0, 1)).getFullYear())}–${gem(new HDate(new Date(y, 11, 31)).getFullYear())}` };
  }
  if (view === 'day') {
    const k = dayKey(d);
    return { from: k, to: k, cells: [k], title: fmtGreg(d, { weekday: true }), subtitle: formatHeb(new HDate(d)) };
  }
  const k = dayKey(d);
  const e = dayKey(addDays(d, agendaDays));
  return { from: k, to: e, cells: [], title: 'אג׳נדה', subtitle: `${fmtGreg(d)} – ${fmtGreg(fromDayKey(e))}` };
}


export function InstanceRow({ i, today, showDay }: { i: Instance; today: string; showDay?: boolean }) {
  const href = i.kind === 'event' ? `#/event/${i.refId}?occ=${i.occurrence}` : i.kind === 'task' ? `#/task/${i.refId}`
    : i.kind === 'yahrzeit' ? `#/azkara/${i.refId}?date=${i.day}` : ['birthday', 'anniversary', 'other'].includes(i.kind) ? `#/special/${i.refId}` : i.jewish && i.kind === 'jewish' ? `#/holiday/${encodeURIComponent(i.jewish.desc)}?date=${i.day}` : undefined;
  const time = i.kind === 'times' ? fmtTime(i.start) : i.allDay ? 'כל היום' : `${fmtTime(i.start, deviceTz)}${i.end ? '–' + fmtTime(i.end, deviceTz) : ''}`;
  const body = (
    <>
      <span class="bar" style={{ background: i.color }} />
      <div class="grow">
        <div class="t">{i.title || '(ללא כותרת)'} {i.overdue && <span class="badge danger">באיחור</span>} {i.external && (i.calendarId === settings.value.sharedCalendarId ? <span class="badge" aria-label="ביומן המשותף">👥 משותף</span> : <span class="badge">מסונכרן</span>)}{i.kind === 'event' && <SyncBadge id={i.refId!} />}{i.files ? <span class="clip" aria-label={`${i.files} קבצים מצורפים`}> 📎</span> : null}</div>
        <div class="s">{showDay ? `${relDay(i.day, today)} · ` : ''}<span class="num">{time}</span>{i.sub ? ` · ${i.sub}` : ''}</div>
      </div>
    </>
  );
  return href ? <a class={`item ${i.done ? 'done' : ''}`} href={href}>{body}</a> : <div class={`item ${i.done ? 'done' : ''}`}>{body}</div>;
}

function DayPanel({ day, items, today }: { day: string; items: Instance[]; today: string }) {
  const d = fromDayKey(day);
  return (
    <section class="card">
      <h2>{fmtGreg(d, { weekday: true })} · {formatHeb(new HDate(d))}
        <span class="act"><button class="btn ghost small" onClick={() => dayMenu(day)}>פעולות</button></span></h2>
      {items.length ? <div class="list">{items.map(i => <InstanceRow i={i} today={today} />)}</div> : <Empty>אין פריטים ביום זה</Empty>}
      <div class="row wrap">
        <button class="btn secondary small" onClick={() => nav(`/event/new?date=${day}`)}><Icon name="add" size={18} /> אירוע</button>
        <button class="btn secondary small" onClick={() => nav(`/task/new?date=${day}`)}><Icon name="add" size={18} /> משימה</button>
      </div>
    </section>
  );
}

/** Bottom sheet with one day's items, opened by tapping a day. Swipe sideways (or the arrows) for the next/previous day. */
function DayPeek({ day, today, onDay, onClose, onFullDay, hebFirst }: { day: string; today: string; onDay: (k: string) => void; onClose: () => void; onFullDay: (k: string) => void; hebFirst: boolean }) {
  const s = settings.value, place = currentPlace.value;
  const d = fromDayKey(day);
  const items = useMemo(() => agenda({ events: events.value, tasks: tasks.value, specials: specials.value, categories: categories.value, settings: s, place, today }, day, day).get(day) ?? [],
    [events.value, tasks.value, specials.value, categories.value, s, place.id, day, today]);
  const jewish = items.filter(i => i.kind === 'jewish' || i.kind === 'times');
  const mine = items.filter(i => i.kind !== 'jewish' && i.kind !== 'times');
  const [text, setText] = useState('');
  useEffect(() => setText(''), [day]);
  const draft = useMemo(() => {
    if (!text.trim()) return null;
    const p = parseQuickAdd(text, now.value);
    if (!p.matched.some(m => /תאריך|היום|מחר|יום |בעוד|כל /.test(m))) p.date = day;
    return p;
  }, [text, day]);
  const go = (dir: number) => onDay(dayKey(addDays(d, dir)));
  const swipe = useSwipe(dir => go(dir), true);
  async function quickSave() {
    if (!draft || !draft.title.trim()) return;
    if (draft.kind === 'task') {
      await saveTask(newTask({ title: draft.title.trim(), dueDate: draft.date, dueTime: draft.time, recurrence: draft.date ? draft.recurrence : { freq: 'none', interval: 1 } }));
      showToast('המשימה נוספה', 'ok');
    } else if (draft.kind === 'event') {
      await saveEvent(newEvent(draft.date, { title: draft.title.trim(), allDay: !draft.time, startTime: draft.time || '09:00', endTime: draft.endTime || '10:00', endDate: draft.date, recurrence: draft.recurrence, location: draft.location }));
      showToast('האירוע נוסף', 'ok');
    } else { nav(`/quick?date=${day}&text=${encodeURIComponent(text)}`); return; }
    setText('');
  }
  const rel = relDay(day, today);
  const head = (
    <div class="peek-head">
      <button class="iconbtn" aria-label="היום הקודם" onClick={() => go(-1)}><Icon name="prev" /></button>
      <button class="peek-title" onClick={() => onFullDay(day)} aria-label="פתיחה בתצוגת יום">
        <b>{hebFirst ? formatHeb(new HDate(d)) : fmtGreg(d, { weekday: true })}</b>
        <span class="muted small">{hebFirst ? fmtGreg(d, { weekday: true }) : formatHeb(new HDate(d))}{/^\d/.test(rel) ? '' : ` · ${rel}`}</span>
      </button>
      <button class="iconbtn" aria-label="היום הבא" onClick={() => go(1)}><Icon name="next" /></button>
    </div>
  );
  return (
    <Sheet open onClose={onClose} title={fmtGreg(d, { weekday: true })} head={head} class="peek">
      <div ref={swipe.ref} style={swipe.style} class="peek-body">
        {jewish.length > 0 && <div class="peek-chips">{jewish.map(i => {
          const href = i.kind === 'jewish' && i.jewish ? `#/holiday/${encodeURIComponent(i.jewish.desc)}?date=${i.day}` : `#/zmanim?date=${day}`;
          return <a class="chip" href={href} style={{ borderColor: i.color }}>{i.title}{i.kind === 'times' && i.start ? ` ${fmtTime(i.start)}` : ''}</a>;
        })}</div>}
        {mine.length ? <div class="list">{mine.map(i => <InstanceRow i={i} today={today} />)}</div> : <Empty>אין אירועים או משימות ביום זה</Empty>}
      </div>
      <div class="row peek-add">
        <input class="input grow" value={text} placeholder="הוספה מהירה: 18:00 חוג / משימה: לקנות חלות" aria-label="הוספה מהירה ליום זה"
          onInput={e => setText((e.target as HTMLInputElement).value)} onKeyDown={e => e.key === 'Enter' && quickSave()} enterKeyHint="done" />
        <button class="btn" disabled={!draft?.title.trim()} onClick={quickSave}>הוספה</button>
      </div>
      {draft && draft.title.trim() && <div class="faint small" style={{ marginTop: 4 }}>
        {draft.kind === 'task' ? 'משימה' : draft.kind === 'event' ? 'אירוע' : 'תאריך מיוחד'}: {draft.title}{draft.time ? ` · ${draft.time}` : ''}{draft.date !== day ? ` · ${fmtGreg(fromDayKey(draft.date))}` : ''}
      </div>}
      <div class="row wrap peek-actions">
        <button class="btn secondary small" onClick={() => nav(`/event/new?date=${day}`)}><Icon name="add" size={18} /> אירוע</button>
        <button class="btn secondary small" onClick={() => nav(`/task/new?date=${day}`)}><Icon name="add" size={18} /> משימה</button>
        <button class="btn ghost small" onClick={() => nav(`/zmanim?date=${day}`)}>זמנים</button>
        <button class="btn ghost small" onClick={() => onFullDay(day)}>תצוגת יום</button>
        <button class="btn ghost small" onClick={() => { onClose(); dayMenu(day); }}>עוד…</button>
      </div>
    </Sheet>
  );
}

function WeekList({ cells, ag, today, onOpen }: { cells: string[]; ag: Map<string, Instance[]>; today: string; onOpen: (k: string) => void }) {
  const tpl = settings.value.weekTemplates;
  const saveTpl = async () => {
    const name = window.prompt('שם לתבנית השבוע', 'שבוע רגיל');
    if (name?.trim()) saveWeekAsTemplate(cells[0], name.trim());
  };
  const apply = async () => {
    const id = tpl.length === 1 ? tpl[0].id : await chooseDialog('החלת תבנית על השבוע', tpl.map(t => ({ id: t.id, label: t.name, hint: `${t.items.length} אירועים` })));
    const t = tpl.find(x => x.id === id);
    if (t && await confirmDialog(`להוסיף ${t.items.length} אירועים מהתבנית "${t.name}" לשבוע זה?`, { ok: 'הוספה' })) applyTemplate(t, cells[0]);
  };
  return (
    <>
    <div class="row wrap" style={{ marginBottom: 8, gap: 6 }}>
      <button class="btn ghost small" onClick={saveTpl}>שמירת השבוע כתבנית</button>
      {tpl.length > 0 && <button class="btn secondary small" onClick={apply}>החלת תבנית על השבוע</button>}
    </div>
    <div class="week-grid">
      {cells.map(k => {
        const d = fromDayKey(k);
        const items = ag.get(k) ?? [];
        return (
          <div class={`wk-day ${k === today ? 'today' : ''}`} data-wkday={k}>
            <button class="row between" style={{ width: '100%', background: 'none', border: 0, cursor: 'pointer', padding: 0 }} onClick={() => onOpen(k)}>
              <b>יום {HEB_WEEKDAYS[d.getDay()]} {d.getDate()}/{d.getMonth() + 1}</b><span class="muted small">{formatHeb(new HDate(d), false)}</span>
            </button>
            {items.length ? <div class="list">{items.map(i => <InstanceRow i={i} today={today} />)}</div> : <div class="faint">—</div>}
          </div>
        );
      })}
    </div>
    </>
  );
}


function AgendaList({ ag, from, to, today, onMore, onEarlier }: { ag: Map<string, Instance[]>; from: string; to: string; today: string; onMore: () => void; onEarlier: () => void }) {
  const days = [...ag.keys()].filter(k => k >= from && k <= to).sort();
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) onMore(); }, { rootMargin: '400px' });
    io.observe(el);
    return () => io.disconnect();
  }, [to]);
  return (
    <div class="grid">
      <button class="btn ghost small" onClick={onEarlier}>הצגת ימים קודמים</button>
      {!days.length && <Empty>אין פריטים בטווח</Empty>}
      {days.map(k => (
        <div class="card" style={{ padding: 12 }} id={`ag-${k}`}>
          <div class="row between"><b>{fmtGreg(fromDayKey(k), { weekday: true })}</b><span class="muted small">{formatHeb(new HDate(fromDayKey(k)), false)}</span></div>
          <div class="list">{(ag.get(k) ?? []).map(i => <InstanceRow i={i} today={today} />)}</div>
        </div>
      ))}
      <div ref={sentinel} class="faint center" style={{ padding: 12 }}>
        <button class="btn ghost small" onClick={onMore}>טעינת המשך (עד {fmtGreg(fromDayKey(to))})</button>
      </div>
    </div>
  );
}

/** Horizontal swipe navigation with live drag feedback. RTL: dragging the finger to the right reveals the next period. */
function useSwipe(onStep: (dir: number) => void, enabled: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const [dx, setDx] = useState(0);
  const st = useRef<{ x: number; y: number; t: number; lock: '' | 'h' | 'v'; mx: number } | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    const start = (e: TouchEvent) => { if (e.touches.length !== 1) return; st.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now(), lock: '', mx: 0 }; };
    const move = (e: TouchEvent) => {
      const s = st.current; if (!s) return;
      if (document.body.dataset.tgActive) { st.current = null; setDx(0); return; }
      const mx = e.touches[0].clientX - s.x, my = e.touches[0].clientY - s.y;
      if (!s.lock && (Math.abs(mx) > 10 || Math.abs(my) > 10)) s.lock = Math.abs(mx) > Math.abs(my) * 1.2 ? 'h' : 'v';
      s.mx = mx;
      if (s.lock === 'h') { e.preventDefault(); setDx(mx); }
    };
    const end = (e: TouchEvent) => {
      const s = st.current; st.current = null;
      if (!s || s.lock !== 'h') { setDx(0); return; }
      const last = e.changedTouches?.[0]?.clientX;
      const mx = last != null && last !== s.x ? last - s.x : s.mx;
      const fast = Math.abs(mx) > 30 && Date.now() - s.t < 250;
      setDx(0);
      if (Math.abs(mx) > Math.min(90, el.clientWidth * 0.22) || fast) onStep(mx > 0 ? 1 : -1);
    };
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end, { passive: true });
    el.addEventListener('touchcancel', end, { passive: true });
    return () => { el.removeEventListener('touchstart', start); el.removeEventListener('touchmove', move); el.removeEventListener('touchend', end); el.removeEventListener('touchcancel', end); };
  });
  return { ref, style: dx ? { transform: `translateX(${dx * 0.6}px)`, opacity: 1 - Math.min(0.35, Math.abs(dx) / 900), transition: 'none' } : undefined };
}

/** Horizontally scrollable strip of nearby months (or weeks) for quick jumping. */
function PeriodStrip({ view, basis, sel, today, onPick }: { view: View; basis: 'greg' | 'heb'; sel: string; today: string; onPick: (k: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const d = fromDayKey(sel);
  const items: { k: string; label: string; sub: string; active: boolean; isToday: boolean }[] = [];
  if (view === 'month' && basis === 'greg') {
    for (let i = -12; i <= 12; i++) {
      const m = new Date(d.getFullYear(), d.getMonth() + i, 1, 12);
      const k = dayKey(m);
      const t = fromDayKey(today);
      items.push({ k, label: GREG_MONTHS[m.getMonth()], sub: String(m.getFullYear()), active: i === 0, isToday: m.getMonth() === t.getMonth() && m.getFullYear() === t.getFullYear() });
    }
  } else if (view === 'month') {
    let h = new HDate(1, new HDate(d).getMonth(), new HDate(d).getFullYear());
    for (let i = 0; i < 12; i++) h = new HDate(1, h.prev().getMonth(), h.prev().getFullYear());
    const th = new HDate(fromDayKey(today));
    for (let i = -12; i <= 12; i++) {
      items.push({ k: dayKey(h.greg()), label: hebMonthName(h.getMonth(), h.getFullYear()), sub: gem(h.getFullYear()), active: i === 0, isToday: h.getMonth() === th.getMonth() && h.getFullYear() === th.getFullYear() });
      h = new HDate(daysInHebMonth(h.getMonth(), h.getFullYear()), h.getMonth(), h.getFullYear()).next();
    }
  } else {
    for (let i = -8; i <= 8; i++) {
      const w = addDays(d, i * 7);
      const k = dayKey(w);
      items.push({ k, label: `${w.getDate()}/${w.getMonth() + 1}`, sub: formatHeb(new HDate(w), false), active: i === 0, isToday: Math.abs((w.getTime() - fromDayKey(today).getTime()) / 864e5) < 3.5 });
    }
  }
  useEffect(() => {
    const act = ref.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    act?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [sel, view, basis]);
  return (
    <div class="period-strip" ref={ref} role="tablist" aria-label="מעבר מהיר">
      {items.map(i => (
        <button class={`period ${i.isToday ? 'is-today' : ''}`} aria-pressed={i.active} onClick={() => onPick(i.k)}>
          <span class="l">{i.label}</span><span class="s">{i.sub}</span>
        </button>
      ))}
    </div>
  );
}

function PrintSheet({ open, onClose, start, basis }: { open: boolean; onClose: () => void; start: string; basis: 'greg' | 'heb' }) {
  const [months, setMonths] = useState(1);
  const [o, setO] = useState({ events: true, family: true, times: true });
  const [busy, setBusy] = useState(false);
  return (
    <Sheet open={open} onClose={onClose} title="לוח להדפסה (PDF)">
      <div class="field"><span class="lbl">טווח (מהחודש המוצג)</span>
        <Seg value={String(months) as '1'} onChange={v => setMonths(+v)} options={[['1', 'חודש'], ['3', '3 חודשים'], ['6', 'חצי שנה'], ['12', 'שנה']] as any} /></div>
      <Toggle label="אירועים" checked={o.events} onChange={v => setO({ ...o, events: v })} />
      <Toggle label="ימי הולדת, נישואין ואזכרות" checked={o.family} onChange={v => setO({ ...o, family: v })} />
      <Toggle label="הדלקת נרות וצאת שבת/חג" checked={o.times} onChange={v => setO({ ...o, times: v })} />
      <p class="faint small">חגים, ראשי חודשים ופרשת השבוע תמיד מודפסים. חודש {basis === 'heb' ? 'עברי' : 'לועזי'} (לפי התצוגה), עמוד לכל חודש, A4 לרוחב.</p>
      <button class="btn block" disabled={busy} onClick={async () => {
        setBusy(true);
        try { const { printCalendarPdf } = await import('../services/printCalendar'); const n = await printCalendarPdf({ start, months, basis, ...o }); showToast(`נוצר PDF עם ${n} חודשים`, 'ok'); onClose(); }
        catch (e: any) { showToast('יצירת הקובץ נכשלה: ' + (e?.message ?? e), 'error'); }
        setBusy(false);
      }}>{busy ? 'יוצר…' : 'יצירת PDF'}</button>
    </Sheet>
  );
}

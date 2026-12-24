import { useMemo, useState } from 'preact/hooks';
import { useKept, keep } from '../ui/kept';
import { parseRoute, route } from '../ui/ui';
import { HDate } from '@hebcal/core';
import { events, tasks, specials, bookmarks, categories, settings, currentPlace, now } from '../data/store';
import { matches, normalizeHeb } from '../engine/search';
import { originalHDate, nextOccurrence } from '../engine/anniversary';
import { dayKey, fromDayKey, formatHeb, hebMonthName, gem, parseGematriya, normalizeHebYear } from '../engine/hebrew';
import { jewishRange } from '../engine/jewish';
import { expand } from '../engine/recurrence';
import { TopBar, Field, Select, fmtGreg, nav, Empty } from '../ui/ui';
import { Icon } from '../ui/icons';
import { PROGRAMS } from '../engine/learning';

interface Hit { kind: string; title: string; sub: string; href: string; date?: string; color?: string }

const MONTHS_HE: [RegExp, number][] = [[/^ניסנ?$/, 1], [/^אייר$/, 2], [/^סיונ?$/, 3], [/^תמוז$/, 4], [/^אב$/, 5], [/^אלול$/, 6], [/^תשרי$/, 7], [/^(מר)?חשונ?|חשוונ$/, 8], [/^כסלו$/, 9], [/^טבת$/, 10], [/^שבט$/, 11], [/^אדר( א)?$/, 12], [/^אדר ב$/, 13]];

/** Try to read the query as a date: "14/5/2026", "2026-05-14", "יד אייר", "ט״ו בשבט תשפ״ז". */
export function parseDateQuery(q: string): string | null {
  const s = q.trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{2,4})$/);
  if (m) { const y = m[3].length === 2 ? 2000 + +m[3] : +m[3]; return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
  const n = normalizeHeb(s).replace(/ ב(?=\S)/, ' ');
  const parts = n.split(' ');
  if (parts.length >= 2) {
    const day = /^\d+$/.test(parts[0]) ? +parts[0] : parseGematriya(parts[0]);
    let monthStr = parts[1].replace(/^ב/, '');
    let rest = parts.slice(2);
    if (rest[0] === 'א' || rest[0] === 'ב') { monthStr += ' ' + rest[0]; rest = rest.slice(1); }
    const mm = MONTHS_HE.find(([re]) => re.test(monthStr));
    if (mm && day >= 1 && day <= 30) {
      let y = rest[0] ? (/^\d+$/.test(rest[0]) ? normalizeHebYear(+rest[0]) : normalizeHebYear(parseGematriya(rest[0]))) : 0;
      const today = new HDate();
      if (!y) {
        // next occurrence of that Hebrew date
        y = today.getFullYear();
        let mon = mm[1] === 13 && !HDate.isLeapYear(y) ? 12 : mm[1];
        let cand = new HDate(Math.min(day, HDate.daysInMonth(mon, y)), mon, y);
        if (cand.abs() < today.abs()) { y++; mon = mm[1] === 13 && !HDate.isLeapYear(y) ? 12 : mm[1]; cand = new HDate(Math.min(day, HDate.daysInMonth(mon, y)), mon, y); }
        return dayKey(cand.greg());
      }
      const mon = mm[1] === 13 && !HDate.isLeapYear(y) ? 12 : mm[1];
      return dayKey(new HDate(Math.min(day, HDate.daysInMonth(mon, y)), mon, y).greg());
    }
  }
  return null;
}

export function SearchScreen() {
  const asked = parseRoute(route.value).query.q;
  const [q, setQ] = useKept('search/q', '');
  // a search opened from another screen ("search in the diary") starts with its own words
  useState(() => { if (asked !== undefined && asked !== q) { keep('search/q', { v: asked }); setQ(asked); } });
  const [type, setType] = useKept('search/type', 'all');
  const [cat, setCat] = useKept('search/cat', 'all');
  const [status, setStatus] = useKept('search/status', 'all');
  const [from, setFrom] = useKept('search/from', '');
  const [to, setTo] = useKept('search/to', '');
  const [loc, setLoc] = useKept('search/loc', '');
  const [cal, setCal] = useKept('search/cal', 'all');
  const today = dayKey(now.value);

  const hits = useMemo<Hit[]>(() => {
    const out: Hit[] = [];
    const hasQ = q.trim().length > 0;
    const asDate = hasQ ? parseDateQuery(q) : null;
    if (asDate) out.push({ kind: 'תאריך', title: fmtGreg(fromDayKey(asDate), { weekday: true }), sub: formatHeb(new HDate(fromDayKey(asDate))), href: `#/calendar?date=${asDate}`, date: asDate });
    const inRange = (d?: string) => (!from || (d && d >= from)) && (!to || (d && d <= to));
    if (type === 'all' || type === 'event') for (const e of events.value) {
      if (cat !== 'all' && e.categoryId !== cat) continue;
      if (cal !== 'all' && (cal === 'local' ? e.calendarId !== 'local' : e.calendarId === 'local')) continue;
      if (loc && !matches(e.location, loc)) continue;
      const hd = new HDate(fromDayKey(e.date));
      const text = `${e.title} ${e.notes} ${e.location} ${e.attendees.join(' ')} ${(e.attachments ?? []).map(x => x.name).join(' ')} ${Object.values(e.overrides).map(o => o.title ?? '').join(' ')} ${formatHeb(hd)} ${hebMonthName(hd.getMonth(), hd.getFullYear())} ${fmtGreg(fromDayKey(e.date))}`;
      if (hasQ && !asDate && !matches(text, q)) continue;
      let dates: string[] = [e.date];
      if (from || to || asDate) {
        dates = expand(e.recurrence, e.date, asDate ?? (from || '1900-01-01'), asDate ?? (to || '2100-12-31')).filter(d => !e.exdates.includes(d) && !e.overrides[d]?.deleted);
        if (!dates.length) continue;
      } else if (!hasQ && !loc && cat === 'all' && cal === 'all') continue;
      const d = dates[0];
      const c = categories.value.find(x => x.id === e.categoryId);
      out.push({ kind: 'אירוע', title: e.title || '(ללא כותרת)', sub: `${fmtGreg(fromDayKey(d))} · ${formatHeb(new HDate(fromDayKey(d)), false)}${e.location ? ' · ' + e.location : ''}${e.recurrence.freq !== 'none' ? ' · חוזר' : ''}`, href: `#/event/${e.id}?occ=${d}`, date: d, color: e.color || c?.color });
    }
    if (type === 'all' || type === 'task') for (const t of tasks.value) {
      if (status === 'open' && t.done) continue;
      if (status === 'done' && !t.done) continue;
      if (hasQ && !asDate && !matches(`${t.title} ${t.notes} ${t.subtasks.map(s => s.title).join(' ')} ${(t.attachments ?? []).map(x => x.name).join(' ')}`, q)) continue;
      if (asDate && t.dueDate !== asDate) continue;
      if ((from || to) && !inRange(t.dueDate)) continue;
      if (!hasQ && !from && !to && status === 'all') continue;
      out.push({ kind: t.done ? 'משימה (הושלמה)' : 'משימה', title: t.title, sub: t.dueDate ? `${fmtGreg(fromDayKey(t.dueDate))} · ${formatHeb(new HDate(fromDayKey(t.dueDate)), false)}` : 'ללא תאריך', href: `#/task/${t.id}`, date: t.dueDate });
    }
    if (type === 'all' || type === 'special') for (const s of specials.value) {
      const hd = originalHDate(s);
      if (hasQ && !asDate && !matches(`${s.name} ${s.relation} ${s.notes} ${(s.attachments ?? []).map(x => x.name).join(' ')} ${formatHeb(hd)} ${hebMonthName(hd.getMonth(), hd.getFullYear())} ${gem(hd.getDate())}`, q)) continue;
      const nx = nextOccurrence(s, from || today);
      if (asDate && nx?.date !== asDate) continue;
      if ((from || to) && !inRange(nx?.date)) continue;
      if (!hasQ && !from && !to) continue;
      out.push({ kind: { birthday: 'יום הולדת', anniversary: 'יום נישואין', yahrzeit: 'אזכרה', other: 'תאריך מיוחד' }[s.kind], title: s.name, sub: `${formatHeb(hd)}${nx ? ' · הבא: ' + fmtGreg(fromDayKey(nx.date)) : ''}`, href: `#/special/${s.id}`, date: nx?.date });
    }
    if (hasQ && !asDate && (type === 'all' || type === 'holiday')) {
      const r = jewishRange(new Date(), new Date(Date.now() + 400 * 864e5), currentPlace.value, settings.value.zmanim);
      const seen = new Set<string>();
      for (const [day, v] of [...r.entries()].sort()) for (const i of v.items) {
        if (i.category === 'times' || seen.has(i.desc)) continue;
        if (!matches(`${i.title} ${i.desc}`, q)) continue;
        seen.add(i.desc);
        out.push({ kind: 'מועד', title: i.title, sub: `${fmtGreg(fromDayKey(day), { weekday: true })}`, href: `#/holiday/${encodeURIComponent(i.desc)}?date=${day}`, date: day });
      }
    }
    if (hasQ && !asDate && (type === 'all' || type === 'learning')) {
      for (const b of bookmarks.value) if (matches(`${b.title} ${b.url}`, q)) out.push({ kind: 'קישור שמור', title: b.title, sub: b.url, href: b.url });
      for (const p of PROGRAMS) if (matches(p.name, q)) out.push({ kind: 'לימוד', title: p.name, sub: 'לימוד יומי', href: '#/learning' });
    }
    return out.slice(0, 300);
  }, [q, type, cat, status, from, to, loc, cal, events.value, tasks.value, specials.value, bookmarks.value]);

  return (
    <div class="screen">
      <TopBar title="חיפוש" backTo={true} />
      <div class="card">
        <input class="input" type="search" autoFocus placeholder="אירוע, משימה, שם, חג או תאריך (למשל: י״ד אייר, 14/5/2026)" value={q} onInput={e => setQ((e.target as HTMLInputElement).value)} aria-label="מחרוזת חיפוש" />
        <details style={{ marginTop: 6 }}>
          <summary><Icon name="filter" size={18} /> סינון</summary>
          <div class="row wrap">
            <Field label="סוג"><Select value={type} options={[['all', 'הכול'], ['event', 'אירועים'], ['task', 'משימות'], ['special', 'ימים מיוחדים'], ['holiday', 'חגים'], ['learning', 'לימוד וקישורים']]} onChange={setType} /></Field>
            <Field label="קטגוריה"><Select value={cat} options={[['all', 'הכול'], ...categories.value.map(c => [c.id, c.name] as [string, string])]} onChange={setCat} /></Field>
            <Field label="יומן"><Select value={cal} options={[['all', 'הכול'], ['local', 'מקומי'], ['ext', 'מסונכרן']]} onChange={setCal} /></Field>
            <Field label="סטטוס משימה"><Select value={status} options={[['all', 'הכול'], ['open', 'פתוחות'], ['done', 'הושלמו']]} onChange={setStatus} /></Field>
          </div>
          <div class="row wrap">
            <Field label="מתאריך"><input class="input" type="date" value={from} onInput={e => setFrom((e.target as HTMLInputElement).value)} /></Field>
            <Field label="עד תאריך"><input class="input" type="date" value={to} onInput={e => setTo((e.target as HTMLInputElement).value)} /></Field>
            <Field label="מיקום"><input class="input" value={loc} onInput={e => setLoc((e.target as HTMLInputElement).value)} /></Field>
          </div>
        </details>
      </div>
      <div class="card" style={{ marginTop: 10 }}>
        {hits.length ? <div class="list">{hits.map(h => (
          <a class="item" href={h.href} target={h.href.startsWith('http') ? '_blank' : undefined} rel="noopener">
            <span class="bar" style={{ background: h.color ?? 'var(--primary)' }} />
            <div class="grow"><div class="t">{h.title}</div><div class="s"><span class="badge">{h.kind}</span> {h.sub}</div></div>
            {h.date && <button class="btn ghost small" onClick={e => { e.preventDefault(); nav(`/calendar?date=${h.date}`); }}>ללוח</button>}
          </a>
        ))}</div> : <Empty>{q || from || to ? 'לא נמצאו תוצאות' : 'הקלד לחיפוש. החיפוש מתעלם מאותיות סופיות, ניקוד וגרשיים.'}</Empty>}
      </div>
    </div>
  );
}

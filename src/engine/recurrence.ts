// Recurrence engine – Gregorian (RFC-5545-like subset) and Hebrew-calendar rules.
// Works purely on civil day keys (YYYY-MM-DD); times of day are applied by the caller.
import { HDate, months } from '@hebcal/core';
import { dayKey, fromDayKey, hebMonthName, gem } from './hebrew';

export type MissingDayRule = 'before' | 'after' | 'skip';
export type AdarRule = 'adar1' | 'adar2' | 'both';

export interface Recurrence {
  freq: 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'hebMonthly' | 'hebYearly';
  interval: number;                  // every N units (>=1)
  byWeekday?: number[];              // weekly: 0=Sunday..6=Saturday
  monthlyMode?: 'day' | 'nthWeekday' | 'lastWeekday';
  missingDay?: MissingDayRule;       // when the anchor day does not exist in a period
  adarRule?: AdarRule;               // hebYearly: anchor in (non-leap) Adar, target is a leap year
  until?: string;                    // inclusive day key
  count?: number;                    // total number of occurrences
}

export const NO_RECURRENCE: Recurrence = { freq: 'none', interval: 1 };

const MAX_ITER = 200000;

function ymd(d: Date) { return { y: d.getFullYear(), m: d.getMonth(), d: d.getDate() }; }
function daysInGregMonth(y: number, m: number) { return new Date(y, m + 1, 0).getDate(); }

/** Resolve a Gregorian day-of-month that may not exist in that month. */
function resolveGregDay(y: number, m: number, d: number, rule: MissingDayRule): Date | null {
  const dim = daysInGregMonth(y, m);
  if (d <= dim) return new Date(y, m, d, 12);
  if (rule === 'before') return new Date(y, m, dim, 12);
  if (rule === 'after') return new Date(y, m + 1, 1, 12);
  return null;
}

function nthWeekdayOfMonth(y: number, m: number, weekday: number, n: number): Date | null {
  if (n === -1) {
    const last = new Date(y, m + 1, 0, 12);
    const diff = (last.getDay() - weekday + 7) % 7;
    return new Date(y, m, last.getDate() - diff, 12);
  }
  const first = new Date(y, m, 1, 12);
  const diff = (weekday - first.getDay() + 7) % 7;
  const day = 1 + diff + (n - 1) * 7;
  if (day > daysInGregMonth(y, m)) return null;
  return new Date(y, m, day, 12);
}

/** Hebrew month index in "months since epoch" terms, to step monthly across leap years. */
function hebMonthsInYear(y: number) { return HDate.isLeapYear(y) ? 13 : 12; }
function hebMonthOrder(y: number): number[] {
  const l = [7, 8, 9, 10, 11, 12];
  if (HDate.isLeapYear(y)) l.push(13);
  l.push(1, 2, 3, 4, 5, 6);
  return l;
}

/** Resolve hebrew day in a month that may have only 29 days. */
function resolveHebDay(y: number, m: number, d: number, rule: MissingDayRule): HDate | null {
  const dim = HDate.daysInMonth(m, y);
  if (d <= dim) return new HDate(d, m, y);
  if (rule === 'before') return new HDate(dim, m, y);
  if (rule === 'after') return new HDate(dim, m, y).add(d - dim, 'd'); // day after the last day = 1st of next month
  return null;
}

/** Map an anchor Hebrew month into a target year (handles Adar / Adar I / Adar II). */
export function hebYearlyTargets(anchor: HDate, targetYear: number, adarRule: AdarRule): number[] {
  const am = anchor.getMonth();
  const anchorLeap = HDate.isLeapYear(anchor.getFullYear());
  const targetLeap = HDate.isLeapYear(targetYear);
  if (am === months.ADAR_II) return [targetLeap ? months.ADAR_II : months.ADAR_I];
  if (am === months.ADAR_I) {
    if (anchorLeap) return [months.ADAR_I]; // anchor in Adar I: Adar I in leap years, Adar in ordinary years
    // anchor in plain Adar of an ordinary year
    if (!targetLeap) return [months.ADAR_I];
    if (adarRule === 'adar1') return [months.ADAR_I];
    if (adarRule === 'adar2') return [months.ADAR_II];
    return [months.ADAR_I, months.ADAR_II];
  }
  return [am];
}

/** Human-readable explanation of a rule (Hebrew), shown to the user. */
export function describeRecurrence(r: Recurrence, anchorKey: string): string {
  if (!r || r.freq === 'none') return 'ללא חזרה';
  const anchor = fromDayKey(anchorKey);
  const n = r.interval > 1 ? r.interval : 0;
  const days = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
  let s = '';
  switch (r.freq) {
    case 'daily': s = n ? `כל ${n} ימים` : 'כל יום'; break;
    case 'weekly': {
      const wd = (r.byWeekday?.length ? r.byWeekday : [anchor.getDay()]).slice().sort().map(d => days[d]).join(', ');
      s = (n ? `כל ${n} שבועות` : 'כל שבוע') + ` בימי ${wd}`; break;
    }
    case 'monthly': {
      if (r.monthlyMode === 'nthWeekday' || r.monthlyMode === 'lastWeekday') {
        const nth = r.monthlyMode === 'lastWeekday' ? 'האחרון' : ['הראשון', 'השני', 'השלישי', 'הרביעי', 'החמישי'][Math.ceil(anchor.getDate() / 7) - 1];
        s = (n ? `כל ${n} חודשים` : 'כל חודש') + ` ביום ${days[anchor.getDay()]} ${nth} בחודש`;
      } else {
        s = (n ? `כל ${n} חודשים` : 'כל חודש') + ` ב-${anchor.getDate()} לחודש`;
        if (anchor.getDate() > 28) s += missingText(r.missingDay ?? 'skip', 'greg');
      }
      break;
    }
    case 'yearly':
      s = (n ? `כל ${n} שנים` : 'כל שנה') + ` ב-${anchor.getDate()}/${anchor.getMonth() + 1}`;
      if (anchor.getMonth() === 1 && anchor.getDate() === 29) s += missingText(r.missingDay ?? 'before', 'greg');
      break;
    case 'hebMonthly': {
      const hd = new HDate(anchor);
      s = (n ? `כל ${n} חודשים עבריים` : 'כל חודש עברי') + ` ב-${gem(hd.getDate())} לחודש`;
      if (hd.getDate() === 30) s += missingText(r.missingDay ?? 'before', 'heb');
      break;
    }
    case 'hebYearly': {
      const hd = new HDate(anchor);
      s = (n ? `כל ${n} שנים עבריות` : 'כל שנה עברית') + ` ב-${gem(hd.getDate())} ב${hebMonthName(hd.getMonth(), hd.getFullYear())}`;
      if (hd.getDate() === 30) s += missingText(r.missingDay ?? 'before', 'heb');
      const plainAdar = hd.getMonth() === months.ADAR_I && !HDate.isLeapYear(hd.getFullYear());
      if (plainAdar) s += { adar1: '; בשנה מעוברת – באדר א׳', adar2: '; בשנה מעוברת – באדר ב׳', both: '; בשנה מעוברת – גם באדר א׳ וגם באדר ב׳' }[r.adarRule ?? 'adar2'];
      if (hd.getMonth() === months.ADAR_II) s += '; בשנה פשוטה – באדר';
      if (hd.getMonth() === months.ADAR_I && HDate.isLeapYear(hd.getFullYear())) s += '; בשנה פשוטה – באדר';
      break;
    }
  }
  if (r.until) s += `, עד ${r.until.split('-').reverse().join('/')}`;
  else if (r.count) s += `, ${r.count} פעמים`;
  return s;
}

function missingText(rule: MissingDayRule, cal: 'greg' | 'heb') {
  const unit = cal === 'heb' ? 'כשהחודש בן 29 יום' : 'כשהיום אינו קיים בחודש';
  return { before: ` (${unit} – ביום האחרון של החודש)`, after: ` (${unit} – ביום הראשון של החודש הבא)`, skip: ` (${unit} – מדלגים)` }[rule];
}

/**
 * Expand occurrences (as day keys) that fall within [rangeStart, rangeEnd] (inclusive day keys).
 * `anchorKey` is the first occurrence's date. Exceptions are applied by the caller.
 */
export function expand(r: Recurrence, anchorKey: string, rangeStart: string, rangeEnd: string): string[] {
  const out: string[] = [];
  if (!r || r.freq === 'none') {
    if (anchorKey >= rangeStart && anchorKey <= rangeEnd) out.push(anchorKey);
    return out;
  }
  const interval = Math.max(1, Math.floor(r.interval || 1));
  const until = r.until && r.until < rangeEnd ? r.until : rangeEnd;
  const limit = r.count && r.count > 0 ? r.count : Infinity;
  let produced = 0;
  const anchor = fromDayKey(anchorKey);
  const emit = (d: Date | HDate | null): boolean => {
    if (!d) return true;
    const g = d instanceof HDate ? d.greg() : d;
    const k = dayKey(g);
    if (k < anchorKey) return true;
    if (k > until) return false;
    produced++;
    if (produced > limit) return false;
    if (k >= rangeStart) out.push(k);
    return true;
  };
  let iter = 0;
  switch (r.freq) {
    case 'daily': {
      // Jump close to rangeStart when there is no count limit.
      let start = anchor;
      if (limit === Infinity && rangeStart > anchorKey) {
        const diff = Math.floor((fromDayKey(rangeStart).getTime() - anchor.getTime()) / 864e5);
        start = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + Math.floor(diff / interval) * interval, 12);
      }
      for (let d = start; iter++ < MAX_ITER; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + interval, 12)) {
        if (!emit(d)) break;
      }
      break;
    }
    case 'weekly': {
      const wds = (r.byWeekday && r.byWeekday.length ? r.byWeekday : [anchor.getDay()]).slice().sort();
      let weekStart = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() - anchor.getDay(), 12);
      if (limit === Infinity && rangeStart > anchorKey) {
        const diffW = Math.floor((fromDayKey(rangeStart).getTime() - weekStart.getTime()) / (7 * 864e5));
        const jump = Math.max(0, Math.floor(diffW / interval) - 1) * interval;
        weekStart = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + jump * 7, 12);
      }
      outer: for (; iter++ < MAX_ITER; weekStart = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + 7 * interval, 12)) {
        for (const wd of wds) {
          const d = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + wd, 12);
          if (!emit(d)) break outer;
        }
      }
      break;
    }
    case 'monthly': {
      const { y, m, d } = ymd(anchor);
      const wd = anchor.getDay();
      const nth = r.monthlyMode === 'lastWeekday' ? -1 : Math.ceil(d / 7);
      for (let i = 0; iter++ < MAX_ITER; i += interval) {
        const yy = y + Math.floor((m + i) / 12), mm = (m + i) % 12;
        let date: Date | null;
        if (r.monthlyMode === 'nthWeekday' || r.monthlyMode === 'lastWeekday') date = nthWeekdayOfMonth(yy, mm, wd, nth === 5 ? -1 : nth);
        else date = resolveGregDay(yy, mm, d, r.missingDay ?? 'skip');
        if (date && dayKey(date) > until) break;
        if (!emit(date)) break;
      }
      break;
    }
    case 'yearly': {
      const { y, m, d } = ymd(anchor);
      for (let yy = y; iter++ < MAX_ITER; yy += interval) {
        const date = resolveGregDay(yy, m, d, r.missingDay ?? 'before');
        if (!date) { if (yy > Number(until.slice(0, 4))) break; continue; }
        if (!emit(date)) break;
      }
      break;
    }
    case 'hebMonthly': {
      const a = new HDate(anchor);
      let y = a.getFullYear();
      let order = hebMonthOrder(y);
      let idx = order.indexOf(a.getMonth());
      const dd = a.getDate();
      for (; iter++ < MAX_ITER;) {
        const hd = resolveHebDay(y, order[idx], dd, r.missingDay ?? 'before');
        if (hd && dayKey(hd.greg()) > until) break;
        if (!emit(hd)) break;
        idx += interval;
        while (idx >= order.length) { idx -= order.length; y++; order = hebMonthOrder(y); }
      }
      break;
    }
    case 'hebYearly': {
      const a = new HDate(anchor);
      const dd = a.getDate();
      for (let y = a.getFullYear(); iter++ < MAX_ITER; y += interval) {
        const ms = y === a.getFullYear() ? [a.getMonth()] : hebYearlyTargets(a, y, r.adarRule ?? 'adar2');
        let stop = false;
        let any = false;
        const dates = ms.map(m => resolveHebDay(y, m, dd, r.missingDay ?? 'before')).filter(Boolean) as HDate[];
        dates.sort((p, q) => p.abs() - q.abs());
        for (const hd of dates) {
          any = true;
          if (!emit(hd)) { stop = true; break; }
        }
        if (stop) break;
        if (!any && new HDate(1, months.TISHREI, y).greg() > fromDayKey(until)) break;
      }
      break;
    }
  }
  return out;
}

export { hebMonthsInYear };

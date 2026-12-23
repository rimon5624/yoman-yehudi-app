// Birthdays, wedding anniversaries and yahrzeits (azkarot).
// Rules (documented, from Reingold & Dershowitz "Calendrical Calculations" as implemented by @hebcal/hdate):
//  • Birthday / anniversary by Hebrew date: if the day does not exist in the target year (30 Cheshvan/Kislev/Adar I),
//    it is postponed to the 1st of the following month. Born in Adar of an ordinary year or Adar II → Adar II in leap years.
//  • Yahrzeit: 30 Cheshvan/Kislev depends on the first anniversary; otherwise moves to the last day of the month.
//    Death in Adar II → last Adar of the target year. Death in Adar of an ordinary year, observed in a leap year:
//    customs differ (Rema: Adar I; Mechaber: Adar II; some observe both) – user-selectable `adarRule`.
import { HDate, months, getYahrzeitHD, getBirthdayHD } from '@hebcal/hdate';
import { dayKey, fromDayKey } from './hebrew';
import type { AdarRule } from './recurrence';

export type SpecialKind = 'birthday' | 'anniversary' | 'yahrzeit' | 'other';
/** Which calendar sets the yearly date; 'both' = remember on the Hebrew AND the Gregorian anniversary. */
export type DateBasis = 'heb' | 'greg' | 'both';

export interface SpecialDateInput {
  kind: SpecialKind;
  gregDate: string;          // YYYY-MM-DD civil date of the original event
  afterSunset: boolean;      // event happened after sunset → Hebrew date is the following day
  basis: DateBasis;          // which calendar determines the yearly anniversary
  adarRule?: AdarRule;       // yahrzeit only (death in plain Adar observed in a leap year)
}

export function originalHDate(s: SpecialDateInput): HDate {
  const hd = new HDate(fromDayKey(s.gregDate));
  return s.afterSunset ? hd.next() : hd;
}

export interface Occurrence { date: string; years: number; hd: HDate; note?: string; /** with basis 'both': which anniversary this is */ which?: 'heb' | 'greg' | 'both' }

/** Occurrences within the Hebrew year `hyear` (heb basis) – may return 2 for "both Adars". */
function hebOccurrences(s: SpecialDateInput, hyear: number): Occurrence[] {
  const orig = originalHDate(s);
  const years = hyear - orig.getFullYear();
  if (s.kind === 'yahrzeit') {
    if (hyear <= orig.getFullYear()) return [];
    const plainAdar = orig.getMonth() === months.ADAR_I && !HDate.isLeapYear(orig.getFullYear());
    if (plainAdar && HDate.isLeapYear(hyear)) {
      const rule = s.adarRule ?? 'adar1';
      const d = Math.min(orig.getDate(), 29);
      const a1 = new HDate(orig.getDate() === 30 ? 30 : d, months.ADAR_I, hyear); // Adar I has 30 days in leap years
      const a2 = new HDate(Math.min(orig.getDate(), 29), months.ADAR_II, hyear);
      const list: Occurrence[] = [];
      if (rule === 'adar1' || rule === 'both') list.push({ date: dayKey(a1.greg()), years, hd: a1, note: rule === 'both' ? 'אדר א׳' : undefined });
      if (rule === 'adar2' || rule === 'both') list.push({ date: dayKey(a2.greg()), years, hd: a2, note: rule === 'both' ? 'אדר ב׳' : undefined });
      return list;
    }
    const r = getYahrzeitHD(hyear, orig);
    if (!r) return [];
    const hd = new HDate(r.dd, r.mm, r.yy);
    return [{ date: dayKey(hd.greg()), years, hd }];
  }
  if (hyear < orig.getFullYear()) return [];
  const r = getBirthdayHD(hyear, orig);
  if (!r) return [];
  const hd = new HDate(r.dd, r.mm, r.yy);
  return [{ date: dayKey(hd.greg()), years, hd }];
}

function gregOccurrence(s: SpecialDateInput, year: number): Occurrence | null {
  const o = fromDayKey(s.gregDate);
  if (year < o.getFullYear() || (s.kind === 'yahrzeit' && year === o.getFullYear())) return null;
  let d = new Date(year, o.getMonth(), o.getDate(), 12);
  if (d.getMonth() !== o.getMonth()) d = new Date(year, o.getMonth() + 1, 0, 12); // Feb 29 → Feb 28
  return { date: dayKey(d), years: year - o.getFullYear(), hd: new HDate(d) };
}

/** All occurrences with civil date in [from, to] (inclusive day keys). */
export function occurrencesBetween(s: SpecialDateInput, from: string, to: string): Occurrence[] {
  if (s.basis === 'both') {
    // both anniversaries; when they fall on the same day they are shown once
    const heb = occurrencesBetween({ ...s, basis: 'heb' }, from, to).map(o => ({ ...o, which: 'heb' as const }));
    const greg = occurrencesBetween({ ...s, basis: 'greg' }, from, to).map(o => ({ ...o, which: 'greg' as const }));
    const out: Occurrence[] = [...heb];
    for (const g of greg) { const same = out.find(o => o.date === g.date); if (same) same.which = 'both'; else out.push(g); }
    for (const o of out) o.note = [o.note, o.which === 'heb' ? 'לפי התאריך העברי' : o.which === 'greg' ? 'לפי התאריך הלועזי' : 'העברי והלועזי באותו יום'].filter(Boolean).join(' · ');
    return out.sort((a, b) => a.date.localeCompare(b.date));
  }
  const out: Occurrence[] = [];
  if (s.basis === 'greg') {
    for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) {
      const o = gregOccurrence(s, y);
      if (o && o.date >= from && o.date <= to) out.push(o);
    }
    return out;
  }
  const hy1 = new HDate(fromDayKey(from)).getFullYear();
  const hy2 = new HDate(fromDayKey(to)).getFullYear();
  for (let y = hy1; y <= hy2; y++) for (const o of hebOccurrences(s, y)) if (o.date >= from && o.date <= to) out.push(o);
  if (s.kind !== 'yahrzeit' && s.gregDate >= from && s.gregDate <= to && !out.some(o => o.years === 0)) {
    // the original day itself (years = 0) is shown for birthdays/anniversaries
  }
  return out.filter(o => o.years > 0 || s.kind === 'other');
}

/** Next occurrence on or after `fromKey`. */
export function nextOccurrence(s: SpecialDateInput, fromKey: string): Occurrence | null {
  const to = dayKey(new Date(fromDayKey(fromKey).getFullYear() + 2, 11, 31));
  return occurrencesBetween(s, fromKey, to)[0] ?? null;
}

/** Current age in years (Hebrew basis → by Hebrew birthday; Gregorian → by civil birthday). */
export function ageOn(s: SpecialDateInput, onKey: string): number {
  if (s.basis === 'greg') {
    const o = fromDayKey(s.gregDate), on = fromDayKey(onKey);
    let a = on.getFullYear() - o.getFullYear();
    if (on.getMonth() < o.getMonth() || (on.getMonth() === o.getMonth() && on.getDate() < o.getDate())) a--;
    return a;
  }
  const orig = originalHDate(s);
  const onHd = new HDate(fromDayKey(onKey));
  let a = onHd.getFullYear() - orig.getFullYear();
  const thisYear = hebOccurrences({ ...s, kind: 'birthday' }, onHd.getFullYear())[0];
  if (thisYear && thisYear.date > onKey) a--;
  return Math.max(0, a);
}

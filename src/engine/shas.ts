// Babylonian Talmud tractates (last daf per the standard Vilna pagination) and Daf Yomi progress helpers.
import { DafYomi } from '@hebcal/learning';

/** Days in a Daf Yomi cycle since the 8th cycle (1975): 2711. */
export const NEW_CYCLE_LENGTH = 2711;
import { gematriya } from '@hebcal/core';
import { dayKey, addDays, fromDayKey } from './hebrew';

/** [english key (hebcal), Hebrew name, last daf]. Tractates start at daf 2. Kinnim/Tamid/Middot are studied inside Meilah in Daf Yomi. */
export const MASECHTOT: [string, string, number][] = [
  ['Berachot', 'ברכות', 64], ['Shabbat', 'שבת', 157], ['Eruvin', 'עירובין', 105], ['Pesachim', 'פסחים', 121], ['Shekalim', 'שקלים', 22],
  ['Yoma', 'יומא', 88], ['Sukkah', 'סוכה', 56], ['Beitzah', 'ביצה', 40], ['Rosh Hashana', 'ראש השנה', 35], ['Taanit', 'תענית', 31],
  ['Megillah', 'מגילה', 32], ['Moed Katan', 'מועד קטן', 29], ['Chagigah', 'חגיגה', 27], ['Yevamot', 'יבמות', 122], ['Ketubot', 'כתובות', 112],
  ['Nedarim', 'נדרים', 91], ['Nazir', 'נזיר', 66], ['Sotah', 'סוטה', 49], ['Gitin', 'גיטין', 90], ['Kiddushin', 'קידושין', 82],
  ['Baba Kamma', 'בבא קמא', 119], ['Baba Metzia', 'בבא מציעא', 119], ['Baba Batra', 'בבא בתרא', 176], ['Sanhedrin', 'סנהדרין', 113],
  ['Makkot', 'מכות', 24], ['Shevuot', 'שבועות', 49], ['Avodah Zarah', 'עבודה זרה', 76], ['Horayot', 'הוריות', 14], ['Zevachim', 'זבחים', 120],
  ['Menachot', 'מנחות', 110], ['Chullin', 'חולין', 142], ['Bechorot', 'בכורות', 61], ['Arachin', 'ערכין', 34], ['Temurah', 'תמורה', 34],
  ['Keritot', 'כריתות', 28], ['Meilah', 'מעילה', 37], ['Niddah', 'נדה', 73],
];
export const SEFARIA_NAME: Record<string, string> = { 'Gitin': 'Gittin', 'Baba Kamma': 'Bava_Kamma', 'Baba Metzia': 'Bava_Metzia', 'Baba Batra': 'Bava_Batra', 'Rosh Hashana': 'Rosh_Hashanah', 'Moed Katan': 'Moed_Katan', 'Avodah Zarah': 'Avodah_Zarah', 'Berachot': 'Berakhot', 'Nedarim': 'Nedarim', 'Keritot': 'Keritot', 'Meilah': 'Meilah', 'Beitzah': 'Beitzah', 'Chagigah': 'Chagigah', 'Chullin': 'Chullin', 'Bechorot': 'Bekhorot', 'Arachin': 'Arakhin', 'Ketubot': 'Ketubot', 'Sotah': 'Sotah', 'Makkot': 'Makkot', 'Taanit': 'Taanit', 'Megillah': 'Megillah', 'Sukkah': 'Sukkah', 'Yoma': 'Yoma' };
export const sefariaDaf = (masechet: string, daf: number) => `https://www.sefaria.org/${(SEFARIA_NAME[masechet] ?? masechet).replace(/ /g, '_')}.${daf}a?lang=bi`;
export const hebName = (en: string) => MASECHTOT.find(m => m[0] === en)?.[1] ?? en;
export const dafLabel = (daf: number) => gematriya(daf);

export interface DafInfo { masechet: string; heb: string; daf: number; date: string }
export function dafOn(date: Date): DafInfo | null {
  try {
    const d = new DafYomi(date);
    return { masechet: d.getName(), heb: hebName(d.getName()), daf: Number(d.getBlatt()), date: dayKey(date) };
  } catch { return null; }
}

/** Progress within the current tractate and the whole cycle. */
export function dafYomiProgress(today: Date) {
  const cur = dafOn(today);
  if (!cur) return null;
  let start = today, end = today;
  for (let i = 0; i < 200; i++) { const p = addDays(start, -1); if (dafOn(p)?.masechet !== cur.masechet) break; start = p; }
  for (let i = 0; i < 200; i++) { const n = addDays(end, 1); if (dafOn(n)?.masechet !== cur.masechet) break; end = n; }
  const totalDays = Math.round((end.getTime() - start.getTime()) / 864e5) + 1;
  const doneDays = Math.round((today.getTime() - start.getTime()) / 864e5);
  // cycle start = last date where the daf was Berachot 2
  let cs = today;
  for (let i = 0; i < NEW_CYCLE_LENGTH + 5; i++) { const x = dafOn(cs); if (x?.masechet === 'Berachot' && x.daf === 2) break; cs = addDays(cs, -1); }
  const cycleDay = Math.round((today.getTime() - cs.getTime()) / 864e5) + 1;
  return { ...cur, masechetStart: dayKey(start), masechetEnd: dayKey(end), masechetPct: doneDays / totalDays, masechetDaysLeft: totalDays - doneDays - 1, cycleDay, cycleLength: NEW_CYCLE_LENGTH, cyclePct: cycleDay / NEW_CYCLE_LENGTH };
}

/** Dafim since `from` (inclusive) up to yesterday that were not marked done. */
export function missedDafim(from: string, today: Date, isDone: (date: string) => boolean): DafInfo[] {
  const out: DafInfo[] = [];
  if (!from) return out;
  for (let d = fromDayKey(from); dayKey(d) < dayKey(today); d = addDays(d, 1)) {
    const k = dayKey(d);
    if (!isDone(k)) { const x = dafOn(d); if (x) out.push(x); }
    if (out.length > 400) break;
  }
  return out;
}

/** Personal goal plan: remaining dafim and today's assignment. */
export function goalPlan(goal: { fromDaf: number; toDaf: number; targetDate: string; done: number[] }, today: Date) {
  const all = Array.from({ length: goal.toDaf - goal.fromDaf + 1 }, (_, i) => goal.fromDaf + i);
  const remaining = all.filter(d => !goal.done.includes(d));
  const daysLeft = Math.max(1, Math.round((fromDayKey(goal.targetDate).getTime() - fromDayKey(dayKey(today)).getTime()) / 864e5) + 1);
  const perDay = Math.max(1, Math.ceil(remaining.length / daysLeft));
  return { total: all.length, remaining, pct: (all.length - remaining.length) / all.length, perDay, daysLeft, todays: remaining.slice(0, perDay), overdue: dayKey(today) > goal.targetDate && remaining.length > 0 };
}

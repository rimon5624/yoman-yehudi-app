// Daily learning schedules – computed locally by @hebcal/learning (no network needed). Text links point to Sefaria
// (CC-licensed texts, linked – never copied into the app).
import { HDate, DailyLearning } from '@hebcal/core';
import '@hebcal/learning';
import { stripNikud } from './jewish';
import { dayKey, addDays } from './hebrew';

export interface Program { id: string; name: string; group: 'gemara' | 'mishna' | 'halacha' | 'tanakh' | 'musar' | 'chassidut'; note?: string }

export const PROGRAMS: Program[] = [
  { id: 'dafyomi', name: 'דף יומי בבלי', group: 'gemara' },
  { id: 'yerushalmi-vilna', name: 'דף יומי ירושלמי', group: 'gemara' },
  { id: 'dafweekly', name: 'דף שבועי', group: 'gemara' },
  { id: 'dirshuamudyomi', name: 'עמוד יומי (דרשו)', group: 'gemara' },
  { id: 'mishnayomi', name: 'משנה יומית', group: 'mishna' },
  { id: 'perekyomi', name: 'פרק משנה יומי', group: 'mishna' },
  { id: 'kitzurshulchanaruch', name: 'קיצור שולחן ערוך יומי', group: 'halacha' },
  { id: 'arukhhashulchanyomi', name: 'ערוך השולחן יומי', group: 'halacha' },
  { id: 'rambam1', name: 'רמב״ם יומי – פרק אחד', group: 'halacha' },
  { id: 'rambam3', name: 'רמב״ם יומי – שלושה פרקים', group: 'halacha' },
  { id: 'psalms', name: 'תהילים יומי (לפי ימי החודש)', group: 'tanakh' },
  { id: 'nachyomi', name: 'נ״ך יומי', group: 'tanakh' },
  { id: 'tanakhyomi', name: 'תנ״ך יומי', group: 'tanakh' },
  { id: '929', name: '929 – פרק תנ״ך ביום', group: 'tanakh' },
  { id: 'chofetzchaim', name: 'חפץ חיים יומי', group: 'musar' },
  { id: 'shemirathalashon', name: 'שמירת הלשון יומי', group: 'musar' },
  { id: 'pirkeiavotsummer', name: 'פרקי אבות (שבתות הקיץ)', group: 'musar' },
  { id: 'tanyayomi', name: 'תניא יומי', group: 'chassidut' },
];

export const GROUP_NAMES: Record<Program['group'], string> = {
  gemara: 'גמרא', mishna: 'משנה', halacha: 'הלכה יומית', tanakh: 'תנ״ך ותהילים', musar: 'מוסר', chassidut: 'חסידות',
};

export interface LearningItem { program: Program; title: string; url?: string; available: boolean }

export function learningFor(date: Date, programId: string, il: boolean): LearningItem {
  const program = PROGRAMS.find(p => p.id === programId)!;
  try {
    const ev: any = DailyLearning.lookup(programId, new HDate(date), il);
    if (!ev) return { program, title: 'אין לימוד ביום זה', available: false };
    let title = stripNikud(ev.render('he')).replace(/^דף יומי:\s*/, '').replace(/^Dirshu Amud HaYomi:\s*/, '').replace(/^Kitzur Shulchan Arukh\s*/, '').replace(/^תניא:\s*/, '');
    return { program, title, url: typeof ev.url === 'function' ? ev.url() : undefined, available: true };
  } catch {
    return { program, title: 'לא זמין', available: false };
  }
}

/** Weekly Tehillim (by day of the week, traditional 7-day division). */
const WEEKLY_PSALMS = ['1-29', '30-50', '51-72', '73-89', '90-106', '107-119', '120-150'];
export function weeklyTehillim(date: Date): LearningItem {
  const r = WEEKLY_PSALMS[date.getDay()];
  return { program: { id: 'psalmsweekly', name: 'תהילים לפי ימי השבוע', group: 'tanakh' }, title: `תהילים ${r}`, url: `https://www.sefaria.org/Psalms.${r}?lang=bi`, available: true };
}

/** The date of the last daf of the current Daf Yomi cycle (computed by scanning the schedule, not hard-coded). */
export function dafYomiCycleEnd(from: Date): string | null {
  let d = new Date(from.getFullYear(), from.getMonth(), from.getDate(), 12);
  for (let i = 0; i < 2800; i++) {
    const a = learningFor(d, 'dafyomi', true);
    const b = learningFor(addDays(d, 1), 'dafyomi', true);
    if (a.available && b.available && /נדה/.test(a.title) && /ברכות/.test(b.title)) return dayKey(d);
    d = addDays(d, 1);
  }
  return null;
}

export function videoLink(provider: string, item: LearningItem): string | undefined {
  if (!item.available) return undefined;
  const q = encodeURIComponent(`${item.program.name} ${item.title}`);
  if (provider === 'youtube') return `https://www.youtube.com/results?search_query=${q}`;
  if (provider === 'kolhalashon') return `https://www.kolhalashon.com/`;
  return item.url;
}

// Plain-language Hebrew summary of a day – used for the morning notification and read-aloud.
import { HDate } from '@hebcal/core';
import type { CalEvent, Task, SpecialDate, Settings, Category } from '../data/types';
import type { Place } from '../engine/cities';
import { agenda } from '../data/agenda';
import { computeZmanim } from '../engine/zmanim';
import { jewishDay } from '../engine/jewish';
import { formatHeb, dayKey, HEB_WEEKDAYS, GREG_MONTHS } from '../engine/hebrew';
import { learningFor } from '../engine/learning';

export interface SummaryInput { events: CalEvent[]; tasks: Task[]; specials: SpecialDate[]; categories: Category[]; settings: Settings; place: Place }

const t2 = (d: Date | null | undefined, tz: string) => d ? new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz }).format(d) : '';

export function daySummary(inp: SummaryInput, date: Date, opts: { short?: boolean } = {}): { title: string; text: string; lines: string[] } {
  const k = dayKey(date);
  const s = inp.settings, place = inp.place;
  const ag = agenda({ ...inp, today: k }, k, k).get(k) ?? [];
  const jd = jewishDay(date, place, s.zmanim);
  const lines: string[] = [];
  const hol = jd.items.filter(i => i.category !== 'times' && i.category !== 'omer').map(i => i.title);
  if (hol.length) lines.push(hol.join(', '));
  if (jd.omer) lines.push(`ספירת העומר: ${jd.omer} לעומר`);
  const evs = ag.filter(i => i.kind === 'event');
  if (evs.length) lines.push(`${evs.length === 1 ? 'אירוע אחד' : evs.length + ' אירועים'}: ` + evs.map(e => (e.allDay ? '' : t2(e.start, Intl.DateTimeFormat().resolvedOptions().timeZone) + ' ') + e.title).join('; '));
  else if (!opts.short) lines.push('אין אירועים ביומן');
  const open = inp.tasks.filter(t => !t.done && !t.archived && t.dueDate && t.dueDate <= k);
  const overdue = open.filter(t => t.dueDate < k).length;
  if (open.length) lines.push(`${open.length} משימות${overdue ? `, מהן ${overdue} באיחור` : ''}: ` + open.slice(0, 5).map(t => t.title).join('; '));
  const sp = ag.filter(i => ['birthday', 'anniversary', 'yahrzeit', 'other'].includes(i.kind));
  if (sp.length) lines.push(sp.map(i => i.title).join('; '));
  for (const t of jd.items.filter(i => i.category === 'times')) lines.push(`${t.title} ב-${t2(t.time, place.tz)}`);
  const z = computeZmanim(place, date, s.zmanim);
  const g = (key: string) => t2(z.find(x => x.key === key)?.time, place.tz);
  lines.push(`סוף זמן קריאת שמע ${g('shma')}, שקיעה ${g('sunset')}`);
  if (!opts.short) {
    const learn = s.learningPrograms.slice(0, 2).map(p => learningFor(date, p, place.il)).filter(l => l.available);
    if (learn.length) lines.push('לימוד: ' + learn.map(l => `${l.program.name} – ${l.title}`).join('; '));
  }
  const title = `יום ${HEB_WEEKDAYS[date.getDay()]}, ${formatHeb(new HDate(date))}`;
  const spoken = `${title}. ${date.getDate()} ב${GREG_MONTHS[date.getMonth()]}. ` + lines.join('. ').replace(/(\d{1,2}):(\d{2})/g, (_m, h, mm) => mm === '00' ? `${+h}` : `${+h} ו-${+mm} דקות`) + '.';
  return { title, text: spoken, lines };
}

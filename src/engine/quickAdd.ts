// Free-text Hebrew quick-add parser ("יום שלישי ב-8 אסיפת הורים", "אזכרה לסבא י״ד אייר", "מחר ב-17:30 רופא שיניים לשעה").
// Pure function: returns a structured draft that the UI shows for confirmation before saving.
import { HDate } from '@hebcal/core';
import type { Recurrence } from './recurrence';
import { dayKey, addDays, parseGematriya, normalizeHebYear } from './hebrew';

export type DraftKind = 'event' | 'task' | 'birthday' | 'anniversary' | 'yahrzeit';
export interface QuickDraft {
  kind: DraftKind;
  title: string;
  date: string;              // YYYY-MM-DD ('' for undated task)
  time: string;              // HH:mm or '' (all-day / no time)
  endTime: string;
  durationMins: number;
  recurrence: Recurrence;
  location: string;
  matched: string[];         // human-readable list of what was recognised (shown to the user)
  /** "חצי שעה לפני השקיעה" → the event time follows that zman every day */
  zman?: { key: string; offset: number; roundTo: number };
}

/** Zman words (with/without ה) → key. */
const ZMAN_WORDS: [RegExp, string, string][] = [
  [/(?:ה)?שקיעה|(?:ה)?שקיעת החמה/, 'sunset', 'שקיעה'], [/(?:ה)?דלקת (?:ה)?נרות/, 'candle', 'הדלקת נרות'], [/צאת (?:ה)?כוכבים|צאת השבת/, 'tzeit', 'צאת הכוכבים'],
  [/(?:ה)?נץ(?: החמה)?|(?:ה)?זריחה/, 'sunrise', 'הנץ החמה'], [/(?:ה)?חצות(?: היום)?/, 'chatzot', 'חצות היום'], [/פלג (?:ה)?מנחה/, 'plag', 'פלג המנחה'],
  [/מנחה גדולה/, 'minchaGedola', 'מנחה גדולה'], [/עלות (?:ה)?שחר/, 'alos', 'עלות השחר'], [/סוף זמן (?:קריאת שמע|ק["״]ש)/, 'shma', 'סוף זמן ק״ש'],
];
/** Holidays by name → Hebrew [month, day] (hebcal month numbers; Adar → Adar II in leap years). */
const HOLIDAYS: [RegExp, number, number, string][] = [
  [/ראש השנה/, 7, 1, 'ראש השנה'], [/יום (?:ה)?כיפור(?:ים)?/, 7, 10, 'יום כיפור'], [/סוכות/, 7, 15, 'סוכות'], [/שמחת תורה/, 7, 22, 'שמחת תורה'],
  [/חנוכה/, 9, 25, 'חנוכה'], [/פורים/, 12, 14, 'פורים'], [/פסח/, 1, 15, 'פסח'], [/ל["״]?ג בעומר/, 2, 18, 'ל״ג בעומר'], [/שבועות/, 3, 6, 'שבועות'],
  [/תשעה באב|ט["״] באב/, 5, 9, 'תשעה באב'],
];

const WEEKDAYS: [RegExp, number][] = [
  [/^(?:יום\s+)?ראשון$/, 0], [/^(?:יום\s+)?שני$/, 1], [/^(?:יום\s+)?שלישי$/, 2], [/^(?:יום\s+)?רביעי$/, 3],
  [/^(?:יום\s+)?חמישי$/, 4], [/^(?:יום\s+)?שישי$/, 5], [/^(?:יום\s+)?שבת$/, 6],
];
const WD_NAMES = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const HEB_MONTHS: [RegExp, number][] = [
  [/^ניסן$/, 1], [/^אייר$/, 2], [/^סיון|סיוון$/, 3], [/^תמוז$/, 4], [/^אב$/, 5], [/^אלול$/, 6], [/^תשרי$/, 7],
  [/^(?:מר)?חשוון?$|^חשון$/, 8], [/^כסלו$/, 9], [/^טבת$/, 10], [/^שבט$/, 11], [/^אדר$/, 12],
];
const GREG_MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const HEB_NUM = '[א-ת]{1,3}(?:["״\'׳][א-ת])?';

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
const pad = (n: number) => String(n).padStart(2, '0');

export function parseQuickAdd(input: string, now = new Date()): QuickDraft {
  let text = ' ' + input.replace(/[״"]/g, '״').replace(/\s+/g, ' ').trim() + ' ';
  const matched: string[] = [];
  const take = (re: RegExp): RegExpMatchArray | null => {
    const m = text.match(re);
    if (m) text = text.replace(m[0], ' ');
    return m;
  };
  let kind: DraftKind = 'event';
  let date = '';
  let time = '';
  let durationMins = 60;
  let recurrence: Recurrence = { freq: 'none', interval: 1 };
  let location = '';

  // ---- kind ----
  if (take(/^\s*(?:משימה|לעשות|תזכיר(?:י)? לי|תזכורת)\s*:?\s*/)) { kind = 'task'; matched.push('משימה'); }
  else if (/^\s*יום הולדת(?=\s|$)/.test(text)) { kind = 'birthday'; matched.push('יום הולדת'); take(/^\s*יום הולדת\s*(?:של|ל)?/); }
  else if (/^\s*(?:יום נישואין|יום חתונה)(?=\s|$)/.test(text)) { kind = 'anniversary'; matched.push('יום נישואין'); take(/^\s*(?:יום נישואין|יום חתונה)\s*(?:של|ל)?/); }
  else if (/^\s*(?:אזכרה|יארצייט|יום פטירה)(?=\s|$)/.test(text)) { kind = 'yahrzeit'; matched.push('אזכרה'); take(/^\s*(?:אזכרה|יארצייט|יום פטירה)\s*(?:של|ל)?/); }

  // ---- location: "@מקום" or "במקום: X" ----
  const loc = take(/\s@(\S+(?:\s\S+)?)\s/) || take(/\sבמקום:?\s([^,]+?)(?=\s(?:ב-?\d|מחר|היום|$))/);
  if (loc) { location = clean(loc[1]); matched.push(`מיקום: ${location}`); }

  // ---- recurrence ----
  const recWd = take(/\sכל\s(?:יום\s)?(ראשון|שני|שלישי|רביעי|חמישי|שישי|שבת)\s/);
  if (recWd) {
    const wd = WD_NAMES.indexOf(recWd[1]);
    recurrence = { freq: 'weekly', interval: 1, byWeekday: [wd] };
    const diff = (wd - now.getDay() + 7) % 7;
    date = dayKey(addDays(now, diff));
    matched.push(`כל יום ${recWd[1]}`);
  } else if (take(/\sכל\sיום\s/)) { recurrence = { freq: 'daily', interval: 1 }; matched.push('כל יום'); }
  else if (take(/\sכל\sשבוע\s/)) { recurrence = { freq: 'weekly', interval: 1 }; matched.push('כל שבוע'); }
  else if (take(/\sכל\sחודש\s/)) { recurrence = { freq: 'monthly', interval: 1 }; matched.push('כל חודש'); }
  else if (take(/\sכל\sשנה\s(?:עברית|לפי (?:התאריך )?העברי)\s/)) { recurrence = { freq: 'hebYearly', interval: 1 }; matched.push('כל שנה עברית'); }
  else if (take(/\sכל\sשנה\s/)) { recurrence = { freq: 'yearly', interval: 1 }; matched.push('כל שנה'); }

  // ---- Hebrew date: "י״ד אייר", "בי״ד באייר", "ט״ו בשבט תשפ״ח", "14 באדר ב" ----
  const heb = take(new RegExp(`\\s(?:ב)?(${HEB_NUM}|\\d{1,2})\\s(?:ב)?(ניסן|אייר|סיוון?|תמוז|אב|אלול|תשרי|(?:מר)?חשוון?|כסלו|טבת|שבט|אדר)(\\s(?:א|ב)['׳]?)?(?:\\s(${HEB_NUM}|5\\d{3}))?\\s`));
  if (heb) {
    const d = /^\d+$/.test(heb[1]) ? +heb[1] : parseGematriya(heb[1].replace(/^ב(?=[א-ת]{2})/, ''));
    let m = HEB_MONTHS.find(([re]) => re.test(heb[2]))![1];
    const adarSuffix = heb[3]?.trim().replace(/['׳]/, '');
    let y = heb[4] ? (/^\d+$/.test(heb[4]) ? +heb[4] : normalizeHebYear(parseGematriya(heb[4]))) : 0;
    const today = new HDate(now);
    const build = (yy: number) => {
      let mm = m;
      if (m === 12 && HDate.isLeapYear(yy)) mm = adarSuffix === 'א' ? 12 : 13; // plain "Adar" in a leap year → Adar II (Purim)
      if (m === 12 && !HDate.isLeapYear(yy)) mm = 12;
      return new HDate(Math.min(d, HDate.daysInMonth(mm, yy)), mm, yy);
    };
    if (d >= 1 && d <= 30) {
      let hd: HDate;
      if (y) hd = build(y);
      else { hd = build(today.getFullYear()); if (hd.abs() < today.abs()) hd = build(today.getFullYear() + 1); }
      date = dayKey(hd.greg());
      if (recurrence.freq === 'none' && (kind === 'birthday' || kind === 'anniversary' || kind === 'yahrzeit')) recurrence = { freq: 'hebYearly', interval: 1 };
      matched.push(`תאריך עברי: ${heb[1]} ${heb[2]}${heb[3] ?? ''}`);
    }
  }

  // ---- Gregorian dates ----
  if (!date) {
    let g = take(/\s(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?\s/);
    if (g) {
      let y = g[3] ? (g[3].length === 2 ? 2000 + +g[3] : +g[3]) : now.getFullYear();
      let d = new Date(y, +g[2] - 1, +g[1], 12);
      if (!g[3] && d < addDays(now, -1)) d = new Date(y + 1, +g[2] - 1, +g[1], 12);
      if (d.getMonth() === +g[2] - 1) { date = dayKey(d); matched.push(`תאריך: ${g[0].trim()}`); }
    } else if ((g = take(new RegExp(`\\s(?:ב-?)?(\\d{1,2})\\s(?:ב)?(${GREG_MONTHS.join('|')})(?:\\s(\\d{4}))?\\s`)))) {
      const mi = GREG_MONTHS.indexOf(g[2]);
      let y = g[3] ? +g[3] : now.getFullYear();
      let d = new Date(y, mi, +g[1], 12);
      if (!g[3] && d < addDays(now, -1)) d = new Date(y + 1, mi, +g[1], 12);
      date = dayKey(d); matched.push(`תאריך: ${g[1]} ב${g[2]}`);
    }
  }
  // ---- relative days ----
  if (!date) {
    if (take(/\s(?:ה)?היום\s/)) { date = dayKey(now); matched.push('היום'); }
    else if (take(/\sמחרתיים\s/)) { date = dayKey(addDays(now, 2)); matched.push('מחרתיים'); }
    else if (take(/\sמחר\s/)) { date = dayKey(addDays(now, 1)); matched.push('מחר'); }
    else if (take(/\sבשבוע הבא\s/)) { date = dayKey(addDays(now, 7)); matched.push('בשבוע הבא'); }
    else if (take(/\sבעוד\s(\d+|שבוע|שבועיים)\s?(ימים|יום)?\s/)) {
      const m = input.match(/בעוד\s(\d+|שבוע|שבועיים)/)!;
      const n = m[1] === 'שבוע' ? 7 : m[1] === 'שבועיים' ? 14 : +m[1];
      date = dayKey(addDays(now, n)); matched.push(`בעוד ${n} ימים`);
    } else {
      const wd = take(/\s(?:ב)?(?:יום\s)?(ראשון|שני|שלישי|רביעי|חמישי|שישי|שבת)(?:\sהבא)?\s/);
      if (wd) {
        const target = WD_NAMES.indexOf(wd[1]);
        let diff = (target - now.getDay() + 7) % 7;
        if (diff === 0 || /הבא/.test(wd[0])) diff = diff === 0 ? 7 : diff;
        date = dayKey(addDays(now, diff));
        matched.push(`יום ${wd[1]}`);
      }
    }
  }

  // ---- holidays: "בחנוכה", "בערב פסח", "בראש חודש" (next one) ----
  if (!date) {
    const rc = take(/\s(?:ב)?(ערב\s)?ראש חודש(?:\s(ניסן|אייר|סיוון?|תמוז|אב|אלול|תשרי|(?:מר)?חשוון?|כסלו|טבת|שבט|אדר))?\s/);
    if (rc) {
      let d = new HDate(now);
      const want = rc[2] ? HEB_MONTHS.find(([re]) => re.test(rc[2]))![1] : 0;
      for (let i = 0; i < 400; i++) {
        d = d.next();
        if (!want) { if (d.getDate() === 1 || d.getDate() === 30) break; continue; }
        // named month: its 1st (Adar → Adar I in a leap year); Rosh Chodesh starts a day earlier after a 30-day month
        if (d.getDate() === 1 && (d.getMonth() === want || (want === 12 && d.getMonth() === 13 && !HDate.isLeapYear(d.getFullYear())))) {
          if (d.prev().getDate() === 30) d = d.prev();
          break;
        }
      }
      date = dayKey(rc[1] ? d.prev().greg() : d.greg()); matched.push(`${rc[1] ? 'ערב ' : ''}ראש חודש${rc[2] ? ' ' + rc[2] : ''}`);
    } else {
      for (const [re, m, day, name] of HOLIDAYS) {
        const h = take(new RegExp(`\\s(?:ב)?(ערב\\s)?(?:${re.source})\\s`));
        if (!h) continue;
        const today = new HDate(now);
        const mk = (y: number) => new HDate(day, m === 12 && HDate.isLeapYear(y) ? 13 : m, y);
        let hd = mk(today.getFullYear());
        if ((h[1] ? hd.prev() : hd).abs() < today.abs()) hd = mk(today.getFullYear() + 1);
        date = dayKey((h[1] ? hd.prev() : hd).greg()); matched.push(`${h[1] ? 'ערב ' : ''}${name}`);
        break;
      }
    }
  }

  // ---- time by zman: "חצי שעה לפני השקיעה", "20 דקות אחרי צאת הכוכבים", "בשקיעה" ----
  let zman: QuickDraft['zman'];
  for (const [re, key, name] of ZMAN_WORDS) {
    const z = take(new RegExp(`\\s(?:(\\d+)\\s?(?:דקות|דק['׳]?)|(חצי שעה|רבע שעה|שעה|שעתיים))\\s(לפני|אחרי)\\s(?:${re.source})\\s`))
      ?? take(new RegExp(`\\s(?:ב|עם\\s)(?:${re.source})\\s`));
    if (!z) continue;
    const mins = z[1] ? +z[1] : z[2] === 'חצי שעה' ? 30 : z[2] === 'רבע שעה' ? 15 : z[2] === 'שעה' ? 60 : z[2] === 'שעתיים' ? 120 : 0;
    zman = { key, offset: z[3] === 'לפני' ? -mins : mins, roundTo: 0 };
    matched.push(mins ? `${mins} דק׳ ${z[3]} ${name}` : `ב${name}`);
    break;
  }

  // ---- duration ----
  const dur = take(/\s(?:ל|למשך\s)(שעה|שעתיים|חצי שעה|רבע שעה|(\d+)\s?(?:דקות|דק['׳]?|שעות))\s/);
  if (dur) {
    const t = dur[1];
    durationMins = t === 'שעה' ? 60 : t === 'שעתיים' ? 120 : t === 'חצי שעה' ? 30 : t === 'רבע שעה' ? 15 : /שעות/.test(t) ? +dur[2] * 60 : +dur[2];
    matched.push(`משך: ${durationMins} דק׳`);
  }

  // ---- time ----
  let tm = take(/\s(?:ב-?|בשעה\s)?(\d{1,2}):(\d{2})\s/);
  let h = -1, mi = 0;
  if (tm) { h = +tm[1]; mi = +tm[2]; }
  else if ((tm = take(/\s(?:ב-|בשעה\s|ב)(\d{1,2})(?:\s?(?:ו)?(חצי|רבע))?(?=\s)/))) {
    h = +tm[1]; mi = tm[2] === 'חצי' ? 30 : tm[2] === 'רבע' ? 15 : 0;
  }
  const part = take(/\s(?:ב)?(בבוקר|בוקר|בצהריים|צהריים|אחה["״]?צ|אחר הצהריים|בערב|ערב|בלילה|לילה)\s/);
  if (h >= 0) {
    if (part && /ערב|לילה|אחה|אחר הצהריים/.test(part[1]) && h < 12) h += 12;
    else if (part && /צהריים/.test(part[1]) && h < 5) h += 12;
    else if (!part && h >= 1 && h <= 7) h += 12; // "ב-5" without qualifier → 17:00 (most appointments)
    if (h <= 23 && mi < 60) { time = `${pad(h)}:${pad(mi)}`; matched.push(`שעה: ${time}`); }
  } else if (part) {
    time = /בוקר/.test(part[1]) ? '09:00' : /צהריים/.test(part[1]) && !/אח/.test(part[1]) ? '13:00' : /אח/.test(part[1]) ? '16:00' : /לילה/.test(part[1]) ? '21:00' : '19:00';
    matched.push(`שעה משוערת: ${time}`);
  }

  let endTime = '';
  if (time) {
    const [hh, mm] = time.split(':').map(Number);
    const e = Math.min(23 * 60 + 59, hh * 60 + mm + durationMins);
    endTime = `${pad(Math.floor(e / 60))}:${pad(e % 60)}`;
  }
  if (!date && kind !== 'task') date = dayKey(now);
  let title = clean(text.replace(/^\s*[-–:,]\s*/, '').replace(/\s[-–:,]\s*$/, ''));
  if (kind === 'birthday' || kind === 'anniversary' || kind === 'yahrzeit') title = title.replace(/^(?:של|ל)\s*/, '');
  if (zman && kind === 'event' && !time) { time = '12:00'; const e = 12 * 60 + durationMins; endTime = `${pad(Math.floor(e / 60))}:${pad(e % 60)}`; } // real time comes from the zman
  return { kind, title, date, time, endTime, durationMins, recurrence, location, matched, ...(zman && kind === 'event' ? { zman } : {}) };
}

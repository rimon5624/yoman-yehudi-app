import { describe, it, expect } from 'vitest';
import { HDate, months } from '@hebcal/core';
import { parseQuickAdd } from '../src/engine/quickAdd';

const NOW = new Date(2026, 9, 26, 10, 0); // Monday 26 Oct 2026 = 15 Cheshvan 5787
const hd = (k: string) => { const h = new HDate(new Date(k + 'T12:00')); return [h.getDate(), h.getMonth(), h.getFullYear()]; };

describe('Hebrew quick add', () => {
  it('weekday + time + title', () => {
    const d = parseQuickAdd('יום שלישי ב-8 בערב אסיפת הורים', NOW);
    expect(d).toMatchObject({ kind: 'event', date: '2026-10-27', time: '20:00', title: 'אסיפת הורים' });
    // 1–7 without a qualifier are read as afternoon/evening; 8–12 as morning (shown to the user for confirmation)
    expect(parseQuickAdd('ראשון ב-5 חוג', NOW).time).toBe('17:00');
    expect(parseQuickAdd('ראשון ב-9 חוג', NOW).time).toBe('09:00');
  });
  it('explicit morning keeps 8:00', () => {
    expect(parseQuickAdd('מחר ב-8 בבוקר טסט', NOW)).toMatchObject({ date: '2026-10-27', time: '08:00', title: 'טסט' });
  });
  it('HH:mm and duration', () => {
    expect(parseQuickAdd('מחר ב-17:30 רופא שיניים לשעתיים', NOW)).toMatchObject({ date: '2026-10-27', time: '17:30', endTime: '19:30', title: 'רופא שיניים' });
  });
  it('Gregorian numeric date', () => {
    expect(parseQuickAdd('14/5 חתונה של דני ב-19:00', NOW)).toMatchObject({ date: '2027-05-14', time: '19:00', title: 'חתונה של דני' });
  });
  it('Gregorian month name', () => {
    expect(parseQuickAdd('3 בדצמבר ישיבת צוות', NOW)).toMatchObject({ date: '2026-12-03', title: 'ישיבת צוות' });
  });
  it('yahrzeit by Hebrew date → Hebrew-yearly', () => {
    const d = parseQuickAdd('אזכרה לסבא י״ד אייר', NOW);
    expect(d.kind).toBe('yahrzeit');
    expect(d.title).toBe('סבא');
    expect(d.recurrence.freq).toBe('hebYearly');
    expect(hd(d.date).slice(0, 2)).toEqual([14, months.IYYAR]);
  });
  it('Hebrew date with year and "ב" prefixes', () => {
    const d = parseQuickAdd('סיום מסכת בט״ו בשבט תשפ״ח', NOW);
    expect(hd(d.date)).toEqual([15, months.SHVAT, 5788]);
    expect(d.title).toBe('סיום מסכת');
  });
  it('plain Adar in a leap year means Adar II', () => {
    const d = parseQuickAdd('מסיבת פורים י״ד אדר', NOW); // 5787 is a leap year
    expect(hd(d.date).slice(0, 2)).toEqual([14, months.ADAR_II]);
  });
  it('task without date', () => {
    expect(parseQuickAdd('משימה: לקנות נרות', NOW)).toMatchObject({ kind: 'task', date: '', title: 'לקנות נרות' });
  });
  it('weekly recurrence on a weekday', () => {
    const d = parseQuickAdd('שיעור גמרא כל יום רביעי ב-21:00', NOW);
    expect(d.recurrence).toMatchObject({ freq: 'weekly', byWeekday: [3] });
    expect(d).toMatchObject({ date: '2026-10-28', time: '21:00', title: 'שיעור גמרא' });
  });
  it('birthday', () => {
    const d = parseQuickAdd('יום הולדת לאמא 3/2', NOW);
    expect(d).toMatchObject({ kind: 'birthday', title: 'אמא', date: '2027-02-03' });
  });
  it('location with @', () => {
    expect(parseQuickAdd('מחר ב-10 פגישה @תל אביב', NOW)).toMatchObject({ location: 'תל אביב', title: 'פגישה', time: '10:00' });
  });
  it('relative "in N days" and evening default', () => {
    expect(parseQuickAdd('בעוד 3 ימים בערב סעודה', NOW)).toMatchObject({ date: '2026-10-29', time: '19:00', title: 'סעודה' });
  });
});

import { omerText, omerDayOf, omerStatus } from '../src/engine/omer';
import { holidayPrep } from '../src/engine/prep';
import { shulTimesFor, wallClock } from '../src/engine/shul';
import { findCity } from '../src/engine/cities';
import { DEFAULT_ZMANIM_SETTINGS } from '../src/engine/zmanim';
import { dayKey as dk } from '../src/engine/hebrew';

describe('Omer', () => {
  it('counting text', () => {
    expect(omerText(1, 'ashkenaz')).toBe('היום יום אחד לעומר');
    expect(omerText(8, 'ashkenaz')).toBe('היום שמונה ימים, שהם שבוע אחד ויום אחד לעומר');
    expect(omerText(33, 'sephard')).toBe('היום שלושה ושלושים יום בעומר, שהם ארבעה שבועות וחמישה ימים');
    expect(omerText(49, 'ashkenaz')).toBe('היום תשעה וארבעים יום, שהם שבעה שבועות לעומר');
    expect(omerText(14, 'edot')).toBe('היום ארבעה עשר יום לעומר, שהם שני שבועות');
  });
  it('day numbers: 16 Nisan = 1, Lag BaOmer = 33, Erev Shavuot = 49', () => {
    expect(omerDayOf(new HDate(16, months.NISAN, 5787).greg())).toBe(1);
    expect(omerDayOf(new HDate(18, months.IYYAR, 5787).greg())).toBe(33);
    expect(omerDayOf(new HDate(5, months.SIVAN, 5787).greg())).toBe(49);
    expect(omerDayOf(new HDate(6, months.SIVAN, 5787).greg())).toBe(0);
  });
  it('missed-day detection starts from the first logged day', () => {
    const day10 = new HDate(25, months.NISAN, 5787).greg(); // omer day 10
    const logged = new Set<string>();
    const st0 = omerStatus(day10, true, k => logged.has(k));
    expect(st0.tonightN).toBe(11);
    expect(st0.missedWholeDay).toBe(false); // nothing logged yet → no false alarm
    for (let i = 5; i <= 10; i++) if (i !== 8) logged.add(dk(new Date(day10.getFullYear(), day10.getMonth(), day10.getDate() - (10 - i))));
    expect(omerStatus(day10, true, k => logged.has(k)).missedWholeDay).toBe(true);
  });
});

describe('Holiday preparation', () => {
  it('Erev Pesach on Shabbat moves bdikat chametz to Thursday night (5785: 14 Nisan = Sat 12 Apr 2025)', () => {
    const items = holidayPrep(new Date(2025, 3, 1), 20, findCity('jerusalem')!, DEFAULT_ZMANIM_SETTINGS);
    const bdika = items.find(i => /בדיקת חמץ/.test(i.title))!;
    expect(bdika.due).toBe('2025-04-10');
    expect(items.some(i => /שריפת חמץ \(מוקדמת/.test(i.title) && i.due === '2025-04-11')).toBe(true);
  });
  it('eruv tavshilin when Yom Tov falls on Friday', () => {
    // Rosh Hashana 5786: Tue-Wed 23-24 Sep 2025 (no eruv). Shavuot 5786 in IL: Fri 22 May 2026 → eruv Thu 21 May.
    const items = holidayPrep(new Date(2026, 4, 15), 10, findCity('jerusalem')!, DEFAULT_ZMANIM_SETTINGS);
    expect(items.find(i => /עירוב תבשילין/.test(i.title))?.due).toBe('2026-05-21');
  });
  it('yizkor candle differs IL vs diaspora (Shavuot 5786)', () => {
    const il = holidayPrep(new Date(2026, 4, 15), 10, findCity('jerusalem')!, DEFAULT_ZMANIM_SETTINGS).find(i => /נר נשמה/.test(i.title));
    const ny = holidayPrep(new Date(2026, 4, 15), 10, findCity('new-york')!, DEFAULT_ZMANIM_SETTINGS).find(i => /נר נשמה/.test(i.title));
    expect(il?.due).toBe('2026-05-21');
    expect(ny?.due).toBe('2026-05-22');
  });
});

describe('Shul times', () => {
  it('wall clock in a time zone', () => {
    const d = wallClock(new Date(2026, 6, 1, 12), 18, 30, 'Asia/Jerusalem');
    expect(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit' }).format(d)).toBe('18:30');
    const n = wallClock(new Date(2026, 6, 1, 12), 7, 5, 'America/New_York');
    expect(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit' }).format(n)).toBe('07:05');
  });
  it('relative to sunset, rounded down to 5 minutes, only on chosen days', () => {
    const list = [{ id: 'm', name: 'מנחה', days: [0, 1, 2, 3, 4], mode: 'relative' as const, time: '', zman: 'sunset', offset: -15, roundTo: 5 }];
    const mon = new Date(2026, 9, 26, 12);
    const r = shulTimesFor(mon, list, findCity('jerusalem')!, DEFAULT_ZMANIM_SETTINGS);
    expect(r).toHaveLength(1);
    expect(r[0].time.getMinutes() % 5).toBe(0);
    expect(shulTimesFor(new Date(2026, 9, 31, 12), list, findCity('jerusalem')!, DEFAULT_ZMANIM_SETTINGS)).toHaveLength(0);
  });
});

import { omerSefirah, anaBekoachWord, omerFullText } from '../src/engine/omer';
describe('Omer liturgy', () => {
  it('sefirah of the day', () => {
    expect(omerSefirah(1)).toBe('חסד שבחסד');
    expect(omerSefirah(8)).toBe('חסד שבגבורה');
    expect(omerSefirah(33)).toBe('הוד שבהוד');
    expect(omerSefirah(49)).toBe('מלכות שבמלכות');
  });
  it('Ana Bekoach line per week', () => {
    expect(anaBekoachWord(1)).toEqual({ line: 0, word: 0 });
    expect(anaBekoachWord(7)).toEqual({ line: 0, word: -1 });
    expect(anaBekoachWord(49)).toEqual({ line: 6, word: -1 });
  });
  it('full text includes blessing, count, Harachaman and psalms', () => {
    const t = omerFullText(33, 'ashkenaz', true);
    expect(t[0]).toMatch(/על ספירת העומר/);
    expect(t[1]).toBe('היום שלושה ושלושים יום, שהם ארבעה שבועות וחמישה ימים לעומר');
    expect(t.join(' ')).toMatch(/הרחמן הוא יחזיר/);
    expect(omerFullText(33, 'ashkenaz', false)[0]).toMatch(/בלי ברכה/);
  });
});

describe('quick add: zmanim and holidays', () => {
  const now = new Date(2026, 9, 30, 10); // Fri 30.10.2026 = 19 Cheshvan 5787
  it('"מנחה כל יום רבע שעה לפני השקיעה"', () => {
    const d = parseQuickAdd('מנחה כל יום רבע שעה לפני השקיעה', now);
    expect(d.zman).toEqual({ key: 'sunset', offset: -15, roundTo: 0 }); expect(d.recurrence.freq).toBe('daily'); expect(d.title).toBe('מנחה');
  });
  it('"שיעור מחר 20 דקות אחרי צאת הכוכבים" and "הדלקה בהדלקת נרות"', () => {
    const d = parseQuickAdd('שיעור מחר 20 דקות אחרי צאת הכוכבים', now);
    expect(d.zman).toEqual({ key: 'tzeit', offset: 20, roundTo: 0 }); expect(d.date).toBe('2026-10-31'); expect(d.title).toBe('שיעור');
    expect(parseQuickAdd('ארוחה בשקיעה', now).zman?.key).toBe('sunset');
    expect(parseQuickAdd('פגישה מחר בלילה', now).zman).toBeUndefined();
  });
  it('holidays and Rosh Chodesh', () => {
    expect(parseQuickAdd('מסיבה בחנוכה', now).date).toBe('2026-12-05');        // 25 Kislev 5787
    expect(parseQuickAdd('קניות בערב פסח', now).date).toBe('2027-04-21');       // 14 Nisan 5787
    const rc = parseQuickAdd('כולל בראש חודש', now);
    expect(rc.date).toBe('2026-11-10');                                          // 30 Cheshvan 5787 (first day of RC Kislev)
    expect(parseQuickAdd('שיעור בראש חודש אדר', now).date).toBe('2027-02-07'); // 30 Shevat... first day of RC Adar I/Adar
  });
});

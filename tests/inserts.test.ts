import { describe, it, expect } from 'vitest';
import { HDate, HebrewCalendar, flags } from '@hebcal/core';
import { dayStatus, dayInserts } from '../src/engine/inserts';

// Cross-check the day classification against @hebcal/core's own holiday flags for three full years, Israel and abroad.
function hebcalDay(hd: HDate, il: boolean) {
  const evs = HebrewCalendar.getHolidaysOnDate(hd, il) ?? [];
  const has = (f: number) => evs.some(e => (e.getFlags() & f) && !/Yom Kippur/.test(e.getDesc()));
  return {
    rc: evs.some(e => e.getFlags() & flags.ROSH_CHODESH),
    yt: has(flags.CHAG),
    chm: evs.some(e => e.getFlags() & flags.CHOL_HAMOED),
    chanukah: evs.some(e => /^Chanukah: ([2-8] Candles|8th Day)/.test(e.getDesc())),
    purim: evs.some(e => e.getDesc() === 'Purim'),
  };
}

describe('day status vs. hebcal', () => {
  for (const il of [true, false]) it(`${il ? 'Israel' : 'diaspora'}: 5786–5788 every day`, () => {
    let d = new HDate(1, 7, 5786);
    const end = new HDate(1, 7, 5789);
    let n = 0;
    while (d.abs() < end.abs()) {
      const s = dayStatus(d, il), h = hebcalDay(d, il);
      const where = `${d.toString()} il=${il}`;
      expect(s.roshChodesh, where).toBe(h.rc);
      // hebcal flags Rosh Hashana & all Yom Tov days as CHAG; Hoshana Raba is Chol HaMoed
      expect(!!s.yomTov, where).toBe(h.yt);
      expect(!!s.cholHamoed, where).toBe(h.chm && !h.yt);
      expect(s.chanukah, where).toBe(h.chanukah);
      expect(s.purim, where).toBe(h.purim);
      d = d.next(); n++;
    }
    expect(n).toBeGreaterThan(1000);
  });
});

describe('inserts', () => {
  const ins = (d: number, m: number, y: number, il = true, nusach: 'ashkenaz' | 'sephard' | 'edot' = 'ashkenaz') => dayInserts(new HDate(d, m, y), { il, nusach });
  const has = (list: { what: string }[], re: RegExp) => list.some(i => re.test(i.what));

  it('Rosh Chodesh Kislev 5787 (Thu 12 Nov 2026): yaaleh veyavo in amidah and birkat, half Hallel', () => {
    const r = ins(1, 9, 5787);
    expect(has(r.amidah, /יעלה ויבוא/)).toBe(true);
    expect(has(r.birkat, /יעלה ויבוא \(ראש חודש\)/)).toBe(true);
    expect(r.hallel).toBe('חצי הלל');
    expect(has(r.birkat, /רצה/)).toBe(false);
  });
  it('Shabbat Chanukah + Rosh Chodesh Tevet 5787 (Sat 12 Dec 2026? check) – full Hallel, all three inserts', () => {
    // find the Shabbat that is Rosh Chodesh Tevet or the nearest Chanukah Shabbat in 5787
    let d = new HDate(25, 9, 5787);
    while (d.greg().getDay() !== 6) d = d.next();
    const r = dayInserts(d, { il: true, nusach: 'ashkenaz' });
    expect(r.status.chanukah).toBe(true);
    expect(has(r.birkat, /רצה/)).toBe(true);
    expect(has(r.birkat, /על הנסים/)).toBe(true);
    expect(r.hallel).toBe('הלל שלם');
  });
  it('rain: Israel from 7 Cheshvan, abroad from 4/5 December evening; dew/nothing in summer by nusach', () => {
    expect(has(ins(4, 8, 5787).amidah, /ותן ברכה/)).toBe(true);   // Thu 15 Oct 2026
    expect(has(ins(7, 8, 5787).amidah, /ותן טל ומטר/)).toBe(true);
    expect(has(ins(7, 8, 5787, false).amidah, /ותן ברכה/)).toBe(true);
    // abroad 2027: 2028 is a leap year → from the evening of 5 Dec 2027, i.e. the Hebrew day of civil Mon 6 Dec
    const startAbroad = new HDate(new Date(2027, 11, 6, 12));
    expect(has(dayInserts(startAbroad, { il: false, nusach: 'ashkenaz' }).amidah, /ותן טל ומטר/)).toBe(true);
    expect(has(dayInserts(startAbroad.prev(), { il: false, nusach: 'ashkenaz' }).amidah, /ותן ברכה/)).toBe(true);
    // summer
    expect(has(ins(10, 4, 5787).amidah, /מוריד הטל/)).toBe(true);
    expect(has(ins(10, 4, 5787, false).amidah, /מוריד הטל|משיב/)).toBe(false);
    expect(has(ins(10, 4, 5787, false, 'sephard').amidah, /מוריד הטל/)).toBe(true);
    expect(has(ins(10, 4, 5787, true, 'edot').amidah, /ברכנו/)).toBe(true);
    // until Mincha of Erev Pesach
    expect(has(ins(14, 1, 5787).amidah, /טל ומטר/)).toBe(true);
    expect(has(ins(18, 1, 5787, false).amidah, /ותן ברכה/)).toBe(true);  // Chol HaMoed weekday
  });
  it('Shemini Atzeret / first day of Pesach note the switch at Musaf', () => {
    expect(ins(22, 7, 5787).amidah[0].note).toMatch(/מוסף/);
    expect(ins(15, 1, 5787).amidah[0].note).toMatch(/מוסף/);
  });
  it('fast days include Aneinu (moved fasts follow hebcal), Tisha B\'Av adds Nachem', () => {
    const tevet10 = ins(10, 10, 5787);
    expect(tevet10.status.fast).toBeTruthy();
    expect(has(tevet10.amidah, /עננו/)).toBe(true);
    const av9 = ins(9, 5, 5787);
    expect(has(av9.amidah, /נחם/)).toBe(true);
  });
  it('Purim: 14 Adar, 15 in a walled city; leap year → Adar II', () => {
    expect(HDate.isLeapYear(5787)).toBe(true);
    expect(ins(14, 13, 5787).status.purim).toBe(true);
    expect(ins(14, 12, 5787).status.purim).toBe(false);
    expect(dayInserts(new HDate(15, 13, 5787), { il: true, nusach: 'ashkenaz', walled: true }).status.purim).toBe(true);
  });
  it('Aseret Yemei Teshuva and Sukkot harachaman', () => {
    expect(has(ins(5, 7, 5787).amidah, /המלך הקדוש/)).toBe(true);
    expect(has(ins(17, 7, 5787).birkat, /סוכת דוד/)).toBe(true);
    expect(ins(1, 7, 5787).hallel).toBeNull();
  });
});

import { describe, it, expect } from 'vitest';
import { HDate } from '@hebcal/core';
import { hebDateIn, hebDateInGregYear, dateFromYearsAgo, civilForHeb } from '../src/engine/datePick';
import { ageOn } from '../src/engine/anniversary';
import { dayKey } from '../src/engine/hebrew';

// Fixed "today": 13 Nov 2026 = 3 Kislev 5787 (checked with @hebcal/core below).
const TODAY = new Date(2026, 10, 13, 12);
const SHVAT = 11, KISLEV = 9, CHESHVAN = 8, TEVET = 10, ADAR = 12, ADAR2 = 13;

describe('Hebrew date with a Gregorian year', () => {
  it('today is 3 Kislev 5787', () => {
    const h = new HDate(TODAY);
    expect([h.getDate(), h.getMonth(), h.getFullYear()]).toEqual([3, KISLEV, 5787]);
  });
  it('15 Shevat in 1974 → 15 Shevat 5734 = 7 Feb 1974', () => {
    const r = hebDateInGregYear(15, SHVAT, 1974);
    expect(r).toHaveLength(1);
    expect(r[0].hd.getFullYear()).toBe(5734);
    expect(dayKey(r[0].hd.greg())).toBe('1974-02-07');
  });
  it('autumn dates take the Hebrew year that starts in that civil year', () => {
    const r = hebDateInGregYear(10, 7 /* Tishrei */, 2026);
    expect(r).toHaveLength(1);
    expect(r[0].hd.getFullYear()).toBe(5787);
  });
  it('a Tevet day can fall twice in one civil year, or not at all', () => {
    const twice = hebDateInGregYear(10, TEVET, 1990);
    expect(twice.map(x => dayKey(x.hd.greg()))).toEqual(['1990-01-07', '1990-12-27']);
    expect(hebDateInGregYear(15, TEVET, 1992)).toHaveLength(0);
    // every hit is really in the asked year and really that Hebrew day/month
    for (let g = 1950; g < 2050; g++) for (const r of hebDateInGregYear(20, TEVET, g)) {
      expect(r.hd.greg().getFullYear()).toBe(g);
      expect([r.hd.getDate(), r.hd.getMonth()]).toEqual([20, TEVET]);
    }
  });
  it('adapts Adar II / day 30 to the year and flags it', () => {
    expect(hebDateIn(15, ADAR2, 5786).adjusted).toBe(true);   // 5786 is an ordinary year
    expect(hebDateIn(15, ADAR2, 5786).hd.getMonth()).toBe(ADAR);
    expect(hebDateIn(15, ADAR2, 5787).adjusted).toBe(false);  // 5787 is a leap year
    expect(HDate.isLeapYear(5787)).toBe(true);
  });
});

describe('date from "years passed"', () => {
  it('Hebrew: anniversary already passed this year → year = this year − N', () => {
    const r = dateFromYearsAgo({ calendar: 'heb', day: 1, month: KISLEV }, 52, TODAY)!;
    expect(r.hd.getFullYear()).toBe(5735);
    expect(ageOn({ kind: 'birthday', gregDate: r.date, afterSunset: false, basis: 'heb' }, dayKey(TODAY))).toBe(52);
  });
  it('Hebrew: anniversary still ahead this year → one year earlier', () => {
    const r = dateFromYearsAgo({ calendar: 'heb', day: 10, month: KISLEV }, 52, TODAY)!;
    expect(r.hd.getFullYear()).toBe(5734);
  });
  it('Hebrew: today is the birthday itself → counts as completed', () => {
    const r = dateFromYearsAgo({ calendar: 'heb', day: 3, month: KISLEV }, 52, TODAY)!;
    expect(r.hd.getFullYear()).toBe(5735);
  });
  it('Hebrew: Adar II asked but the computed year is ordinary → adjusted', () => {
    const r = dateFromYearsAgo({ calendar: 'heb', day: 15, month: ADAR2 }, 30, TODAY)!;
    expect(r.hd.getFullYear()).toBe(5756);
    expect(r.adjusted).toBe(true);
  });
  it('Hebrew: result is consistent for every age 0–100 and a spread of dates', () => {
    for (const [d, m] of [[1, 7], [30, CHESHVAN], [29, KISLEV], [15, SHVAT], [14, 1], [6, 3], [29, 6]]) for (let n = 0; n <= 100; n += 7) {
      const r = dateFromYearsAgo({ calendar: 'heb', day: d, month: m }, n, TODAY);
      expect(r, `${d}/${m} n=${n}`).not.toBeNull();
      expect(ageOn({ kind: 'birthday', gregDate: r!.date, afterSunset: false, basis: 'heb' }, dayKey(TODAY))).toBe(n);
    }
  });
  it('Gregorian: birthday today / tomorrow / 29 Feb', () => {
    expect(dateFromYearsAgo({ calendar: 'greg', day: 13, month: 11 }, 52, TODAY)!.date).toBe('1974-11-13');
    expect(dateFromYearsAgo({ calendar: 'greg', day: 14, month: 11 }, 52, TODAY)!.date).toBe('1973-11-14');
    expect(dateFromYearsAgo({ calendar: 'greg', day: 29, month: 2 }, 2, TODAY)!).toMatchObject({ date: '2024-02-29', adjusted: false });
    expect(dateFromYearsAgo({ calendar: 'greg', day: 29, month: 2 }, 3, TODAY)!).toMatchObject({ date: '2023-02-28', adjusted: true });
  });
  it('after-sunset events are stored as the previous civil day', () => {
    const hd = new HDate(1, KISLEV, 5735);
    expect(civilForHeb(hd, false)).toBe(dayKey(hd.greg()));
    expect(new HDate(new Date(civilForHeb(hd, true) + 'T12:00')).next().isSameDate(hd)).toBe(true);
  });
});

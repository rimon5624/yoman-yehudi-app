import { describe, it, expect } from 'vitest';

import { occurrencesBetween as occB } from '../src/engine/anniversary';
describe('basis "both": Hebrew and Gregorian anniversaries', () => {
  it('birthday gets both dates each year, labelled', () => {
    const s = { kind: 'birthday' as const, gregDate: '1990-03-15', afterSunset: false, basis: 'both' as const };
    const o = occB(s, '2026-01-01', '2026-12-31');
    const greg = o.find(x => x.which === 'greg')!, heb = o.find(x => x.which === 'heb')!;
    expect(greg.date).toBe('2026-03-15'); expect(greg.years).toBe(36); expect(greg.note).toContain('לועזי');
    expect(heb.date).not.toBe('2026-03-15'); expect(heb.note).toContain('עברי');
    expect(o.map(x => x.date)).toEqual([...o.map(x => x.date)].sort());
  });
  it('same day → one occurrence', () => {
    // 2026-03-15 Hebrew date recurs on the same civil day 19 years later (Metonic cycle) – check dedupe generically
    const s = { kind: 'birthday' as const, gregDate: '2007-03-15', afterSunset: false, basis: 'both' as const };
    for (let y = 2008; y <= 2040; y++) {
      const o = occB(s, `${y}-01-01`, `${y}-12-31`);
      const dates = o.map(x => x.date);
      expect(new Set(dates).size).toBe(dates.length);
      if (o.length === 1) expect(o[0].which).toBe('both');
    }
  });
  it('yahrzeit: no Gregorian occurrence in the year of death', () => {
    const s = { kind: 'yahrzeit' as const, gregDate: '2020-05-10', afterSunset: false, basis: 'both' as const };
    expect(occB(s, '2020-01-01', '2020-12-31').length).toBe(0);
    expect(occB(s, '2021-01-01', '2021-12-31').length).toBe(2);
  });
});

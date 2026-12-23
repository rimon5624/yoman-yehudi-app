import { describe, it, expect } from 'vitest';
import { HDate, months } from '@hebcal/core';
import { addHebMonths, mourning, gematria, levana, challah, maaserBalance } from '../src/engine/extras';
import { findCity } from '../src/engine/cities';
import { DEFAULT_ZMANIM_SETTINGS as zs } from '../src/engine/zmanim';
const jlm = findCity('jerusalem')!;

describe('extras', () => {
  it('Hebrew month arithmetic clamps to the month length', () => {
    expect(addHebMonths(new HDate(10, months.CHESHVAN, 5787), 11).getMonth()).toBe(months.ELUL); // 5787 is a leap year (Adar I + II)
    const a = addHebMonths(new HDate(30, months.KISLEV, 5787), 1); // Tevet has 29 days
    expect([a.getDate(), a.getMonth()]).toEqual([29, months.TEVET]);
  });
  it('mourning: shiva to day 7, sheloshim to day 30, parent: kaddish 11 months, 12 months, first yahrzeit', () => {
    const death = new HDate(10, months.CHESHVAN, 5787), burial = death.next();
    const m = mourning(death, burial, true, jlm, zs);
    expect(m.shivaEnd.abs() - burial.abs()).toBe(6);
    expect(m.sheloshimEnd.abs() - burial.abs()).toBe(29);
    expect(m.kaddishEnd!.next().getMonth()).toBe(months.ELUL); // 11 Hebrew months: Cheshvan 5787 (leap year) → Elul… day before
    expect(m.firstYahrzeit.getFullYear()).toBe(5788);
    expect(m.firstYahrzeit.getMonth()).toBe(months.CHESHVAN);
    expect(m.shabbatInShiva.length).toBe(1);
    expect(mourning(death, burial, false, jlm, zs).kaddishEnd).toBeUndefined();
  });
  it('mourning: festival inside the shiva and late burial are flagged', () => {
    const death = new HDate(10, months.NISAN, 5787);
    expect(mourning(death, death.next(), true, jlm, zs).warnings.join(' ')).toContain('חג');
    const d2 = new HDate(1, months.CHESHVAN, 5787);
    expect(mourning(d2, d2.add(3, 'd'), false, jlm, zs).warnings.join(' ')).toContain('יום הקבורה');
  });
  it('gematria methods', () => {
    const g = gematria('שָׁלוֹם');
    expect(g.standard).toBe(376);
    expect(g.gadol).toBe(300 + 30 + 6 + 600);
    expect(g.katan).toBe(3 + 3 + 6 + 4);
    expect(g.siduri).toBe(21 + 12 + 6 + 13);
    expect(gematria('אבג').atbash).toBe('תשר');
    expect(gematria('תורה').standard).toBe(611);
  });
  it('Kiddush Levana window (Cheshvan 5787): molad Sunday 9:43 JLM mean time = 07:22 UTC', () => {
    const l = levana(new HDate(15, months.CHESHVAN, 5787), 3, 'moldos');
    expect(l.molad.toISOString().slice(0, 16)).toBe('2026-10-11T07:22');
    expect(l.start.getTime() - l.molad.getTime()).toBe(3 * 864e5);
    // half of 29d 12h 44m 3⅓s = 14d 18h 22m 1⅔s
    expect(Math.abs(l.end.getTime() - l.molad.getTime() - ((14 * 24 + 18) * 3600e3 + 22 * 60e3 + 1667))).toBeLessThan(5);
    expect(levana(new HDate(15, months.CHESHVAN, 5787), 7, '15').start.getTime() - l.molad.getTime()).toBe(7 * 864e5);
  });
  it('challah shiurim', () => {
    expect(challah(1, 'naeh')).toBe('none');
    expect(challah(1.5, 'naeh')).toBe('noBracha');
    expect(challah(1.7, 'naeh')).toBe('bracha');
    expect(challah(2, 'chazonish')).toBe('noBracha');
    expect(challah(1.6, 'ovadia')).toBe('bracha');
  });
  it('maaser balance (10% / 20%, date range)', () => {
    const e = [{ id: '1', date: '2026-01-01', kind: 'income' as const, amount: 10000, note: '' }, { id: '2', date: '2026-02-01', kind: 'donation' as const, amount: 300, note: '' }, { id: '3', date: '2025-12-01', kind: 'income' as const, amount: 5000, note: '' }];
    expect(maaserBalance(e, 0.1)).toEqual({ income: 15000, donated: 300, owed: 1500, remaining: 1200 });
    expect(maaserBalance(e, 0.2, '2026-01-01')).toEqual({ income: 10000, donated: 300, owed: 2000, remaining: 1700 });
  });
});

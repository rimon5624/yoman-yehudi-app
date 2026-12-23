import { describe, it, expect } from 'vitest';
import { HDate, months } from '@hebcal/core';
import { hebrewBirth, barMitzvah, britMilah, pidyonHaBen, upsherin } from '../src/engine/lifecycle';
import { findCity } from '../src/engine/cities';
import { DEFAULT_ZMANIM_SETTINGS } from '../src/engine/zmanim';

const jlm = findCity('jerusalem')!;
const zs = DEFAULT_ZMANIM_SETTINGS;

describe('life-cycle calculators', () => {
  it('birth after sunset is the next Hebrew day', () => {
    expect(hebrewBirth('2026-10-29', false).toString()).toBe(new HDate(new Date(2026, 9, 29)).toString());
    expect(hebrewBirth('2026-10-29', true).toString()).toBe(new HDate(new Date(2026, 9, 30)).toString());
  });
  it('bar mitzvah: 13th Hebrew birthday and the parsha of the next Shabbat', () => {
    const b = barMitzvah(new HDate(1, months.NISAN, 5774), false, jlm, zs);
    expect(b.civil).toBe('2027-04-08');
    expect(b.shabbatCivil).toBe('2027-04-10');
    expect(b.parsha).toContain('תזריע');
  });
  it('bat mitzvah at 12; born in Adar of an ordinary year → Adar II in a leap year', () => {
    expect(HDate.isLeapYear(5775)).toBe(false);
    expect(HDate.isLeapYear(5787)).toBe(true);
    const b = barMitzvah(new HDate(10, months.ADAR_I, 5775), true, jlm, zs);
    expect(b.age).toBe(12);
    expect(b.date.getMonth()).toBe(months.ADAR_II);
    expect(b.date.getDate()).toBe(10);
    expect(b.movedFrom).toBeTruthy();
  });
  it('born on 30 Cheshvan: postponed to 1 Kislev when Cheshvan is short', () => {
    const birth = new HDate(30, months.CHESHVAN, 5774);
    const b = barMitzvah(birth, false, jlm, zs);
    if (HDate.longCheshvan(5787)) expect(b.date.getDate()).toBe(30);
    else { expect(b.date.getMonth()).toBe(months.KISLEV); expect(b.date.getDate()).toBe(1); expect(b.movedFrom).toBeTruthy(); }
  });
  it('Israel and diaspora can differ (7 Sivan 5787 is Shabbat: Israel reads Naso, diaspora 2nd day Shavuot)', () => {
    const birth = new HDate(7, months.SIVAN, 5774);
    const il = barMitzvah(birth, false, jlm, zs, true), dia = barMitzvah(birth, false, jlm, zs, false);
    expect(il.shabbatCivil).toBe(dia.shabbatCivil);
    expect(il.shabbatCivil).toBe('2027-06-12');
    expect(il.parsha).toContain('נשא');
    expect(dia.parsha).toBeUndefined();
    expect(dia.special).toBeTruthy();
  });
  it('brit on the 8th day', () => {
    expect(britMilah(hebrewBirth('2026-10-29', false), jlm, zs).civil).toBe('2026-11-05');
    expect(britMilah(hebrewBirth('2026-10-29', true), jlm, zs).civil).toBe('2026-11-06');
    const sat = britMilah(hebrewBirth('2026-10-31', false), jlm, zs); // born Shabbat → brit Shabbat
    expect(sat.civil).toBe('2026-11-07');
    expect(sat.notes.join(' ')).toContain('שבת');
  });
  it('pidyon haben on day 31, postponed from Shabbat', () => {
    const p = pidyonHaBen(hebrewBirth('2026-10-29', false), jlm, zs);
    expect(p.civil).toBe('2026-11-29'); // day 31 = Shabbat 28 Nov → Sunday
    expect(p.notes[0]).toContain('נדחה');
    expect(pidyonHaBen(hebrewBirth('2026-10-27', false), jlm, zs).civil).toBe('2026-11-26');
  });
  it('upsherin on the 3rd Hebrew birthday, with omer note', () => {
    const u = upsherin(new HDate(20, months.NISAN, 5784), jlm, zs);
    expect(u.date.getFullYear()).toBe(5787);
    expect(u.date.getMonth()).toBe(months.NISAN);
    expect(u.notes.join(' ')).toContain('ספירת העומר');
  });
});

import { calcTahara, DEFAULT_TAHARA } from '../src/engine/tahara';

describe('taharat hamishpacha calculator', () => {
  const start = new HDate(15, months.CHESHVAN, 5787);
  it('veset hachodesh, onah beinonit (day 30), same onah', () => {
    const r = calcTahara(start, 'day', DEFAULT_TAHARA, jlm, zs);
    const ch = r.separations.find(s => s.kind === 'chodesh')!;
    expect([ch.hd.getDate(), ch.hd.getMonth(), ch.onah]).toEqual([15, months.KISLEV, 'day']);
    const b = r.separations.find(s => s.kind === 'beinonit')!;
    expect(b.hd.abs() - start.abs()).toBe(29);
    expect(b.onah).toBe('day');
    expect(b.from!.getTime()).toBeLessThan(b.to!.getTime()); // sunrise → sunset
  });
  it('haflaga counts both start days and repeats from this period', () => {
    const prev = new HDate(20, months.TISHREI, 5787);
    const r = calcTahara(start, 'night', DEFAULT_TAHARA, jlm, zs, prev);
    expect(r.haflaga).toBe(start.abs() - prev.abs() + 1);
    const h = r.separations.find(s => s.kind === 'haflaga')!;
    expect(h.hd.abs()).toBe(start.abs() + r.haflaga! - 1);
    expect(h.onah).toBe('night');
  });
  it('a haflaga of 30 coincides with onah beinonit and is merged', () => {
    const prev = start.add(-29, 'd');
    const r = calcTahara(start, 'day', DEFAULT_TAHARA, jlm, zs, prev);
    const b = r.separations.find(s => s.kind === 'beinonit')!;
    expect(b.label).toContain('וסת ההפלגה');
    expect(r.separations.filter(s => s.hd.abs() === b.hd.abs()).length).toBe(1);
  });
  it('options: or zarua (onah before), day 31 and full-day beinonit', () => {
    const r = calcTahara(start, 'day', { orZarua: true, day31: true, beinonitFull: true, minDays: 5 }, jlm, zs);
    const ch = r.separations.find(s => s.kind === 'chodesh')!;
    const oz = r.separations.find(s => s.kind === 'orZarua' && s.hd.abs() === ch.hd.abs())!;
    expect(oz.onah).toBe('night');
    expect(r.separations.find(s => s.kind === 'beinonit')!.onah).toBe('full');
    expect(r.separations.find(s => s.kind === 'beinonit31')!.hd.abs() - start.abs()).toBe(30);
    const nightStart = calcTahara(start, 'night', { ...DEFAULT_TAHARA, orZarua: true }, jlm, zs);
    const oz2 = nightStart.separations.find(s => s.kind === 'orZarua')!;
    expect(oz2.onah).toBe('day');
  });
  it('hefsek on day 5 (or 4), seven clean days, mikveh night after the 7th', () => {
    const r = calcTahara(start, 'day', DEFAULT_TAHARA, jlm, zs);
    expect(r.hefsek.abs() - start.abs()).toBe(4);
    expect(r.cleanDays.map(d => d.abs() - start.abs())).toEqual([5, 6, 7, 8, 9, 10, 11]);
    expect(r.mikveh.abs() - start.abs()).toBe(12);
    expect(calcTahara(start, 'day', { ...DEFAULT_TAHARA, minDays: 4 }, jlm, zs).hefsek.abs() - start.abs()).toBe(3);
  });
  it('day 30 with a 29-day next month → warning, no veset hachodesh', () => {
    expect(HDate.isLeapYear(5786)).toBe(false);
    const r = calcTahara(new HDate(30, months.SHVAT, 5786), 'day', DEFAULT_TAHARA, jlm, zs);
    expect(r.separations.some(s => s.kind === 'chodesh')).toBe(false);
    expect(r.warnings.join(' ')).toContain('יום ל׳');
  });
  it('flags a mikveh night on Shabbat', () => {
    // find a start whose mikveh night (start+12) is Shabbat
    let s = start; while (s.add(12, 'd').greg().getDay() !== 6) s = s.next();
    expect(calcTahara(s, 'day', DEFAULT_TAHARA, jlm, zs).mikvehNote).toContain('שבת');
  });
});

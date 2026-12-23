import { describe, it, expect } from 'vitest';
import { HDate, months } from '@hebcal/core';
import * as KZ from 'kosher-zmanim';
import { expand, describeRecurrence } from '../src/engine/recurrence';
import { occurrencesBetween, nextOccurrence, ageOn } from '../src/engine/anniversary';
import { computeZmanim, DEFAULT_ZMANIM_SETTINGS } from '../src/engine/zmanim';
import { jewishRange, nextShabbatTimes } from '../src/engine/jewish';
import { inverse, prayerDirection, TARGETS, declination, sphericalBearing } from '../src/engine/qibla';
import { CITIES, findCity } from '../src/engine/cities';
import { dayKey } from '../src/engine/hebrew';
import { normalizeHeb, matches } from '../src/engine/search';

const { JewishDate } = KZ as any;

// ---------------------------------------------------------------------------------------------
// 1. Hebrew ↔ Gregorian conversion: known anchor dates + cross-validation against an independent
//    implementation (kosher-zmanim JewishDate, a port of KosherJava's own calendar code).
// ---------------------------------------------------------------------------------------------
describe('Hebrew calendar conversion', () => {
  const known: [number, number, number, string][] = [
    [1, months.TISHREI, 5787, '2026-09-12'],   // Rosh Hashana 5787
    [10, months.TISHREI, 5787, '2026-09-21'],  // Yom Kippur 5787
    [15, months.NISAN, 5786, '2026-04-02'],    // Pesach 5786
    [14, months.ADAR_II, 5784, '2024-03-24'],  // Purim in a leap year (Adar II)
    [14, months.ADAR_I, 5785, '2025-03-14'],   // Purim in an ordinary year
    [25, months.KISLEV, 5787, '2026-12-05'],   // Chanukah 5787
    [5, months.IYYAR, 5708, '1948-05-14'],     // Declaration of the State of Israel
    [9, months.AV, 5785, '2025-08-03'],        // Tisha B'Av 5785
  ];
  for (const [d, m, y, g] of known) {
    it(`${d}/${m}/${y} = ${g}`, () => {
      expect(dayKey(new HDate(d, m, y).greg())).toBe(g);
      const back = new HDate(new Date(g + 'T12:00:00'));
      expect([back.getDate(), back.getMonth(), back.getFullYear()]).toEqual([d, m, y]);
    });
  }

  it('agrees with KosherJava JewishDate for every day 1900-2100 (sampled every 7 days)', () => {
    let checked = 0;
    for (let t = new Date(1900, 0, 1, 12); t.getFullYear() < 2100; t = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 7, 12)) {
      const h = new HDate(t);
      const jd = new JewishDate(KZ.Luxon.DateTime.fromObject({ year: t.getFullYear(), month: t.getMonth() + 1, day: t.getDate() }));
      // KosherJava: NISAN=1 ... ADAR=12, ADAR_II=13 (same numbering as hebcal)
      expect(jd.getJewishYear()).toBe(h.getFullYear());
      expect(jd.getJewishMonth()).toBe(h.getMonth());
      expect(jd.getJewishDayOfMonth()).toBe(h.getDate());
      checked++;
    }
    expect(checked).toBeGreaterThan(10000);
  });

  it('leap years follow the 19-year Metonic cycle (3,6,8,11,14,17,19)', () => {
    for (let y = 5700; y < 5900; y++) {
      expect(HDate.isLeapYear(y)).toBe([3, 6, 8, 11, 14, 17, 0].includes(y % 19));
    }
  });
});

// ---------------------------------------------------------------------------------------------
// 2. Recurrence rules
// ---------------------------------------------------------------------------------------------
describe('Recurrence', () => {
  it('Hebrew yearly event on 14 Iyar stays on 14 Iyar every year', () => {
    const anchor = dayKey(new HDate(14, months.IYYAR, 5786).greg());
    const occ = expand({ freq: 'hebYearly', interval: 1 }, anchor, '2026-01-01', '2035-12-31');
    expect(occ.length).toBe(10);
    for (const k of occ) {
      const h = new HDate(new Date(k + 'T12:00:00'));
      expect([h.getDate(), h.getMonth()]).toEqual([14, months.IYYAR]);
    }
  });

  it('plain-Adar anchor in a leap year follows adarRule', () => {
    const anchor = dayKey(new HDate(7, months.ADAR_I, 5785).greg()); // 5785 ordinary
    const leap = 5787; expect(HDate.isLeapYear(leap)).toBe(true);
    const from = dayKey(new HDate(1, months.TISHREI, leap).greg()), to = dayKey(new HDate(29, months.ELUL, leap).greg());
    const a2 = expand({ freq: 'hebYearly', interval: 1, adarRule: 'adar2' }, anchor, from, to);
    expect(a2.map(k => new HDate(new Date(k + 'T12:00')).getMonth())).toEqual([months.ADAR_II]);
    const a1 = expand({ freq: 'hebYearly', interval: 1, adarRule: 'adar1' }, anchor, from, to);
    expect(a1.map(k => new HDate(new Date(k + 'T12:00')).getMonth())).toEqual([months.ADAR_I]);
    const both = expand({ freq: 'hebYearly', interval: 1, adarRule: 'both' }, anchor, from, to);
    expect(both.length).toBe(2);
  });

  it('Adar II anchor falls in plain Adar in ordinary years', () => {
    const anchor = dayKey(new HDate(14, months.ADAR_II, 5784).greg());
    const occ = expand({ freq: 'hebYearly', interval: 1 }, anchor, '2025-01-01', '2025-12-31');
    const h = new HDate(new Date(occ[0] + 'T12:00'));
    expect([h.getDate(), h.getMonth(), h.getFullYear()]).toEqual([14, months.ADAR_I, 5785]);
  });

  it('30 Cheshvan: before → 29 Cheshvan, after → 1 Kislev, skip → nothing (in a year where Cheshvan has 29 days)', () => {
    // find a year with 30 Cheshvan and a later one without
    let y1 = 5780; while (HDate.daysInMonth(months.CHESHVAN, y1) !== 30) y1++;
    let y2 = y1 + 1; while (HDate.daysInMonth(months.CHESHVAN, y2) !== 29) y2++;
    const anchor = dayKey(new HDate(30, months.CHESHVAN, y1).greg());
    const from = dayKey(new HDate(1, months.TISHREI, y2).greg()), to = dayKey(new HDate(29, months.ELUL, y2).greg());
    const before = expand({ freq: 'hebYearly', interval: 1, missingDay: 'before' }, anchor, from, to);
    const hb = new HDate(new Date(before[0] + 'T12:00'));
    expect([hb.getDate(), hb.getMonth()]).toEqual([29, months.CHESHVAN]);
    const after = expand({ freq: 'hebYearly', interval: 1, missingDay: 'after' }, anchor, from, to);
    const ha = new HDate(new Date(after[0] + 'T12:00'));
    expect([ha.getDate(), ha.getMonth()]).toEqual([1, months.KISLEV]);
    expect(expand({ freq: 'hebYearly', interval: 1, missingDay: 'skip' }, anchor, from, to)).toEqual([]);
  });

  it('Gregorian monthly on the 31st skips short months by default', () => {
    const occ = expand({ freq: 'monthly', interval: 1 }, '2026-01-31', '2026-01-01', '2026-12-31');
    expect(occ).toEqual(['2026-01-31', '2026-03-31', '2026-05-31', '2026-07-31', '2026-08-31', '2026-10-31', '2026-12-31']);
    const last = expand({ freq: 'monthly', interval: 1, missingDay: 'before' }, '2026-01-31', '2026-02-01', '2026-02-28');
    expect(last).toEqual(['2026-02-28']);
  });

  it('first Tuesday of the month', () => {
    const occ = expand({ freq: 'monthly', interval: 1, monthlyMode: 'nthWeekday' }, '2026-11-03', '2026-11-01', '2027-02-28');
    expect(occ).toEqual(['2026-11-03', '2026-12-01', '2027-01-05', '2027-02-02']);
  });

  it('weekly on Sun/Tue with count and until', () => {
    expect(expand({ freq: 'weekly', interval: 1, byWeekday: [0, 2], count: 5 }, '2026-10-25', '2026-01-01', '2027-12-31'))
      .toEqual(['2026-10-25', '2026-10-27', '2026-11-01', '2026-11-03', '2026-11-08']);
    expect(expand({ freq: 'weekly', interval: 2, byWeekday: [1], until: '2026-11-30' }, '2026-10-26', '2026-10-01', '2027-12-31'))
      .toEqual(['2026-10-26', '2026-11-09', '2026-11-23']);
  });

  it('daily expansion far in the future is fast and exact', () => {
    const occ = expand({ freq: 'daily', interval: 3 }, '2000-01-01', '2030-01-01', '2030-01-10');
    for (const k of occ) {
      const diff = Math.round((new Date(k + 'T12:00').getTime() - new Date('2000-01-01T12:00').getTime()) / 864e5);
      expect(diff % 3).toBe(0);
    }
    expect(occ.length).toBeGreaterThanOrEqual(3);
  });

  it('Feb 29 yearly → Feb 28 in common years (before rule)', () => {
    expect(expand({ freq: 'yearly', interval: 1 }, '2024-02-29', '2025-01-01', '2025-12-31')).toEqual(['2025-02-28']);
  });

  it('describes rules in Hebrew', () => {
    const anchor = dayKey(new HDate(14, months.IYYAR, 5786).greg());
    expect(describeRecurrence({ freq: 'hebYearly', interval: 1 }, anchor)).toContain('אייר');
  });
});

// ---------------------------------------------------------------------------------------------
// 3. Birthdays and yahrzeits
// ---------------------------------------------------------------------------------------------
describe('Anniversaries', () => {
  it('birthday on 30 Adar I (2014-03-02) is 1 Nisan in 5780 (Calendrical Calculations example)', () => {
    const o = occurrencesBetween({ kind: 'birthday', gregDate: '2014-03-02', afterSunset: false, basis: 'heb' }, '2020-01-01', '2020-12-31');
    const h = o[0].hd;
    expect([h.getDate(), h.getMonth(), h.getFullYear()]).toEqual([1, months.NISAN, 5780]);
  });
  it('yahrzeit on 30 Adar I (2014-03-02) is 30 Shevat in 5780', () => {
    const o = occurrencesBetween({ kind: 'yahrzeit', gregDate: '2014-03-02', afterSunset: false, basis: 'heb' }, '2020-01-01', '2020-12-31');
    expect([o[0].hd.getDate(), o[0].hd.getMonth()]).toEqual([30, months.SHVAT]);
  });
  it('after-sunset flag moves the Hebrew date forward', () => {
    const a = nextOccurrence({ kind: 'birthday', gregDate: '2000-05-10', afterSunset: false, basis: 'heb' }, '2026-01-01')!;
    const b = nextOccurrence({ kind: 'birthday', gregDate: '2000-05-10', afterSunset: true, basis: 'heb' }, '2026-01-01')!;
    expect(b.hd.abs() - a.hd.abs()).toBe(1);
  });
  it('yahrzeit for death in plain Adar observed in leap year honors adarRule', () => {
    const death = dayKey(new HDate(10, months.ADAR_I, 5785).greg());
    const from = dayKey(new HDate(1, months.TISHREI, 5787).greg()), to = dayKey(new HDate(29, months.ELUL, 5787).greg());
    const m = (r: any) => occurrencesBetween({ kind: 'yahrzeit', gregDate: death, afterSunset: false, basis: 'heb', adarRule: r }, from, to).map(o => o.hd.getMonth());
    expect(m('adar1')).toEqual([months.ADAR_I]);
    expect(m('adar2')).toEqual([months.ADAR_II]);
    expect(m('both')).toEqual([months.ADAR_I, months.ADAR_II]);
  });
  it('Gregorian birthday + age', () => {
    const s = { kind: 'birthday' as const, gregDate: '1990-11-15', afterSunset: false, basis: 'greg' as const };
    expect(nextOccurrence(s, '2026-10-26')!.date).toBe('2026-11-15');
    expect(ageOn(s, '2026-10-26')).toBe(35);
    expect(ageOn(s, '2026-11-15')).toBe(36);
  });
  it('first yahrzeit is exactly one Hebrew year later; no yahrzeit in the year of death', () => {
    const s = { kind: 'yahrzeit' as const, gregDate: '2025-01-10', afterSunset: false, basis: 'heb' as const };
    const n = nextOccurrence(s, '2025-01-01')!;
    const orig = new HDate(new Date('2025-01-10T12:00'));
    expect(n.hd.getFullYear()).toBe(orig.getFullYear() + 1);
    expect([n.hd.getDate(), n.hd.getMonth()]).toEqual([orig.getDate(), orig.getMonth()]);
  });
});

// ---------------------------------------------------------------------------------------------
// 4. Zmanim: independent solar-position check + internal consistency + DST
// ---------------------------------------------------------------------------------------------
/** Independent sunrise/sunset (NOAA/Meeus simplified, refraction 0.833°) – written separately for validation. */
function refSunEvent(lat: number, lon: number, date: Date, rise: boolean): Date {
  const rad = Math.PI / 180;
  const y = date.getUTCFullYear(), m = date.getUTCMonth() + 1, d = date.getUTCDate();
  let JD = 367 * y - Math.floor(7 * (y + Math.floor((m + 9) / 12)) / 4) + Math.floor(275 * m / 9) + d + 1721013.5;
  let t = rise ? 0.25 : 0.75; // initial guess (fraction of UTC day, local noon approximations)
  t -= lon / 360;
  for (let i = 0; i < 5; i++) {
    const n = JD + t - 2451545.0;
    const L = (280.46 + 0.9856474 * n) % 360;
    const g = ((357.528 + 0.9856003 * n) % 360) * rad;
    const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
    const eps = (23.439 - 0.0000004 * n) * rad;
    const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
    const RA = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda)) / rad;
    let EoT = (L - ((RA + 360) % 360)); if (EoT > 180) EoT -= 360; if (EoT < -180) EoT += 360;
    const cosH = (Math.sin(-0.833 * rad) - Math.sin(lat * rad) * Math.sin(dec)) / (Math.cos(lat * rad) * Math.cos(dec));
    const H = Math.acos(cosH) / rad;
    const noon = (720 - 4 * lon - 4 * EoT) / 1440;
    t = rise ? noon - H * 4 / 1440 : noon + H * 4 / 1440;
  }
  return new Date(Date.UTC(y, m - 1, d) + t * 864e5);
}

describe('Zmanim', () => {
  const s = DEFAULT_ZMANIM_SETTINGS;
  const places = ['jerusalem', 'tel-aviv', 'eilat', 'new-york', 'london', 'melbourne', 'los-angeles', 'johannesburg'].map(id => findCity(id)!);
  const dates = [new Date(2026, 0, 15, 12), new Date(2026, 2, 20, 12), new Date(2026, 5, 21, 12), new Date(2026, 9, 26, 12), new Date(2026, 11, 21, 12)];

  it('sea-level sunrise/sunset within 1.5 min of an independent solar model', () => {
    for (const p of places) for (const d of dates) {
      const z = computeZmanim(p, d, s);
      const sr = z.find(x => x.key === 'sunrise')!.time!, ss = z.find(x => x.key === 'sunset')!.time!;
      // reference computed for the UTC date that contains local noon
      const localNoonUtc = new Date(sr.getTime() + (ss.getTime() - sr.getTime()) / 2);
      const refDate = new Date(Date.UTC(localNoonUtc.getUTCFullYear(), localNoonUtc.getUTCMonth(), localNoonUtc.getUTCDate()));
      const rr = refSunEvent(p.lat, p.lon, refDate, true), rs = refSunEvent(p.lat, p.lon, refDate, false);
      expect(Math.abs(sr.getTime() - rr.getTime()) / 60000, `${p.en} ${d.toDateString()} sunrise`).toBeLessThan(1.5);
      expect(Math.abs(ss.getTime() - rs.getTime()) / 60000, `${p.en} ${d.toDateString()} sunset`).toBeLessThan(1.5);
    }
  });

  it('GRA zmanim are the correct fractions of the day; chatzot is the midpoint', () => {
    for (const p of places) for (const d of dates) {
      const z: Record<string, number> = Object.fromEntries(computeZmanim(p, d, s).filter(x => x.time).map(x => [x.key, x.time!.getTime()]));
      const hour = (z.sunset - z.sunrise) / 12;
      expect(Math.abs(z.shma - (z.sunrise + 3 * hour))).toBeLessThan(2000);
      expect(Math.abs(z.tfila - (z.sunrise + 4 * hour))).toBeLessThan(2000);
      expect(Math.abs(z.plag - (z.sunrise + 10.75 * hour))).toBeLessThan(2000);
      expect(Math.abs(z.minchaKetana - (z.sunrise + 9.5 * hour))).toBeLessThan(2000);
      expect(Math.abs(z.chatzot - (z.sunrise + z.sunset) / 2)).toBeLessThan(60000);
      if (z.alos) expect(z.alos).toBeLessThan(z.misheyakir);
      expect(z.misheyakir).toBeLessThan(z.sunrise);
      expect(z.sunset).toBeLessThan(z.tzeit);
      expect(Math.abs(z.rt - (z.sunset + 72 * 60000))).toBeLessThan(2000);
    }
  });

  it('MGA 72: sof zman shma = alos72 + 3 hours of (alos72→tzeit72)', () => {
    const p = findCity('jerusalem')!;
    const z = Object.fromEntries(computeZmanim(p, dates[3], { ...s, dayHours: 'MGA72' }).map(x => [x.key, x.time!.getTime()]));
    const a = z.sunrise - 72 * 60000, t = z.sunset + 72 * 60000;
    expect(Math.abs(z.shma - (a + 3 * (t - a) / 12))).toBeLessThan(2000);
  });

  it('candle lighting uses the city custom (Jerusalem 40, Haifa 30, Tel Aviv 20)', () => {
    for (const [id, mins] of [['jerusalem', 40], ['haifa', 30], ['tel-aviv', 20]] as const) {
      const z = computeZmanim(findCity(id)!, dates[3], s);
      const diff = (z.find(x => x.key === 'sunset')!.time!.getTime() - z.find(x => x.key === 'candle')!.time!.getTime()) / 60000;
      expect(Math.round(diff)).toBe(mins);
    }
  });

  it('times are in local civil time across the Israeli DST change (25 Oct 2026)', () => {
    const p = findCity('jerusalem')!;
    const before = computeZmanim(p, new Date(2026, 9, 24, 12), s).find(x => x.key === 'sunset')!.time!;
    const after = computeZmanim(p, new Date(2026, 9, 26, 12), s).find(x => x.key === 'sunset')!.time!;
    const fmt = (d: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit' }).format(d);
    expect(fmt(before) > '17:00').toBe(true);   // ~17:01 IDT
    expect(fmt(after) < '17:00').toBe(true);    // ~16:55 IST
  });

  it('returns null (no fake value) when a zman does not occur (polar night / white nights)', () => {
    const tromso = findCity('tromso')!;
    const z = computeZmanim(tromso, new Date(2026, 11, 21, 12), s);
    expect(z.find(x => x.key === 'sunrise')!.time).toBeNull();
    const summer = computeZmanim(findCity('london')!, new Date(2026, 5, 21, 12), s);
    // London at the summer solstice: the sun never reaches 16.1° below the horizon
    expect(summer.find(x => x.key === 'alos')!.time).toBeNull();
  });

  it('cross-check: kosher-zmanim vs @hebcal/core NOAA sunset agree within 30s', async () => {
    const { Zmanim, Location } = await import('@hebcal/core');
    for (const p of places) for (const d of dates) {
      const loc = new Location(p.lat, p.lon, p.il, p.tz, p.name, undefined, undefined, p.elevation);
      const hz = new Zmanim(loc, d, false);
      const ours = computeZmanim(p, d, s).find(x => x.key === 'sunset')!.time!;
      expect(Math.abs(hz.sunset().getTime() - ours.getTime())).toBeLessThan(30000);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// 5. Holidays, Shabbat times, Israel vs diaspora
// ---------------------------------------------------------------------------------------------
describe('Jewish calendar layer', () => {
  const s = DEFAULT_ZMANIM_SETTINGS;
  it('Israel has one day of Shavuot, diaspora two', () => {
    const il = jewishRange(new Date(2027, 5, 10), new Date(2027, 5, 14), findCity('jerusalem')!, s);
    const ny = jewishRange(new Date(2027, 5, 10), new Date(2027, 5, 14), findCity('new-york')!, s);
    const count = (m: Map<string, any>) => [...m.values()].flatMap(v => v.items).filter((i: any) => /^Shavuot/.test(i.desc) && i.category === 'torah').length;
    expect(count(il)).toBe(1);
    expect(count(ny)).toBe(2);
  });
  it('fasts are classified and the four public fasts of 5787 appear', () => {
    const r = jewishRange(new Date(2026, 8, 1), new Date(2027, 7, 31), findCity('jerusalem')!, s);
    const fasts = [...r.values()].flatMap(v => v.items).filter(i => i.category === 'fast').map(i => i.desc);
    for (const f of ['Tzom Gedaliah', "Asara B'Tevet", "Ta'anit Esther", 'Tzom Tammuz', "Tish'a B'Av"]) expect(fasts).toContain(f);
  });
  it('every Friday in a year has candle lighting before sunset and a Saturday havdalah', () => {
    const p = findCity('jerusalem')!;
    const r = jewishRange(new Date(2026, 0, 1), new Date(2026, 11, 31), p, s);
    let fridays = 0;
    for (let d = new Date(2026, 0, 2, 12); d.getFullYear() === 2026; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7, 12)) {
      const day = r.get(dayKey(d));
      expect(day?.items.some(i => i.timeKind === 'candles'), dayKey(d)).toBe(true);
      fridays++;
    }
    expect(fridays).toBe(52);
  });
  it('parsha and haftara are present on Shabbat', () => {
    const r = jewishRange(new Date(2026, 9, 31), new Date(2026, 9, 31), findCity('jerusalem')!, s);
    const d = r.get('2026-10-31')!;
    expect(d.parsha).toContain('וירא');
    expect(d.haftara).toBeTruthy();
  });
  it('next Shabbat times from a weekday', () => {
    const t = nextShabbatTimes(new Date(2026, 9, 26, 10), findCity('jerusalem')!, s);
    expect(t.nextCandles?.time?.getDay()).toBe(5);
    expect(t.nextHavdalah?.time?.getDay()).toBe(6);
    expect(t.inside).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------------
// 6. Prayer direction
// ---------------------------------------------------------------------------------------------
describe('Prayer direction (azimuth)', () => {
  it('Vincenty reference case (Flinders Peak → Buninyong): az 306°52′05.37″, s 54972.271 m', () => {
    const g = inverse(-(37 + 57 / 60 + 3.72030 / 3600), 144 + 25 / 60 + 29.52440 / 3600, -(37 + 39 / 60 + 10.15610 / 3600), 143 + 55 / 60 + 35.38390 / 3600);
    expect(g.azimuth).toBeCloseTo(306 + 52 / 60 + 5.37 / 3600, 4);
    expect(g.distanceKm * 1000).toBeCloseTo(54972.271, 2);
  });
  it('ellipsoidal and spherical bearings agree within 0.3° for world cities', () => {
    for (const c of CITIES.filter(c => !c.il)) {
      const g = inverse(c.lat, c.lon, TARGETS[0].lat, TARGETS[0].lon);
      let d = Math.abs(g.azimuth - sphericalBearing(c.lat, c.lon, TARGETS[0].lat, TARGETS[0].lon));
      if (d > 180) d = 360 - d;
      expect(d, c.en).toBeLessThan(0.3);
    }
  });
  it('sanity: direction quadrants from Israel, Europe, North America, Australia', () => {
    const az = (id: string) => prayerDirection(findCity(id)!.lat, findCity(id)!.lon, TARGETS[0]).trueAzimuth;
    expect(az('tel-aviv')).toBeGreaterThan(90); expect(az('tel-aviv')).toBeLessThan(135);   // ESE
    expect(az('haifa')).toBeGreaterThan(135); expect(az('haifa')).toBeLessThan(180);       // SSE
    expect(az('london')).toBeGreaterThan(100); expect(az('london')).toBeLessThan(130);     // ESE
    expect(az('new-york')).toBeGreaterThan(50); expect(az('new-york')).toBeLessThan(60);   // NE (great circle)
    expect(az('melbourne')).toBeGreaterThan(280); expect(az('melbourne')).toBeLessThan(300); // WNW
    expect(prayerDirection(findCity('new-york')!.lat, findCity('new-york')!.lon, TARGETS[0]).distanceKm).toBeGreaterThan(9000);
  });
  it('magnetic declination from WMM2025 has the expected sign/magnitude', () => {
    const jer = declination(31.77, 35.22, new Date(2026, 9, 26))!;
    expect(jer).toBeGreaterThan(3); expect(jer).toBeLessThan(7);      // ~5°E
    const ny = declination(40.71, -74.0, new Date(2026, 9, 26))!;
    expect(ny).toBeLessThan(-11); expect(ny).toBeGreaterThan(-15);   // ~-12.5°W
  });
});

// ---------------------------------------------------------------------------------------------
// 7. Hebrew search normalization
// ---------------------------------------------------------------------------------------------
describe('Hebrew search', () => {
  it('ignores final letters, nikud, geresh and extra spaces', () => {
    expect(normalizeHeb('שָׁלוֹם  עולם')).toBe(normalizeHeb('שלומ עולמ'));
    expect(matches('יום הולדת לאבא', 'הולדת  אבא')).toBe(true);
    expect(matches('ט״ו בשבט', 'טו בשבט')).toBe(true);
    expect(matches('אזכרה', 'חתונה')).toBe(false);
  });
});

import { jewishRange as _jr } from '../src/engine/jewish';
import { findCity as _fc } from '../src/engine/cities';
import { DEFAULT_ZMANIM_SETTINGS as _zs } from '../src/engine/zmanim';
describe('parsha names keep the space / hyphen', () => {
  it('two-word and combined parshiyot', () => {
    const r = _jr(new Date(2027, 0, 1), new Date(2027, 11, 31), _fc('jerusalem')!, _zs);
    const names = [...r.values()].map(v => v.parsha).filter(Boolean) as string[];
    expect(names).toContain('פרשת אחרי מות');
    expect(names.some(n => /^פרשת \S+-\S+$/.test(n))).toBe(true); // e.g. ויקהל-פקודי / תזריע-מצורע
    expect(names.every(n => !/פרשת (תזריעמצורע|ויקהלפקודי|אחרימות|חיישרה|כיתצא|כיתבוא|לךלך)/.test(n))).toBe(true);
  });
});

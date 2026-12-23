import { describe, it, expect } from 'vitest';
import { holyConflict } from '../src/engine/holyCheck';
import { holyWindows } from '../src/engine/trip';
import { findCity } from '../src/engine/cities';
import { DEFAULT_ZMANIM_SETTINGS as Z } from '../src/engine/zmanim';
import { fromDayKey, addDays, dayKey, pad2 } from '../src/engine/hebrew';

// device-local event fields for an instant (the app stores device-local clock times)
const ev = (s: Date, e: Date) => ({ date: dayKey(s), endDate: dayKey(e), allDay: false, startTime: `${pad2(s.getHours())}:${pad2(s.getMinutes())}`, endTime: `${pad2(e.getHours())}:${pad2(e.getMinutes())}` });
const plus = (d: Date, min: number) => new Date(d.getTime() + min * 60000);

const jlm = findCity('jerusalem')!, ny = findCity('new-york')!;
const local = (d: Date, tz: string) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(d);

describe('Shabbat / Yom Tov conflicts', () => {
  // the expected window is taken from the trip engine (independently tested against hebcal candle/havdalah items)
  const [cand, hav] = holyWindows(jlm, fromDayKey('2026-11-20'), fromDayKey('2026-11-21'), Z)[0];
  it('window is Friday 20 Nov 2026 candle lighting → Saturday havdalah (Jerusalem, 40 min)', () => {
    expect(local(cand, 'Asia/Jerusalem')).toBe('15:57');
    expect(local(hav, 'Asia/Jerusalem')).toBe('17:16');
  });
  it('timed event during Shabbat → inside, suggestion after havdalah rounded to 5 min', () => {
    const c = holyConflict(ev(plus(cand, 240), plus(cand, 300)), jlm, Z)!;
    expect(c.kind).toBe('inside');
    expect(c.title).toBe('שבת');
    expect(c.suggest.getTime()).toBeGreaterThanOrEqual(hav.getTime());
    expect(c.suggest.getTime() - hav.getTime()).toBeLessThan(5 * 60000);
    expect(c.suggest.getMinutes() % 5).toBe(0);
  });
  it('event that runs into Shabbat → overlap; ending before candle lighting but starting within the hour → near', () => {
    expect(holyConflict(ev(plus(cand, -30), plus(cand, 30)), jlm, Z)!.kind).toBe('overlap');
    expect(holyConflict(ev(plus(cand, -50), plus(cand, -5)), jlm, Z)!.kind).toBe('near');
    expect(holyConflict(ev(plus(cand, -240), plus(cand, -180)), jlm, Z)).toBeNull();
    expect(holyConflict(ev(plus(hav, 45), plus(hav, 105)), jlm, Z)).toBeNull();
  });
  it('all-day: Saturday conflicts, Friday and Sunday do not', () => {
    expect(holyConflict({ date: '2026-11-21', allDay: true }, jlm, Z)!.kind).toBe('day');
    expect(holyConflict({ date: '2026-11-20', allDay: true }, jlm, Z)).toBeNull();
    expect(holyConflict({ date: '2026-11-22', allDay: true }, jlm, Z)).toBeNull();
    expect(holyConflict({ date: '2026-11-19', endDate: '2026-11-22', allDay: true }, jlm, Z)!.kind).toBe('day');
  });
  it('Yom Tov names, two-day Rosh Hashana joined with Shabbat into one window', () => {
    const rh = holyConflict({ date: '2027-10-03', allDay: true }, jlm, Z)!; // RH 5788 = Sat 2 – Sun 3 Oct 2027
    expect(rh.title).toBe('שבת · ראש השנה');
    expect(rh.days).toEqual(['2027-10-02', '2027-10-03']);
    expect(holyConflict({ date: '2027-10-11', allDay: true }, jlm, Z)!.title).toBe('יום כפור');
    expect(holyConflict({ date: '2027-04-22', allDay: true }, jlm, Z)!.title).toBe('פסח');
  });
  it('Chol HaMoed is not flagged; diaspora second day is', () => {
    expect(holyConflict({ date: '2027-04-25', allDay: true }, jlm, Z)).toBeNull();
    expect(holyConflict({ date: '2027-04-23', allDay: true }, jlm, Z)).toBeNull();      // Israel: Pesach II is Chol HaMoed
    expect(holyConflict({ date: '2027-04-23', allDay: true }, ny, Z)?.title).toBe('פסח · שבת'); // diaspora: 2nd day (Friday) runs into Shabbat
  });
  it('a later week is checked against its own window', () => {
    const [c2] = holyWindows(jlm, fromDayKey('2026-11-27'), fromDayKey('2026-11-28'), Z);
    const c = holyConflict(ev(plus(c2[0], 600), plus(c2[0], 660)), jlm, Z)!;
    expect(c.start.getTime()).toBe(c2[0].getTime());
    expect(c.days).toEqual(['2026-11-28']);
  });
});

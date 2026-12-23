// One-day events stay one day; changes to repeating events are neither lost nor spread.
import { describe, it, expect } from 'vitest';
import { newEvent } from '../src/data/store';
import { eventInstances } from '../src/data/agenda';
import { withStartDate, withZmanStart, defaultEnd, occurrenceView, editOne, editAll, editFollowing, shiftedEvent, visibleSpan, multiDayEvents, withDays, occurrencesBefore } from '../src/data/eventEdit';
import { deviceEvent, toRRule } from '../src/services/deviceEvent';
import type { CalEvent } from '../src/data/types';

const ev = (p: Partial<CalEvent>) => newEvent(p.date ?? '2026-12-24', { id: 'x', calendarId: 'local', ...p });
const days = (l: CalEvent[], from: string, to: string) => eventInstances(l, from, to, []).map(i => i.day);
const weekly = (p: Partial<CalEvent> = {}) => ev({ date: '2026-12-01', endDate: '2026-12-01', title: 'שיעור', startTime: '20:00', endTime: '21:00', recurrence: { freq: 'weekly', interval: 1, byWeekday: [2] }, ...p });

describe('length of an event', () => {
  it('moving the start date keeps the length, back and forth', () => {
    let e = ev({ date: '2026-12-24', endDate: '2026-12-24' });
    for (const d of ['2026-12-23', '2026-12-30', '2026-12-28', '2026-12-24']) { e = withStartDate(e, d); expect(e.endDate).toBe(d); }
    expect(withStartDate(ev({ date: '2026-12-24', endDate: '2026-12-26' }), '2026-12-30').endDate).toBe('2027-01-01');
  });
  it('a zman past midnight does not leave the end on the next day afterwards', () => {
    const e = ev({ startTime: '18:00', endTime: '19:00' });
    const late = withZmanStart(e, new Date(2026, 11, 24, 23, 39));
    expect([late.endDate, late.endTime]).toEqual(['2026-12-25', '00:39']);
    const back = withZmanStart(late, new Date(2026, 11, 24, 16, 40));
    expect([back.startTime, back.endTime, back.endDate]).toEqual(['16:40', '17:40', '2026-12-24']);
  });
  it('a new event late in the evening has a length and stays in its day', () => {
    expect(defaultEnd('10:15')).toBe('11:15');
    expect(defaultEnd('23:00')).toBe('23:59');
    expect(defaultEnd('23:30')).toBe('23:59');
  });
  it('an event until 00:00 is shown on its own day only', () => {
    const e = ev({ startTime: '21:00', endDate: '2026-12-25', endTime: '00:00' });
    expect(days([e], '2026-12-20', '2026-12-31')).toEqual(['2026-12-24']);
    expect(eventInstances([e], '2026-12-20', '2026-12-31', [])[0].allDay).toBe(false);
    expect(days([{ ...e, endTime: '00:30' }], '2026-12-20', '2026-12-31')).toEqual(['2026-12-24', '2026-12-25']);
    expect(visibleSpan({ ...e, allDay: true })).toBe(1);
  });
});

describe('repeating events', () => {
  const O = '2026-12-15';
  it('one occurrence: text and time stay in the series; only the changed fields are stored', () => {
    const s = weekly(), b = occurrenceView(s, O);
    expect(b.date).toBe(O);
    const r = editOne(s, O, b, { ...b, title: 'אורח' }, 'n');
    expect(r.single).toBeUndefined();
    expect(r.series.overrides[O]).toEqual({ title: 'אורח' });
  });
  it('one occurrence: another date / colour / alerts / all-day become an event of its own – nothing is lost', () => {
    const s = weekly(), b = occurrenceView(s, O);
    const r = editOne(s, O, b, { ...withStartDate(b, '2026-12-17'), color: '#f00', alerts: [5] }, 'n');
    expect(r.series.exdates).toEqual([O]);
    expect(r.single).toMatchObject({ id: 'n', date: '2026-12-17', endDate: '2026-12-17', color: '#f00', alerts: [5], recurrence: { freq: 'none' } });
    expect(days([r.series, r.single!], '2026-12-13', '2026-12-19')).toEqual(['2026-12-17']);
  });
  it('whole series: one-off title and time of the opened day do not spread', () => {
    const s = weekly({ overrides: { [O]: { title: 'אורח', startTime: '18:00', endTime: '19:00' } } });
    const b = occurrenceView(s, O);
    const r = editAll(s, O, b, { ...b, location: 'בית הכנסת' });
    expect(r).toMatchObject({ title: 'שיעור', startTime: '20:00', date: '2026-12-01', location: 'בית הכנסת' });
    expect(r.overrides[O].title).toBe('אורח');
  });
  it('whole series: a new date moves every occurrence, chosen weekdays and exceptions included', () => {
    const s = weekly({ exdates: ['2026-12-08'] }), b = occurrenceView(s, O);
    const r = editAll(s, O, b, withStartDate(b, '2026-12-16'));
    expect(days([r], '2026-12-01', '2026-12-31')).toEqual(['2026-12-02', '2026-12-16', '2026-12-23', '2026-12-30']);
    expect(days([shiftedEvent(s, 1)], '2026-12-01', '2026-12-31')).toEqual(days([r], '2026-12-01', '2026-12-31'));
  });
  it('following: what is left of the count, not the whole count again', () => {
    const s = weekly({ recurrence: { freq: 'weekly', interval: 1, count: 10 } });
    const o6 = '2027-01-05';
    expect(occurrencesBefore(s, o6)).toBe(5);
    const b = occurrenceView(s, o6), r = editFollowing(s, o6, b, { ...b, title: 'חדש' }, 'n');
    expect(days([r.series], '2026-01-01', '2028-01-01')).toHaveLength(5);
    expect(days([r.following], '2026-01-01', '2028-01-01')).toHaveLength(5);
  });
  it('following: a changed date is honoured and one-off values of that day stay on that day', () => {
    const s = weekly({ overrides: { [O]: { title: 'אורח' } } }), b = occurrenceView(s, O);
    const r = editFollowing(s, O, b, withStartDate(b, '2026-12-16'), 'n');
    const l = eventInstances([r.series, r.following], '2026-12-01', '2026-12-31', []);
    expect(l.map(i => [i.day, i.title])).toEqual([['2026-12-01', 'שיעור'], ['2026-12-08', 'שיעור'], ['2026-12-16', 'אורח'], ['2026-12-23', 'שיעור'], ['2026-12-30', 'שיעור']]);
  });
});

describe('what an external calendar gets', () => {
  const iso = (n: number) => new Date(n).toISOString();
  it('whole-day: UTC midnights, exclusive end – one day is one day', () => {
    const d = deviceEvent(ev({ allDay: true, calendarId: 'device:3' }));
    expect([iso(d.start), iso(d.end), d.calendarId, d.timezone]).toEqual(['2026-12-24T00:00:00.000Z', '2026-12-25T00:00:00.000Z', '3', 'UTC']);
  });
  it('series: weekdays, duration, cancelled and changed occurrences', () => {
    const d = deviceEvent(weekly({ recurrence: { freq: 'weekly', interval: 2, byWeekday: [2, 4] }, exdates: ['2026-12-03', '2026-12-04'], overrides: { '2026-12-15': { title: 'אורח', startTime: '18:00', endTime: '19:30' } } }));
    expect(d.rrule).toBe('FREQ=WEEKLY;INTERVAL=2;WKST=SU;BYDAY=TU,TH');
    expect(d.duration).toBe('PT3600S');
    expect(d.exceptions).toHaveLength(2);                 // 4.12 is not a day of the series
    expect(d.exceptions[0]).toEqual({ instance: new Date(2026, 11, 3, 20).getTime(), deleted: true });
    expect(d.exceptions[1]).toMatchObject({ instance: new Date(2026, 11, 15, 20).getTime(), deleted: false, title: 'אורח', start: new Date(2026, 11, 15, 18).getTime(), end: new Date(2026, 11, 15, 19, 30).getTime() });
  });
  it('series that starts on a day its rule skips begins at the first real occurrence', () => {
    const d = deviceEvent(weekly({ date: '2026-12-02', endDate: '2026-12-02', recurrence: { freq: 'weekly', interval: 1, byWeekday: [0], count: 3 } }));
    expect(new Date(d.start).getDate()).toBe(6);
  });
  it('rule end: the last local day is included and the one after it is not', () => {
    const r = toRRule({ freq: 'daily', interval: 1, until: '2026-12-24' }, '2026-12-01', false)!;
    const until = r.match(/UNTIL=(\d{8})T(\d{4})/)!;
    const ms = Date.parse(`${until[1].slice(0, 4)}-${until[1].slice(4, 6)}-${until[1].slice(6)}T${until[2].slice(0, 2)}:${until[2].slice(2)}:00Z`);
    expect(ms).toBe(new Date(2026, 11, 24, 23, 59).getTime());
    expect(toRRule({ freq: 'daily', interval: 1, until: '2026-12-24' }, '2026-12-01', true)).toContain('UNTIL=20261224');
    expect(toRRule({ freq: 'monthly', interval: 1, monthlyMode: 'nthWeekday' }, '2026-12-29', false)).toBe('FREQ=MONTHLY;BYDAY=-1TU');
    expect(toRRule({ freq: 'hebYearly', interval: 1 }, '2026-12-29', true)).toBeUndefined();
  });
});

describe('clean-up list', () => {
  it('lists editable events of two days or more and cuts from the end', () => {
    const a = ev({ id: 'a', allDay: true, endDate: '2026-12-26' }), one = ev({ id: 'b', allDay: true }), ro = { ...a, id: 'c', readOnly: true }, night = ev({ id: 'd', startTime: '22:00', endTime: '02:00', endDate: '2026-12-25' });
    expect(multiDayEvents([a, one, ro, night]).map(e => e.id)).toEqual(['a']);
    expect(withDays(a, 1).endDate).toBe('2026-12-24');
    expect(withDays(a, 2).endDate).toBe('2026-12-25');
  });
});

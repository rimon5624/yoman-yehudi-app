import { describe, it, expect } from 'vitest';
import { DEFAULT_SETTINGS, newEvent, currentPlace } from '../src/data/store';
import { eventInstances, zmanStart, describeZman } from '../src/data/agenda';
import { computeZmanim } from '../src/engine/zmanim';
import { planNotifications } from '../src/services/notifyPlan';

const sunset = (d: string) => computeZmanim(currentPlace.value, new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10), 12), DEFAULT_SETTINGS.zmanim).find(z => z.key === 'sunset')!.time!;

describe('events anchored to zmanim', () => {
  const ev = { ...newEvent('2026-11-01'), title: 'מנחה', allDay: false, startTime: '16:30', endTime: '16:50', zman: { key: 'sunset', offset: -15, roundTo: 0 }, recurrence: { freq: 'daily' as const, interval: 1 } };
  it('start follows the zman every day, duration kept', () => {
    const inst = eventInstances([ev], '2026-11-01', '2026-12-31', []);
    for (const day of ['2026-11-01', '2026-12-15']) {
      const i = inst.find(x => x.day === day)!;
      expect(i.start!.getTime()).toBe(sunset(day).getTime() - 15 * 60000);
      expect(i.end!.getTime() - i.start!.getTime()).toBe(20 * 60000);
    }
    const tod = (d: Date) => d.getHours() * 60 + d.getMinutes();
    expect(tod(inst[0].start!)).not.toBe(tod(inst.find(x => x.day === '2026-12-15')!.start!)); // the time really moves
  });
  it('rounding down to 5 minutes; a moved single occurrence keeps its own time', () => {
    const s = zmanStart('2026-11-01', { key: 'sunset', offset: 0, roundTo: 5 })!;
    expect(s.getMinutes() % 5).toBe(0); expect(s.getTime()).toBeLessThanOrEqual(sunset('2026-11-01').getTime());
    const moved = { ...ev, overrides: { '2026-11-02': { startTime: '17:00', endTime: '17:20' } } };
    expect(eventInstances([moved], '2026-11-02', '2026-11-02', [])[0].start!.getHours()).toBe(17);
  });
  it('reminders use the zman time', () => {
    const s = { ...structuredClone(DEFAULT_SETTINGS), notifications: { ...DEFAULT_SETTINGS.notifications, enabled: true, events: true, tasks: false, special: false, shabbat: false, fasts: false, omer: false, erevChag: false } };
    const plan = planNotifications({ events: [{ ...ev, alerts: [10] }], tasks: [], specials: [], settings: s as any, place: currentPlace.value }, new Date(2026, 10, 1, 8), 3);
    const p = plan.find(x => x.key.startsWith(`ev:${ev.id}:2026-11-02`))!;
    expect(p.at.getTime()).toBe(sunset('2026-11-02').getTime() - 25 * 60000);
  });
  it('description', () => {
    expect(describeZman({ key: 'sunset', offset: -15, roundTo: 0 })).toBe('15 דק׳ לפני שקיעה');
    expect(describeZman({ key: 'tzeit', offset: 0, roundTo: 0 })).toBe('בצאת הכוכבים');
  });
});

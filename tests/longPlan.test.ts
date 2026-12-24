import { describe, it, expect, vi } from 'vitest';
vi.mock('../src/data/db', () => ({ getAll: async () => [], put: async () => { }, del: async () => { }, getKV: async () => undefined, setKV: async () => { }, bulk: async () => { } }));
import { planNotifications, notificationId, SNOOZE_BASE, MAX_PLANNED } from '../src/services/notifyPlan';
import { settings, newEvent, saveEvent, syncQueue, events } from '../src/data/store';
import { CITIES } from '../src/engine/cities';

const now = new Date(2026, 11, 24, 12);
const place = CITIES.find(c => c.name === 'ירושלים')!;
const plan = (n: any, ev: any[] = []) => planNotifications({ events: ev, tasks: [], specials: [], settings: { ...settings.value, notifications: { ...settings.value.notifications, enabled: true, ...n } } as any, place } as any, now);
describe('reminders for two months ahead', () => {
  it('an event 50 days ahead and Shabbat in 7 weeks are planned now', () => {
    const p = plan({ events: true, shabbat: true }, [newEvent('2027-02-12', { id: 'far', title: 'רחוק', alerts: [60] })]);
    expect(p.some(x => x.key.startsWith('ev:far'))).toBe(true);
    expect(p.filter(x => x.key.endsWith(':candles')).length).toBeGreaterThanOrEqual(7);
    expect(p[p.length - 1].key === 'renew' || p.some(x => x.key === 'renew')).toBe(true);
    expect([5, 6]).not.toContain(p.find(x => x.key === 'renew')!.at.getDay());
  });
  it('stays under the Android limit, keeps the nearest, and is quick', () => {
    const t = performance.now();
    const p = plan({ events: true, shabbat: true, morningSummary: true, learning: true, omer: true, prayer: { shma: true, tfila: true, minsBefore: 20 }, zmanReminders: [{ key: 'sunset', minsBefore: 20 }, { key: 'sunrise', minsBefore: 5 }] },
      Array.from({ length: 12 }, (_, i) => newEvent('2026-12-20', { id: 'd' + i, title: 'יומי', alerts: [0, 10], recurrence: { freq: 'daily', interval: 1 } })));
    expect(performance.now() - t).toBeLessThan(4000);
    expect(p.length).toBeLessThanOrEqual(MAX_PLANNED);
    expect(p.map(x => +x.at)).toEqual([...p.map(x => +x.at)].sort((a, b) => a - b));
  });
  it('every planned id is below the snoozed ones', () => {
    for (let i = 0; i < 5000; i++) { const id = notificationId('ev:' + i); expect(id > 0 && id < SNOOZE_BASE).toBe(true); }
  });
});
describe('moving an event out of a synced calendar', () => {
  it('removes the synced copy and forgets its id; moving back in does not cancel the removal', async () => {
    const e = newEvent('2026-12-24', { id: 'm', title: 'x', calendarId: 'device:3', ext: { device: { calendarId: '3', eventId: '77' } } });
    await saveEvent(e, { skipSync: true }).catch(() => { });
    await saveEvent({ ...e, calendarId: 'local' }).catch(() => { });
    expect(events.value.find(x => x.id === 'm')!.ext).toBeUndefined();
    expect(syncQueue.value.map(q => [q.op, q.payload?.device?.eventId])).toEqual([['delete', '77']]);
    await saveEvent({ ...events.value.find(x => x.id === 'm')!, calendarId: 'device:3' }).catch(() => { });
    expect(syncQueue.value.map(q => q.op)).toEqual(['delete', 'create']);
  });
});

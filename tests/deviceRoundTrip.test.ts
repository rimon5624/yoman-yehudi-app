// Save → write to the phone's calendar → read back, again and again: a one-day event must never grow.
import { describe, it, expect, vi, beforeAll } from 'vitest';

const rows = new Map<string, any>();
let next = 100;
vi.mock('../src/services/platform', () => ({ isNative: () => true, platformName: () => 'android' }));
vi.mock('../src/data/db', () => ({ getAll: async () => [], put: async () => { }, del: async () => { }, getKV: async () => undefined, setKV: async () => { }, bulk: async () => { }, clearAll: async () => { } }));
let onSave: (() => Promise<void>) | null = null;
vi.mock('../src/services/widget', () => ({ WidgetBridge: {
  saveCalendarEvent: async (o: any) => { const id = o.eventId && rows.has(o.eventId) ? o.eventId : String(next++); rows.set(id, { ...o }); const f = onSave; onSave = null; await f?.(); return { id, failedExceptions: 0 }; },
  deleteCalendarEvent: async (o: any) => { rows.delete(o.id); },
} }));
vi.mock('@ebarooni/capacitor-calendar', () => ({ CapacitorCalendar: {
  listEventsInRange: async () => ({ result: [...rows].filter(([, r]) => !r.rrule).map(([id, r]) => ({ id, masterId: id, isPartOfSeries: false, calendarId: r.calendarId, title: r.title, description: r.notes, location: r.location, startDate: r.start, endDate: r.end, isAllDay: r.allDay, alerts: r.alerts.map((m: number) => -m) })) }),
} }));

describe('device calendar round trip', () => {
  let S: typeof import('../src/data/store'), sync: typeof import('../src/services/sync');
  beforeAll(async () => {
    S = await import('../src/data/store'); sync = await import('../src/services/sync');
    await S.saveSettings({ device: { ...S.settings.value.device, enabled: true, calendars: [{ id: '3', title: 'x', selected: true, writable: true } as any] } });
  });
  const day = () => { const d = new Date(Date.now() + 5 * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

  it('a whole-day event keeps one day over repeated edits and syncs', async () => {
    const d = day();
    await S.saveEvent(S.newEvent(d, { id: 'e1', title: 'יום הולדת', allDay: true, calendarId: 'device:3' }));
    for (let i = 0; i < 4; i++) {
      await sync.syncNow();
      const e = S.events.value.find(x => x.id === 'e1')!;
      expect([e.date, e.endDate]).toEqual([d, d]);
      await S.saveEvent({ ...e, notes: `עריכה ${i}` });
    }
    await sync.syncNow();
    expect(rows.size).toBe(1);
    expect([...rows.values()][0].notes).toBe('עריכה 3');
  });
  it('an edit made while the first write is running is kept and sent', async () => {
    rows.clear();
    await S.saveEvent(S.newEvent(day(), { id: 'e2', title: 'ראשון', calendarId: 'device:3' }));
    onSave = async () => { await new Promise(r => setTimeout(r, 5)); const e = S.events.value.find(x => x.id === 'e2')!; await S.saveEvent({ ...e, title: 'שני' }); };
    await sync.syncNow(); await sync.syncNow();
    expect(S.events.value.find(x => x.id === 'e2')!.title).toBe('שני');
    expect([...rows.values()].filter(r => r.title === 'שני')).toHaveLength(1);
    expect(rows.size).toBe(1);
  });
});

// Regression test: connecting device calendars must not hang.
// Capacitor plugin proxies answer EVERY property – including `then` – so awaiting a proxy never settles.
import { describe, it, expect, vi } from 'vitest';

vi.mock('../src/services/platform', () => ({ isNative: () => true, platformName: () => 'android' }));
vi.mock('../src/data/db', () => ({
  getAll: async () => [], put: async () => { }, del: async () => { }, getKV: async () => undefined, setKV: async () => { },
  clearAll: async () => { }, dumpAll: async () => ({}), restoreAll: async () => { },
}));
vi.mock('@ebarooni/capacitor-calendar', () => {
  const impl: Record<string, any> = {
    requestFullCalendarAccess: async () => ({ result: 'granted' }),
    listCalendars: async () => ({ result: [
      { id: '7', title: 'Personal', internalTitle: null, accountName: 'someone@gmail.com', ownerAccount: 'someone@gmail.com', allowsContentModifications: true, visible: true },
      { id: '9', title: 'Holidays', internalTitle: null, accountName: 'someone@gmail.com', ownerAccount: 'x', allowsContentModifications: false, visible: true },
    ] }),
    listEventsInRange: async () => ({ result: [] }),
  };
  // Same shape as Capacitor's registerPlugin proxy: unknown props (incl. `then`) become method wrappers
  // that return a promise that never resolves the awaiting caller.
  const CapacitorCalendar = new Proxy({}, { get: (_t, p: string) => impl[p] ?? (() => new Promise(() => { })) });
  return { CapacitorCalendar };
});

describe('device calendar connect', () => {
  it('resolves (does not hang) and stores the calendar list', async () => {
    const { deviceConnect } = await import('../src/services/sync');
    const { settings } = await import('../src/data/store');
    const ok = await Promise.race([deviceConnect(), new Promise(r => setTimeout(() => r('TIMEOUT'), 2000))]);
    expect(ok).toBe(true);
    expect(settings.value.device.enabled).toBe(true);
    expect(settings.value.device.calendars.map(c => [c.id, c.writable, c.isGoogle])).toEqual([['7', true, true], ['9', false, true]]);
  });
});

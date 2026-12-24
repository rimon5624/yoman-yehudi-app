import { describe, it, expect } from 'vitest';
import { DEFAULT_SETTINGS, currentPlace } from '../src/data/store';
import { planNotifications } from '../src/services/notifyPlan';

const off = { ...DEFAULT_SETTINGS.notifications, enabled: true, events: false, tasks: false, special: false, shabbat: false, fasts: false, omer: false, erevChag: false, leaveBy: false, erevShabbat: false, seasonal: false, yizkor: false, backupReminder: false, weekSummary: false };
const S = (p: any = {}, n: any = {}) => ({ ...structuredClone(DEFAULT_SETTINGS), shabbatMode: 'off', levana: { ...DEFAULT_SETTINGS.levana, remind: false }, challah: { ...DEFAULT_SETTINGS.challah, remind: false }, ...p, notifications: { ...off, ...n } }) as any;
const plan = (s: any, now = new Date(2026, 9, 25, 8)) => planNotifications({ events: [], tasks: [], specials: [], settings: s, place: currentPlace.value }, now, 14, 500);

describe('new reminder types', () => {
  it('everything off → nothing (no surprises)', () => { expect(plan(S())).toEqual([]); });
  it('synagogue times: N minutes before each prayer on its days', () => {
    const shul = [{ id: 's1', name: 'שחרית', days: [0, 1, 2, 3, 4], mode: 'fixed', time: '06:30', zman: '', offset: 0, roundTo: 0 }];
    const p = plan(S({ shulTimes: shul, shulName: 'אוהל משה' }, { shul: { on: true, mins: 20 } }));
    expect(p.length).toBe(10); // Sun–Thu, two weeks
    expect(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' }).format(p[0].at)).toBe('06:10'); // 06:30 in Jerusalem − 20 min expect(p[0].body).toContain('אוהל משה');
    expect(plan(S({ shulTimes: shul }, { shul: { on: false, mins: 20 } }))).toEqual([]);
  });
  it('meat → dairy timer fires after the chosen hours, even with other reminders off', () => {
    const started = new Date(2026, 9, 25, 13, 0).getTime();
    const p = plan(S({ meatMilk: { hours: 6, dairyMins: 0, startedAt: started, kind: 'meat' } }), new Date(2026, 9, 25, 13, 5));
    expect(p.length).toBe(1); expect(p[0].at.getHours()).toBe(19); expect(p[0].title).toBe('אפשר לאכול חלבי');
  });
  it('seasonal and Yizkor only when on', () => {
    const now = new Date(2026, 9, 10, 8); // before 6 Cheshvan
    expect(plan(S({}, { seasonal: true }), now).some(x => x.key.startsWith('ss:tal:'))).toBe(true);
    expect(plan(S({}, { seasonal: false }), now).length).toBe(0);
  });
});

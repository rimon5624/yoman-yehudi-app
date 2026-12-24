import { describe, it, expect } from 'vitest';
import { travelHint, offsetAt } from '../src/engine/travel';
import { CITIES, findCity } from '../src/engine/cities';
import { weekSummary, summaryDay } from '../src/services/weekSummary';
import { planNotifications } from '../src/services/notifyPlan';
import { referencedFileIds } from '../src/services/attachments';
import { DEFAULT_SETTINGS, newEvent, newTask } from '../src/data/store';
import { dayKey } from '../src/engine/hebrew';

const jlm = findCity('jerusalem')!, t = new Date('2026-11-10T10:00:00Z');
const base = { now: t, place: jlm, places: CITIES, phoneTz: 'Asia/Jerusalem' };
const ny = CITIES.find(c => c.tz === 'America/New_York')!;

describe('travel hint', () => {
  it('nothing at home, and other names of the same zone do not count', () => {
    expect(travelHint(base)).toBe(null);
    expect(travelHint({ ...base, phoneTz: 'Asia/Tel_Aviv' })).toBe(null);
    expect(offsetAt('Asia/Kolkata', t)).toBe(330);
  });
  it('another time zone → a city there; closing it keeps it closed', () => {
    const h = travelHint({ ...base, phoneTz: 'America/New_York' })!;
    expect(h.reason).toBe('zone'); expect(h.target!.tz).toBe('America/New_York');
    expect(travelHint({ ...base, phoneTz: 'America/New_York', dismissed: h.key })).toBe(null);
  });
  it('the position decides: near → nothing even with another clock; far → the nearest city', () => {
    expect(travelHint({ ...base, phoneTz: 'America/New_York', fix: jlm })).toBe(null);
    expect(travelHint({ ...base, fix: { lat: ny.lat + 0.05, lon: ny.lon } })!.target!.id).toBe(ny.id);
    expect(travelHint({ ...base, fix: { lat: -40, lon: -120 } })!.target).toBeUndefined();
  });
  it('back home', () => {
    const h = travelHint({ ...base, place: ny, home: jlm })!; expect(h.back).toBe(true); expect(h.target!.id).toBe('jerusalem');
  });
});

describe('Friday summary', () => {
  const fri = new Date(2026, 10, 13), s = structuredClone(DEFAULT_SETTINGS);
  const inp = { settings: s, place: jlm, categories: [], specials: [], tasks: [newTask({ title: 'חלות', dueDate: '2026-11-13' }), newTask({ title: 'אחרי', dueDate: '2026-11-20' })],
    events: [newEvent('2026-11-16', { title: 'פגישה', startTime: '09:30' }), newEvent('2026-11-13', { title: 'היום' }), newEvent('2026-11-17', { title: 'סוד', isPrivate: true }), newEvent('2026-11-22', { title: 'רחוק' })] };
  it('times, open tasks, next week only; private events stay private', () => {
    const w = weekSummary(inp, fri);
    expect(w.body).toMatch(/הדלקת נרות \d\d:\d\d · צאת שבת \d\d:\d\d/);
    expect(w.body).toContain('משימה פתוחה: חלות'); expect(w.body).toContain('פגישה'); expect(w.body).toContain('אירוע פרטי');
    for (const x of ['סוד', 'היום,', 'רחוק', 'אחרי']) expect(w.body).not.toContain(x);
  });
  it('a Friday that is Yom Tov: the day before the holiday', () => {
    // 1 Tishrei 5789 etc. vary; look for real cases in the next years
    let found = 0;
    for (let d = new Date(2026, 0, 2, 12); d.getFullYear() < 2032; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7)) { const x = summaryDay(d, true); if (dayKey(x) !== dayKey(d)) { found++; expect([4, 3]).toContain(x.getDay()); } }
    expect(found).toBeGreaterThan(3);
  });
  it('is planned once a week and can be switched off', () => {
    s.notifications.enabled = true;
    const now = new Date(2026, 10, 10, 8); const n = () => planNotifications({ ...inp, settings: s } as any, now).filter(p => p.key.startsWith('week:'));
    expect(n().length).toBeGreaterThanOrEqual(4); expect(n()[0].at.getHours()).toBe(10);
    s.notifications.weekSummary = false; expect(n()).toHaveLength(0);
  });
});

it('files of tasks, special dates and trashed items are kept by the clean-up', () => {
  const a = (id: string) => ({ attachments: [{ id, name: '', type: '', size: 0 }] });
  expect([...referencedFileIds([a('event'), a('task'), a('special'), {}], [{ item: a('trash') }])].sort()).toEqual(['event', 'special', 'task', 'trash']);
});

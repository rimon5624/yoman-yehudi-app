// Tests for the v1.2 features: free-time finder, home order, Tanakh/Psalm 119 data, moving events, week templates,
// location reminders, prayer / Erev Shabbat notifications and the zmanim cross-check.
import { describe, it, expect, vi } from 'vitest';

vi.mock('../src/services/platform', () => ({ isNative: () => false, platformName: () => 'web' }));
vi.mock('../src/ui/ui', () => ({ chooseDialog: async () => null, nav: () => { } }));
vi.mock('../src/data/db', () => ({
  getAll: async () => [], put: async () => { }, del: async () => { }, getKV: async () => undefined, setKV: async () => { },
  clearAll: async () => { }, dumpAll: async () => ({}), restoreAll: async () => { }, bulkPut: async () => { },
}));

import { freeGaps, fmtMin } from '../src/engine/free';
import { orderHome, dayPart } from '../src/engine/homeOrder';
import { TANAKH, psalm119Section, tamniaApei } from '../src/engine/tanakh';
import { shiftedEvent } from '../src/services/moveEvent';
import { templateItems, templateEvents } from '../src/services/weekTemplates';
import { distanceM, dueAt } from '../src/services/placeTasks';
import { planNotifications } from '../src/services/notifyPlan';
import { compareWithHebcal, TOLERANCE_SEC } from '../src/services/zmanimCheck';
import { DEFAULT_SETTINGS, newEvent, newTask } from '../src/data/store';
import { findCity } from '../src/engine/cities';
import { seaLevelTimes, computeZmanim } from '../src/engine/zmanim';
import { goalPlan } from '../src/engine/shas';
import type { HomeWidget, Settings } from '../src/data/types';

const jlm = findCity('jerusalem')!;
const S = (p: Partial<Settings> = {}): Settings => ({ ...structuredClone(DEFAULT_SETTINGS), placeId: jlm.id, ...p });

describe('free-time finder', () => {
  const win = { from: '08:00', to: '22:00' };
  it('finds gaps between overlapping and out-of-window events', () => {
    const busy = [{ start: 9 * 60, end: 10 * 60 }, { start: 9 * 60 + 30, end: 11 * 60 }, { start: 21 * 60, end: 23 * 60 }, { start: 6 * 60, end: 7 * 60 }];
    expect(freeGaps(busy, win, 60).map(g => `${fmtMin(g.start)}-${fmtMin(g.end)}`)).toEqual(['08:00-09:00', '11:00-21:00']);
  });
  it('respects minimum length, "not before" (now) and "not after" (candle lighting)', () => {
    expect(freeGaps([{ start: 9 * 60, end: 10 * 60 }], win, 90).map(g => fmtMin(g.start))).toEqual(['10:00']);
    expect(freeGaps([], win, 30, 13 * 60, 16 * 60 + 15)).toEqual([{ start: 780, end: 975 }]);
    expect(freeGaps([], win, 30, 21 * 60 + 45)).toEqual([]);
  });
});

describe('home order by time of day', () => {
  const ws: HomeWidget[] = (['dates', 'events', 'tasks', 'zmanim', 'learning', 'weekAhead', 'erevShabbat', 'smartbar'] as const).map(id => ({ id, visible: true, size: 'large' }));
  const ids = (l: HomeWidget[]) => l.map(w => w.id).join(',');
  it('morning puts zmanim and tasks before events; afternoon puts events first', () => {
    expect(ids(orderHome(ws, 'morning')).startsWith('smartbar,erevShabbat,dates,zmanim,tasks,events')).toBe(true);
    expect(ids(orderHome(ws, 'afternoon')).startsWith('smartbar,erevShabbat,dates,events,tasks')).toBe(true);
    expect(ids(orderHome(ws, 'motzeiShabbat')).startsWith('smartbar,weekAhead')).toBe(true);
  });
  it('keeps the user order for everything else', () => {
    expect(ids(orderHome(ws, 'morning')).endsWith('learning,weekAhead')).toBe(true);
  });
  it('day part from chatzot / sunset / motzei', () => {
    const d = (h: number) => new Date(2026, 9, 26, h);
    expect(dayPart(d(9), d(12), d(17), false)).toBe('morning');
    expect(dayPart(d(14), d(12), d(17), false)).toBe('afternoon');
    expect(dayPart(d(20), d(12), d(17), false)).toBe('evening');
    expect(dayPart(d(20), d(12), d(17), true)).toBe('motzeiShabbat');
  });
});

describe('Tanakh and Tamnia Apei', () => {
  it('Tanakh has 39 books and 929 chapters', () => {
    expect(TANAKH.length).toBe(39);
    expect(TANAKH.reduce((n, b) => n + b[2], 0)).toBe(929);
  });
  it('Psalm 119 sections: 8 verses per letter, final letters normalised', () => {
    expect(psalm119Section('א')).toMatchObject({ from: 1, to: 8 });
    expect(psalm119Section('ת')).toMatchObject({ from: 169, to: 176 });
    expect(psalm119Section('ם')).toMatchObject({ letter: 'מ', from: 105 - 8, to: 104 });
    expect(psalm119Section('x')).toBeNull();
  });
  it('name letters (ignoring nikud and spaces) then נשמה', () => {
    const t = tamniaApei('שָׂרָה');
    expect(t.name.map(x => x.letter).join('')).toBe('שרה');
    expect(t.neshama.map(x => x.letter).join('')).toBe('נשמה');
    expect(t.neshama[0].from).toBe(105);
  });
  it('custom learning goals reuse the daily plan (chapters 1..31 of Proverbs)', () => {
    const p = goalPlan({ fromDaf: 1, toDaf: 31, targetDate: '2026-11-05', done: [1, 2] }, new Date(2026, 9, 26, 12));
    expect(p.total).toBe(31);
    expect(p.remaining.length).toBe(29);
    expect(p.perDay).toBe(3); // 29 chapters over 11 days
    expect(p.todays).toEqual([3, 4, 5]);
  });
});

describe('moving events and week templates', () => {
  it('shifts start and end date together', () => {
    const e = newEvent('2026-11-02', { endDate: '2026-11-03', title: 'כנס' });
    const m = shiftedEvent(e, 3);
    expect([m.date, m.endDate]).toEqual(['2026-11-05', '2026-11-06']);
  });
  it('saves a week as items and applies them to another week (Sunday or Monday start)', () => {
    const list = [
      newEvent('2026-11-02', { title: 'חוג', startTime: '17:00', endTime: '18:00', calendarId: 'local' }),          // Monday
      newEvent('2026-11-04', { title: 'הסעה', startTime: '07:30', endTime: '08:00', calendarId: 'local' }),         // Wednesday
      newEvent('2026-11-03', { title: 'נסיעה', endDate: '2026-11-04', calendarId: 'local' }),                       // multi-day → skipped
      newEvent('2026-11-05', { title: 'מיובא', calendarId: 'ics:abc' }),                                           // subscription → skipped
    ];
    const items = templateItems(list, '2026-11-01');
    expect(items.map(i => `${i.weekday}:${i.title}:${i.startTime}`)).toEqual(['1:חוג:17:00', '3:הסעה:07:30']);
    const tpl = { id: 't', name: 'שבוע', items, createdAt: 0 };
    expect(templateEvents(tpl, '2026-11-08').map(e => `${e.date} ${e.startTime} ${e.title}`)).toEqual(['2026-11-09 17:00 חוג', '2026-11-11 07:30 הסעה']);
    expect(templateEvents(tpl, '2026-11-09').map(e => e.date)).toEqual(['2026-11-09', '2026-11-11']); // Monday-start week
  });
});

describe('location reminders', () => {
  const shop = { id: 'p1', name: 'סופר', lat: 31.7780, lng: 35.2350, radius: 200 };
  it('haversine distance', () => {
    expect(Math.round(distanceM({ lat: 31.778, lng: 35.235 }, { lat: 31.779, lng: 35.235 }))).toBe(111);
  });
  it('only open tasks at that place, once a day', () => {
    const near = { lat: 31.7785, lng: 35.2352 };
    const a = newTask({ title: 'חלב', placeId: 'p1' }), b = newTask({ title: 'כבר', placeId: 'p1', placeNotified: '2026-10-26' }), c = newTask({ title: 'גמור', placeId: 'p1', done: true });
    expect(dueAt(near, [a, b, c], [shop], '2026-10-26').map(x => x.task.title)).toEqual(['חלב']);
    expect(dueAt({ lat: 31.79, lng: 35.24 }, [a], [shop], '2026-10-26')).toEqual([]);
  });
});

describe('prayer and Erev Shabbat notifications', () => {
  const base = { events: [], tasks: [], specials: [], place: jlm };
  const notif = (p: Partial<Settings['notifications']>) => ({ ...DEFAULT_SETTINGS.notifications, enabled: true, events: false, tasks: false, special: false, shabbat: false, fasts: false, omer: false, erevChag: false, leaveBy: false, erevShabbat: false, ...p });
  it('reminds before sof zman shma unless marked done', () => {
    const now = new Date(2026, 9, 25, 12, 0); // device-local, like the app; checks the next day
    const s = S({ notifications: notif({ prayer: { shma: true, tfila: false, minsBefore: 30 } }) });
    const plan = planNotifications({ ...base, settings: s }, now, 3);
    const today = plan.find(p => p.key === 'pray:2026-10-26:shma')!;
    const shma = computeZmanim(jlm, new Date(2026, 9, 26, 12), s.zmanim).find(z => z.key === 'shma')!.time!;
    expect(today.at.getTime()).toBe(shma.getTime() - 30 * 60000);
    expect(today.action).toBe('prayer');
    const done = planNotifications({ ...base, settings: { ...s, prayerDone: { '2026-10-26': ['shma'] } } }, now, 3);
    expect(done.some(p => p.key === 'pray:2026-10-26:shma')).toBe(false);
    expect(done.some(p => p.key === 'pray:2026-10-27:shma')).toBe(true);
  });
  it('Friday midday checklist reminder lists only open items', () => {
    const now = new Date(2026, 9, 28, 8, 0); // Wednesday, device-local
    const s = S({ notifications: notif({ erevShabbat: true }), checklistDone: { '2026-10-30': ['c1', 'c2'] } });
    const p = planNotifications({ ...base, settings: s }, now, 4).find(x => x.key === 'erev:2026-10-30')!;
    // at noon (device time), or 2 hours before candle lighting if that is earlier (e.g. a device in another time zone)
    if (Intl.DateTimeFormat().resolvedOptions().timeZone === 'Asia/Jerusalem') expect(p.at.getHours()).toBe(12);
    expect(p.body).toContain('להכין נרות שבת');
    expect(p.body).not.toContain('לכוון שעון שבת');
  });
  it('morning summary can ask to be read aloud', () => {
    const now = new Date('2026-10-26T05:00:00+02:00');
    const plan = planNotifications({ ...base, settings: S({ notifications: notif({ morningSummary: true, morningSpeak: true }) }) }, now, 2);
    expect(plan.find(p => p.key.startsWith('morning:'))?.meta).toEqual({ speak: '1' });
  });
});

describe('zmanim cross-check against Hebcal', () => {
  const date = new Date('2026-10-26T12:00:00+02:00');
  const ours = seaLevelTimes(jlm, date);
  const fake = (shift: number) => ({ times: { sunrise: new Date(ours.sunrise!.getTime() + shift * 1000).toISOString(), sunset: new Date(ours.sunset!.getTime() - shift * 1000).toISOString(), chatzot: ours.chatzot!.toISOString() } });
  it('passes within the tolerance', () => {
    const r = compareWithHebcal(jlm, date, fake(20));
    expect(r.ok).toBe(true);
    expect(r.maxDiffSec).toBe(20);
  });
  it('flags a larger difference and partial answers', () => {
    expect(compareWithHebcal(jlm, date, fake(TOLERANCE_SEC + 30)).ok).toBe(false);
    const partial = compareWithHebcal(jlm, date, { times: { sunrise: ours.sunrise!.toISOString() } });
    expect(partial.ok).toBe(false);
    expect(partial.error).toBeTruthy();
  });
  it('sea-level chatzot is the midpoint of sunrise and sunset', () => {
    expect(Math.abs(ours.chatzot!.getTime() - (ours.sunrise!.getTime() + ours.sunset!.getTime()) / 2)).toBeLessThanOrEqual(1);
  });
});

import { elMalei, fullName, firstName, kaddishYatom, psalm119Parts, AZKARA_PSALMS } from '../src/engine/azkara';
import { TEHILLIM } from '../src/engine/tehillimText';

describe('azkara order', () => {
  const strip = (s: string) => s.replace(/[\u0591-\u05BD\u05BF\u05C1\u05C2\u05C4-\u05C7]/g, ''); // keep maqaf and sof pasuq
  it('Psalm texts are complete (verse counts)', () => {
    const counts: Record<number, number> = { 33: 22, 16: 11, 17: 15, 72: 20, 91: 16, 104: 35, 130: 8, 119: 176 };
    for (const [c, n] of Object.entries(counts)) expect(TEHILLIM[+c].length, `Psalm ${c}`).toBe(n);
    expect([...AZKARA_PSALMS, 119].every(c => TEHILLIM[c])).toBe(true);
  });
  it('every Psalm 119 section starts with its letter (acrostic check of the bundled text)', () => {
    [...'אבגדהוזחטיכלמנסעפצקרשת'].forEach((l, i) => {
      for (let v = 0; v < 8; v++) expect(strip(TEHILLIM[119][i * 8 + v])[0], `119:${i * 8 + v + 1}`).toBe(l);
    });
  });
  it('known verses, no cantillation marks left', () => {
    expect(strip(TEHILLIM[119][104])).toBe('נר־לרגלי דברך ואור לנתיבתי׃');
    expect(strip(TEHILLIM[130][0])).toBe('שיר המעלות ממעמקים קראתיך יהוה׃');
    expect(Object.values(TEHILLIM).flat().some(v => /[֑-֯]/.test(v))).toBe(false);
  });
  it('El Malei Rachamim with name and gender forms', () => {
    const m = elMalei('יוסף בן אברהם', 'm'), f = elMalei('שרה בת רבקה', 'f');
    expect(m).toContain('אֶת נִשְׁמַת יוסף בן אברהם שֶׁהָלַךְ לְעוֹלָמוֹ');
    expect(m).toContain('וְיָנוּחַ בְּשָׁלוֹם עַל מִשְׁכָּבוֹ');
    expect(f).toContain('שֶׁהָלְכָה לְעוֹלָמָהּ');
    expect(f).toContain('וְתָנוּחַ בְּשָׁלוֹם עַל מִשְׁכָּבָהּ');
    expect(f).not.toContain('מִשְׁכָּבוֹ');
  });
  it('names: full name from parent, first name for the letters', () => {
    expect(fullName('יוסף', 'אברהם', 'm')).toBe('יוסף בן אברהם');
    expect(fullName('שרה', 'רבקה', 'f')).toBe('שרה בת רבקה');
    expect(fullName('יוסף בן אברהם', 'משה', 'm')).toBe('יוסף בן אברהם');
    expect(firstName('שרה בת רבקה')).toBe('שרה');
    const parts = psalm119Parts('שרה בת רבקה', TEHILLIM[119]);
    expect(parts.map(p => p.letter).join('')).toBe('שרהנשמה');
    expect(parts[0].verses[0].n).toBe(161);
    expect(psalm119Parts('x', TEHILLIM[119], true).length).toBe(22);
  });
  it('Kaddish: Sefard adds "ויצמח פורקנה"', () => {
    expect(kaddishYatom('ashkenaz').join(' ')).not.toContain('פֻּרְקָנֵהּ');
    expect(kaddishYatom('sefard').join(' ')).toContain('וְיַצְמַח פֻּרְקָנֵהּ');
  });
});

import { inviteContent, toUtcIcs } from '../src/services/invite';

describe('e-mail invitation', () => {
  it('fills recipients, Hebrew summary and an .ics with UTC times', () => {
    const e = newEvent('2026-11-02', { title: 'אסיפת הורים', startTime: '19:30', endTime: '21:00', location: 'בית הספר', attendees: ['a@x.com', 'b@y.org'] });
    const c = inviteContent(e);
    expect(c.to).toEqual(['a@x.com', 'b@y.org']);
    expect(c.subject).toContain('הזמנה: אסיפת הורים');
    expect(c.body).toContain('איפה: בית הספר');
    expect(c.body).toContain('19:30–21:00');
    expect(c.body).toMatch(/תאריך עברי: .*חשון/);
    const start = new Date(2026, 10, 2, 19, 30).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    expect(c.ics).toContain(`DTSTART:${start}`);
    expect(c.ics).toContain('METHOD:PUBLISH');
    expect(c.fileName).toBe('אסיפת הורים.ics');
  });
  it('all-day dates stay as dates', () => {
    expect(toUtcIcs('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nDTSTART;VALUE=DATE:20261102\r\nEND:VCALENDAR')).toContain('DTSTART;VALUE=DATE:20261102');
  });
});

describe('kiddush levana and challah reminders', () => {
  const base = { events: [], tasks: [], specials: [], place: jlm };
  const notif = { ...DEFAULT_SETTINGS.notifications, enabled: true, events: false, tasks: false, special: false, shabbat: false, fasts: false, omer: false, erevChag: false, leaveBy: false, erevShabbat: false };
  it('Motzei Shabbat in the window and the last night; nothing once marked as said', () => {
    const now = new Date(2026, 9, 12, 12); // Cheshvan 5787: window 14 Oct → 26 Oct
    const s = S({ notifications: notif, levana: { startDays: 3, endRule: 'moldos', remind: true } });
    const p = planNotifications({ ...base, settings: s }, now, 14).filter(x => x.key.startsWith('levana:'));
    const mot = p.find(x => x.key.endsWith(':motzash'))!;
    expect(mot.at.getDay()).toBe(6); // Saturday night, after havdalah
    expect(mot.at.getDate()).toBe(17);
    expect(p.some(x => x.key.endsWith(':last'))).toBe(true);
    const done = planNotifications({ ...base, settings: { ...s, levanaDone: { '5787-8': true } } }, now, 14);
    expect(done.some(x => x.key.startsWith('levana:5787-8'))).toBe(false);
  });
  it('weekly challah reminder', () => {
    const now = new Date(2026, 9, 26, 8);
    const p = planNotifications({ ...base, settings: S({ notifications: notif, challah: { shiur: 'naeh', remind: true, weekday: 5, time: '10:00' } }) }, now, 14).filter(x => x.key.startsWith('challah:'));
    expect(p.map(x => x.key)).toEqual(['challah:2026-10-30', 'challah:2026-11-06']);
    expect(p[0].at.getHours()).toBe(10);
  });
});

describe('every notification type obeys its own switch (and only its own)', () => {
  const now = new Date(2027, 3, 13, 6, 0); // 6 Nisan 5787: before Pesach, Omer within 14 days, Kiddush Levana window open
  const ev = newEvent('2027-04-14', { title: 'פגישה', startTime: '10:00', endTime: '11:00', alerts: [15], travelMins: 20, calendarId: 'local' });
  const tk = newTask({ title: 'משימה', dueDate: '2027-04-14', dueTime: '12:00', alerts: [10] });
  const sp = { id: 'b1', kind: 'birthday', name: 'דנה', gregDate: '2000-04-16', afterSunset: false, basis: 'greg', relation: '', minhag: '', phone: '', email: '', notes: '', alertDaysBefore: [1], archived: false, disabled: false, createdAt: 0, updatedAt: 0 } as any;
  const ALL = (): Settings => S({
    notifications: { ...DEFAULT_SETTINGS.notifications, enabled: true, events: true, tasks: true, special: true, shabbat: true, fasts: true, learning: true, zmanReminders: [{ key: 'tzeit', minsBefore: 10 }],
      morningSummary: true, omer: true, erevChag: true, leaveBy: true, prayer: { shma: true, tfila: true, minsBefore: 30 }, erevShabbat: true, backupReminder: true },
    levana: { startDays: 3, endRule: 'moldos', remind: true }, challah: { shiur: 'naeh', remind: true, weekday: 5, time: '09:00' }, lastBackupAt: now.getTime() - 40 * 864e5,
  });
  const run = (s: Settings) => planNotifications({ events: [ev], tasks: [tk], specials: [sp], settings: s, place: jlm, omerCounted: () => false }, now, 14, 1000).map(p => p.key);
  const types: [string, RegExp, (s: Settings) => void][] = [
    ['events', /^ev:/, s => { s.notifications.events = false; }],
    ['tasks', /^tkr?:/, s => { s.notifications.tasks = false; }],
    ['special', /^sp:/, s => { s.notifications.special = false; }],
    ['shabbat', /^sh:/, s => { s.notifications.shabbat = false; }],
    ['zman reminders', /^zm:/, s => { s.notifications.zmanReminders = []; }],
    ['learning', /^lr:/, s => { s.notifications.learning = false; }],
    ['leave by', /^leave:/, s => { s.notifications.leaveBy = false; }],
    ['morning', /^morning:/, s => { s.notifications.morningSummary = false; }],
    ['omer', /^omer/, s => { s.notifications.omer = false; }],
    ['erev chag prep', /^prep:/, s => { s.notifications.erevChag = false; }],
    ['prayer shma', /^pray:.*:shma$/, s => { s.notifications.prayer = { ...s.notifications.prayer, shma: false }; }],
    ['prayer tfila', /^pray:.*:tfila$/, s => { s.notifications.prayer = { ...s.notifications.prayer, tfila: false }; }],
    ['erev shabbat checklist', /^erev:/, s => { s.notifications.erevShabbat = false; }],
    ['backup', /^backup-old:/, s => { s.notifications.backupReminder = false; }],
    ['levana', /^levana:/, s => { s.levana = { ...s.levana, remind: false }; }],
    ['challah', /^challah:/, s => { s.challah = { ...s.challah, remind: false }; }],
  ];
  const all = run(ALL());
  for (const [name, re, off] of types) {
    it(name, () => {
      expect(all.some(k => re.test(k)), `${name} present when on`).toBe(true);
      const s = ALL(); off(s);
      const keys = run(s);
      expect(keys.some(k => re.test(k)), `${name} gone when off`).toBe(false);
      // nothing else disappears
      for (const [other, re2] of types) if (other !== name && !(name.startsWith('prayer') && other.startsWith('prayer'))) expect(keys.some(k => re2.test(k)), `${other} unaffected by ${name}`).toBe(all.some(k => re2.test(k)));
    });
  }
  it('master switch off → nothing', () => {
    const s = ALL(); s.notifications.enabled = false;
    expect(run(s)).toEqual([]);
  });
  it('defaults: no prayer / zman reminders unless chosen', () => {
    const s = S({ notifications: { ...DEFAULT_SETTINGS.notifications, enabled: true } });
    expect(run(s).some(k => /^pray:|^zm:/.test(k))).toBe(false);
  });
});

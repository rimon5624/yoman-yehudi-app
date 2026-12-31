import { signal, computed } from '@preact/signals';
import * as DB from './db';
import type { CalEvent, SpecialDate, Task, TaskList, Category, LearningLog, Bookmark, Settings, SyncOp } from './types';
import { DEFAULT_ZMANIM_SETTINGS, computeZmanim } from '../engine/zmanim';
import { setZmanResolver } from './agenda';
import { CITIES, findCity, type Place } from '../engine/cities';
import { NO_RECURRENCE } from '../engine/recurrence';
import { dayKey, fromDayKey } from '../engine/hebrew';

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9);

export const DEFAULT_SETTINGS: Settings = {
  theme: 'auto', textScale: 1, density: 'comfortable', weekStart: 0, dateDisplay: 'hebFirst', dateFormat: 'dmy',
  timeZoneMode: 'place', placeId: 'jerusalem', customPlaces: [], favoritePlaceIds: ['jerusalem'], homePlaceId: '', workPlaceId: '', travelPlaceId: '',
  autoGps: false, meatMilk: { hours: 6, dairyMins: 0, startedAt: null, kind: 'meat' }, kaddish: null, memberFilter: '', family: [], trips: [], planners: {}, placeMarks: [], placeSearches: [], places: { osm: true, overture: true, live: false, google: false, fsq: false, googleKey: '', fsqKey: '', mapStyle: 'streets', mapLang: 'he' }, kashrut: { chalavYisrael: false, pesach: false, noKitniyot: false, identify: true, mine: [], history: true }, zmanim: { ...DEFAULT_ZMANIM_SETTINGS }, nusach: 'ashkenaz', showParsha: true, showHaftara: true, showModernHolidays: true,
  defaultYahrzeitAdarRule: 'adar1',
  layers: { events: true, tasks: true, holidays: true, shabbat: true, birthdays: true, yahrzeits: true, learning: false, synced: true, roshchodesh: true, modern: true, omer: true, heatmap: false, shabbatRow: true },
  home: [
    { id: 'erevShabbat', visible: true, size: 'large' }, { id: 'levana', visible: true, size: 'large' }, { id: 'weekAhead', visible: true, size: 'large' }, { id: 'smartbar', visible: true, size: 'large' }, { id: 'dates', visible: true, size: 'large' }, { id: 'omer', visible: true, size: 'large' }, { id: 'prep', visible: true, size: 'large' }, { id: 'shabbat', visible: true, size: 'large' }, { id: 'zmanim', visible: true, size: 'large' },
    { id: 'parsha', visible: true, size: 'small' }, { id: 'events', visible: true, size: 'large' }, { id: 'tasks', visible: true, size: 'large' },
    { id: 'special', visible: true, size: 'small' }, { id: 'holidays', visible: true, size: 'small' }, { id: 'learning', visible: true, size: 'small' },
    { id: 'shortcuts', visible: true, size: 'small' }, { id: 'shul', visible: true, size: 'small' },
  ],
  notifications: {
    enabled: false, events: true, tasks: true, special: true, shabbat: true, shabbatMinsBefore: 60, candlesMinsBefore: 15, fasts: true,
    learning: false, learningTime: '20:00', zmanReminders: [], quietStart: '', quietEnd: '', sound: true, vibrate: true,
    morningSummary: false, morningTime: '07:00', weekSummary: true, weekSummaryTime: '10:00', omer: true, erevChag: true, leaveBy: true,
    prayer: { shma: false, tfila: false, minsBefore: 30 }, erevShabbat: true, morningSpeak: false, backupReminder: true, placeTasks: true,
    seasonal: true, yizkor: false, shul: { on: false, mins: 15 }, status: false,
  },
  defaultCalendarId: 'local',
  google: { clientId: '', connected: false, email: '', calendars: [], lastSync: 0, lastError: '', autoSync: true },
  device: { enabled: false, calendars: [], lastSync: 0, lastError: '' },
  learningPrograms: ['dafyomi', 'mishnayomi', 'kitzurshulchanaruch', 'psalms'],
  learningProvider: 'sefaria', tehillimMode: 'monthly', calendarView: 'month', onboarded: false, compassTarget: 'jerusalem',
  templates: [
    { id: 'tpl-shiur', name: 'שיעור שבועי', title: 'שיעור', durationMins: 60, allDay: false, alerts: [15], categoryId: 'shul', startTime: '20:30', travelMins: 0 },
    { id: 'tpl-shabbat', name: 'ארוחת שבת', title: 'ארוחת שבת אצל ', durationMins: 180, allDay: false, alerts: [120], categoryId: 'family', startTime: '18:00', travelMins: 0 },
    { id: 'tpl-doctor', name: 'תור לרופא', title: 'תור לרופא', durationMins: 30, allDay: false, alerts: [1440, 60], categoryId: 'health', startTime: '09:00', travelMins: 20 },
    { id: 'tpl-simcha', name: 'שמחה (חתונה/בר מצווה)', title: 'חתונה של ', durationMins: 240, allDay: false, alerts: [10080, 1440], categoryId: 'simcha', startTime: '19:30', travelMins: 45 },
  ],
  shulName: '', shulTimes: [], shabbatMode: 'off', shabbatModeManualOn: false, oneHand: false, weather: true, stickyHeader: true, monthCells: 'titles', calendarCompact: true, monthScroll: 'vertical', periodStrip: false, homeByTime: true, startTab: '/', readerScale: 1.15, azkaraNames: [], azkaraHistory: [], showTahara: true, toolUse: {}, seenWhatsNew: '', privacy: { lock: false, areas: ['tahara', 'maaser', 'mourning', 'kaddish'], pinHash: '', minutes: 5 }, levana: { startDays: 3, endRule: 'moldos', remind: true }, levanaDone: {}, challah: { shiur: 'naeh', remind: false, weekday: 5, time: '09:00' }, maaser: { rate: 0.1, entries: [] }, autoBackup: true, homeShort: true, eventMore: false, sharedCalendarId: '', lastBackupAt: 0, lastBackupWhere: '', familyExport: { enabled: false, categoryIds: [], name: 'משפחה', lastWritten: 0, where: '' }, weekTemplates: [], savedPlaces: [], zmanimChecks: {}, shabbatChecklist: [
    { id: 'c1', text: 'להדליק פלטה ולמלא מיחם' }, { id: 'c2', text: 'לכוון שעון שבת' }, { id: 'c3', text: 'להכין נרות שבת' },
    { id: 'c4', text: 'לכבות את הנורה במקרר' }, { id: 'c5', text: 'להכין יין וחלות לקידוש' },
  ], checklistDone: {}, prayerDone: {}, freeSlots: { from: '08:00', to: '22:00', minMins: 60, days: 7, skipShabbat: true }, holidayThemes: true, zmanimLarge: false,
  dayHourHeight: 52, learningGoals: [], dafTrackingStart: '', ttsRate: 1, subscriptions: [],
};

export const ready = signal(false);
export const settings = signal<Settings>(DEFAULT_SETTINGS);
export const events = signal<CalEvent[]>([]);
export const specials = signal<SpecialDate[]>([]);
export const tasks = signal<Task[]>([]);
export const lists = signal<TaskList[]>([]);
export const categories = signal<Category[]>([]);
export const learningLog = signal<LearningLog[]>([]);
export const bookmarks = signal<Bookmark[]>([]);
export const syncQueue = signal<SyncOp[]>([]);
export const toast = signal<{ msg: string; kind: 'info' | 'error' | 'ok'; action?: { label: string; fn: () => void } } | null>(null);
export const now = signal(new Date());
export const dataVersion = signal(0); // bumped on any data change (drives notification re-planning)

export function showToast(msg: string, kind: 'info' | 'error' | 'ok' = 'info', action?: { label: string; fn: () => void }) {
  toast.value = { msg, kind, action };
  const cur = toast.value;
  setTimeout(() => { if (toast.value === cur) toast.value = null; }, action ? 7000 : 3500);
}

function deepMerge<T>(base: T, over: any): T {
  if (!over || typeof over !== 'object' || Array.isArray(over)) return (over ?? base) as T;
  const out: any = Array.isArray(base) ? [...(base as any)] : { ...base };
  for (const k of Object.keys(over)) {
    const b = (base as any)?.[k];
    out[k] = b && typeof b === 'object' && !Array.isArray(b) ? deepMerge(b, over[k]) : over[k];
  }
  return out;
}

export async function loadAll() {
  try {
    const s = await DB.getKV<Settings>('settings');
    const merged = deepMerge(DEFAULT_SETTINGS, s ?? {});
    // keep any new home widgets added in later versions
    DEFAULT_SETTINGS.home.forEach((w, i) => { if (!merged.home.some(h => h.id === w.id)) merged.home.splice(Math.min(i, merged.home.length), 0, w); });
    // once: "now" opens the home screen (it can be moved again)
    if (!merged.homeNowMoved) { const h = merged.home, i = h.findIndex(w => w.id === 'smartbar'); if (i > 0) h.unshift({ ...h.splice(i, 1)[0], visible: true }); merged.homeNowMoved = true; }
    settings.value = merged;
    const [ev, sp, ts, ls, cs, ll, bm, sq] = await Promise.all([
      DB.getAll<CalEvent>('events'), DB.getAll<SpecialDate>('special'), DB.getAll<Task>('tasks'), DB.getAll<TaskList>('lists'),
      DB.getAll<Category>('categories'), DB.getAll<LearningLog>('learning'), DB.getAll<Bookmark>('bookmarks'), DB.getAll<SyncOp>('syncQueue'),
    ]);
    events.value = ev; specials.value = sp; tasks.value = ts; learningLog.value = ll; bookmarks.value = bm; syncQueue.value = sq;
    await loadTrash().catch(() => { });
    if (!ls.length) {
      const defaults: TaskList[] = [{ id: 'inbox', name: 'כללי', color: '#3b6fd8' }, { id: 'home', name: 'בית', color: '#2f9e6b' }, { id: 'work', name: 'עבודה', color: '#c77a1a' }];
      for (const l of defaults) await DB.put('lists', l);
      lists.value = defaults;
    } else lists.value = ls;
    if (!cs.length) {
      const defaults: Category[] = [
        { id: 'general', name: 'כללי', color: '#3b6fd8' }, { id: 'family', name: 'משפחה', color: '#d0457a' }, { id: 'work', name: 'עבודה', color: '#c77a1a' },
        { id: 'shul', name: 'בית כנסת', color: '#7b4fd0' }, { id: 'health', name: 'בריאות', color: '#2f9e6b' }, { id: 'simcha', name: 'שמחה', color: '#e0a400' },
      ];
      for (const c of defaults) await DB.put('categories', c);
      categories.value = defaults;
    } else categories.value = cs;
  } catch (e) {
    console.error(e);
    showToast('שגיאה בטעינת הנתונים המקומיים. ייתכן שהדפדפן חוסם אחסון.', 'error');
  } finally {
    ready.value = true;
  }
}

function bump() { dataVersion.value++; }

/** Saves a settings change that removes something, with a "ביטול" (undo) toast that puts the previous values back. */
export async function saveSettingsUndoable(patch: Partial<Settings>, msg: string) {
  const before: Partial<Settings> = {};
  for (const k of Object.keys(patch) as (keyof Settings)[]) (before as any)[k] = JSON.parse(JSON.stringify(settings.value[k] ?? null));
  await saveSettings(patch);
  showToast(msg, 'ok', { label: 'ביטול', fn: () => { saveSettings(before); showToast('שוחזר', 'ok'); } });
}

export async function saveSettings(patch: Partial<Settings>) {
  settings.value = { ...settings.value, ...patch };
  await DB.setKV('settings', settings.value);
  bump();
}

function upsert<T extends { id: string }>(sig: { value: T[] }, item: T) {
  const i = sig.value.findIndex(x => x.id === item.id);
  sig.value = i >= 0 ? sig.value.map(x => (x.id === item.id ? item : x)) : [...sig.value, item];
}
function remove<T extends { id: string }>(sig: { value: T[] }, id: string) {
  sig.value = sig.value.filter(x => x.id !== id);
}

export async function saveEvent(e: CalEvent, opts: { skipSync?: boolean } = {}) {
  const prev = events.value.find(x => x.id === e.id);
  if (prev && !opts.skipSync) {
    // moved out of a synced calendar: remove it there (otherwise the next sync would bring it back)
    for (const t of ['google', 'device'] as const) {
      if (!prev.calendarId.startsWith(t + ':') || e.calendarId.startsWith(t + ':')) continue;
      await enqueueSyncForEvent(prev, 'delete');
      if (e.ext) { const { [t]: _gone, ...rest } = e.ext; e = { ...e, ext: Object.keys(rest).length ? rest : undefined }; }
    }
  }
  e.updatedAt = Date.now();
  upsert(events, e);
  await DB.put('events', e);
  bump();
  if (!opts.skipSync) enqueueSyncForEvent(e, 'update');
}
/** Replace all events of one ICS subscription in a single DB transaction. */
export async function replaceSubscriptionEvents(subId: string, list: CalEvent[]) {
  const keep = events.value.filter(e => e.calendarId !== `ics:${subId}`);
  const old = events.value.filter(e => e.calendarId === `ics:${subId}`);
  events.value = [...keep, ...list];
  await DB.bulk('events', list, old.map(e => e.id));
  bump();
}
// ---- trash: user deletions are kept 30 days and can be restored ------------------------------
export interface TrashItem { id: string; type: 'event' | 'task' | 'special'; item: any; deletedAt: number }
export const trash = signal<TrashItem[]>([]);
const TRASH_DAYS = 30;
export async function loadTrash() {
  const all = (await DB.getKV<TrashItem[]>('trash')) ?? [];
  trash.value = all.filter(x => Date.now() - x.deletedAt < TRASH_DAYS * 864e5);
  if (trash.value.length !== all.length) await DB.setKV('trash', trash.value);
}
async function toTrash(type: TrashItem['type'], item: any) {
  if (!item) return;
  trash.value = [{ id: item.id, type, item: JSON.parse(JSON.stringify(item)), deletedAt: Date.now() }, ...trash.value.filter(x => x.id !== item.id)].slice(0, 300);
  await DB.setKV('trash', trash.value);
}
export async function restoreFromTrash(id: string): Promise<boolean> {
  const t = trash.value.find(x => x.id === id);
  if (!t) return false;
  if (t.type === 'event') { const { ext, readOnly, ...e } = t.item; await saveEvent({ ...e, readOnly: false } as CalEvent); } // re-created (also in a linked Google/device calendar)
  else if (t.type === 'task') await saveTask(t.item);
  else await saveSpecial(t.item);
  trash.value = trash.value.filter(x => x.id !== id);
  await DB.setKV('trash', trash.value);
  return true;
}
export async function purgeTrash(id?: string) {
  trash.value = id ? trash.value.filter(x => x.id !== id) : [];
  await DB.setKV('trash', trash.value);
}

export async function deleteEvent(id: string, opts: { skipSync?: boolean; noTrash?: boolean } = {}) {
  const e = events.value.find(x => x.id === id);
  if (e && !opts.skipSync && !opts.noTrash && !e.readOnly) await toTrash('event', e);
  remove(events, id);
  await DB.del('events', id);
  bump();
  if (e && !opts.skipSync) enqueueSyncForEvent(e, 'delete');
}
export async function saveSpecial(s: SpecialDate) { s.updatedAt = Date.now(); upsert(specials, s); await DB.put('special', s); bump(); }
export async function deleteSpecial(id: string, opts: { noTrash?: boolean } = {}) { if (!opts.noTrash) await toTrash('special', specials.value.find(x => x.id === id)); remove(specials, id); await DB.del('special', id); bump(); }
export async function saveTask(t: Task) { t.updatedAt = Date.now(); upsert(tasks, t); await DB.put('tasks', t); bump(); }
export async function deleteTask(id: string, opts: { noTrash?: boolean } = {}) { if (!opts.noTrash) await toTrash('task', tasks.value.find(x => x.id === id)); remove(tasks, id); await DB.del('tasks', id); bump(); }
export async function saveList(l: TaskList) { upsert(lists, l); await DB.put('lists', l); bump(); }
export async function deleteList(id: string) { remove(lists, id); await DB.del('lists', id); bump(); }
export async function saveCategory(c: Category) { upsert(categories, c); await DB.put('categories', c); bump(); }
export async function deleteCategory(id: string) { remove(categories, id); await DB.del('categories', id); bump(); }
export async function setLearningDone(program: string, date: string, done: boolean) {
  const id = `${program}|${date}`;
  const row: LearningLog = { id, program, date, done, at: Date.now() };
  if (done) { upsert(learningLog, row); await DB.put('learning', row); } else { remove(learningLog, id); await DB.del('learning', id); }
  bump();
}
export async function saveBookmark(b: Bookmark) { upsert(bookmarks, b); await DB.put('bookmarks', b); }
export async function deleteBookmark(id: string) { remove(bookmarks, id); await DB.del('bookmarks', id); }

// ---- sync queue -----------------------------------------------------------------------------
export async function enqueueSyncForEvent(e: CalEvent, op: SyncOp['op']) {
  const target: SyncOp['target'] | null = e.calendarId.startsWith('google:') ? 'google' : e.calendarId.startsWith('device:') ? 'device' : null;
  if (!target) return;
  if (op === 'update' && !(target === 'google' ? e.ext?.google : e.ext?.device)) op = 'create';
  // collapse with an existing pending op for the same event
  const existing = syncQueue.value.find(q => q.eventId === e.id && q.target === target);
  // (a pending removal of the old copy stays: the event may have moved out and back in)
  if (existing && !(existing.op === 'delete' && op !== 'delete')) {
    if (existing.op === 'create' && op === 'delete' && !(target === 'google' ? e.ext?.google : e.ext?.device)) { await dequeue(existing.id); return; }
    // (saved again after the app gave up: a new chance)
    if (existing.op === 'create' && op === 'update') { if (existing.attempts) await updateQueued({ ...existing, attempts: 0, failed: false }); return; }
    await dequeue(existing.id);
  }
  const item: SyncOp = { id: uid(), target, op, eventId: e.id, payload: op === 'delete' ? e.ext : undefined, attempts: 0, createdAt: Date.now() };
  syncQueue.value = [...syncQueue.value, item];
  await DB.put('syncQueue', item);
}
export async function dequeue(id: string) { syncQueue.value = syncQueue.value.filter(q => q.id !== id); await DB.del('syncQueue', id); }
export async function updateQueued(op: SyncOp) { upsert(syncQueue, op); await DB.put('syncQueue', op); }

// ---- places --------------------------------------------------------------------------------
export function allPlaces(): Place[] {
  const s = settings.value;
  const list = [...s.customPlaces, ...CITIES];
  if (s.lastGps) list.unshift(s.lastGps);
  return list;
}
export function placeById(id: string): Place | undefined {
  if (id === 'gps') return settings.value.lastGps;
  return settings.value.customPlaces.find(p => p.id === id) ?? findCity(id);
}
export const currentPlace = computed<Place>(() => placeById(settings.value.placeId) ?? findCity('jerusalem')!);

// zman-anchored events: zmanim of the selected place, cached per place/settings/day
const zCache = new Map<string, Map<string, Date | null>>();
setZmanResolver((day, key) => {
  const p = currentPlace.value, zs = settings.value.zmanim;
  const k = `${p.lat},${p.lon},${JSON.stringify(zs)},${day}`;
  let m = zCache.get(k);
  if (!m) {
    if (zCache.size > 400) zCache.clear();
    m = new Map(computeZmanim(p, new Date(fromDayKey(day).getFullYear(), fromDayKey(day).getMonth(), fromDayKey(day).getDate(), 12), zs).map(z => [z.key, z.time]));
    zCache.set(k, m);
  }
  return m.get(key) ?? null;
});

// ---- factories -------------------------------------------------------------------------------
export function newEvent(date: string, partial: Partial<CalEvent> = {}): CalEvent {
  const t = Date.now();
  return {
    id: uid(), title: '', notes: '', allDay: false, date, startTime: '09:00', endDate: date, endTime: '10:00', location: '', color: '',
    categoryId: 'general', calendarId: settings.value.defaultCalendarId || 'local', alerts: [15], isPrivate: false, attendees: [], url: '',
    recurrence: { ...NO_RECURRENCE }, exdates: [], overrides: {}, createdAt: t, updatedAt: t, ...partial,
  };
}
export function newTask(partial: Partial<Task> = {}): Task {
  const t = Date.now();
  return {
    id: uid(), title: '', notes: '', dueDate: '', dueTime: '', priority: 1, listId: 'inbox', done: false, doneAt: null, subtasks: [],
    recurrence: { ...NO_RECURRENCE }, alerts: [], repeatAlertMins: 0, eventId: '', archived: false, createdAt: t, updatedAt: t, ...partial,
  };
}
export function newSpecial(kind: SpecialDate['kind']): SpecialDate {
  const t = Date.now();
  return {
    id: uid(), kind, name: '', gregDate: dayKey(new Date()), afterSunset: false, basis: kind === 'yahrzeit' ? 'heb' : 'heb',
    adarRule: settings.value.defaultYahrzeitAdarRule, gender: '', relation: '', minhag: '', phone: '', email: '', notes: '',
    alertDaysBefore: kind === 'yahrzeit' ? [7, 1, 0] : [1, 0], reminders: { kever: false, limud: false, kaddish: kind === 'yahrzeit', seuda: false },
    archived: false, disabled: false, createdAt: t, updatedAt: t,
  };
}

// Publishes a compact, pre-rendered 8-day summary for the Android home-screen widget.
// The native widget (android/.../YomanWidgetProvider.java) reads it from SharedPreferences ("CapacitorStorage")
// and picks the entry matching today's date, so it stays correct for a week even if the app is not opened.
import { registerPlugin } from '@capacitor/core';
import { isNative } from './platform';
import { settings, events, tasks, specials, categories, currentPlace } from '../data/store';
import { agenda } from '../data/agenda';
import { computeZmanim } from '../engine/zmanim';
import { jewishDay } from '../engine/jewish';
import { formatHeb, dayKey, addDays, HEB_WEEKDAYS } from '../engine/hebrew';
import { HDate } from '@hebcal/core';
import type { DeviceEvent } from './deviceEvent';

export const WidgetBridge = registerPlugin<{ refresh(): Promise<void>; consumeWidgetActions(): Promise<{ done: string[] }>; saveCalendarEvent(o: DeviceEvent): Promise<{ id: string; failedExceptions: number; pending?: boolean }>; deleteCalendarEvent(o: { id: string }): Promise<void>; setBarsColor(o: { color: string }): Promise<void>; pickBackupFile(o: { name: string }): Promise<{ uri?: string; name?: string }>; writeBackupFile(o: { uri: string; content: string }): Promise<void>; buildInfo(): Promise<{ release: boolean }>; calendarAccounts(): Promise<{ result: { id: string; accountType: string; accountName: string }[] }>; sendInvite(o: { to: string[]; subject: string; body: string; ics: string; fileName: string }): Promise<void>;
  lockStatus(): Promise<{ available: boolean; code: number }>; openFile(o: { name: string; mime: string; data: string }): Promise<void>; authenticate(o: { title: string; subtitle?: string }): Promise<{ ok: boolean; code?: number; error?: string }> }>('WidgetBridge');

function hm(d: Date | null | undefined, tz: string) {
  if (!d) return '—';
  return new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz }).format(d);
}

export function buildWidgetData(base = new Date()) {
  const s = settings.value, place = currentPlace.value;
  const today = dayKey(base);
  const ag = agenda({ events: events.value, tasks: tasks.value, specials: specials.value, categories: categories.value, settings: s, place, today }, today, dayKey(addDays(base, 8)));
  const days = [];
  for (let i = 0; i < 8; i++) {
    const d = addDays(base, i);
    const k = dayKey(d);
    const jd = jewishDay(d, place, s.zmanim);
    const candles = jd.items.find(x => x.timeKind === 'candles');
    const hav = jd.items.find(x => x.timeKind === 'havdalah');
    let line: string;
    if (candles) line = `הדלקת נרות ${hm(candles.time, place.tz)}`;
    else if (hav) line = `צאת שבת/חג ${hm(hav.time, place.tz)}`;
    else {
      const z = computeZmanim(place, d, s.zmanim);
      const g = (key: string) => z.find(x => x.key === key)?.time;
      line = `נץ ${hm(g('sunrise'), place.tz)} · ק״ש ${hm(g('shma'), place.tz)} · שקיעה ${hm(g('sunset'), place.tz)}`;
    }
    const holiday = jd.items.filter(x => x.category !== 'times' && x.category !== 'omer').map(x => x.title).slice(0, 2).join(' · ');
    const items = (ag.get(k) ?? []).filter(x => x.kind !== 'jewish' && x.kind !== 'times' && !x.done).slice(0, 4).map(x => {
      const ev = x.kind === 'event' ? events.value.find(e => e.id === x.refId) : undefined;
      const title = ev?.isPrivate ? 'אירוע פרטי' : x.title;
      return (x.allDay || !x.start ? '' : hm(x.start, Intl.DateTimeFormat().resolvedOptions().timeZone) + ' ') + title;
    });
    const overdue = i === 0 ? tasks.value.filter(t => !t.done && !t.archived && t.dueDate && t.dueDate < k).length : 0;
    days.push({ date: k, weekday: `יום ${HEB_WEEKDAYS[d.getDay()]}`, heb: formatHeb(new HDate(d)), greg: `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`, line, holiday, items, overdue, place: place.name });
  }
  // flat lists for the countdown / next-zman / tasks widgets
  const zmanim: { l: string; t: number }[] = [];
  const shabbat: { l: string; t: number; k: string }[] = [];
  const ZL: Record<string, string> = { alos: 'עלות השחר', sunrise: 'הנץ החמה', shma: 'סוף זמן ק״ש', tfila: 'סוף זמן תפילה', chatzot: 'חצות', minchaGedola: 'מנחה גדולה', plag: 'פלג המנחה', sunset: 'שקיעה', tzeit: 'צאת הכוכבים' };
  for (let i = 0; i < 8; i++) {
    const d = addDays(base, i);
    for (const z of computeZmanim(place, d, s.zmanim)) if (z.time && ZL[z.key]) zmanim.push({ l: ZL[z.key], t: z.time.getTime() });
    for (const it of jewishDay(d, place, s.zmanim).items) if (it.time && (it.timeKind === 'candles' || it.timeKind === 'havdalah')) shabbat.push({ l: it.title, t: it.time.getTime(), k: it.timeKind });
  }
  zmanim.sort((a, b) => a.t - b.t); shabbat.sort((a, b) => a.t - b.t);
  const tl = tasks.value.filter(t => !t.done && !t.archived && t.dueDate && t.dueDate <= today)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || b.priority - a.priority).slice(0, 10)
    .map(t => ({ id: t.id, title: t.title, overdue: t.dueDate < today }));
  // next timed events (for the lock-screen status notification); private events stay private
  const next: { l: string; t: number }[] = [];
  for (const [, list] of ag) for (const x of list) if (x.kind === 'event' && x.start && !x.allDay && x.start.getTime() > base.getTime()) {
    const ev = events.value.find(e => e.id === x.refId);
    next.push({ l: ev?.isPrivate ? 'אירוע פרטי' : x.title, t: x.start.getTime() });
  }
  next.sort((a, b) => a.t - b.t);
  const status = !!(s.notifications.enabled && s.notifications.status);
  return { v: 2, generated: new Date().toISOString(), days, zmanim, shabbat, tasks: tl, next: next.slice(0, 20), status };
}

export async function publishWidget() {
  if (!isNative()) return;
  const { Preferences } = await import('@capacitor/preferences');
  await Preferences.set({ key: 'widget', value: JSON.stringify(buildWidgetData()) });
  try { const m = await import('./monthWidget'); await m.writeMonthWidgetImage(); } catch (e) { console.warn('month widget image', e); }
  try { await WidgetBridge.refresh(); } catch { /* widget not placed / plugin unavailable */ }
}

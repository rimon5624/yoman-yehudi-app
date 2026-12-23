// Read-only calendar subscriptions from a published ICS URL (Outlook "publish calendar", Google "secret address",
// school/community calendars…). Refreshed on app start/resume and on demand. The app never writes back.
import { CapacitorHttp } from '@capacitor/core';
import { isNative } from './platform';
import { settings, saveSettings, replaceSubscriptionEvents, newEvent, uid, showToast, events } from '../data/store';
import type { CalEvent, IcsSubscription } from '../data/types';
import { parseICS, type ParsedIcsEvent } from './ics';
import { dayKey, addDays } from '../engine/hebrew';

const MIN_INTERVAL = 30 * 60000;

async function fetchText(url: string): Promise<string> {
  const u = url.trim().replace(/^webcal:\/\//i, 'https://');
  if (!/^https:\/\//i.test(u)) throw new Error('הקישור חייב להתחיל ב-https:// או webcal://');
  if (isNative()) {
    // native HTTP: no CORS restrictions
    const r = await CapacitorHttp.get({ url: u, responseType: 'text', connectTimeout: 20000, readTimeout: 30000 });
    if (r.status < 200 || r.status >= 300) throw new Error(`השרת החזיר שגיאה ${r.status}`);
    return typeof r.data === 'string' ? r.data : String(r.data ?? '');
  }
  let res: Response;
  try { res = await fetch(u, { cache: 'no-store' }); }
  catch { throw new Error('לא ניתן לקרוא את הקישור מהדפדפן (חסימת CORS או אין אינטרנט). באפליקציית ה-APK הקריאה תעבוד.'); }
  if (!res.ok) throw new Error(`השרת החזיר שגיאה ${res.status}`);
  return res.text();
}

/** Convert parsed VEVENTs into read-only local events (series + overrides + cancellations). */
export function icsToEvents(sub: IcsSubscription, items: ParsedIcsEvent[]): CalEvent[] {
  const from = dayKey(addDays(new Date(), -90)), to = dayKey(addDays(new Date(), 730));
  const masters = new Map<string, CalEvent>();
  const out: CalEvent[] = [];
  const used = new Set<string>();
  const stableId = (p: ParsedIcsEvent) => {
    let base = `ics-${sub.id}-${p.uid || p.title + p.date}${p.recurrenceId ? '@' + p.recurrenceId : ''}`;
    let id = base, n = 1;
    while (used.has(id)) id = `${base}#${n++}`;
    used.add(id);
    return id;
  };
  for (const p of items.filter(i => !i.recurrenceId)) {
    if (p.cancelled) continue;
    if (p.recurrence.freq === 'none' && (p.date < from || p.date > to)) continue;
    const e = newEvent(p.date, {
      id: stableId(p), title: p.title || '(ללא כותרת)', notes: p.notes, location: p.location, url: p.url, allDay: p.allDay,
      startTime: p.startTime, endDate: p.endDate, endTime: p.endTime, recurrence: p.recurrence, exdates: p.exdates, alerts: [],
      calendarId: `ics:${sub.id}`, color: sub.color, readOnly: true, ext: { ics: { subId: sub.id, uid: p.uid } },
    });
    out.push(e);
    if (p.uid && p.recurrence.freq !== 'none') masters.set(p.uid, e);
  }
  // modified / cancelled occurrences of a series (RECURRENCE-ID)
  for (const p of items.filter(i => i.recurrenceId)) {
    const m = masters.get(p.uid);
    if (m) m.exdates = [...m.exdates, p.recurrenceId!];
    if (p.cancelled || p.date < from || p.date > to) continue;
    out.push(newEvent(p.date, {
      id: stableId(p), title: p.title || m?.title || '(ללא כותרת)', notes: p.notes, location: p.location, allDay: p.allDay,
      startTime: p.startTime, endDate: p.endDate, endTime: p.endTime, alerts: [], calendarId: `ics:${sub.id}`, color: sub.color, readOnly: true,
      ext: { ics: { subId: sub.id, uid: p.uid } },
    }));
  }
  return out;
}

export async function refreshSubscription(id: string, interactive = false): Promise<boolean> {
  const sub = settings.value.subscriptions.find(x => x.id === id);
  if (!sub || !sub.enabled) return false;
  try {
    const text = await fetchText(sub.url);
    if (!/BEGIN:VCALENDAR/.test(text)) throw new Error('הקישור לא החזיר קובץ יומן (ICS). ודא שהעתקת את קישור ה-ICS ולא את קישור ה-HTML.');
    const list = icsToEvents(sub, parseICS(text));
    await replaceSubscriptionEvents(sub.id, list);
    await updateSub(sub.id, { lastFetch: Date.now(), lastError: '', count: list.length });
    if (interactive) showToast(`עודכנו ${list.length} אירועים מ"${sub.name}"`, 'ok');
    return true;
  } catch (e: any) {
    await updateSub(sub.id, { lastError: e?.message ?? String(e) });
    if (interactive) showToast(e?.message ?? 'הרענון נכשל', 'error');
    return false;
  }
}

async function updateSub(id: string, patch: Partial<IcsSubscription>) {
  await saveSettings({ subscriptions: settings.value.subscriptions.map(x => x.id === id ? { ...x, ...patch } : x) });
}

export async function refreshAllSubscriptions(force = false) {
  for (const s of settings.value.subscriptions) {
    if (!s.enabled) continue;
    if (!force && Date.now() - s.lastFetch < MIN_INTERVAL) continue;
    await refreshSubscription(s.id);
  }
}

export async function addSubscription(name: string, url: string, color: string): Promise<boolean> {
  const sub: IcsSubscription = { id: uid(), name: name.trim() || 'יומן מקושר', url: url.trim(), color, enabled: true, lastFetch: 0, lastError: '', count: 0 };
  await saveSettings({ subscriptions: [...settings.value.subscriptions, sub] });
  return refreshSubscription(sub.id, true);
}

export async function removeSubscription(id: string) {
  await replaceSubscriptionEvents(id, []);
  await saveSettings({ subscriptions: settings.value.subscriptions.filter(x => x.id !== id) });
}

export async function setSubscriptionEnabled(id: string, enabled: boolean) {
  await updateSub(id, { enabled });
  if (!enabled) await replaceSubscriptionEvents(id, []);
  else await refreshSubscription(id, true);
}

export function subscriptionEventCount(id: string) { return events.value.filter(e => e.calendarId === `ics:${id}`).length; }

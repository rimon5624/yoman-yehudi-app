// Calendar synchronisation layer.
//  • Google Calendar (web/PWA): OAuth 2.0 via Google Identity Services token client + Calendar REST API v3.
//    Access tokens live in memory only (never persisted). Scopes: calendar.calendarlist.readonly + calendar.events.
//  • Device calendars (Android app): Android CalendarContract – read via @ebarooni/capacitor-calendar, written by our
//    own CalendarWriter.java (exact whole-day ends, repeat rules and changed occurrences). Google accounts that
//    are signed in on the phone appear here too – that is the recommended way to sync Google inside the APK,
//    because Google blocks OAuth sign-in inside embedded WebViews.
// Design: every synced event stores its external id (ext.google / ext.device). Local changes go through a persistent
// queue (syncQueue) that survives restarts and offline periods. Pulls reconcile a rolling window (-60 / +400 days).
import { events, settings, saveSettings, saveEvent, deleteEvent, syncQueue, enqueueSyncForEvent, dequeue, updateQueued, newEvent, uid, showToast } from '../data/store';
import type { CalEvent, SyncOp } from '../data/types';
import { dayKey, addDays, fromDayKey } from '../engine/hebrew';
import { deviceEvent, toRRule } from './deviceEvent';
import { isNative } from './platform';

const WINDOW_PAST = 60, WINDOW_FUTURE = 400;
const SCOPES = 'https://www.googleapis.com/auth/calendar.calendarlist.readonly https://www.googleapis.com/auth/calendar.events';
let token: { value: string; exp: number } | null = null;
let syncing = false;

export function googleAvailableHere(): { ok: boolean; reason?: string } {
  if (isNative()) return { ok: false, reason: 'בגרסת האפליקציה (APK) Google חוסמת התחברות מתוך WebView. השתמש ב"יומני המכשיר" – יומני Google שמחוברים לטלפון מופיעים שם ומסתנכרנים דרך Android.' };
  if (!settings.value.google.clientId) return { ok: false, reason: 'יש להגדיר Client ID של Google (ראה מדריך ההגדרה).' };
  if (location.protocol !== 'https:' && location.hostname !== 'localhost') return { ok: false, reason: 'התחברות Google דורשת HTTPS.' };
  return { ok: true };
}

function loadGis(): Promise<any> {
  return new Promise((resolve, reject) => {
    const g = (window as any).google?.accounts?.oauth2;
    if (g) return resolve(g);
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.onload = () => resolve((window as any).google.accounts.oauth2);
    s.onerror = () => reject(new Error('טעינת רכיב ההתחברות של Google נכשלה (אין חיבור לאינטרנט?)'));
    document.head.appendChild(s);
  });
}

export async function googleSignIn(interactive = true): Promise<boolean> {
  const avail = googleAvailableHere();
  if (!avail.ok) { showToast(avail.reason!, 'error'); return false; }
  const oauth2 = await loadGis();
  return new Promise(resolve => {
    const client = oauth2.initTokenClient({
      client_id: settings.value.google.clientId,
      scope: SCOPES,
      prompt: interactive ? 'consent' : '',
      callback: async (resp: any) => {
        if (resp.error) { await saveSettings({ google: { ...settings.value.google, lastError: `התחברות נכשלה: ${resp.error}` } }); resolve(false); return; }
        token = { value: resp.access_token, exp: Date.now() + (resp.expires_in - 60) * 1000 };
        try {
          const info = await gapi('https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=reader');
          const prev = settings.value.google.calendars;
          const cals = (info.items ?? []).map((c: any) => ({ id: c.id, summary: c.summaryOverride ?? c.summary, accessRole: c.accessRole, color: c.backgroundColor, selected: prev.find(p => p.id === c.id)?.selected ?? !!c.primary }));
          const primary = (info.items ?? []).find((c: any) => c.primary);
          await saveSettings({ google: { ...settings.value.google, connected: true, email: primary?.id ?? '', calendars: cals, lastError: '' } });
          resolve(true);
        } catch (e: any) {
          await saveSettings({ google: { ...settings.value.google, lastError: e.message } });
          resolve(false);
        }
      },
      error_callback: async (err: any) => { await saveSettings({ google: { ...settings.value.google, lastError: err?.message ?? 'ההתחברות בוטלה' } }); resolve(false); },
    });
    client.requestAccessToken();
  });
}

export async function googleDisconnect(removeLocalCopies: boolean) {
  if (token) { try { (window as any).google?.accounts?.oauth2?.revoke(token.value); } catch { /* ignore */ } }
  token = null;
  if (removeLocalCopies) for (const e of events.value.filter(e => e.calendarId.startsWith('google:'))) await deleteEvent(e.id, { skipSync: true });
  for (const q of syncQueue.value.filter(q => q.target === 'google')) await dequeue(q.id);
  await saveSettings({ google: { ...settings.value.google, connected: false, email: '', calendars: [], lastError: '' } });
}

class HttpError extends Error { constructor(public status: number, msg: string) { super(msg); } }

async function gapi(url: string, init: RequestInit = {}): Promise<any> {
  if (!token || Date.now() > token.exp) throw new HttpError(401, 'פג תוקף ההתחברות ל-Google – יש להתחבר מחדש');
  if (!navigator.onLine) throw new HttpError(0, 'אין חיבור לאינטרנט');
  const r = await fetch(url, { ...init, headers: { Authorization: `Bearer ${token.value}`, 'Content-Type': 'application/json', ...(init.headers || {}) } });
  if (r.status === 204) return null;
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new HttpError(r.status, body?.error?.message ?? `שגיאת Google (${r.status})`);
  return body;
}

// ---- mapping -------------------------------------------------------------------------------
function toGoogle(e: CalEvent): any {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const g: any = {
    summary: e.title, description: e.notes, location: e.location, visibility: e.isPrivate ? 'private' : 'default',
    attendees: e.attendees.map(email => ({ email })),
    reminders: { useDefault: false, overrides: e.alerts.slice(0, 5).map(m => ({ method: 'popup', minutes: m })) },
    extendedProperties: { private: { yomanId: e.id } },
  };
  if (e.allDay) { g.start = { date: e.date }; g.end = { date: dayKey(addDays(fromDayKey(e.endDate), 1)) }; }
  else { g.start = { dateTime: `${e.date}T${e.startTime}:00`, timeZone: tz }; g.end = { dateTime: `${e.endDate}T${e.endTime}:00`, timeZone: tz }; }
  const rr = toRRule(e.recurrence, e.date, e.allDay);
  g.recurrence = rr ? [`RRULE:${rr}`] : [];
  if (e.url) g.source = { title: 'קישור', url: e.url };
  return g;
}

function fromGoogleTime(t: any): { day: string; time: string; allDay: boolean } {
  if (t.date) return { day: t.date, time: '', allDay: true };
  const d = new Date(t.dateTime);
  return { day: dayKey(d), time: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, allDay: false };
}

/** Stores the external id after a write. The event may have been edited while the write was running: keep that edit
 *  (never the older copy) and send it as well. */
async function linkSaved(sent: CalEvent, ref: CalEvent['ext']): Promise<boolean> {
  const cur = events.value.find(x => x.id === sent.id);
  if (!cur) return false;
  const edited = cur.updatedAt !== sent.updatedAt;
  await saveEvent({ ...cur, ext: { ...cur.ext, ...ref } }, { skipSync: true });
  return edited;
}

/** Cancelled and changed occurrences of a series, one by one (Google keeps them as separate instances). */
async function pushGoogleExceptions(e: CalEvent, calId: string, eventId: string) {
  if (e.recurrence.freq === 'none') return;
  const base = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calId)}/events/`;
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  for (const x of deviceEvent(e).exceptions) {
    const orig = new Date(x.instance).toISOString();
    const r = await gapi(`${base}${encodeURIComponent(eventId)}/instances?originalStart=${encodeURIComponent(e.allDay ? orig.slice(0, 10) : orig)}&showDeleted=true`);
    const inst = r.items?.[0];
    if (!inst || (x.deleted && inst.status === 'cancelled')) continue;
    const time = (ms: number) => e.allDay ? { date: new Date(ms).toISOString().slice(0, 10) } : { dateTime: new Date(ms).toISOString(), timeZone: tz };
    const body = x.deleted ? { status: 'cancelled' } : { status: 'confirmed', summary: x.title, description: x.notes, location: x.location, start: time(x.start!), end: time(x.end!) };
    await gapi(base + encodeURIComponent(inst.id), { method: 'PATCH', body: JSON.stringify(body) });
  }
}

// ---- Google sync ----------------------------------------------------------------------------
async function processGoogleQueue() {
  for (const op of syncQueue.value.filter(q => q.target === 'google' && !q.failed)) {
    const e = events.value.find(x => x.id === op.eventId);
    let again = false;
    try {
      if (op.op === 'delete') {
        const ref = (op.payload as CalEvent['ext'])?.google;
        if (ref) await gapi(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(ref.calendarId)}/events/${encodeURIComponent(ref.eventId)}`, { method: 'DELETE' }).catch(err => { if (!(err instanceof HttpError) || (err.status !== 404 && err.status !== 410)) throw err; });
      } else if (e) {
        const calId = e.calendarId.slice('google:'.length);
        if (e.recurrence.freq === 'hebYearly' || e.recurrence.freq === 'hebMonthly') throw new HttpError(400, 'אירוע שחוזר לפי התאריך העברי אינו נתמך ביומן Google – שמור אותו ביומן המקומי');
        if (op.op === 'create' || !e.ext?.google) {
          const r = await gapi(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calId)}/events`, { method: 'POST', body: JSON.stringify(toGoogle(e)) });
          again = await linkSaved(e, { google: { calendarId: calId, eventId: r.id, etag: r.etag, updated: r.updated } });
          await pushGoogleExceptions(e, calId, r.id);
        } else {
          const ref = e.ext.google;
          const r = await gapi(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(ref.calendarId)}/events/${encodeURIComponent(ref.eventId)}`, { method: 'PATCH', body: JSON.stringify(toGoogle(e)) });
          again = await linkSaved(e, { google: { ...ref, etag: r.etag, updated: r.updated } });
          await pushGoogleExceptions(e, ref.calendarId, ref.eventId);
        }
      }
      await dequeue(op.id);
      const cur = again && events.value.find(x => x.id === op.eventId);
      if (cur) await enqueueSyncForEvent(cur, 'update');
    } catch (err: any) {
      if (err instanceof HttpError && (err.status === 401 || err.status === 0)) throw err; // stop – retry later
      await updateQueued({ ...op, attempts: op.attempts + 1, lastError: err.message });
      await giveUp(op, 'יומן Google', err);
    }
  }
}

async function pullGoogle() {
  const s = settings.value.google;
  const timeMin = addDays(new Date(), -WINDOW_PAST).toISOString(), timeMax = addDays(new Date(), WINDOW_FUTURE).toISOString();
  let conflicts = 0;
  for (const cal of s.calendars.filter(c => c.selected)) {
    const items: any[] = [];
    let pageToken = '';
    do {
      const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(cal.id)}/events?singleEvents=true&showDeleted=true&maxResults=2500&timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(timeMax)}${pageToken ? '&pageToken=' + pageToken : ''}`;
      const r = await gapi(url);
      items.push(...(r.items ?? []));
      pageToken = r.nextPageToken ?? '';
    } while (pageToken);
    const seriesOwned = new Set(events.value.filter(e => e.ext?.google && e.recurrence.freq !== 'none').map(e => e.ext!.google!.eventId));
    const seen = new Set<string>();
    for (const it of items) {
      if (it.recurringEventId && seriesOwned.has(it.recurringEventId)) continue; // instance of a series we own locally
      seen.add(it.id);
      const local = events.value.find(e => e.ext?.google?.eventId === it.id) ?? events.value.find(e => it.extendedProperties?.private?.yomanId === e.id);
      if (syncQueue.value.some(q => q.target === 'google' && q.op === 'delete' && q.payload?.google?.eventId === it.id)) continue;
      if (it.status === 'cancelled') { if (local) await deleteEvent(local.id, { skipSync: true }); continue; }
      const st = fromGoogleTime(it.start), en = fromGoogleTime(it.end ?? it.start);
      let endDay = en.day;
      if (st.allDay && endDay > st.day) endDay = dayKey(addDays(fromDayKey(endDay), -1));
      const pending = local && syncQueue.value.some(q => q.eventId === local.id);
      if (local && pending) {
        if (local.ext?.google?.updated && it.updated > local.ext.google.updated) conflicts++;
        continue; // local change wins; it will be pushed
      }
      if (local && local.ext?.google?.updated === it.updated) continue;
      const base = local ?? newEvent(st.day, { id: uid(), alerts: [] });
      await saveEvent({
        ...base, title: it.summary ?? '(ללא כותרת)', notes: it.description ?? '', location: it.location ?? '', allDay: st.allDay, date: st.day,
        startTime: st.time || '09:00', endDate: endDay || st.day, endTime: en.time || '10:00', calendarId: `google:${cal.id}`, isPrivate: it.visibility === 'private',
        attendees: (it.attendees ?? []).map((a: any) => a.email).filter(Boolean), recurrence: local?.recurrence.freq !== 'none' && local?.ext?.google?.eventId === it.id ? local!.recurrence : { freq: 'none', interval: 1 },
        readOnly: !(cal.accessRole === 'owner' || cal.accessRole === 'writer'),
        alerts: it.reminders?.overrides?.map((o: any) => o.minutes) ?? base.alerts,
        ext: { ...base.ext, google: { calendarId: cal.id, eventId: it.id, etag: it.etag, updated: it.updated } },
      }, { skipSync: true });
    }
    // events deleted remotely (outside "showDeleted" retention)
    for (const e of events.value.filter(e => e.ext?.google?.calendarId === cal.id && e.recurrence.freq === 'none')) {
      const inWindow = e.date >= dayKey(addDays(new Date(), -WINDOW_PAST + 1)) && e.date <= dayKey(addDays(new Date(), WINDOW_FUTURE - 1));
      if (inWindow && !seen.has(e.ext!.google!.eventId) && !syncQueue.value.some(q => q.eventId === e.id)) await deleteEvent(e.id, { skipSync: true });
    }
  }
  // drop local copies of calendars the user deselected
  const selected = new Set(s.calendars.filter(c => c.selected).map(c => c.id));
  for (const e of events.value.filter(e => e.calendarId.startsWith('google:') && !selected.has(e.calendarId.slice(7)) && !syncQueue.value.some(q => q.eventId === e.id))) await deleteEvent(e.id, { skipSync: true });
  if (conflicts) showToast(`${conflicts} אירועים שונו גם במכשיר וגם ב-Google – נשמרה הגרסה המקומית`, 'info');
}

// ---- Device calendars (Android CalendarContract) ---------------------------------------------
// IMPORTANT: never return a Capacitor plugin proxy from an async function / never `await` it directly.
// The proxy answers *every* property – including `then` – with a native-method wrapper, so `await proxy` calls a
// non-existent native method "then" and the promise never settles (the UI just hangs). Wrap it in an object.
async function deviceApi() {
  const m = await import('@ebarooni/capacitor-calendar');
  return { cal: m.CapacitorCalendar };
}

/** Rejects if a native call does not answer in time, so the UI can never hang silently. */
function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${what}: לא התקבלה תשובה מהמכשיר`)), ms);
    p.then(v => { clearTimeout(t); resolve(v); }, e => { clearTimeout(t); reject(e); });
  });
}

export async function deviceConnect(): Promise<boolean> {
  if (!isNative()) { showToast('יומני המכשיר זמינים רק באפליקציית Android', 'error'); return false; }
  try {
    const { cal } = await deviceApi();
    showToast('מבקש הרשאת גישה ליומן…', 'info');
    // generous timeout: the user may take a while to answer the system permission dialog
    const p = await withTimeout(cal.requestFullCalendarAccess(), 120000, 'בקשת הרשאה');
    if (p.result !== 'granted') {
      const msg = p.result === 'denied'
        ? 'הגישה ליומן נחסמה. יש לאפשר אותה בהגדרות הטלפון ← אפליקציות ← יומן יהודי ← הרשאות ← יומן, ולנסות שוב.'
        : 'לא ניתנה הרשאה ליומן';
      await saveSettings({ device: { ...settings.value.device, lastError: msg } });
      showToast(msg, 'error');
      return false;
    }
    const { result } = await withTimeout(cal.listCalendars(), 20000, 'קריאת רשימת היומנים');
    if (!result.length) showToast('לא נמצאו יומנים בטלפון. ודא שסנכרון יומן Google פעיל בחשבון הטלפון.', 'info');
    const prev = settings.value.device.calendars;
    const gEmail = settings.value.google.email;
    let types: Record<string, string> = {};
    try {
      const { WidgetBridge } = await import('./widget');
      const r = await withTimeout(WidgetBridge.calendarAccounts(), 8000, 'סוגי חשבונות');
      types = Object.fromEntries(r.result.map(x => [x.id, x.accountType ?? '']));
    } catch { /* optional */ }
    const cals = result.map(c => {
      const isGoogle = /@(gmail|googlemail)\.com$|@group\.calendar\.google\.com$/i.test(c.accountName ?? '') || /@/.test(c.ownerAccount ?? '') && /google/i.test(c.ownerAccount ?? '');
      return { id: c.id, title: c.title ?? c.internalTitle ?? c.id, account: c.accountName ?? '', accountType: types[c.id] ?? '', writable: !!c.allowsContentModifications, isGoogle: isGoogle || /google/i.test(types[c.id] ?? ''), selected: prev.find(p => p.id === c.id)?.selected ?? (c.visible !== false && !(gEmail && c.accountName === gEmail)) };
    });
    await saveSettings({ device: { ...settings.value.device, enabled: true, calendars: cals, lastError: '' } });
    return true;
  } catch (e: any) {
    const msg = e?.message ?? String(e);
    await saveSettings({ device: { ...settings.value.device, lastError: msg } });
    showToast(`גישה ליומני המכשיר נכשלה: ${msg}`, 'error');
    return false;
  }
}

export async function deviceDisconnect(removeLocalCopies: boolean) {
  if (removeLocalCopies) for (const e of events.value.filter(e => e.calendarId.startsWith('device:'))) await deleteEvent(e.id, { skipSync: true });
  for (const q of syncQueue.value.filter(q => q.target === 'device')) await dequeue(q.id);
  await saveSettings({ device: { ...settings.value.device, enabled: false, calendars: [] } });
}

/** After five attempts the operation is marked as failed – never dropped, so the change is not lost silently. */
async function giveUp(op: SyncOp, where: string, err: any) {
  const cur = syncQueue.value.find(q => q.id === op.id);
  if (!cur || cur.failed || cur.attempts < 5) return;
  await updateQueued({ ...cur, failed: true });
  showToast(`עדכון ${where} נכשל: ${err?.message ?? err}`, 'error');
}
/** Failed operations get one more chance (app start, "try again"). */
export async function retryFailed(eventId?: string) {
  for (const q of syncQueue.value.filter(q => q.failed && (!eventId || q.eventId === eventId))) await updateQueued({ ...q, failed: false, attempts: 4 });
}

async function processDeviceQueue() {
  const { WidgetBridge } = await import('./widget');
  for (const op of syncQueue.value.filter(q => q.target === 'device' && !q.failed)) {
    const e = events.value.find(x => x.id === op.eventId);
    let again = false;
    try {
      if (op.op === 'delete') {
        const ref = (op.payload as CalEvent['ext'])?.device;
        if (ref) await WidgetBridge.deleteCalendarEvent({ id: ref.eventId });
      } else if (e) {
        if (e.recurrence.freq === 'hebYearly' || e.recurrence.freq === 'hebMonthly') throw new Error('חזרה לפי תאריך עברי אינה נתמכת ביומן המכשיר');
        const payload = deviceEvent(e);
        const r = await WidgetBridge.saveCalendarEvent(payload);
        again = await linkSaved(e, { device: { calendarId: payload.calendarId, eventId: r.id } });
        // changed occurrences wait until the account has uploaded the series; the operation stays in the queue meanwhile
        if (r.pending && !again) continue;
        if (r.failedExceptions) showToast(`"${e.title}": ${r.failedExceptions} מופעים ששונו לא נכתבו ליומן המכשיר`, 'error');
      }
      await dequeue(op.id);
      const cur = again && events.value.find(x => x.id === op.eventId);
      if (cur) await enqueueSyncForEvent(cur, 'update');
    } catch (err: any) {
      await updateQueued({ ...op, attempts: op.attempts + 1, lastError: err.message ?? String(err) });
      await giveUp(op, 'יומן המכשיר', err);
    }
  }
}

async function pullDevice() {
  const { cal } = await deviceApi();
  const selected = new Set(settings.value.device.calendars.filter(c => c.selected).map(c => c.id));
  const writable = new Set(settings.value.device.calendars.filter(c => c.writable).map(c => c.id));
  const from = addDays(new Date(), -WINDOW_PAST), to = addDays(new Date(), WINDOW_FUTURE);
  const { result } = await withTimeout(cal.listEventsInRange({ from: from.getTime(), to: to.getTime() }), 30000, 'קריאת אירועים');
  const seen = new Set<string>();
  /** Copies waiting to be removed there (the event was deleted here or moved to another calendar). */
  const leaving = new Set(syncQueue.value.filter(q => q.target === 'device' && q.op === 'delete').map(q => q.payload?.device?.eventId));
  const ownedSeries = new Set(events.value.filter(e => e.ext?.device && e.recurrence.freq !== 'none').map(e => e.ext!.device!.eventId));
  for (const it of result) {
    if (!it.calendarId || !selected.has(it.calendarId)) continue;
    if (leaving.has(it.id) || it.masterId && leaving.has(it.masterId)) continue;
    if (it.isPartOfSeries && it.masterId && ownedSeries.has(it.masterId)) continue;
    const key = it.isPartOfSeries ? `${it.id}@${it.startDate}` : it.id;
    seen.add(key);
    const local = events.value.find(e => e.ext?.device && (e.ext.device.eventId === key || e.ext.device.eventId === it.id && !it.isPartOfSeries));
    if (local && syncQueue.value.some(q => q.eventId === local.id)) continue;
    const s = new Date(it.startDate), en = new Date(it.endDate);
    const hm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    let endDay = dayKey(en);
    if (it.isAllDay) {
      // all-day events are stored in UTC on Android
      const sU = new Date(it.startDate), eU = new Date(it.endDate - 1);
      const sk = `${sU.getUTCFullYear()}-${String(sU.getUTCMonth() + 1).padStart(2, '0')}-${String(sU.getUTCDate()).padStart(2, '0')}`;
      endDay = `${eU.getUTCFullYear()}-${String(eU.getUTCMonth() + 1).padStart(2, '0')}-${String(eU.getUTCDate()).padStart(2, '0')}`;
      s.setTime(new Date(sk + 'T12:00:00').getTime());
    }
    const base = local ?? newEvent(dayKey(s), { id: uid(), alerts: [] });
    const next: CalEvent = {
      ...base, title: it.title || '(ללא כותרת)', notes: it.description ?? '', location: it.location ?? '', allDay: it.isAllDay, date: dayKey(s), startTime: it.isAllDay ? '09:00' : hm(s),
      endDate: endDay < dayKey(s) ? dayKey(s) : endDay, endTime: it.isAllDay ? '10:00' : hm(en), calendarId: `device:${it.calendarId}`,
      readOnly: it.isPartOfSeries || !writable.has(it.calendarId), alerts: (it.alerts ?? []).map(a => Math.abs(a)),
      ext: { ...base.ext, device: { calendarId: it.calendarId, eventId: key } },
    };
    if (!local || JSON.stringify({ ...local, updatedAt: 0 }) !== JSON.stringify({ ...next, updatedAt: 0 })) await saveEvent(next, { skipSync: true });
  }
  for (const e of events.value.filter(e => e.calendarId.startsWith('device:') && e.recurrence.freq === 'none')) {
    const inWindow = e.date >= dayKey(from) && e.date <= dayKey(to);
    const calSel = selected.has(e.calendarId.slice(7));
    if ((!calSel || (inWindow && !seen.has(e.ext?.device?.eventId ?? ''))) && !syncQueue.value.some(q => q.eventId === e.id)) await deleteEvent(e.id, { skipSync: true });
  }
}

// ---- entry point ------------------------------------------------------------------------------
export async function syncNow(opts: { interactive?: boolean } = {}): Promise<void> {
  if (syncing) return;
  syncing = true;
  try {
    const s = settings.value;
    if (s.google.connected && !isNative()) {
      try {
        if ((!token || Date.now() > token.exp) && opts.interactive) await googleSignIn(false);
        await processGoogleQueue();
        await pullGoogle();
        await saveSettings({ google: { ...settings.value.google, lastSync: Date.now(), lastError: '' } });
      } catch (e: any) {
        await saveSettings({ google: { ...settings.value.google, lastError: e.message } });
        if (opts.interactive) showToast(e.message, 'error');
      }
    }
    if (s.device.enabled && isNative()) {
      try {
        await processDeviceQueue();
        await pullDevice();
        await saveSettings({ device: { ...settings.value.device, lastSync: Date.now(), lastError: '' } });
      } catch (e: any) {
        await saveSettings({ device: { ...settings.value.device, lastError: e.message ?? String(e) } });
        if (opts.interactive) showToast('סנכרון יומני המכשיר נכשל', 'error');
      }
    }
  } finally {
    syncing = false;
  }
}

export function googleTokenValid() { return !!token && Date.now() < token.exp; }
export type { SyncOp };

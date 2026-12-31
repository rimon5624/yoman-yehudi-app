// Notification delivery.
//  • Android/iOS app (Capacitor): @capacitor/local-notifications – scheduled with the OS AlarmManager, survive app
//    close and reboot (the plugin re-registers on BOOT_COMPLETED). On Android 12+ exact timing needs the
//    "Alarms & reminders" permission (SCHEDULE_EXACT_ALARM); without it Android may delay alerts by several minutes.
//  • Web/PWA: browsers cannot schedule notifications while the page is closed. While the app is open we use timers +
//    the Notification API (via the service worker when available).
import { loadMine, saved } from './kosherMine';
import { isNative } from './platform';
import { planNotifications, notificationId, oldNotificationId, SNOOZE_BASE, type Planned, type Channel } from './notifyPlan';
import { events, tasks, specials, settings, saveSettings, currentPlace, showToast, categories, learningLog } from '../data/store';
import { dayKey, addDays } from '../engine/hebrew';
import { nav } from '../ui/ui';

const CHANNELS: { id: Channel; name: string; description: string; importance: 1 | 2 | 3 | 4 | 5 }[] = [
  { id: 'events', name: 'אירועים', description: 'תזכורות לאירועים ביומן', importance: 4 },
  { id: 'tasks', name: 'משימות', description: 'תזכורות למשימות ומשימות באיחור', importance: 4 },
  { id: 'special', name: 'ימי הולדת ואזכרות', description: 'ימים מיוחדים', importance: 4 },
  { id: 'shabbat', name: 'שבת, חגים וצומות', description: 'הדלקת נרות, כניסת שבת וצומות', importance: 5 },
  { id: 'zmanim', name: 'זמני היום', description: 'תזכורות לפני סוף זמן', importance: 4 },
  { id: 'learning', name: 'לימוד יומי', description: 'תזכורת יומית ללימוד', importance: 3 },
  { id: 'quiet', name: 'שעות שקטות', description: 'התראות שחלות בשעות השקטות – ללא צליל', importance: 2 },
];

let webTimers: number[] = [];
let lastPlanSig = '';

export async function notificationPermission(): Promise<'granted' | 'denied' | 'prompt' | 'unsupported'> {
  if (isNative()) {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const p = await LocalNotifications.checkPermissions();
    return p.display === 'granted' ? 'granted' : p.display === 'denied' ? 'denied' : 'prompt';
  }
  if (!('Notification' in window)) return 'unsupported';
  return Notification.permission === 'default' ? 'prompt' : Notification.permission as any;
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (isNative()) {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const p = await LocalNotifications.requestPermissions();
    if (p.display !== 'granted') return false;
    try {
      const ex = await (LocalNotifications as any).checkExactNotificationSetting?.();
      if (ex && ex.exact_alarm !== 'granted') {
        showToast('להתראות מדויקות בזמן יש לאשר "התראות ותזכורות" בהגדרות המערכת', 'info', { label: 'פתיחה', fn: () => (LocalNotifications as any).changeExactNotificationSetting?.() });
      }
    } catch { /* older plugin / platform */ }
    return true;
  }
  if (!('Notification' in window)) return false;
  return (await Notification.requestPermission()) === 'granted';
}

export async function exactAlarmStatus(): Promise<string> {
  if (!isNative()) return 'web';
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const ex = await (LocalNotifications as any).checkExactNotificationSetting?.();
    return ex?.exact_alarm ?? 'unknown';
  } catch { return 'unknown'; }
}
/** Without the "Alarms & reminders" permission (off by default since Android 14) the plugin opens the system's settings
 *  on every exact reminder, and schedules nothing until the user comes back. Ask for exact ones only when allowed. */
async function canBeExact(): Promise<boolean> { const s = await exactAlarmStatus(); return s === 'granted' || s === 'unknown'; }

export async function openExactAlarmSettings() {
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  await (LocalNotifications as any).changeExactNotificationSetting?.();
}

/** Re-plans all notifications. Called on startup, on data/settings change and when the app resumes. */
// Rescheduling is serialised: two overlapping runs (e.g. app resume + a settings change) could otherwise each read the
// pending list before the other scheduled, and leave notifications of an outdated plan behind – which is how a reminder
// that had been turned off could still fire.
let chain: Promise<void> = Promise.resolve();
export function reschedule(force = false): Promise<void> {
  chain = chain.then(() => rescheduleNow(force)).catch(e => console.warn('reschedule', e));
  return chain;
}

/** Cancel everything pending (including snoozed) and plan again from the current settings. */
export async function resetNotifications(): Promise<number> {
  let n = 0;
  await (chain = chain.then(async () => {
    if (isNative()) {
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      const pending = await LocalNotifications.getPending();
      n = pending.notifications.length;
      if (n) await LocalNotifications.cancel({ notifications: pending.notifications.map(p => ({ id: p.id })) });
    } else { n = webTimers.length; for (const t of webTimers) clearTimeout(t); webTimers = []; }
    lastPlanSig = '';
    await rescheduleNow(true);
  }));
  return n;
}

/** What is scheduled right now: the OS pending list on Android, the in-app plan elsewhere. */
export async function scheduledList(): Promise<{ at: Date; title: string; body: string; key?: string }[]> {
  if (isNative()) {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const p = await LocalNotifications.getPending();
    return p.notifications.map((x: any) => ({ at: new Date(x.schedule?.at ?? 0), title: x.title, body: x.body, key: x.extra?.key })).sort((a, b) => a.at.getTime() - b.at.getTime());
  }
  return currentPlan().map(p => ({ at: p.at, title: p.title, body: p.body, key: p.key }));
}

function currentPlan() {
  const s = settings.value;
  return planNotifications({ events: events.value, tasks: tasks.value, specials: specials.value, settings: s, place: currentPlace.value, categories: categories.value, omerCounted: k => learningLog.value.some(l => l.program === 'omer' && l.date === k && l.done), kosher: saved.value }, new Date());
}

async function rescheduleNow(force: boolean) {
  await loadMine();
  const s = settings.value;
  const plan = planNotifications({ events: events.value, tasks: tasks.value, specials: specials.value, settings: s, place: currentPlace.value, categories: categories.value, omerCounted: k => learningLog.value.some(l => l.program === 'omer' && l.date === k && l.done), kosher: saved.value }, new Date());
  const sig = plan.map(p => `${p.key}@${p.at.getTime()}@${p.channel}`).join('|') + JSON.stringify(s.notifications);
  if (!force && sig === lastPlanSig) return;
  lastPlanSig = sig;
  const sound = `${s.notifications.sound}|${s.notifications.vibrate}`;
  if (isNative()) await scheduleNative(plan, s.notifications.sound, s.notifications.vibrate, force || (lastSound !== '' && sound !== lastSound));
  else scheduleWeb(plan);
  lastSound = sound;
}

/** Sound settings of the last scheduling – a change there replaces everything. */
let lastSound = '';
let nativeInit = false;
async function scheduleNative(plan: Planned[], sound: boolean, vibrate: boolean, force: boolean) {
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  if (!nativeInit) {
    nativeInit = true;
    try {
      for (const c of CHANNELS) await LocalNotifications.createChannel({ id: c.id, name: c.name, description: c.description, importance: c.importance, vibration: c.id !== 'quiet' && vibrate, sound: c.id === 'quiet' || !sound ? undefined : undefined, visibility: 0 });
      await LocalNotifications.registerActionTypes({ types: [{ id: 'snoozable', actions: [{ id: 'snooze10', title: 'נודניק 10 דק׳' }, { id: 'snooze60', title: 'בעוד שעה' }] }, { id: 'prayer', actions: [{ id: 'prayed', title: 'בוצע ✓' }, { id: 'snooze10', title: 'נודניק 10 דק׳' }] }] });
      LocalNotifications.addListener('localNotificationActionPerformed', async a => {
        const n = a.notification;
        if (a.actionId === 'snooze10' || a.actionId === 'snooze60') {
          const mins = a.actionId === 'snooze10' ? 10 : 60;
          await LocalNotifications.schedule({ notifications: [{ ...n, isExactNotification: await canBeExact(), id: (n.id % SNOOZE_BASE) + SNOOZE_BASE, schedule: { at: new Date(Date.now() + mins * 60000), allowWhileIdle: true } } as any] });
        } else if (a.actionId === 'prayed' && n.extra?.prayer) {
          markPrayer(n.extra.date, n.extra.prayer, true);
        } else if (n.extra?.route) { nav(n.extra.route); if (n.extra.speak) setTimeout(() => import('./speech').then(m => m.readDayAloud()), 600); }
      });
    } catch (e) { console.warn('channel setup failed', e); }
  }
  const perm = await LocalNotifications.checkPermissions();
  if (perm.display !== 'granted') return;
  const exact = await canBeExact();
  const pending = await LocalNotifications.getPending();
  // keep snoozed notifications (ids >= 1e9), replace the rest
  // only what changed is replaced: with a two-month plan most reminders stay as they are on every opening
  const want = new Map(plan.map(p => [notificationId(p.key) , p]));
  const same = (x: any) => { const p = want.get(x.id); return !!p && !force && p.title === x.title && p.body === x.body && x.extra?.ch === p.channel && x.extra?.x === exact && Math.abs(new Date(x.schedule?.at ?? 0).getTime() - p.at.getTime()) < 1000; };
  const keep = new Set(pending.notifications.filter(same).map(x => x.id));
  const toCancel = pending.notifications.filter(p => !keep.has(p.id) && (p.id < SNOOZE_BASE || p.id === oldNotificationId(String((p as any).extra?.key ?? ''))));
  if (toCancel.length) await LocalNotifications.cancel({ notifications: toCancel.map(p => ({ id: p.id })) });
  const fresh = plan.filter(p => !keep.has(notificationId(p.key)));
  if (!fresh.length) return;
  await LocalNotifications.schedule({
    notifications: fresh.map(p => ({
      id: notificationId(p.key), title: p.title, body: p.body, channelId: p.channel, actionTypeId: p.action === 'prayer' ? 'prayer' : 'snoozable',
      isExactNotification: exact, schedule: { at: p.at, allowWhileIdle: true }, extra: { route: p.route, key: p.key, ch: p.channel, x: exact, ...(p.meta ?? {}) }, smallIcon: 'ic_stat_notify',
    })),
  });
}

function scheduleWeb(plan: Planned[]) {
  for (const t of webTimers) clearTimeout(t);
  webTimers = [];
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const horizon = Date.now() + 24 * 3600e3; // setTimeout is only reliable for the open session
  for (const p of plan) {
    if (p.at.getTime() > horizon) continue;
    webTimers.push(window.setTimeout(() => showWeb(p), p.at.getTime() - Date.now()));
  }
}

async function showWeb(p: Planned) {
  const opts: any = { body: p.body, tag: p.key, data: { route: p.route }, silent: p.channel === 'quiet', dir: 'rtl', lang: 'he', icon: './icons/icon-192.png' };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) { await reg.showNotification(p.title, opts); return; }
  } catch { /* fall through */ }
  const n = new Notification(p.title, opts);
  n.onclick = () => { window.focus(); nav(p.route); };
}

export async function testNotification() {
  const p: Planned = { key: 'test:' + Date.now(), at: new Date(Date.now() + 5000), title: 'בדיקת התראה', body: 'אם אתה רואה הודעה זו – ההתראות פועלות.', channel: 'events', route: '/settings/notifications' };
  if (isNative()) {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    await LocalNotifications.schedule({ notifications: [{ id: 999999, title: p.title, body: p.body, channelId: 'events', isExactNotification: await canBeExact(), schedule: { at: p.at, allowWhileIdle: true }, smallIcon: 'ic_stat_notify' }] });
  } else {
    setTimeout(() => showWeb(p), 5000);
  }
  showToast('התראת בדיקה תופיע בעוד 5 שניות', 'info');
}

/** Mark Shema / Shacharit as done (or not) for a date; the remaining reminder for that day is dropped on the next reschedule. */
export function markPrayer(date: string, prayer: string, done: boolean) {
  const cur = settings.value.prayerDone ?? {};
  const list = new Set(cur[date] ?? []);
  if (done) list.add(prayer); else list.delete(prayer);
  const keep = Object.fromEntries(Object.entries({ ...cur, [date]: [...list] }).filter(([k]) => k >= dayKey(addDays(new Date(), -7))));
  saveSettings({ prayerDone: keep });
}

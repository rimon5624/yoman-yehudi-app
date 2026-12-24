// Location-based task reminders. Checked when the app starts, comes to the foreground, and every few minutes while
// it is open. (Android does not let a web-based app watch the location in the background without a dedicated
// background-location service, so there is no reminder while the app is fully closed.)
import { tasks, settings, saveTask, showToast } from '../data/store';
import { dayKey } from '../engine/hebrew';
import type { SavedPlace, Task } from '../data/types';
import { isNative } from './platform';

/** Distance in metres between two coordinates (haversine). */
export function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Open tasks to remind about at this position (not yet reminded today). */
export function dueAt(pos: { lat: number; lng: number }, list: Task[], places: SavedPlace[], today: string): { task: Task; place: SavedPlace }[] {
  const out: { task: Task; place: SavedPlace }[] = [];
  for (const t of list) {
    if (t.done || t.archived || !t.placeId || t.placeNotified === today) continue;
    const p = places.find(x => x.id === t.placeId);
    if (p && distanceM(pos, p) <= (p.radius || 200)) out.push({ task: t, place: p });
  }
  return out;
}

export async function currentPosition(_timeout = 10000): Promise<{ lat: number; lng: number } | null> {
  const { getLocation } = await import('./location');
  const r = await getLocation();
  return r.ok ? { lat: r.fix.lat, lng: r.fix.lon } : null;
}

let timer: number | undefined;
export async function checkPlaceTasks() {
  clearInterval(timer);
  if (settings.value.notifications?.placeTasks === false) return;
  const has = tasks.value.some(t => t.placeId && !t.done && !t.archived);
  if (!has) return;
  timer = window.setInterval(() => { checkOnce().catch(() => { }); }, 5 * 60000);
  await checkOnce();
}

async function checkOnce() {
  if (document.visibilityState !== 'visible') return;
  const pos = await currentPosition();
  if (!pos) return;
  const today = dayKey(new Date());
  for (const { task, place } of dueAt(pos, tasks.value, settings.value.savedPlaces ?? [], today)) {
    await saveTask({ ...task, placeNotified: today });
    showToast(`הגעת ל${place.name}: ${task.title}`, 'info');
    if (isNative()) {
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      await LocalNotifications.schedule({ notifications: [{ id: 1900000000 + Math.floor(Math.random() * 1e6), title: `הגעת ל${place.name}`, body: task.title, channelId: 'tasks', isExactNotification: false, extra: { route: `/task/${task.id}` }, smallIcon: 'ic_stat_notify' } as any] }).catch(() => { });
    }
  }
}

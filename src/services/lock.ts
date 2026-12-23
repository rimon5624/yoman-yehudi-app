// Privacy lock for sensitive areas (family purity, maaser, mourning, Kaddish): the app asks the phone to confirm the
// user (fingerprint / face / the screen-lock PIN – Android BiometricPrompt); where that is not available (web, or a
// phone without a screen lock) an app PIN is used (only its SHA-256 hash is stored). Unlocked areas stay open for
// `minutes`, and lock again when the app goes to the background.
import { signal } from '@preact/signals';
import { settings } from '../data/store';
import { isNative } from './platform';

export const LOCK_AREAS: [string, string][] = [['tahara', 'טהרת המשפחה'], ['maaser', 'מעשר כספים'], ['mourning', 'מחשבון אבלות'], ['kaddish', 'מעקב קדיש']];
export const unlockedUntil = signal(0);

export function isLocked(area: string, at = Date.now()): boolean {
  const p = settings.value.privacy;
  return !!p?.lock && p.areas.includes(area) && at >= unlockedUntil.value;
}
export function relock() { unlockedUntil.value = 0; }
function opened() { unlockedUntil.value = Date.now() + Math.max(1, settings.value.privacy?.minutes ?? 5) * 60000; }

export async function sha256(s: string): Promise<string> {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('yoman-lock:' + s));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}

/** 'device' – the phone can confirm the user; 'pin' – an app PIN is needed (set one in settings). */
export async function lockMethod(): Promise<'device' | 'pin'> {
  if (!isNative()) return 'pin';
  try { const { WidgetBridge } = await import('./widget'); return (await WidgetBridge.lockStatus()).available ? 'device' : 'pin'; }
  catch { return 'pin'; }
}

export async function unlockWithDevice(title: string): Promise<{ ok: boolean; error?: string }> {
  const { WidgetBridge } = await import('./widget');
  const r = await WidgetBridge.authenticate({ title: 'פתיחת אזור פרטי', subtitle: title });
  if (r.ok) opened();
  return r;
}

export async function unlockWithPin(pin: string): Promise<boolean> {
  const h = settings.value.privacy?.pinHash;
  if (!h || !pin) return false;
  const ok = (await sha256(pin)) === h;
  if (ok) opened();
  return ok;
}

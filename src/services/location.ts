// Device location – one implementation for the whole app.
// Android app: @capacitor/geolocation (Android's fused location provider). The WebView's navigator.geolocation was
// unreliable there (network provider often unavailable → "could not find location" on every launch).
// Strategy: 1) a recent cached fix (fast, works indoors), 2) a fresh low-power fix, 3) a high-accuracy (GPS) fix.
// Web: navigator.geolocation with the same steps.
// NOTE: plugin proxies are never returned from async functions or awaited directly (see sync.ts).
import { signal } from '@preact/signals';
import { isNative } from './platform';

/** Result of the last automatic / manual location update (for a quiet status line instead of error pop-ups). */
export const locStatus = signal<{ ok: boolean; error?: LocError; at: number } | null>(null);

export interface Fix { lat: number; lon: number; accuracy?: number; altitude?: number | null; at: number }
export type LocError = 'denied' | 'off' | 'unavailable' | 'timeout' | 'unsupported';
export type LocResult = { ok: true; fix: Fix } | { ok: false; error: LocError };

export const LOC_MESSAGES: Record<LocError, string> = {
  denied: 'אין הרשאת מיקום לאפליקציה. אפשר לאשר בהגדרות הטלפון ← אפליקציות ← יומן יהודי ← הרשאות, או לבחור עיר ידנית.',
  off: 'שירותי המיקום בטלפון כבויים. הפעל "מיקום" בהגדרות המהירות ונסה שוב, או בחר עיר ידנית.',
  unavailable: 'לא התקבל מיקום כרגע (אין קליטת GPS/רשת). נסה שוב ליד חלון או בחוץ, או בחר עיר ידנית.',
  timeout: 'איתור המיקום לקח יותר מדי זמן. נסה שוב, או בחר עיר ידנית.',
  unsupported: 'המכשיר אינו תומך באיתור מיקום. בחר עיר ידנית.',
};

let last: Fix | null = null;
let inflight: Promise<LocResult> | null = null;

function classify(e: any): LocError {
  const msg = String(e?.message ?? e ?? '').toLowerCase();
  if (e?.code === 1 || /denied|permission/.test(msg)) return 'denied';
  if (/disabled|not enabled|location services|turned off|provider/.test(msg)) return 'off';
  if (e?.code === 3 || /timeout|timed out/.test(msg)) return 'timeout';
  return 'unavailable';
}

async function nativeFix(): Promise<LocResult> {
  const { Geolocation } = await import('@capacitor/geolocation');
  try {
    let perm = await Geolocation.checkPermissions();
    if (perm.location !== 'granted' && perm.coarseLocation !== 'granted') perm = await Geolocation.requestPermissions({ permissions: ['location', 'coarseLocation'] });
    if (perm.location !== 'granted' && perm.coarseLocation !== 'granted') return { ok: false, error: 'denied' };
  } catch (e) { const c = classify(e); if (c === 'off') return { ok: false, error: 'off' }; }
  const attempts = [
    { enableHighAccuracy: false, timeout: 8000, maximumAge: 30 * 60000 },
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
  ];
  let err: LocError = 'unavailable';
  for (const o of attempts) {
    try {
      const p = await Geolocation.getCurrentPosition(o);
      return { ok: true, fix: { lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy, altitude: p.coords.altitude, at: p.timestamp || Date.now() } };
    } catch (e) { err = classify(e); if (err === 'denied' || err === 'off') break; }
  }
  return { ok: false, error: err };
}

function webOnce(o: PositionOptions): Promise<LocResult> {
  // a pending permission prompt never calls back – guard with our own timeout
  return new Promise(res => { const g = setTimeout(() => res({ ok: false, error: 'timeout' }), (o.timeout ?? 10000) + 2000); navigator.geolocation.getCurrentPosition(
    p => { clearTimeout(g); res({ ok: true, fix: { lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy, altitude: p.coords.altitude, at: p.timestamp || Date.now() } }); },
    e => { clearTimeout(g); res({ ok: false, error: classify(e) }); }, o); });
}
async function webFix(): Promise<LocResult> {
  if (!('geolocation' in navigator)) return { ok: false, error: 'unsupported' };
  try { const p = await (navigator as any).permissions?.query({ name: 'geolocation' }); if (p?.state === 'denied') return { ok: false, error: 'denied' }; } catch { /* not supported */ }
  const a = await webOnce({ enableHighAccuracy: false, timeout: 8000, maximumAge: 30 * 60000 });
  if (a.ok || a.error === 'denied') return a;
  return webOnce({ enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
}

/** Current location (shared by every caller; a fix younger than `maxAgeMs` is reused). */
export function getLocation(maxAgeMs = 5 * 60000): Promise<LocResult> {
  if (last && Date.now() - last.at < maxAgeMs) return Promise.resolve({ ok: true, fix: last });
  if (inflight) return inflight;
  inflight = (isNative() ? nativeFix() : webFix()).then(r => { if (r.ok) last = r.fix; return r; }).finally(() => { inflight = null; });
  return inflight;
}

/** Permission state without prompting (for the settings screen). */
export async function locationPermission(): Promise<'granted' | 'denied' | 'prompt' | 'unknown'> {
  try {
    if (isNative()) {
      const { Geolocation } = await import('@capacitor/geolocation');
      const p = await Geolocation.checkPermissions();
      return p.location === 'granted' || p.coarseLocation === 'granted' ? 'granted' : p.location === 'denied' ? 'denied' : 'prompt';
    }
    const p = await (navigator as any).permissions?.query({ name: 'geolocation' });
    return p?.state ?? 'unknown';
  } catch (e) { return classify(e) === 'off' ? 'granted' : 'unknown'; }
}

/** The last fix obtained in this session (no new request). */
export function peekLastFix(): Fix | null { return last; }

// Daily weather forecast from Open-Meteo (free for non-commercial use, no API key; data CC BY 4.0 – attribution shown
// wherever the forecast appears). Days are in the PLACE's time zone. Cached 3 hours per place (memory + IndexedDB).
import { useEffect, useState } from 'preact/hooks';
import { httpGet } from './places';
import { getKV, setKV } from '../data/db';

export interface DayWx { day: string; code: number; tMax: number; tMin: number; rain: number | null }
export interface Forecast { at: number; days: Record<string, DayWx> }

export const WX_ATTRIBUTION = 'תחזית: Open-Meteo.com (CC BY 4.0)';
const TTL = 3 * 3600e3;
const mem = new Map<string, Forecast>();
const inflight = new Map<string, Promise<Forecast>>();

export function forecastUrl(lat: number, lon: number, tz: string): string {
  return `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}`
    + `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=${encodeURIComponent(tz)}&forecast_days=16`;
}

/** Parses the Open-Meteo daily block; throws if the format is not what we expect. */
export function parseForecast(j: any, at = Date.now()): Forecast {
  const d = j?.daily;
  if (!d || !Array.isArray(d.time) || !Array.isArray(d.weather_code) || !Array.isArray(d.temperature_2m_max)) throw new Error('תחזית: תשובה לא צפויה מהשרת');
  const days: Record<string, DayWx> = {};
  d.time.forEach((day: string, i: number) => {
    const code = d.weather_code[i], tMax = d.temperature_2m_max[i], tMin = d.temperature_2m_min?.[i];
    if (code == null || tMax == null) return; // beyond the model horizon
    days[day] = { day, code, tMax: Math.round(tMax), tMin: Math.round(tMin ?? tMax), rain: d.precipitation_probability_max?.[i] ?? null };
  });
  return { at, days };
}

export async function getForecast(p: { id?: string; lat: number; lon: number; tz: string }): Promise<Forecast> {
  const key = `wx:${p.lat.toFixed(2)},${p.lon.toFixed(2)}`;
  const m = mem.get(key);
  if (m && Date.now() - m.at < TTL) return m;
  const stored = await getKV<Forecast>(key).catch(() => undefined);
  if (stored && Date.now() - stored.at < TTL) { mem.set(key, stored); return stored; }
  if (!inflight.has(key)) inflight.set(key, (async () => {
    try {
      const f = parseForecast(await httpGet(forecastUrl(p.lat, p.lon, p.tz)));
      mem.set(key, f); setKV(key, f).catch(() => { });
      return f;
    } catch (e) {
      if (stored) return stored;               // stale is better than nothing; the age is shown
      throw e;
    } finally { inflight.delete(key); }
  })());
  return inflight.get(key)!;
}

/** WMO weather code → [emoji, Hebrew]. https://open-meteo.com/en/docs (WMO Weather interpretation codes) */
export function wxLabel(code: number): [string, string] {
  if (code === 0) return ['☀️', 'בהיר'];
  if (code === 1) return ['🌤️', 'בהיר בעיקרו'];
  if (code === 2) return ['⛅', 'מעונן חלקית'];
  if (code === 3) return ['☁️', 'מעונן'];
  if (code === 45 || code === 48) return ['🌫️', 'ערפל'];
  if (code >= 51 && code <= 57) return ['🌦️', 'טפטוף'];
  if (code >= 61 && code <= 67) return ['🌧️', code >= 65 ? 'גשם חזק' : 'גשם'];
  if (code >= 71 && code <= 77) return ['🌨️', 'שלג'];
  if (code >= 80 && code <= 82) return ['🌦️', 'ממטרים'];
  if (code === 85 || code === 86) return ['🌨️', 'ממטרי שלג'];
  if (code >= 95) return ['⛈️', 'סופות רעמים'];
  return ['🌡️', 'לא ידוע'];
}

export function wxText(w: DayWx): string {
  const [e, l] = wxLabel(w.code);
  return `${e} ${l} · \u2066${w.tMin}°–${w.tMax}°\u2069${w.rain != null && w.rain >= 20 ? ` · ${w.rain}% גשם` : ''}`;
}

/** Hook: forecast for a place (null while loading / when off / on error – the error text is returned separately). */
export function useForecast(p: { lat: number; lon: number; tz: string } | null | undefined, enabled: boolean) {
  const [f, setF] = useState<Forecast | null>(null);
  const [err, setErr] = useState('');
  const key = p ? `${p.lat},${p.lon},${p.tz}` : '';
  useEffect(() => {
    if (!p || !enabled) { setF(null); return; }
    let alive = true;
    setErr('');
    getForecast(p).then(x => alive && setF(x)).catch(e => alive && setErr(String(e?.message ?? e)));
    return () => { alive = false; };
  }, [key, enabled]);
  return { forecast: f, error: err };
}

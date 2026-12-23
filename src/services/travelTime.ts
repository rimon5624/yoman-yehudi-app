// Driving time from here to an event's address: Nominatim (address → point) + the public OSRM router (OpenStreetMap
// roads, no traffic data). A margin is added (×1.15 + 5 min) and the result is rounded up to 5 minutes.
import { geocode, httpGet, distanceKm } from './places';
import { getLocation } from './location';

export function travelMinutes(durationSec: number): number {
  return Math.ceil((durationSec / 60 * 1.15 + 5) / 5) * 5;
}

export async function estimateTravel(address: string, fallback: { lat: number; lon: number }): Promise<{ mins: number; km: number; from: 'gps' | 'place'; to: string }> {
  const g = (await geocode(address))[0];
  if (!g) throw new Error('הכתובת לא נמצאה במפה – נסה לכתוב עיר ורחוב');
  const loc = await getLocation(10 * 60000);
  const from = loc.ok ? { lat: loc.fix.lat, lon: loc.fix.lon } : fallback;
  if (distanceKm(from, g) < 0.3) return { mins: 0, km: 0, from: loc.ok ? 'gps' : 'place', to: g.name };
  const r = await httpGet(`https://router.project-osrm.org/route/v1/driving/${from.lon},${from.lat};${g.lon},${g.lat}?overview=false`);
  const route = r?.routes?.[0];
  if (r?.code !== 'Ok' || !route) throw new Error('לא נמצא מסלול נסיעה');
  return { mins: travelMinutes(route.duration), km: Math.round(route.distance / 100) / 10, from: loc.ok ? 'gps' : 'place', to: g.name };
}

// Prayer direction (azimuth) to Jerusalem / the Temple Mount.
// Geodesy: Vincenty inverse formula on the WGS-84 ellipsoid (accurate to < 1 mm / 0.000005°), with a
// spherical great-circle fallback for the rare near-antipodal case where Vincenty does not converge.
// Magnetic declination: World Magnetic Model WMM-2025 (NOAA/NGA, valid 2025-2030) via the `geomagnetism` package.
import geomagnetism from 'geomagnetism';

export interface Target { id: 'jerusalem' | 'mikdash'; name: string; lat: number; lon: number; source: string }

export const TARGETS: Target[] = [
  {
    id: 'jerusalem', name: 'ירושלים', lat: 31.76904, lon: 35.21633,
    source: 'מרכז העיר ירושלים לפי מאגר GeoNames (geonameid 281184), אותה נקודה שבה משתמשת ספריית Hebcal.',
  },
  {
    id: 'mikdash', name: 'הר הבית (מקום המקדש)', lat: 31.77803, lon: 35.23545,
    source: 'אבן השתייה שבמרכז הר הבית (מתחת לכיפת הסלע), 31.77803° צפון, 35.23545° מזרח – הנקודה המקובלת כמקום קודש הקודשים לפי הדעה הרווחת. שיטות אחרות ממקמות את המקדש מעט צפונה או דרומה; ההפרש בכיוון זניח מחוץ לירושלים.',
  },
];

const toRad = (d: number) => (d * Math.PI) / 180;
const toDeg = (r: number) => (r * 180) / Math.PI;
export const norm360 = (d: number) => ((d % 360) + 360) % 360;

export interface Geodesic { azimuth: number; distanceKm: number; method: 'vincenty' | 'sphere' }

export function sphericalBearing(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const φ1 = toRad(lat1), φ2 = toRad(lat2), Δλ = toRad(lon2 - lon1);
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return norm360(toDeg(Math.atan2(y, x)));
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371.0088;
  const dφ = toRad(lat2 - lat1), dλ = toRad(lon2 - lon1);
  const a = Math.sin(dφ / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dλ / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Vincenty inverse – initial azimuth (deg, clockwise from true north) and ellipsoidal distance. */
export function inverse(lat1: number, lon1: number, lat2: number, lon2: number): Geodesic {
  const a = 6378137.0, f = 1 / 298.257223563, b = (1 - f) * a;
  const L = toRad(lon2 - lon1);
  const U1 = Math.atan((1 - f) * Math.tan(toRad(lat1)));
  const U2 = Math.atan((1 - f) * Math.tan(toRad(lat2)));
  const sinU1 = Math.sin(U1), cosU1 = Math.cos(U1), sinU2 = Math.sin(U2), cosU2 = Math.cos(U2);
  let λ = L, λP, iter = 0;
  let sinσ = 0, cosσ = 0, σ = 0, cos2α = 0, cos2σm = 0, sinλ = 0, cosλ = 0;
  if (Math.abs(lat1 - lat2) < 1e-12 && Math.abs(lon1 - lon2) < 1e-12) return { azimuth: 0, distanceKm: 0, method: 'vincenty' };
  do {
    sinλ = Math.sin(λ); cosλ = Math.cos(λ);
    sinσ = Math.sqrt((cosU2 * sinλ) ** 2 + (cosU1 * sinU2 - sinU1 * cosU2 * cosλ) ** 2);
    if (sinσ === 0) return { azimuth: 0, distanceKm: 0, method: 'vincenty' };
    cosσ = sinU1 * sinU2 + cosU1 * cosU2 * cosλ;
    σ = Math.atan2(sinσ, cosσ);
    const sinα = (cosU1 * cosU2 * sinλ) / sinσ;
    cos2α = 1 - sinα * sinα;
    cos2σm = cos2α !== 0 ? cosσ - (2 * sinU1 * sinU2) / cos2α : 0;
    const C = (f / 16) * cos2α * (4 + f * (4 - 3 * cos2α));
    λP = λ;
    λ = L + (1 - C) * f * sinα * (σ + C * sinσ * (cos2σm + C * cosσ * (-1 + 2 * cos2σm * cos2σm)));
  } while (Math.abs(λ - λP) > 1e-12 && ++iter < 200);
  if (iter >= 200) {
    return { azimuth: sphericalBearing(lat1, lon1, lat2, lon2), distanceKm: haversineKm(lat1, lon1, lat2, lon2), method: 'sphere' };
  }
  const uSq = (cos2α * (a * a - b * b)) / (b * b);
  const A = 1 + (uSq / 16384) * (4096 + uSq * (-768 + uSq * (320 - 175 * uSq)));
  const B = (uSq / 1024) * (256 + uSq * (-128 + uSq * (74 - 47 * uSq)));
  const Δσ = B * sinσ * (cos2σm + (B / 4) * (cosσ * (-1 + 2 * cos2σm * cos2σm) - (B / 6) * cos2σm * (-3 + 4 * sinσ * sinσ) * (-3 + 4 * cos2σm * cos2σm)));
  const s = b * A * (σ - Δσ);
  const az = Math.atan2(cosU2 * sinλ, cosU1 * sinU2 - sinU1 * cosU2 * cosλ);
  return { azimuth: norm360(toDeg(az)), distanceKm: s / 1000, method: 'vincenty' };
}

/** Magnetic declination (deg, east positive) at a point for a date, or null outside the model's validity. */
export function declination(lat: number, lon: number, date = new Date()): number | null {
  try {
    const model = (geomagnetism as any).model(date);
    const p = model.point([lat, lon]);
    return Number.isFinite(p.decl) ? p.decl : null;
  } catch {
    return null;
  }
}

const DIRS16 = ['צפון', 'צפון-צפון-מזרח', 'צפון-מזרח', 'מזרח-צפון-מזרח', 'מזרח', 'מזרח-דרום-מזרח', 'דרום-מזרח', 'דרום-דרום-מזרח',
  'דרום', 'דרום-דרום-מערב', 'דרום-מערב', 'מערב-דרום-מערב', 'מערב', 'מערב-צפון-מערב', 'צפון-מערב', 'צפון-צפון-מערב'];
export function directionWords(az: number): string {
  return DIRS16[Math.round(norm360(az) / 22.5) % 16];
}

export interface PrayerDirection {
  target: Target;
  trueAzimuth: number;          // degrees from true north
  magneticAzimuth: number | null; // degrees from magnetic north (what a raw magnetic compass reads)
  declination: number | null;
  distanceKm: number;
  words: string;
  method: Geodesic['method'];
  insideTarget: boolean;        // user is (practically) at the target
}

export function prayerDirection(lat: number, lon: number, target: Target, date = new Date()): PrayerDirection {
  const g = inverse(lat, lon, target.lat, target.lon);
  const decl = declination(lat, lon, date);
  return {
    target,
    trueAzimuth: g.azimuth,
    magneticAzimuth: decl == null ? null : norm360(g.azimuth - decl),
    declination: decl,
    distanceKm: g.distanceKm,
    words: directionWords(g.azimuth),
    method: g.method,
    insideTarget: g.distanceKm < 0.15,
  };
}

/** Signed smallest angle difference a-b in (-180, 180]. */
export function angleDiff(a: number, b: number): number {
  let d = norm360(a - b);
  if (d > 180) d -= 360;
  return d;
}

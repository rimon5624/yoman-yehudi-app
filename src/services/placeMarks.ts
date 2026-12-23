// The user's own notes on places: favourite ★, "I checked – it's right" (overrides "suspect"), "not relevant" (hidden),
// and recent place searches. Kept in settings (so they are in the backup); a mark matches the same place from any
// source by id, or by kind + position within 40 m + a similar name (sources give slightly different coordinates).
import { settings, saveSettings } from '../data/store';
import type { PoI } from './places';

export interface PlaceMark { id: string; kind: string; name: string; lat: number; lon: number; address?: string; fav?: boolean; mark?: 'verified' | 'hidden'; at: number }
export interface RecentSearch { label: string; lat: number; lon: number; box?: [number, number, number, number]; country?: boolean }

const R = 6371000, rad = Math.PI / 180;
export function metres(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const norm = (s: string) => s.toLowerCase().replace(/[\u0591-\u05C7]/g, '').replace(/[^a-z0-9\u05d0-\u05ea]+/g, ' ').trim();
/** Same place under another source: equal or contained names, or at least half of the words shared. */
export function sameName(a: string, b: string): boolean {
  const x = norm(a), y = norm(b);
  if (!x || !y) return false;
  if (x === y || x.includes(y) || y.includes(x)) return true;
  const A = new Set(x.split(' ')), B = new Set(y.split(' '));
  const common = [...A].filter(w => B.has(w)).length;
  return common / Math.min(A.size, B.size) >= 0.5;
}

export function findMark(p: { id: string; kind: string; lat: number; lon: number; name?: string }, marks: PlaceMark[] = settings.value.placeMarks ?? []): PlaceMark | undefined {
  return marks.find(m => m.id === p.id) ?? marks.find(m => m.kind === p.kind && metres(m, p) <= 40 && sameName(m.name, p.name ?? ''));
}

/** Applies the user's marks: verified → not suspect; hidden places split off; favourites first. */
export function applyMarks(list: PoI[], marks: PlaceMark[] = settings.value.placeMarks ?? []): { shown: (PoI & { fav?: boolean; verified?: boolean })[]; hidden: PoI[] } {
  const shown: (PoI & { fav?: boolean; verified?: boolean })[] = [], hidden: PoI[] = [];
  for (const p of list) {
    const m = findMark(p, marks);
    if (m?.mark === 'hidden') { hidden.push(p); continue; }
    shown.push(m ? { ...p, fav: !!m.fav, verified: m.mark === 'verified', suspect: m.mark === 'verified' ? false : p.suspect } : p);
  }
  shown.sort((a, b) => Number(!!b.fav) - Number(!!a.fav));
  return { shown, hidden };
}

export async function setMark(p: PoI, change: Partial<Pick<PlaceMark, 'fav' | 'mark'>>) {
  const marks = [...(settings.value.placeMarks ?? [])];
  const cur = findMark(p, marks);
  const next: PlaceMark = { ...(cur ?? { id: p.id, kind: p.kind, name: p.name, lat: p.lat, lon: p.lon, address: p.address }), ...change, at: Date.now() };
  if (next.mark === undefined) delete next.mark;
  const keep = next.fav || next.mark;
  const out = marks.filter(m => m !== cur);
  if (keep) out.push(next);
  await saveSettings({ placeMarks: out });
}

export async function rememberSearch(r: RecentSearch) {
  const list = (settings.value.placeSearches ?? []).filter(x => x.label !== r.label);
  await saveSettings({ placeSearches: [r, ...list].slice(0, 6) });
}

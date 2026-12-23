// Free-time finder: gaps between busy intervals inside a daily window.
export interface Interval { start: number; end: number } // minutes from midnight
export interface FreeSlot { day: string; start: number; end: number }

const toMin = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + (m || 0); };
export const fmtMin = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/**
 * Free gaps of at least `minMins` minutes in [from, to] of one day, given busy intervals (any order, may overlap,
 * may extend past the window). `notBefore` (minutes) cuts the start, e.g. "now" for today; `notAfter` cuts the end
 * (e.g. candle lighting on Friday).
 */
export function freeGaps(busy: Interval[], window: { from: string; to: string }, minMins: number, notBefore = 0, notAfter = 24 * 60): Interval[] {
  const ws = Math.max(toMin(window.from), notBefore), we = Math.min(toMin(window.to), notAfter);
  if (we - ws < minMins) return [];
  const sorted = busy.map(b => ({ start: Math.max(b.start, ws), end: Math.min(b.end, we) })).filter(b => b.end > b.start).sort((a, b) => a.start - b.start);
  const out: Interval[] = [];
  let cur = ws;
  for (const b of sorted) {
    if (b.start - cur >= minMins) out.push({ start: cur, end: b.start });
    cur = Math.max(cur, b.end);
  }
  if (we - cur >= minMins) out.push({ start: cur, end: we });
  return out;
}

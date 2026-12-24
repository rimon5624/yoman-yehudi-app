// State that outlives the screen: coming back to the map or the search finds them as they were left.
// In memory only (closing the app starts fresh), and forgotten after two hours.
import { useState } from 'preact/hooks';

const MAX_MS = 2 * 3600e3;
const store = new Map<string, { v: unknown; at: number }>();

export function readKept<T>(key: string): T | undefined {
  const x = store.get(key);
  if (x && Date.now() - x.at > MAX_MS) { store.delete(key); return undefined; }
  return x?.v as T | undefined;
}
export function keep(key: string, v: unknown) { store.set(key, { v, at: Date.now() }); }

/** useState whose value is found again when the screen is opened again. */
export function useKept<T>(key: string, init: T | (() => T)): [T, (v: T | ((c: T) => T)) => void] {
  const [v, set] = useState<T>(() => { const k = readKept<{ v: T }>(key); return k ? k.v : typeof init === 'function' ? (init as () => T)() : init; });
  return [v, (n) => set(c => { const r = typeof n === 'function' ? (n as (c: T) => T)(c) : n; keep(key, { v: r }); return r; })];
}

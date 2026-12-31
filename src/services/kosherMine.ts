// The user's own side of the kosher check: saved products, photos of symbols, and what was checked and when.
// Everything stays in the app's database on the phone (and in the user's own backup file).
import { signal } from '@preact/signals';
import { getKV, setKV } from '../data/db';
import { settings } from '../data/store';
import { fold, type Item } from '../engine/kosherLists';

export type Verdict = 'yes' | 'no' | 'ask';
export interface Saved {
  id: string; name: string; code?: string; /** the user's own decision */ v: Verdict; note?: string; /** who answered */ who?: string; photo?: string;
  exp?: string; /** days before the end to remind, 0 = never */ alert: number;
  /** the record it was saved from */ src?: string; cert?: string; key?: string; sum?: string;
  /** what changed in the list since */ change?: 'renewed' | 'gone'; at: number; updatedAt: number;
}
export interface LogRow { id: string; at: number; code?: string; name: string; sum: string; found: number }
export const VERDICT: Record<Verdict, string> = { yes: 'מתאים לי', no: 'לא מתאים לי', ask: 'בבירור' };

export const saved = signal<Saved[]>([]), kosherLog = signal<LogRow[]>([]), marks = signal<Record<string, string>>({});
let ready: Promise<void> | null = null;
export const loadMine = () => ready ??= (async () => { const [a, b, c] = await Promise.all([getKV<Saved[]>('kosherMine'), getKV<LogRow[]>('kosherLog'), getKV<Record<string, string>>('kosherMarks')]); saved.value = a ?? []; kosherLog.value = b ?? []; marks.value = c ?? {}; })().catch(() => { ready = null; });
const uid = () => crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36);
const replan = () => import('./notifications').then(m => m.reschedule()).catch(() => { });

async function write(a: Saved[]) { await setKV('kosherMine', a); saved.value = a; replan(); }
export async function saveProduct(p: Omit<Saved, 'id' | 'at' | 'updatedAt'> & { id?: string; at?: number }): Promise<Saved> {
  await loadMine(); const now = Date.now(), n: Saved = { ...p, id: p.id ?? uid(), at: p.at ?? now, updatedAt: now }; await write([n, ...saved.value.filter(x => x.id !== n.id)]); return n;
}
export async function removeProduct(id: string) { await loadMine(); await write(saved.value.filter(x => x.id !== id)); }
export async function restoreProduct(p: Saved) { await loadMine(); await write([p, ...saved.value.filter(x => x.id !== p.id)]); }
export async function setMark(id: string, data: string | null) { await loadMine(); const m = { ...marks.value }; if (data) m[id] = data; else delete m[id]; await setKV('kosherMarks', m); marks.value = m; }

export const MAX_LOG = 300;
/** One row for a product and a day; checking it again moves it to the top. */
export async function logCheck(r: Omit<LogRow, 'id' | 'at'>, now = Date.now()) {
  if (!settings.value.kashrut.history) return; await loadMine(); const day = new Date(now).toDateString();
  const same = (x: LogRow) => (r.code ? x.code === r.code : !x.code && x.name === r.name) && new Date(x.at).toDateString() === day;
  const a = [{ ...r, id: uid(), at: now }, ...kosherLog.value.filter(x => !same(x))].slice(0, MAX_LOG); kosherLog.value = a; await setKV('kosherLog', a);
}
export async function clearLog(id?: string) { await loadMine(); const a = id ? kosherLog.value.filter(x => x.id !== id) : []; kosherLog.value = a; await setKV('kosherLog', a); }

/** The same product in a newer edition of the list has the same name and certifier (its number there changes). */
export const itemKey = (i: Item) => i.lines ? undefined : [i.src, fold(i.name), fold(i.alt ?? ''), fold(i.cert ?? ''), fold(i.importer ?? '')].join('|');
/** Looks the saved products up again in the lists on the phone: a renewed approval gets its new date, one that vanished is marked. */
export function refreshSaved(a: Saved[], lists: Partial<Record<string, { items: Item[] }>>): Saved[] | null {
  const want = new Map<string, Item | null>(); for (const p of a) if (p.key && p.src && lists[p.src]) want.set(p.key, null); if (!want.size) return null;
  const firsts = new Set([...want.keys()].map(k => k.split('|').slice(0, 2).join('|')));
  for (const s of new Set(a.map(p => p.src))) for (const i of (s && lists[s]?.items) || []) { if (!firsts.has(`${i.src}|${fold(i.name)}`)) continue; const k = itemKey(i)!; if (want.has(k) && (i.exp ?? '') >= (want.get(k)?.exp ?? '')) want.set(k, i); }
  let changed = false;
  const out = a.map(p => {
    if (!p.key || !want.has(p.key)) return p; const i = want.get(p.key), n: Saved = !i ? { ...p, change: 'gone' } : i.exp && i.exp > (p.exp ?? '') && i.exp > '1' ? { ...p, exp: i.exp, change: p.exp ? 'renewed' : p.change } : p.change === 'gone' ? { ...p, change: undefined } : p;
    if (n.change !== p.change || n.exp !== p.exp) { changed = true; return { ...n, updatedAt: Date.now() }; } return p;
  });
  return changed ? out : null;
}
export async function refreshAll(lists: Partial<Record<string, { items: Item[] }>>) { await loadMine(); const n = refreshSaved(saved.value, lists); if (n) await write(n); }

/** A small JPEG of a photo (nothing of the original file, such as the place it was taken, is kept). */
export async function shrink(f: Blob, max: number): Promise<string> {
  const b = await createImageBitmap(f, { imageOrientation: 'from-image' }), k = Math.min(1, max / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(b.width * k)); c.height = Math.max(1, Math.round(b.height * k));
  const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(b, 0, 0, c.width, c.height); b.close(); return c.toDataURL('image/jpeg', 0.75);
}

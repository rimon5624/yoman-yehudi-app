// IndexedDB persistence. Every mutation is written immediately (one transaction per change), so a sudden
// close never loses more than the in-flight write. Schema upgrades are additive and data-preserving.
import { openDB, type IDBPDatabase } from 'idb';

export const DB_NAME = 'yoman-yehudi';
export const DB_VERSION = 2;
/** `files`: attachments of events ({ id, name, type, size, data: base64, createdAt }) – plain JSON, so backups carry them. */
export const STORES = ['events', 'special', 'tasks', 'lists', 'categories', 'learning', 'bookmarks', 'syncQueue', 'kv', 'files'] as const;
export type StoreName = typeof STORES[number];

let dbp: Promise<IDBPDatabase> | null = null;

export function db(): Promise<IDBPDatabase> {
  if (!dbp) {
    dbp = openDB(DB_NAME, DB_VERSION, {
      upgrade(d, oldVersion) {
        // v1: initial schema. Future versions: add `if (oldVersion < N)` blocks – never drop stores.
        if (oldVersion < 1) {
          for (const s of STORES) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: s === 'kv' ? 'key' : 'id' });
        }
        if (oldVersion < 2 && !d.objectStoreNames.contains('files')) d.createObjectStore('files', { keyPath: 'id' });
      },
      blocking() { /* another tab upgraded – reload to pick up new schema */ location.reload(); },
    });
  }
  return dbp;
}

export async function getAll<T>(store: StoreName): Promise<T[]> {
  return (await db()).getAll(store) as Promise<T[]>;
}
export async function put<T>(store: StoreName, value: T): Promise<void> {
  await (await db()).put(store, value);
}
export async function del(store: StoreName, id: string): Promise<void> {
  await (await db()).delete(store, id);
}
export async function getKV<T>(key: string): Promise<T | undefined> {
  const r = await (await db()).get('kv', key);
  return r?.value as T | undefined;
}
export async function setKV<T>(key: string, value: T): Promise<void> {
  await (await db()).put('kv', { key, value });
}
export async function clearAll(): Promise<void> {
  const d = await db();
  const tx = d.transaction([...STORES], 'readwrite');
  await Promise.all(STORES.map(s => tx.objectStore(s).clear()));
  await tx.done;
}
export async function dumpAll(): Promise<Record<string, any[]>> {
  const out: Record<string, any[]> = {};
  for (const s of STORES) out[s] = await getAll(s);
  return out;
}
export async function restoreAll(data: Record<string, any[]>): Promise<void> {
  const d = await db();
  const tx = d.transaction([...STORES], 'readwrite');
  for (const s of STORES) {
    // a backup made before a store existed (e.g. attachments) leaves that store as it is
    if (!(s in data)) continue;
    const st = tx.objectStore(s);
    await st.clear();
    for (const row of data[s] ?? []) await st.put(row);
  }
  await tx.done;
}

/** Atomic bulk put + delete in one transaction. */
export async function bulk<T>(store: StoreName, puts: T[], deletes: string[]): Promise<void> {
  const d = await db();
  const tx = d.transaction(store, 'readwrite');
  const st = tx.objectStore(store);
  for (const id of deletes) await st.delete(id);
  for (const v of puts) await st.put(v);
  await tx.done;
}

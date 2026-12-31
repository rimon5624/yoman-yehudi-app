// Merge a backup from another device into this one (instead of replacing everything): items are matched by id,
// the newer version (updatedAt) wins, items only on one side are kept, and items deleted here (in the trash) are not
// brought back. Settings and the sync queue of this device stay as they are.
export interface MergeStats { added: number; updated: number; kept: number; skippedDeleted: number }
const MERGE_STORES = ['events', 'special', 'tasks', 'lists', 'categories', 'learning', 'bookmarks', 'files'] as const;

export function mergeData(local: Record<string, any[]>, incoming: Record<string, any[]>, deletedIds: Set<string>): { data: Record<string, any[]>; stats: MergeStats } {
  const stats: MergeStats = { added: 0, updated: 0, kept: 0, skippedDeleted: 0 };
  const data: Record<string, any[]> = { ...local };
  for (const s of MERGE_STORES) {
    const map = new Map<string, any>((local[s] ?? []).map(x => [x.id, x]));
    for (const x of incoming[s] ?? []) {
      if (!x?.id) continue;
      const cur = map.get(x.id);
      if (!cur) {
        if (deletedIds.has(x.id)) { stats.skippedDeleted++; continue; }
        map.set(x.id, x); stats.added++;
      } else if ((x.updatedAt ?? x.at ?? 0) > (cur.updatedAt ?? cur.at ?? 0)) { map.set(x.id, x); stats.updated++; }
      else stats.kept++;
    }
    data[s] = [...map.values()];
  }
  // products saved in the kosher check (kept under one key)
  const key = 'kosherMine', theirs = (incoming.kv ?? []).find(x => x?.key === key)?.value;
  if (Array.isArray(theirs) && theirs.length) {
    const mine = new Map<string, any>(((local.kv ?? []).find(x => x?.key === key)?.value ?? []).map((x: any) => [x.id, x]));
    for (const x of theirs) { const c = x?.id && mine.get(x.id); if (!x?.id) continue; if (!c) { mine.set(x.id, x); stats.added++; } else if ((x.updatedAt ?? 0) > (c.updatedAt ?? 0)) { mine.set(x.id, x); stats.updated++; } else stats.kept++; }
    data.kv = [...(local.kv ?? []).filter(x => x?.key !== key), { key, value: [...mine.values()] }];
  }
  return { data, stats };
}

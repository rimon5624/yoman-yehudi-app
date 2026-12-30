// Refreshes the places datasets from the project's public repository, without a new version of the app.
// Only when the places screen is open, at most once a week, and only files whose content changed.
import { digest, loadDataset, replaceDataset, writeCopy, type Dataset, type LoadedSet } from './placesData';
import { getKV, setKV } from '../data/db';

const BASE = 'https://raw.githubusercontent.com/rimon5624/yoman-yehudi-app/main/public/';
const NAMES = { osm: 'places-data.json', overture: 'places-overture.json' } as const;
export type SetName = keyof typeof NAMES;
export const REFRESH_DAYS = 7;
export type Meta = Partial<Record<SetName, { generated: string; hash: string; n: number }>>;

/** A downloaded file is used only if it is whole and plausible: a broken build must not empty the map. */
export function acceptable(ds: Dataset | null | undefined, now: number): boolean {
  return !!ds && (ds.v === 1 || ds.v === 2) && Array.isArray(ds.p) && ds.p.length > 0 && ds.p.length >= now * 0.6
    && ds.p.every(r => Array.isArray(r) && typeof r[0] === 'string' && Number.isFinite(r[1]) && Number.isFinite(r[2]) && Number.isFinite(r[3]));
}
export const isDue = (last: number | undefined, now: number) => !last || last > now || now - last >= REFRESH_DAYS * 864e5;

let running: Promise<RefreshResult> | null = null;
export interface RefreshResult { state: 'fresh' | 'same' | 'updated' | 'failed'; sets: Partial<Record<SetName, LoadedSet>> }

export function refreshPlaces(names: SetName[], force = false): Promise<RefreshResult> {
  return running ??= run(names, force).finally(() => { running = null; });
}
async function run(names: SetName[], force: boolean): Promise<RefreshResult> {
  const sets: RefreshResult['sets'] = {}; let failed = false;
  try {
    const last = await getKV<Record<string, number>>('placesChecked') ?? {};
    const due = names.filter(n => force || isDue(last[n], Date.now()));
    if (!due.length) return { state: 'fresh', sets };
    const get = async (f: string) => { const r = await fetch(BASE + f, { cache: 'no-cache', signal: AbortSignal.timeout(60000) }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };
    const meta: Meta = await get('places-meta.json');
    for (const n of due) {
      try {
        const cur = await loadDataset(n), m = meta[n];
        if (!m) throw new Error('no meta');
        if (!cur || (cur.hash !== m.hash && Date.parse(m.generated) > Date.parse(cur.generated))) {
          const ds: Dataset = await get(NAMES[n]);
          if (!acceptable(ds, cur?.all.length ?? 0) || await digest(ds) !== m.hash) throw new Error('bad file');
          await writeCopy(n, ds);
          sets[n] = await replaceDataset(n, ds);
        }
        last[n] = Date.now(); await setKV('placesChecked', last);
      } catch { failed = true; }            // the copy in the phone stays; tried again the next time the screen opens
    }
  } catch { failed = true; }
  return { state: Object.keys(sets).length ? 'updated' : failed ? 'failed' : 'same', sets };
}

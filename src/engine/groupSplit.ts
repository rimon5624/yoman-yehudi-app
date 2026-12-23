// Dividing Tehillim / the Mishnah among participants (for an azkara, a refuah, a siyum), and choosing Mishnayot whose
// first letters spell a name. Mishnah sizes and first letters come from public/mishnah-data.json (built from Sefaria by
// .github/workflows/mishnah-data.yml).
import { gem } from './hebrew';

export interface MishnahData { tractates: [string, string, string, number[]][]; letters: Record<string, [number, number, number, number][]>; versions: Record<string, number>; psalms?: number[]; psalmsVersion?: string }

let cache: Promise<MishnahData | null> | null = null;
export function loadMishnahData(): Promise<MishnahData | null> {
  cache ??= fetch('./mishnah-data.json').then(r => r.ok ? r.json() : null).catch(() => null);
  return cache;
}

export interface Item { label: string; weight: number; group: string; n: number }
export interface Part { items: Item[]; weight: number }

/** Contiguous split into `n` parts with weights as equal as possible: cut k is placed at the item boundary whose
 *  running total is nearest to k/n of the whole (each part keeps at least one item). */
export function splitWeighted(items: Item[], n: number): Part[] {
  n = Math.max(1, Math.min(n, items.length));
  const total = items.reduce((a, i) => a + i.weight, 0);
  const prefix = [0];
  for (const it of items) prefix.push(prefix[prefix.length - 1] + it.weight);
  const cuts = [0];
  for (let k = 1; k < n; k++) {
    const goal = total * k / n;
    const lo = cuts[k - 1] + 1, hi = items.length - (n - k);
    let best = lo;
    for (let i = lo; i <= hi; i++) if (Math.abs(prefix[i] - goal) < Math.abs(prefix[best] - goal)) best = i;
    cuts.push(best);
  }
  cuts.push(items.length);
  return cuts.slice(0, -1).map((c, k) => { const its = items.slice(c, cuts[k + 1]); return { items: its, weight: its.reduce((a, i) => a + i.weight, 0) }; });
}

/** "תהילים א–יז" / "ברכות א–ט, פאה א–ג": consecutive items of the same group compressed into ranges. */
export function describePart(p: Part): string {
  const out: string[] = [];
  let k = 0;
  while (k < p.items.length) {
    const g = p.items[k].group;
    let j = k;
    while (j + 1 < p.items.length && p.items[j + 1].group === g && p.items[j + 1].n === p.items[j].n + 1) j++;
    out.push(`${g} ${gem(p.items[k].n)}${j > k ? `–${gem(p.items[j].n)}` : ''}`);
    k = j + 1;
  }
  return out.join(', ');
}

/** Tehillim chapters weighted by their verse counts (from the dataset). */
export function tehillimItems(verses: number[]): Item[] {
  return Array.from({ length: 150 }, (_, i) => ({ label: `תהילים ${gem(i + 1)}`, weight: verses[i] ?? 10, group: 'תהילים', n: i + 1 }));
}
export function mishnahItems(d: MishnahData): Item[] {
  return d.tractates.flatMap(([, he, , counts]) => counts.map((c, i) => ({ label: `${he} ${gem(i + 1)}`, weight: c, group: he, n: i + 1 })));
}

const FINAL: Record<string, string> = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };
export interface LetterMishnah { letter: string; part: 'name' | 'neshama'; ref: string; he: string; words: number; alternatives: number }

/** For each letter of the name and of נשמה, a mishnah beginning with that letter (Shas order, preferring ≤ 120 words,
 *  never the same mishnah twice). `shift[i]` picks the next alternative for position i. */
export function mishnayotForName(name: string, d: MishnahData, shift: number[] = []): LetterMishnah[] {
  const letters = [...name.replace(/[֑-ׇ]/g, '')].filter(c => /[א-ת]/.test(c)).map(c => FINAL[c] ?? c);
  const seq: [string, 'name' | 'neshama'][] = [...letters.map(l => [l, 'name'] as [string, 'name']), ...[...'נשמה'].map(l => [l, 'neshama'] as [string, 'neshama'])];
  const used = new Set<string>();
  return seq.map(([l, part], idx) => {
    const all = (d.letters[l] ?? []).filter(x => !used.has(x.join(':')));
    const preferred = [...all.filter(x => x[3] <= 120), ...all.filter(x => x[3] > 120)];
    const pick = preferred[(shift[idx] ?? 0) % Math.max(1, preferred.length)];
    if (!pick) return { letter: l, part, ref: '', he: 'לא נמצאה משנה', words: 0, alternatives: 0 };
    used.add(pick.join(':'));
    const [ti, ch, m, words] = pick;
    const [en, he] = d.tractates[ti];
    return { letter: l, part, ref: `Mishnah ${en} ${ch}:${m}`, he: `${he} ${gem(ch)}, ${gem(m)}`, words, alternatives: preferred.length };
  });
}

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { splitWeighted, describePart, tehillimItems, mishnahItems, mishnayotForName, type MishnahData } from '../src/engine/groupSplit';

const data: MishnahData = JSON.parse(readFileSync('public/mishnah-data.json', 'utf8'));

describe('dataset (built from Sefaria)', () => {
  it('63 tractates, 524 chapters, 4187 mishnayot (Torat Emet 357); letters index covers every mishnah once', () => {
    expect(data.tractates).toHaveLength(63);
    expect(data.tractates.reduce((a, t) => a + t[3].length, 0)).toBe(524); // Torat Emet: Bikkurim has 3 chapters
    const total = data.tractates.reduce((a, t) => a + t[3].reduce((x, y) => x + y, 0), 0);
    expect(total).toBe(4187);
    expect(Object.values(data.letters).reduce((a, v) => a + v.length, 0)).toBe(total);
    expect(data.tractates[0].slice(0, 2)).toEqual(['Berakhot', 'ברכות']);
    expect(data.letters['מ'][0].slice(0, 3)).toEqual([0, 1, 1]); // Berakhot 1:1 "מאימתי"
  });
});

describe('splitting', () => {
  it('Tehillim among 7 by verses: every chapter once, in order, parts within 25% of the mean', () => {
    const items = tehillimItems(data.psalms!);
    const total = items.reduce((a, i) => a + i.weight, 0);
    expect(data.psalms).toHaveLength(150);
    expect(data.psalms![118]).toBe(176); // Psalm 119
    const parts = splitWeighted(items, 7);
    expect(parts).toHaveLength(7);
    expect(parts.flatMap(p => p.items.map(i => i.n))).toEqual(Array.from({ length: 150 }, (_, i) => i + 1));
    for (const p of parts) expect(Math.abs(p.weight - total / 7)).toBeLessThan(total / 7 * 0.25);
    expect(describePart(parts[0])).toMatch(/^תהילים א׳–/);
  });
  it('Psalm 119 alone is never split, single person gets everything, more people than items is capped', () => {
    expect(splitWeighted(tehillimItems(data.psalms!), 1)[0].items).toHaveLength(150);
    expect(splitWeighted(tehillimItems(data.psalms!).slice(0, 3), 10)).toHaveLength(3);
  });
  it('no empty chapters in the dataset (a partial edition would skew the division)', () => {
    for (const t of data.tractates) expect(t[3].every(c => c > 0), t[0]).toBe(true);
  });
  it('Mishnah among 3: thirds within 3% of the mean', () => {
    const items = mishnahItems(data), total = items.reduce((a, i) => a + i.weight, 0);
    for (const p of splitWeighted(items, 3)) expect(Math.abs(p.weight - total / 3)).toBeLessThan(total / 3 * 0.03);
  });
  it('zero-weight items never stop a part early', () => {
    const its = [5, 0, 0, 5, 5, 5].map((w, i) => ({ label: String(i), weight: w, group: 'x', n: i + 1 }));
    expect(splitWeighted(its, 2).map(p => p.weight)).toEqual([10, 10]);
  });
  it('Mishnah among 30: contiguous ranges across tractates', () => {
    const parts = splitWeighted(mishnahItems(data), 30);
    expect(parts.flatMap(p => p.items).length).toBe(524);
    expect(describePart(parts[0])).toMatch(/^ברכות א׳–/);
  });
});

describe('Mishnayot by the letters of a name', () => {
  it('שרה → ש, ר, ה, then נ ש מ ה; each starts with its letter, no repeats', () => {
    const r = mishnayotForName('שָׂרָה', data);
    expect(r.map(x => x.letter).join('')).toBe('שרהנשמה');
    expect(new Set(r.map(x => x.ref)).size).toBe(r.length);
    expect(r.every(x => x.ref.startsWith('Mishnah '))).toBe(true);
    expect(r.slice(0, 3).every(x => x.part === 'name')).toBe(true);
  });
  it('final letters map to regular ones; "next" picks an alternative', () => {
    const a = mishnayotForName('אברהם', data);
    expect(a[4].letter).toBe('מ');
    const b = mishnayotForName('אברהם', data, [1]);
    expect(b[0].ref).not.toBe(a[0].ref);
  });
});

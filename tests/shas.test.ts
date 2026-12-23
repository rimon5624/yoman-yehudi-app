import { describe, it, expect } from 'vitest';
import { dafOn, dafYomiProgress, goalPlan, missedDafim } from '../src/engine/shas';
describe('Daf Yomi helpers', () => {
  it('14th cycle started 5 Jan 2020 (Berachot 2) and Siyum HaShas is 7 Jun 2027', () => {
    expect(dafOn(new Date(2020, 0, 5, 12))).toMatchObject({ masechet: 'Berachot', daf: 2 });
    expect(dafOn(new Date(2027, 5, 7, 12))).toMatchObject({ masechet: 'Niddah', daf: 73 });
    expect(dafOn(new Date(2027, 5, 8, 12))).toMatchObject({ masechet: 'Berachot', daf: 2 });
  });
  it('progress for 26 Oct 2026 (Bechorot 38)', () => {
    const p = dafYomiProgress(new Date(2026, 9, 26, 12))!;
    expect(p.masechet).toBe('Bechorot');
    expect(p.daf).toBe(38);
    expect(p.cycleDay).toBe(Math.round((new Date(2026, 9, 26, 12).getTime() - new Date(2020, 0, 5, 12).getTime()) / 864e5) + 1);
    expect(p.masechetPct).toBeGreaterThan(0.5);
  });
  it('missed dafim and goal plan', () => {
    const m = missedDafim('2026-10-20', new Date(2026, 9, 26, 12), d => d === '2026-10-21');
    expect(m.length).toBe(5);
    const g = goalPlan({ fromDaf: 2, toDaf: 64, targetDate: '2026-11-25', done: [2, 3] }, new Date(2026, 9, 26, 12));
    expect(g.total).toBe(63);
    expect(g.remaining.length).toBe(61);
    expect(g.perDay).toBe(Math.ceil(61 / 31));
    expect(g.todays[0]).toBe(4);
  });
});

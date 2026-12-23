import { describe, it, expect } from 'vitest';
import { mergeData } from '../src/services/merge';

describe('merging a backup from another device', () => {
  const local = { events: [{ id: 'a', title: 'A', updatedAt: 5 }, { id: 'b', title: 'B local', updatedAt: 9 }], tasks: [], special: [], settings: [{ x: 1 }] } as any;
  const incoming = { events: [{ id: 'b', title: 'B remote', updatedAt: 7 }, { id: 'c', title: 'C', updatedAt: 3 }, { id: 'd', title: 'deleted here', updatedAt: 3 }], tasks: [{ id: 't', updatedAt: 1 }], settings: [{ x: 2 }] } as any;
  it('newer wins, new items added, deleted-here items not resurrected, settings untouched', () => {
    const { data, stats } = mergeData(local, incoming, new Set(['d']));
    expect(data.events.map((e: any) => e.title).sort()).toEqual(['A', 'B local', 'C']);
    expect(data.tasks.length).toBe(1); expect(data.settings).toEqual([{ x: 1 }]);
    expect(stats).toEqual({ added: 2, updated: 0, kept: 1, skippedDeleted: 1 });
    expect(mergeData(local, { events: [{ id: 'a', title: 'A2', updatedAt: 6 }] }, new Set()).data.events.find((e: any) => e.id === 'a').title).toBe('A2');
  });
});

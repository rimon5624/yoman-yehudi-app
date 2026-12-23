import { describe, it, expect } from 'vitest';
import { filterTiles, frequentTiles } from '../src/data/tools';

describe('More: search and frequently used', () => {
  it('finds tools by title, subtitle and keywords; every word must match; geresh ignored', () => {
    expect(filterTiles('ברכת המזון').map(t => t[0])).toContain('/prayers');
    expect(filterTiles('גיבוי').map(t => t[0])).toContain('/settings/data');
    expect(filterTiles('חבד').map(t => t[0])).toContain('/places/chabad');
    expect(filterTiles('מסעדה').map(t => t[0])).toEqual(['/places/kosher']);
    expect(filterTiles('אין כזה כלי')).toEqual([]);
    expect(filterTiles('').length).toBeGreaterThan(20);
  });
  it('frequent: used at least twice, most used first, at most 4', () => {
    const f = frequentTiles({ '/compass': 5, '/trip': 2, '/maaser': 1, '/prayers': 9, '/planner': 3, '/levana': 4 });
    expect(f.map(t => t[0])).toEqual(['/prayers', '/compass', '/levana', '/planner']);
  });
});

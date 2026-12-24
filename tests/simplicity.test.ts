import { describe, it, expect } from 'vitest';
import { overlaps } from '../src/data/overlap';
import { syncStateOf } from '../src/data/syncState';
import { TILES, GROUPS, groupTiles } from '../src/data/tools';
import { shortHome } from '../src/engine/homeOrder';
import { newEvent, DEFAULT_SETTINGS } from '../src/data/store';
import type { CalEvent } from '../src/data/types';

const ev = (id: string, date: string, a: string, b: string, p: Partial<CalEvent> = {}): CalEvent => ({ ...newEvent(date), id, title: id, startTime: a, endTime: b, endDate: date, ...p });

describe('overlap warning', () => {
  const me = ev('me', '2026-11-10', '10:00', '11:00');
  const names = (e: CalEvent, all: CalEvent[]) => overlaps(e, all).map(i => i.refId);
  it('finds events that share time, in order', () => {
    expect(names(me, [me, ev('b', '2026-11-10', '10:30', '12:00'), ev('a', '2026-11-10', '09:00', '10:15')])).toEqual(['a', 'b']);
  });
  it('touching ends, other days, all-day events and itself are fine', () => {
    expect(names(me, [me, ev('a', '2026-11-10', '09:00', '10:00'), ev('b', '2026-11-10', '11:00', '12:00'), ev('c', '2026-11-11', '10:00', '11:00'), ev('d', '2026-11-10', '00:00', '23:59', { allDay: true })])).toEqual([]);
    expect(names({ ...me, allDay: true }, [ev('a', '2026-11-10', '10:00', '11:00')])).toEqual([]);
  });
  it('sees a repeating event and one that runs past midnight', () => {
    expect(names(me, [ev('w', '2026-10-06', '10:00', '11:00', { recurrence: { freq: 'weekly', interval: 1 } as any })])).toEqual(['w']);
    expect(names(ev('n', '2026-11-11', '00:30', '01:00'), [ev('night', '2026-11-10', '23:00', '02:00', { endDate: '2026-11-11' })])).toEqual(['night']);
  });
});

it('sync state of an event', () => {
  const q = (p: any) => ({ id: 'x', target: 'device', op: 'update', eventId: 'e', attempts: 0, createdAt: 0, ...p });
  expect(syncStateOf('e', [])).toBe(null);
  expect(syncStateOf('e', [q({})])).toBe('waiting');
  expect(syncStateOf('e', [q({ failed: true })])).toBe('failed');
  expect(syncStateOf('e', [q({ op: 'delete' })])).toBe(null);
});

it('every tool is in exactly one group', () => {
  const all = GROUPS.flatMap(g => g.tools);
  expect([...all].sort()).toEqual(TILES.map(t => t[0]).sort());
  expect(groupTiles(TILES.filter(t => t[0] !== '/tahara')).flatMap(g => g.tiles)).toHaveLength(TILES.length - 1);
});

it('short home: "now", timely cards and two more; the rest is folded, nothing is lost', () => {
  const { shown, folded } = shortHome(DEFAULT_SETTINGS.home);
  expect(shown.map(w => w.id)).toContain('smartbar');
  expect(shown.filter(w => !['smartbar', 'erevShabbat', 'levana', 'weekAhead', 'omer', 'prep'].includes(w.id))).toHaveLength(2);
  expect(shown.length + folded.length).toBe(DEFAULT_SETTINGS.home.length);
});

it('numbers in inline styles get "px", except unitless properties and zero', async () => {
  const { withPx } = await import('../src/ui/px');
  expect(withPx({ marginTop: 8, lineHeight: 1.6, opacity: 0.5, zIndex: 3, border: 0, width: '10%', '--x': 2 })).toEqual({ marginTop: '8px', lineHeight: 1.6, opacity: 0.5, zIndex: 3, border: 0, width: '10%', '--x': 2 });
});

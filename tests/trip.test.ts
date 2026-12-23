import { describe, it, expect } from 'vitest';
import { tripInfo, localAt, type Trip } from '../src/engine/trip';
import { findCity } from '../src/engine/cities';
import { DEFAULT_ZMANIM_SETTINGS } from '../src/engine/zmanim';

const jlm = findCity('jerusalem')!, ny = findCity('new-york')!;
const trip = (p: Partial<Trip>): Trip => ({ id: 't', name: 'ניו יורק', place: ny, from: '2026-11-04', to: '2026-11-10', departAt: '', arriveAt: '', returnAt: '', remind: true, ...p });

describe('trip planner', () => {
  it('Shabbat times at the destination, in the destination time zone', () => {
    const r = tripInfo(trip({}), jlm, DEFAULT_ZMANIM_SETTINGS);
    const fri = r.days.find(d => d.day === '2026-11-06')!;
    const candles = fri.items.find(i => i.kind === 'candles')!.time!;
    const nyHour = +new Intl.DateTimeFormat('en-US', { hour: 'numeric', hour12: false, timeZone: 'America/New_York' }).format(candles);
    expect(nyHour).toBe(16); // NYC candle lighting early November ≈ 16:30
    expect(r.days.find(d => d.day === '2026-11-07')!.items.some(i => i.kind === 'havdalah')).toBe(true);
    expect(r.warnings[0]).toContain('יום טוב שני');
  });
  it('flags a flight that lands during Shabbat at the destination, and a departure just before Shabbat', () => {
    const r = tripInfo(trip({ departAt: '2026-11-06T09:00', arriveAt: '2026-11-06T19:30' }), jlm, DEFAULT_ZMANIM_SETTINGS);
    expect(r.warnings.some(w => w.includes('ההגעה בזמן שבת/חג בניו יורק'))).toBe(true);
    const r2 = tripInfo(trip({ departAt: '2026-11-06T15:30' }), jlm, DEFAULT_ZMANIM_SETTINGS);
    expect(r2.warnings.some(w => w.includes('היציאה פחות משעתיים לפני כניסת שבת/חג בירושלים'))).toBe(true);
    const ok = tripInfo(trip({ departAt: '2026-11-04T09:00', arriveAt: '2026-11-04T15:00' }), jlm, DEFAULT_ZMANIM_SETTINGS);
    expect(ok.warnings.filter(w => w.startsWith('⚠'))).toEqual([]);
  });
  it('local wall clock → absolute time', () => {
    expect(localAt('2026-11-06T09:00', 'America/New_York')!.toISOString()).toBe('2026-11-06T14:00:00.000Z');
    expect(localAt('', 'Asia/Jerusalem')).toBeNull();
  });
});

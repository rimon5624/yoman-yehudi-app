import { describe, it, expect } from 'vitest';
import { seasonalItems, diasporaTalUmatarEvening } from '../src/engine/seasonal';
import { findCity } from '../src/engine/cities';

const jlm = findCity('jerusalem')!, ny = findCity('new-york')!;
const year = (place: any, nusach: any, yizkor = false) => seasonalItems(new Date(2026, 8, 1, 12), 366, place, nusach, { yizkor, names: ['משה בן אברהם'] });

describe('seasonal prayer reminders', () => {
  it('Israel: tal umatar on the civil day of 6 Cheshvan 5787 (evening of 7), mashiv on Shemini Atzeret', () => {
    const it_ = year(jlm, 'ashkenaz');
    expect(it_.find(x => x.key.startsWith('tal:'))!.day).toBe('2026-10-17'); // 6 Cheshvan 5787
    expect(it_.find(x => x.key.startsWith('mashiv:'))!.day).toBe('2026-10-02'); // eve of 22 Tishrei 5787
    const pesach = it_.find(x => x.key.startsWith('morid:'))!;
    expect(pesach.day).toBe('2027-04-21'); // eve of 15 Nisan expect(pesach.title).toContain('מוריד הטל');
  });
  it('abroad: 4 / 5 December rule; Ashkenazim abroad do not say morid hatal', () => {
    expect(diasporaTalUmatarEvening(2026)).toBe('2026-12-04');
    expect(diasporaTalUmatarEvening(2027)).toBe('2027-12-05'); // 2028 is a leap year
    const a = year(ny, 'ashkenaz');
    expect(a.find(x => x.key.startsWith('tal:'))!.day).toBe('2026-12-04');
    expect(a.find(x => x.key.startsWith('morid:'))!.title).not.toContain('מוריד הטל');
    expect(year(ny, 'sephard').find(x => x.key.startsWith('morid:'))!.title).toContain('מוריד הטל');
    expect(year(ny, 'sephard').find(x => x.key.startsWith('tal:'))!.title).toContain('ברך עלינו');
  });
  it('Rosh Chodesh, Chanukah, Purim, Nisan; Chol HaMoed differs by place', () => {
    const it_ = year(jlm, 'ashkenaz');
    expect(it_.filter(x => x.key.startsWith('rc:')).length).toBeGreaterThan(15);
    expect(it_.find(x => x.key.startsWith('alhanisim:'))!.day).toBe('2026-12-05');
    expect(it_.find(x => x.key.startsWith('purim:'))!.day).toBe('2027-03-23');
    expect(it_.find(x => x.key.startsWith('ilanot:'))!.day).toBe('2027-04-08');
    expect(it_.filter(x => x.key.startsWith('chm:')).length).toBe(11); // Sukkot 16–21, Pesach 16–20
    expect(year(ny, 'ashkenaz').filter(x => x.key.startsWith('chm:')).length).toBe(9); // 17–21, 17–20
  });
  it('Yizkor: the day before, with names; four times a year; off by default', () => {
    expect(year(jlm, 'ashkenaz').some(x => x.kind === 'yizkor')).toBe(false);
    const y = year(jlm, 'ashkenaz', true).filter(x => x.kind === 'yizkor');
    expect(y.map(x => x.day)).toEqual(['2026-09-20', '2026-10-02', '2027-04-27', '2027-06-10']);
    expect(y[0].body).toContain('משה בן אברהם');
  });
});

import { describe, it, expect } from 'vitest';
import { HDate } from '@hebcal/core';
import { PRAYER_TEXTS, classifyParagraphs } from '../src/engine/prayerTexts';
import { dayStatus } from '../src/engine/inserts';
import ashk from './fixtures/birkat-ashkenaz.json';
import seph from './fixtures/birkat-sephard.json';
import edot from './fixtures/birkat-edot.json';

// Fixtures: the first 120 characters (nikud removed) of every paragraph of Sefaria's Birkat HaMazon in the three
// nusachim, captured live by tests-live/discover.live.ts (Metsudah siddur CC-BY ×2, Shaliehsaboo edition CC0).
const birkat = PRAYER_TEXTS.find(t => t.id === 'birkat')!;
const TEXTS: [string, string[]][] = [['ashkenaz', ashk], ['sephard', seph], ['edot', edot]];
const DAY = {
  weekday: new HDate(5, 9, 5787),      // Sun 15 Nov 2026
  shabbat: new HDate(11, 9, 5787),     // Sat 21 Nov 2026
  rcChanukah: new HDate(1, 10, 5787),  // Rosh Chodesh Tevet, Chanukah
  chmSukkot: new HDate(18, 7, 5787),   // Chol HaMoed Sukkot
  pesach: new HDate(15, 1, 5787),      // Pesach I
};
const at = (paras: string[], re: RegExp) => paras.findIndex(p => re.test(p));
const cls = (paras: string[], d: HDate) => classifyParagraphs(birkat, paras, dayStatus(d, true));
const onTexts = (paras: string[], d: HDate) => cls(paras, d).map((c, i) => c === 'on' ? paras[i].slice(0, 60) : '').filter(Boolean);

describe('Birkat HaMazon highlighting on real Sefaria paragraphs', () => {
  it('sanity: fixtures and sample days', () => {
    expect([ashk.length, seph.length, edot.length]).toEqual([89, 68, 59]);
    expect(DAY.shabbat.greg().getDay()).toBe(6);
    expect(DAY.weekday.greg().getDay()).toBe(0);
  });
  for (const [n, paras] of TEXTS) describe(n, () => {
    it('weekday: nothing "on"; Retzeh / Yaaleh / Al HaNisim dimmed', () => {
      expect(onTexts(paras, DAY.weekday)).toEqual([]);
      for (const re of [/^רצה והחליצנו/, /יעלה ויבא/, /^ו?על הנסים/]) expect(cls(paras, DAY.weekday)[at(paras, re)], String(re)).toBe('off');
    });
    it('Shabbat: Retzeh and "shekulo Shabbat" on, and nothing else', () => {
      const on = onTexts(paras, DAY.shabbat).join(' | ');
      expect(on).toMatch(/רצה והחליצנו/);
      expect(on).toMatch(/שכלו שבת/);
      expect(on).not.toMatch(/יעלה|הנסים|נתן שבתות/);
    });
    it('Rosh Chodesh Tevet in Chanukah: Yaaleh + RC line, Al HaNisim + Chanukah, harachaman RC; not Purim, not Pesach', () => {
      const c = cls(paras, DAY.rcChanukah);
      for (const re of [/יעלה ויבא/, /^ו?על הנסים/, /בימי מתתיה/, /יחדש עלינו את החדש/]) expect(c[at(paras, re)], `${n} ${re}`).toBe('on');
      for (const re of [/בימי מרדכי/, /^(לפסח|בפסח):/, /^רצה והחליצנו/]) expect(c[at(paras, re)], `${n} ${re}`).toBe('off');
    });
    it('Chol HaMoed Sukkot: Yaaleh with its Sukkot line on; RC line off', () => {
      const c = cls(paras, DAY.chmSukkot);
      expect(c[at(paras, /יעלה ויבא/)]).toBe('on');
      expect(c[at(paras, /^(לסכות|בסוכות|בסכות):/)]).toBe('on');
      expect(c[at(paras, /^(לר"ח|בראש חדש):/)]).toBe('off');
    });
    it('"if you forgot" blessings are never highlighted', () => {
      for (const d of Object.values(DAY)) {
        const c = cls(paras, d);
        paras.forEach((p, i) => { if (/אשר נתן שבתות|^ברוך .*שנתן$|^לשבת שבתות/.test(p)) expect(c[i], `${n} ${p.slice(0, 30)}`).toBe(''); });
      }
    });
  });
  it('Edot: Yom Tov harachaman and "lamoadim" on Pesach', () => {
    const c = cls(edot, DAY.pesach);
    expect(c[at(edot, /יגיענו למועדים/)]).toBe('on');
    expect(c[at(edot, /ינחילנו יום שכלו טוב/)]).toBe('on');
    expect(c[at(edot, /^בפסח:/)]).toBe('on');
  });
});

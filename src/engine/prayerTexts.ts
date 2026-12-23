// Prayer texts on the prayers screen: Sefaria refs per nusach (found with tests-live/discover.live.ts, verified by
// tests-live/services.live.ts) and patterns – on text without nikud – for additions said only on some days.
// Both the addition itself and its instruction line ("בשבת מוסיפים:") are matched. "If you forgot…" sections
// (skipFrom → resumeAt) are never highlighted as "said today".
import type { DayStatus } from './inserts';

export type MarkKey = 'moed' | 'shabbat' | 'yaaleh' | 'alhanisim' | 'chanukah' | 'purim' | 'rc' | 'yt' | 'sukkot' | 'rh' | 'pesach' | 'shavuot' | 'shmini' | 'yk' | 'never';
export interface PrayerMark { key: MarkKey; re: RegExp }
export interface PrayerText {
  id: string; title: string; sub: string; refs: { ashkenaz: string; sephard?: string; edot?: string }; marks: PrayerMark[];
  /** "if you forgot…" sections: not highlighted from `skipFrom` until `resumeAt` (or the end) */
  skipFrom?: RegExp; resumeAt?: RegExp;
}

const BIRKAT_MARKS: PrayerMark[] = [
  // instruction lines (several nusach spellings, with or without a colon)
  { key: 'shabbat', re: /^בשבת( (מוסיפים|אומרים|אומר))?:?$/ },
  { key: 'yaaleh', re: /^בראש חודש ובחול המועד|^בראש חודש ביום טוב|^בראש חודש ויום טוב|^בר"ח וחוה"מ/ },
  { key: 'alhanisim', re: /^בחנוכה ופורים/ },
  { key: 'chanukah', re: /^בחנוכה( אומרים)?:?$/ },
  { key: 'purim', re: /^בפורים( אומרים)?:?$/ },
  { key: 'rc', re: /^בראש חודש:?$|^בר(''|")ח:?$/ },
  { key: 'yt', re: /^ביו(''|")ט( אומר)?:?$/ },
  { key: 'rh', re: /^בראש השנה:?$|^ברה(''|")ש:?$/ },
  { key: 'sukkot', re: /^בסוכות:?$/ },
  { key: 'moed', re: /^במועדים:?$/ },
  // the additions
  { key: 'shabbat', re: /^רצה והחליצנו|ינחילנו (יום|עולם) שכלו שבת/ },
  { key: 'yaaleh', re: /יעלה ויבא|יעלה ויבוא|זכרנו (יהוה|ה') אלהינו בו לטובה/ },
  { key: 'rc', re: /^לר"ח|^בראש חדש:|יחדש עלינו את החדש/ },
  { key: 'pesach', re: /^לפסח:|^בפסח:/ },
  { key: 'shavuot', re: /^בשבועות:|^לשבועות:/ },
  { key: 'sukkot', re: /^לסכות:|^לסוכות:|^בסכות:|^בסוכות: |סכת דו?יד|סוכת דוד|בסכת עורו/ },
  { key: 'shmini', re: /^לש"ע|^לשמיני עצרת|^בשמיני עצרת:/ },
  { key: 'rh', re: /^לר"ה:|^בראש השנה: |יחדש עלינו את השנה/ },
  { key: 'yk', re: /^ילדים האוכלים/ },
  { key: 'chanukah', re: /בימי מתתיה/ },
  { key: 'purim', re: /בימי מרדכי ואסתר/ },
  { key: 'alhanisim', re: /^ועל הנסים|^על הנסים/ },
  { key: 'yt', re: /ינחילנו יום שכלו טוב/ },
  { key: 'moed', re: /יגיענו למועדים/ },
];

export const PRAYER_TEXTS: PrayerText[] = [
  { id: 'birkat', title: 'ברכת המזון', sub: 'עם התוספות של היום', marks: BIRKAT_MARKS, skipFrom: /^דיני שכחה|^שכח |^אם שכח/, resumeAt: /^ברוך אתה (יהוה|ה'),? אלהינו מלך העולם,? (\(לעד\) )?האל אבינו/,
    refs: { ashkenaz: 'Siddur Ashkenaz, Berachot, Birkat HaMazon', sephard: 'Siddur Sefard, Birchat HaMazon, Birchat HaMazon', edot: 'Siddur Edot HaMizrach, Post Meal Blessing' } },
  { id: 'meein', title: 'ברכה מעין שלוש', sub: 'על המחיה, על הגפן, על העץ', marks: [],
    refs: { ashkenaz: 'Siddur Ashkenaz, Berachot, Birkat Hanehenin, Eating, Brachot Achronot, Al Hamichyah', sephard: "Siddur Sefard, Blessings, Me'ein Shalosh", edot: 'Siddur Edot HaMizrach, Al Hamihya' } },
  { id: 'asher', title: 'אשר יצר', sub: 'ברכת אשר יצר', marks: [],
    refs: { ashkenaz: 'Siddur Ashkenaz, Weekday, Shacharit, Preparatory Prayers, Asher Yatzar' } },
  { id: 'shema', title: 'קריאת שמע שעל המיטה', sub: 'לפני השינה', marks: [],
    refs: { ashkenaz: "Siddur Ashkenaz, Weekday, Maariv, Keri'at Shema al Hamita", sephard: 'Siddur Sefard, Bedtime Shema', edot: 'Siddur Edot HaMizrach, Bedtime Shema' } },
];

export function activeMarks(s: DayStatus): Record<MarkKey, boolean> {
  return {
    shabbat: s.shabbat, yaaleh: !!(s.roshChodesh || s.yomTov || s.cholHamoed), alhanisim: s.chanukah || s.purim,
    chanukah: s.chanukah, purim: s.purim, rc: s.roshChodesh, yt: !!s.yomTov, rh: s.yomTov === 'ראש השנה',
    sukkot: s.cholHamoed === 'סוכות' || s.yomTov === 'סוכות', pesach: s.yomTov === 'פסח' || s.cholHamoed === 'פסח',
    shavuot: s.yomTov === 'שבועות', moed: !!(s.yomTov && s.yomTov !== 'ראש השנה') || !!s.cholHamoed, shmini: s.yomTov === 'שמיני עצרת' || s.yomTov === 'שמחת תורה', yk: false, never: false,
  };
}

const strip = (p: string) => p.replace(/[֑-ֽֿ-ׇ]/g, '').replace(/־/g, '-').replace(/<[^>]+>/g, '').trim();

/** For each paragraph: 'on' (said today), 'off' (an addition not said today) or '' (always said / not recognised). */
export function classifyParagraphs(t: PrayerText, paragraphs: string[], s: DayStatus): ('on' | 'off' | '')[] {
  const act = activeMarks(s);
  let skipping = false;
  return paragraphs.map(p => {
    const plain = strip(p);
    if (t.skipFrom?.test(plain)) skipping = true;
    else if (skipping && t.resumeAt?.test(plain)) skipping = false;
    if (skipping) return '';
    const m = t.marks.find(x => x.re.test(plain));
    return m ? (act[m.key] ? 'on' : 'off') : '';
  });
}

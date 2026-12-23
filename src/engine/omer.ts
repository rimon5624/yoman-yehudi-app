// Sefirat HaOmer: counting text by nusach, and which day to count now.
import { HDate, months } from '@hebcal/core';
import { dayKey, addDays } from './hebrew';

const DAYS_1_10 = ['', 'יום אחד', 'שני ימים', 'שלושה ימים', 'ארבעה ימים', 'חמישה ימים', 'שישה ימים', 'שבעה ימים', 'שמונה ימים', 'תשעה ימים', 'עשרה ימים'];
const TEENS = ['', 'אחד עשר', 'שנים עשר', 'שלושה עשר', 'ארבעה עשר', 'חמישה עשר', 'שישה עשר', 'שבעה עשר', 'שמונה עשר', 'תשעה עשר'];
const UNITS = ['', 'אחד', 'שנים', 'שלושה', 'ארבעה', 'חמישה', 'שישה', 'שבעה', 'שמונה', 'תשעה'];
const TENS = ['', '', 'עשרים', 'שלושים', 'ארבעים'];
const WEEKS = ['', 'שבוע אחד', 'שני שבועות', 'שלושה שבועות', 'ארבעה שבועות', 'חמישה שבועות', 'שישה שבועות', 'שבעה שבועות'];
const REM = ['', 'ויום אחד', 'ושני ימים', 'ושלושה ימים', 'וארבעה ימים', 'וחמישה ימים', 'ושישה ימים'];

function countWords(n: number): string {
  if (n <= 10) return DAYS_1_10[n];
  if (n < 20) return `${TEENS[n - 10]} יום`;
  const t = Math.floor(n / 10), u = n % 10;
  return u ? `${UNITS[u]} ו${TENS[t]} יום` : `${TENS[t]} יום`;
}

/** Counting formula without nikud. Ashkenaz: "...לעומר" at the end; Sephard/Edot: "...לעומר" right after the day count ("בעומר" in some customs). */
export function omerText(n: number, nusach: 'ashkenaz' | 'sephard' | 'edot'): string {
  if (n < 1 || n > 49) return '';
  const w = Math.floor(n / 7), r = n % 7;
  const weeks = w ? `שהם ${WEEKS[w]}${r ? ' ' + REM[r] : ''}` : '';
  if (nusach === 'ashkenaz') return `היום ${countWords(n)}${weeks ? ', ' + weeks : ''} לעומר`;
  const word = nusach === 'edot' ? 'לעומר' : 'בעומר';
  return `היום ${countWords(n)} ${word}${weeks ? ', ' + weeks : ''}`;
}

/** The omer day number belonging to a civil date (counted the night before), or 0. */
export function omerDayOf(date: Date): number {
  const h = new HDate(date);
  const start = new HDate(16, months.NISAN, h.getFullYear());
  const n = h.abs() - start.abs() + 1;
  return n >= 1 && n <= 49 ? n : 0;
}

/**
 * What to count right now. After sunset (`afterSunset`) we count tonight = tomorrow's day number with a blessing.
 * During the day, if last night's count was missed, one may count without a blessing.
 */
export function omerStatus(now: Date, afterSunset: boolean, counted: (dayKey: string) => boolean) {
  const todayN = omerDayOf(now);
  const tonightKey = dayKey(addDays(now, 1));
  const tonightN = afterSunset ? omerDayOf(addDays(now, 1)) : 0;
  // a whole day missed earlier → continue without a blessing
  // Only days after the first day the user logged are checked (the app may have been installed mid-Omer).
  let missedWholeDay = false;
  const cur = tonightN || todayN;
  const upto = afterSunset ? tonightN - 1 : todayN - 1;
  const keyOf = (i: number) => dayKey(addDays(now, (afterSunset ? 1 : 0) - cur + i));
  let first = 0;
  for (let i = 1; i <= upto; i++) if (counted(keyOf(i))) { first = i; break; }
  if (first) for (let i = first; i <= upto; i++) if (!counted(keyOf(i))) { missedWholeDay = true; break; }
  return {
    todayN, todayKey: dayKey(now), todayCounted: todayN ? counted(dayKey(now)) : true,
    tonightN, tonightKey, tonightCounted: tonightN ? counted(tonightKey) : true,
    missedWholeDay,
  };
}

// ---- Liturgy for the count (traditional texts, written without nikud; the Divine Name abbreviated as ה') ----
const SEFIROT = ['חסד', 'גבורה', 'תפארת', 'נצח', 'הוד', 'יסוד', 'מלכות'];
/** The sefirah attribute of the day, e.g. day 1 "חסד שבחסד", day 8 "חסד שבגבורה". */
export function omerSefirah(n: number): string {
  if (n < 1 || n > 49) return '';
  return `${SEFIROT[(n - 1) % 7]} שב${SEFIROT[Math.floor((n - 1) / 7)]}`;
}

export const OMER_BRACHA = 'ברוך אתה ה׳ אלהינו מלך העולם, אשר קדשנו במצותיו וצונו על ספירת העומר.';
export const OMER_HARACHAMAN = 'הרחמן הוא יחזיר לנו עבודת בית המקדש למקומה, במהרה בימינו, אמן סלה.';
export const OMER_LAMNATZEACH = [
  'למנצח בנגינת מזמור שיר.',
  'אלהים יחננו ויברכנו, יאר פניו אתנו סלה.',
  'לדעת בארץ דרכך, בכל גוים ישועתך.',
  'יודוך עמים אלהים, יודוך עמים כלם.',
  'ישמחו וירננו לאמים, כי תשפט עמים מישור, ולאמים בארץ תנחם סלה.',
  'יודוך עמים אלהים, יודוך עמים כלם.',
  'ארץ נתנה יבולה, יברכנו אלהים אלהינו.',
  'יברכנו אלהים, וייראו אותו כל אפסי ארץ.',
];
/** Ana Bekoach: seven lines, one per week of the Omer. */
export const OMER_ANA_BEKOACH = [
  'אנא בכח גדלת ימינך, תתיר צרורה.',
  'קבל רנת עמך, שגבנו טהרנו נורא.',
  'נא גבור, דורשי יחודך כבבת שמרם.',
  'ברכם טהרם, רחמי צדקתך תמיד גמלם.',
  'חסין קדוש, ברוב טובך נהל עדתך.',
  'יחיד גאה, לעמך פנה, זוכרי קדשתך.',
  'שועתנו קבל ושמע צעקתנו, יודע תעלומות.',
];
export const OMER_ANA_CLOSING = 'ברוך שם כבוד מלכותו לעולם ועד.';
/** The word of Ana Bekoach for the day (6 words per line; the 7th day of each week is the line as a whole). */
export function anaBekoachWord(n: number): { line: number; word: number } {
  const line = Math.floor((n - 1) / 7);
  const d = (n - 1) % 7;
  return { line, word: d < 6 ? d : -1 };
}

/** Full text block for a given day (for display / sharing / reading aloud). */
export function omerFullText(n: number, nusach: 'ashkenaz' | 'sephard' | 'edot', withBracha: boolean): string[] {
  if (n < 1 || n > 49) return [];
  return [
    ...(withBracha ? [OMER_BRACHA] : ['(סופרים בלי ברכה)']),
    omerText(n, nusach),
    OMER_HARACHAMAN,
    ...OMER_LAMNATZEACH,
    ...OMER_ANA_BEKOACH, OMER_ANA_CLOSING,
    ...(nusach !== 'ashkenaz' ? [`${omerSefirah(n)}.`] : []),
  ];
}

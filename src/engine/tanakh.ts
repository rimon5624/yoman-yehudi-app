// Tanakh books (Hebrew chapter numbering, as in Sefaria) and the "Tamnia Apei" (Psalm 119) sections by letter.
import { gem } from './hebrew';

/** [Hebrew name, Sefaria name, chapters] */
export const TANAKH: [string, string, number][] = [
  ['בראשית', 'Genesis', 50], ['שמות', 'Exodus', 40], ['ויקרא', 'Leviticus', 27], ['במדבר', 'Numbers', 36], ['דברים', 'Deuteronomy', 34],
  ['יהושע', 'Joshua', 24], ['שופטים', 'Judges', 21], ['שמואל א', 'I Samuel', 31], ['שמואל ב', 'II Samuel', 24], ['מלכים א', 'I Kings', 22], ['מלכים ב', 'II Kings', 25],
  ['ישעיהו', 'Isaiah', 66], ['ירמיהו', 'Jeremiah', 52], ['יחזקאל', 'Ezekiel', 48], ['הושע', 'Hosea', 14], ['יואל', 'Joel', 4], ['עמוס', 'Amos', 9], ['עובדיה', 'Obadiah', 1],
  ['יונה', 'Jonah', 4], ['מיכה', 'Micah', 7], ['נחום', 'Nahum', 3], ['חבקוק', 'Habakkuk', 3], ['צפניה', 'Zephaniah', 3], ['חגי', 'Haggai', 2], ['זכריה', 'Zechariah', 14], ['מלאכי', 'Malachi', 3],
  ['תהילים', 'Psalms', 150], ['משלי', 'Proverbs', 31], ['איוב', 'Job', 42], ['שיר השירים', 'Song of Songs', 8], ['רות', 'Ruth', 4], ['איכה', 'Lamentations', 5], ['קהלת', 'Ecclesiastes', 12],
  ['אסתר', 'Esther', 10], ['דניאל', 'Daniel', 12], ['עזרא', 'Ezra', 10], ['נחמיה', 'Nehemiah', 13], ['דברי הימים א', 'I Chronicles', 29], ['דברי הימים ב', 'II Chronicles', 36],
];

export const sefariaChapter = (book: string, ch: number) => `https://www.sefaria.org/${encodeURIComponent(book.replace(/ /g, '_'))}.${ch}?lang=he`;

const ALEPH_BET = 'אבגדהוזחטיכלמנסעפצקרשת';
const FINALS: Record<string, string> = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };

export interface Psalm119Section { letter: string; from: number; to: number; label: string; url: string }

/** Psalm 119 is arranged in 22 sections of 8 verses, one per letter (א = 1–8, ב = 9–16, …). */
export function psalm119Section(letter: string): Psalm119Section | null {
  const l = FINALS[letter] ?? letter;
  const i = ALEPH_BET.indexOf(l);
  if (i < 0) return null;
  const from = i * 8 + 1, to = from + 7;
  return { letter: l, from, to, label: `תהילים קי״ט, פסוקים ${gem(from)}–${gem(to)}`, url: `https://www.sefaria.org/Psalms.119.${from}-${to}?lang=he` };
}

/** Sections for the letters of a name (in order, repeats kept), followed by the letters of נשמה. */
export function tamniaApei(name: string): { name: Psalm119Section[]; neshama: Psalm119Section[] } {
  const letters = [...name.replace(/[֑-ׇ]/g, '')].filter(ch => /[א-ת]/.test(ch));
  return {
    name: letters.map(psalm119Section).filter((x): x is Psalm119Section => !!x),
    neshama: [...'נשמה'].map(psalm119Section) as Psalm119Section[],
  };
}

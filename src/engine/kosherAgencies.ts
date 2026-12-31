// Certifiers as they are named in the lists. The drawn symbols are trademarks of their owners, so none is copied here:
// a short text badge, the symbol in words, and a link. The user may add his own photo of a symbol (kept on the phone).
import { fold, type Item } from './kosherLists';
export interface Agency { id: string; /** short text for the badge */ badge: string; name: string; place: string; /** the printed symbol, in words */ mark?: string; url?: string; re: RegExp; /** not a certifier at all */ none?: boolean }
const A = (id: string, badge: string, name: string, place: string, re: RegExp, mark?: string, url?: string, none?: boolean): Agency => ({ id, badge, name, place, re, mark, url, none });
/** `re` is tested on the folded text of the "certifier" column. The order matters: the first that fits is taken. */
export const AGENCIES: Agency[] = [
  A('ou', 'OU', 'Orthodox Union', 'ארצות הברית', /^ou( [dp])?$/, 'U בתוך עיגול', 'https://oukosher.org/product-search/'),
  A('ok', 'OK', 'OK Kosher', 'ארצות הברית', /^ok( d| circle k)?$/, 'K בתוך עיגול', 'https://www.ok.org/product-search/'),
  A('stark', 'Star-K', 'ועד הכשרות של בולטימור', 'ארצות הברית', /^(star k|סטאר [kd]$)/, 'K בתוך כוכב', 'https://www.star-k.org/listings/product'),
  A('kofk', 'Kof-K', 'Kof-K', 'ארצות הברית', /^(כk|kof k)/, 'K בתוך האות כ', 'https://kof-k.org/'),
  A('crc', 'cRc', 'מועצת הרבנים של שיקגו', 'ארצות הברית', /שיקגו|chicago/, 'cRc בתוך משולש', 'https://consumer.crckosher.org/'),
  A('hisachdus', 'CRC', 'התאחדות הרבנים דארה״ב וקנדה', 'ארצות הברית', /התאחדות הרבנים/),
  A('trik', 'משולש K', 'Triangle K', 'ארצות הברית', /^משולש k|^triangle k/, 'K בתוך משולש', 'https://trianglek.org/kosher/kosher-products/'),
  A('kvh', 'KVH', 'KVH', 'ארצות הברית', /^kvh/),
  A('rcc', 'לב K', 'ועד הכשרות של לוס אנג׳לס', 'ארצות הברית', /^לב k/, 'K בתוך לב'),
  A('earth', 'EarthKosher', 'EarthKosher', 'ארצות הברית', /^earthkosher/),
  A('cor', 'COR', 'Kashruth Council of Canada', 'קנדה', /^cor\b/, 'האותיות COR', 'https://cor.ca/consumers/kosher-product-search/'),
  A('mk', 'MK מונטריאול', 'ועד העיר מונטריאול', 'קנדה', /montreal|מונטראל/, 'האותיות MK', 'https://mk.ca/companies-and-products/'),
  A('mkm', 'MK מנצ׳סטר', 'בית הדין של מנצ׳סטר', 'בריטניה', /^mk manchester|מנשסתר/, 'האותיות MK, כמו במונטריאול', 'https://www.mbd.org.uk/mk-retail-products'),
  A('klbd', 'KLBD', 'בית הדין של לונדון', 'בריטניה', /^klbd|^london beit din|^בית דין לונדון/, 'האותיות KLBD', 'https://isitkosher.uk/'),
  A('kf', 'KF', 'KF', 'בריטניה', /^kf$/, 'האותיות KF'),
  A('bir', 'BIR', 'איגוד רבנים', 'מנצ׳סטר, בריטניה', /איגוד רבנים|igud rabbonim/),
  A('kedassia', 'כדתיא', 'קדסיה', 'לונדון, בריטניה', /^כדתיא|kedassia/),
  A('kaus', 'Kosher Australia', 'Kosher Australia', 'אוסטרליה', /kosher australia|kashrut australia/),
  A('ka', 'KA', 'Kashrut Authority', 'סידני, אוסטרליה', /^ka$|^kashrut authority|סידני/, 'האותיות KA', 'https://www.ka.org.au/product-directory'),
  A('kiwi', 'Kosher Kiwi', 'Kosher Kiwi', 'ניו זילנד', /^kosher kiwi/),
  A('beityosef', 'בית יוסף', 'בד״צ בית יוסף', 'ישראל', /בית יוסף|bet yoss?ef/),
  A('eda', 'העדה החרדית', 'בד״צ העדה החרדית', 'ישראל', /העדה החרדית/),
  A('chatambb', 'חת״ס ב״ב', 'בד״צ חתם סופר בני ברק', 'ישראל', /חתם סופר בב/),
  A('chatampt', 'חת״ס פ״ת', 'חוג חתם סופר פתח תקווה', 'ישראל', /חתם סופר פת/),
  A('belz', 'בעלז', 'בד״צ מחזיקי הדת בעלז', 'ישראל', /מחזיקי הדת בעלז/),
  A('aguda', 'אגודת ישראל', 'בד״צ אגודת ישראל', 'ישראל', /אגודת ישראל/),
  A('rubin', 'רובין', 'בד״צ מהדרין, הרב רובין', 'ישראל', /הרב רובין/),
  A('yoredea', 'יורה דעה', 'בד״צ יורה דעה', 'ישראל', /יורה דעה/),
  A('landa', 'לנדא', 'הרב י.ל. לנדא, בני ברק', 'ישראל', /הרב י ל לנדא/),
  A('sheerit', 'שארית ישראל', 'בד״ץ שארית ישראל', 'ישראל', /שארית ישראל/),
  A('kehilot', 'קהילות', 'בד״ץ קהילות', 'ישראל', /^בדץ קהילות/),
  A('rabanut', 'רבנות ראשית', 'הרבנות הראשית לישראל', 'ישראל', /^הרבנות הראשית לישראל/),
  A('maor', 'מאור הכשרות', 'מאור הכשרות', 'שווייץ', /מאור הכשרות|maor hakashrut/),
  A('basel', 'בזל', 'ועד הכשרות של בזל', 'שווייץ', /ועד הכשרות בזל|basilea/, undefined, 'https://www.igb.ch/kaschrut/'),
  A('zurich', 'ציריך', 'בית דין עדת ישורון ציריך', 'שווייץ', /עדת ישורון ציריך/),
  A('eek', 'E.E.K', 'ועד הכשרות של רבני מזרח אירופה', 'אירופה', /e e k$|מזרח אירופה/),
  A('ek', 'EK', 'מרכז רבני אירופה, ועד הכשרות', 'אירופה', /^מרכז רבני אירופה/),
  A('milano', 'מילאנו', 'בית הדין של מילאנו', 'איטליה', /מילאנו הרב אברהם חזן|bet din milano|רבנות מילאנו/),
  A('bdmr', 'BDM / BDR', 'בתי הדין של מילאנו ורומא', 'איטליה', /^approvato bdm|^bet din roma/),
  A('euro', 'Euro Kosher', 'Euro Kosher', 'איטליה', /^euro kosher/),
  A('berlin', 'ברלין', 'הרב ארנברג, ברלין', 'גרמניה', /ברלין|ehrenberg berlin/),
  A('nik', 'NIK', 'הרבנות הראשית להולנד', 'הולנד', /ראשית להולנד/, 'האותיות NIK', 'https://kasjroet.nik.nl/nl'),
  A('topk', 'TOP-K', 'TOP-K', 'הולנד', /^top k/),
  A('hague', 'האג', 'בד״צ כשרות האג', 'הולנד', /כשרות האג/),
  A('antwerp', 'שומרי הדת', 'שומרי הדת, אנטוורפן', 'בלגיה', /shomre hadas|shomrei hadat|שומרי הדת/, undefined, 'https://www.shomre-hadas.be/kashrut/'),
  A('yereim', 'עדת יראים', 'עדת יראים, פריז', 'צרפת', /עדת יראים/),
  A('bdp', 'BDP', 'בית הדין של פריז', 'צרפת', /פאריז|bet din paris/, 'האותיות BDP', 'https://www.consistoire.org/'),
  A('strasbourg', 'שטרסבורג', 'בית הדין של שטרסבורג', 'צרפת', /בית דין שטרסבורג|bet din strasbourg/),
  A('russia', 'רוסיה', 'הרבנות הראשית לרוסיה', 'רוסיה', /ראשית לרוסיה/, undefined, 'https://www.kosher.ru/catalog'),
  A('warsaw', 'ורשה', 'הרב שודריך, הרב הראשי של פולין', 'פולין', /שודריך/),
  A('madrid', 'מדריד', 'הרבנות של מדריד', 'ספרד', /מדריד|madrid/),
  A('kmd', 'KMD', 'מגן דוד', 'מקסיקו', /מגן דוד/, 'האותיות KMD', 'https://www.kosher.com.mx/'),
  A('bdk', 'BDK', 'BDK', 'ברזיל', /^bdk/, 'האותיות BDK', 'http://www.bdk.com.br/'),
  A('vkc', 'VKC', 'ועד הכשרות של קולומביה', 'קולומביה', /^vkc/),
  A('uos', 'בי״ד יוהנסבורג', 'בית הדין של יוהנסבורג', 'דרום אפריקה', /יוהנסבורג|johannesburg/, undefined, 'https://www.uos.co.za/'),
  A('lab', 'בדיקת מעבדה', 'בדיקת מעבדה', 'כתוב כך ברשימה הישראלית', /^בדיקת מעבדה/, undefined, undefined, true),
];
export const agency = (id: string) => AGENCIES.find(a => a.id === id);
/** Lists whose publisher is itself the certifier of everything in them. */
const OWN: Record<string, string> = { co: 'vkc' };
const memo = new Map<string, Agency | null>();
export function agencyOf(i: Pick<Item, 'cert' | 'src' | 'lines'>): Agency | null {
  if (i.lines) return null; if (!i.cert) return agency(OWN[i.src] ?? '') ?? null;
  let a = memo.get(i.cert); if (a === undefined) { const t = fold(i.cert); a = AGENCIES.find(x => x.re.test(t)) ?? null; memo.set(i.cert, a); } return a;
}
/** The user marked this certifier (or, for a record without one, the list itself: "src:ch") as one he relies on. */
export const isMine = (i: Item, mine: string[]) => !!mine.length && (mine.includes(`src:${i.src}`) || mine.includes(agencyOf(i)?.id ?? '-'));
/** A date, a number or a whole row stands where the certifier should be: an error in the published file. */
export const badCert = (c?: string) => !!c && /\d{1,2}\/\d{1,2}\/\d{4}|^\d{4,}$|^\d+ *\|/.test(c);
const INK = ['#1d4f91', '#7a3e9d', '#0b6b5d', '#9a3412', '#8a1c4a', '#3f5b16', '#5b4a9c', '#7a5200'];
/** Always the same colour for the same certifier; it has no meaning of its own. */
export const badgeColor = (id: string) => { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; return INK[h % INK.length]; };

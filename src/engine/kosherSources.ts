// Where the kosher lists come from. Two ways only:
//  'repo'   – open data (the Chief Rabbinate's list on data.gov.il, licence "Other (Open)"): shipped with the app and refreshed weekly.
//  'direct' – a list its publisher offers for download, without a licence to pass it on: the phone downloads it from the publisher's
//             own site, for the user's own use, and it stays on the phone. The app's repository never holds a copy.
// Lists whose terms do not allow even that, or that have only a search page, are links (kosherLinks.ts).
import type { SourceInfo } from './kosherLists';

export type SrcId = 'il' | 'it' | 'co' | 'be' | 'nz' | 'cy' | 'ch' | 'lv' | 'fi' | 'cz' | 'pl';
export interface Source extends SourceInfo {
  id: SrcId; via: 'repo' | 'direct'; format: 'json' | 'csv' | 'table' | 'swiss' | 'doc';
  /** page people can open */ page: string;
  /** the file itself, as last seen; when `find` is given, the current address is looked up on `page` first */ file: string; find?: RegExp;
  mb: number; barcodes: boolean;
  /** words on the first page that prove this is the expected document, and its edition */ expect?: RegExp; edition?: RegExp;
  /** what the letters in a document mean */ legend?: string; about: string;
}
export const SOURCES: Source[] = [
  { id: 'il', country: 'ישראל', org: 'הרבנות הראשית לישראל, אישורי יבוא', kind: 'rabbinate', via: 'repo', format: 'json', page: 'https://data.gov.il/he/datasets/rabanot/mazon', file: 'kosher-il.json', mb: 1.4, barcodes: false, about: 'מוצרים וחומרי גלם מיובאים שאושרו בישראל, עם יבואן, גוף כשרות ותוקף' },
  { id: 'ch', country: 'שווייץ', org: 'קהילת בזל, רשימת Swiss Kosher', kind: 'community', via: 'direct', format: 'swiss', page: 'https://www.igb.ch/kaschrut/', file: 'https://igb.ch/wp-content/uploads/2026/05/Koscherliste.IGB_.20260106.pdf', find: /https:\/\/(?:www\.)?igb\.ch\/wp-content\/uploads\/[\w/.-]*Koscherliste[\w.-]*\.pdf/i, mb: 6, barcodes: true, notForPesach: true, expect: /Koscherliste/i, edition: /(Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember) 20\d\d/, about: 'כולל את דפי העדכון שהקהילה מפרסמת במהלך השנה' },
  { id: 'it', country: 'איטליה', org: 'איגוד רבני איטליה (ARI) והקהילות', kind: 'rabbinate', via: 'direct', format: 'json', page: 'https://www.comunitaebraicabologna.it/it/cultura/casherut/prodotti-kosher', file: 'https://www.comunitaebraicabologna.it/images/kasher/5786/kasher.json', find: /\/images\/kasher\/\d{4}\/kasher\.json/, mb: 0.4, barcodes: true, about: 'רשימת המוצרים המאושרים. העורכים מציינים שהיא לשימוש פרטי בלבד' },
  { id: 'be', country: 'בלגיה', org: 'שומרי הדת, אנטוורפן', kind: 'rabbinate', via: 'direct', format: 'csv', page: 'https://www.shomre-hadas.be/kashrut/', file: 'https://www.shomre-hadas.be/assets/kosher/products.csv', mb: 0.1, barcodes: false, about: 'מוצרים עם תעודה, תוקף וקישור לתעודה' },
  { id: 'co', country: 'קולומביה', org: 'ועד הכשרות VKC', kind: 'rabbinate', via: 'direct', format: 'csv', page: 'https://koshervkc.com/productos/', file: 'https://koshervkc.com/wp-content/uploads/kosher/productos-kosher.csv', mb: 0.2, barcodes: false, about: 'מציין גם חלב ישראל וחלב סתם' },
  { id: 'nz', country: 'ניו זילנד', org: 'Kosher Kiwi, הקהילות באוקלנד ובוולינגטון', kind: 'community', via: 'direct', format: 'csv', page: 'https://www.ahc.org.nz/kosher-kiwi', file: 'https://docs.google.com/spreadsheets/d/1f2QufFhNDAVFNMJ2GjQHltPD2UgUE-KIlI7NSXT8cOw/export?format=csv&gid=0', mb: 0.1, barcodes: false, about: 'מדריך המוצרים המקומי' },
  { id: 'cy', country: 'קפריסין', org: 'הרבנות של קפריסין', kind: 'chabad', via: 'direct', format: 'table', page: 'https://www.cypruskosher.org/kosher-list-cyprus', file: 'https://www.cypruskosher.org/kosher-list-cyprus', mb: 0.8, barcodes: false, notForPesach: true, about: 'מוצרים בסופרמרקטים המקומיים' },
  { id: 'lv', country: 'לטביה', org: 'חב״ד ריגה', kind: 'chabad', via: 'direct', format: 'doc', page: 'https://www.chabad.lv/media/pdf/1063/OxGI10635681.pdf', file: 'https://www.chabad.lv/media/pdf/1063/OxGI10635681.pdf', mb: 1.7, barcodes: false, expect: /Riga/, edition: /(January|February|March|April|May|June|July|August|September|October|November|December) 20\d\d/, about: 'מדריך המוצרים של ריגה' },
  { id: 'pl', country: 'פולין', org: 'הרב הראשי של פולין', kind: 'rabbinate', via: 'direct', format: 'doc', page: 'https://www.koszernapolska.pl/', file: 'https://www.koszernapolska.pl/_files/ugd/a8ca8a_8b9565e6e5f84b3ea478497967e8a092.pdf', find: /https:\/\/www\.koszernapolska\.pl\/_files\/ugd\/[\w]+\.pdf/, mb: 0.7, barcodes: false, allStam: true, expect: /KOSZERNYCH PRODUKT/i, edition: /(STYCZEŃ|LUTY|MARZEC|KWIECIEŃ|MAJ|CZERWIEC|LIPIEC|SIERPIEŃ|WRZESIEŃ|PAŹDZIERNIK|LISTOPAD|GRUDZIEŃ) 20\d\d/i, legend: 'P = פרווה, M = חלבי, S = כשר רק עם סמל על האריזה, BS = גם בלי סמל', about: 'הרשימה בפולנית' },
  { id: 'cz', country: 'צ׳כיה', org: 'הרבנות של פראג', kind: 'rabbinate', via: 'direct', format: 'doc', page: 'https://www.kehilaprag.cz/docs/2726-kosher_list_EN_2026_(rab_sup).pdf', file: 'https://www.kehilaprag.cz/docs/2726-kosher_list_EN_2026_(rab_sup).pdf', mb: 1.5, barcodes: false, expect: /Czech Republic/i, edition: /\b20\d\d\b/, legend: 'P = פרווה, M = חלבי', about: 'מוצרים בהשגחת הרבנות של פראג' },
  { id: 'fi', country: 'פינלנד', org: 'קהילת הלסינקי', kind: 'community', via: 'direct', format: 'doc', page: 'https://jchelsinki.fi/wp-content/uploads/2026/01/Finland-Kosher-List-2026.pdf', file: 'https://jchelsinki.fi/wp-content/uploads/2026/01/Finland-Kosher-List-2026.pdf', mb: 1.8, barcodes: false, expect: /Finland/i, edition: /(January|February|March|April|May|June|July|August|September|October|November|December) 20\d\d/, legend: 'מוצר שליד שמו מופיע גוף כשרות עם סמל כשר רק כשהסמל מודפס על האריזה', about: 'כללים ומותגים' },
];
export const sourceOf = (id: string) => SOURCES.find(s => s.id === id)!;
export const KIND_LABEL = { rabbinate: 'רבנות', community: 'קהילה', chabad: 'חב״ד' } as const;
/** Addresses may be corrected from the repository without a new version, but only to a file on the same site. */
export function safeUrl(url: unknown, was: string): string {
  try { const a = new URL(String(url)), b = new URL(was); return a.protocol === 'https:' && a.host.replace(/^www\./, '') === b.host.replace(/^www\./, '') && !a.username ? a.href : was; } catch { return was; }
}

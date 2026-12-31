// Which words in a list of ingredients call for a question. A marker, not a ruling: a certified product may contain any of these
// from a kosher source, and a text with nothing marked is not thereby kosher.
// Numbers: the tables of the Prague Rabbinate (list of 2026, pages 33-35) and of the Helsinki community (August 2025, page 2).
import { fold, distance } from './kosherLists';
export type Level = 'no' | 'ask' | 'milk' | 'pesach';
export interface Finding { key: string; label: string; level: Level; why: string; /** as written */ found: string; /** in a "may contain" sentence */ trace?: boolean; src?: string }
interface E { a: number; b: number; name: string; no?: boolean; p: number; why?: string }
const e = (a: number, b: number, name: string, p: number, no = false, why?: string): E => ({ a, b, name, p, no, why });
export const ADDITIVES: E[] = [
  e(120, 120, 'קרמין', 33, true, 'מופק מחרקים'), e(140, 141, 'כלורופיל', 33), e(153, 153, 'פחם צמחי', 33), e(160, 160, 'קרוטנואידים', 33), e(161, 161, 'קנתקסנטין', 33), e(163, 163, 'אנתוציאנינים', 33, false, 'עשוי לבוא מקליפות ענבים'),
  e(214, 215, 'אתיל פארהידרוקסיבנזואט', 33), e(234, 235, 'ניסין או נטמיצין', 33), e(253, 253, 'E253', 33), e(261, 263, 'אצטטים', 33), e(304, 304, 'אסטרים של חומצה אסקורבית', 33, false, 'חומצות שומן ממקור לא ידוע'), e(306, 309, 'טוקופרולים (ויטמין E)', 34), e(310, 312, 'גלאטים', 34),
  e(334, 337, 'חומצה טרטרית ומלחיה', 34, false, 'עשוי לבוא מיין'), e(353, 354, 'טרטרטים', 34, false, 'עשוי לבוא מיין'), e(363, 363, 'חומצה סוקצינית', 34, false, 'מהצומח או מהחי'), e(400, 405, 'אלגינטים', 34), e(418, 418, 'גומי ג׳לאן', 34),
  e(422, 422, 'גליצרין', 34, false, 'מהצומח או מהחי'), e(430, 436, 'סטארטים ופוליסורבטים', 34, false, 'עשוי לבוא מהחי'), e(442, 442, 'אמוניום פוספטידים', 34, false, 'מהצומח או מהחי'), e(445, 445, 'אסטר גליצרול', 34), e(470, 479, 'מתחלבים מחומצות שומן', 34, false, 'מהצומח או מהחי'), e(480, 492, 'נגזרות חומצה סטארית', 34, false, 'מהצומח או מהחי'), e(493, 495, 'סורביטנים', 34, false, 'סינתטי או מהחי'),
  e(542, 542, 'פוספט מעצמות', 34, true, 'מעצמות בעלי חיים'), e(570, 573, 'חומצה סטארית ומלחיה', 34, false, 'מהצומח או מהחי'), e(626, 629, 'גואנילאטים', 34, false, 'מהצומח או מהחי'), e(630, 633, 'אינוזינאטים', 35, false, 'מהצומח או מהחי, גם מבשר או מדגים'), e(634, 635, 'ריבונוקלאוטידים', 35, false, 'מהצומח או מהחי'), e(637, 637, 'אתיל מלטול', 35), e(640, 640, 'גליצין', 35, false, 'סינתטי או מהחי'), e(642, 642, 'ליזין הידרוכלוריד', 35, true, 'מעצמות בעלי חיים'),
  e(904, 904, 'שלאק', 35, true, 'הפרשה של חרק'), e(910, 910, 'E910', 35), e(912, 912, 'E912', 35), e(913, 913, 'לנולין', 35, true, 'שומן מצמר כבשים'), e(920, 921, 'ציסטאין', 35, true, 'משיער'), e(966, 966, 'לקטיטול', 35, false, 'מחלב, ולפי הרשימה אינו חלב ישראל'), e(1105, 1105, 'ליזוזים', 35, false, 'מחלבון ביצה'), e(1518, 1518, 'טריאצטין', 35, false, 'מהצומח או מהחי'),
];
const FI = (n: number) => [120, 163, 304, 354, 422, 442, 570, 640, 904, 920, 966, 1105, 1518].includes(n) || [[334, 337], [431, 436], [470, 477], [481, 483], [491, 495], [626, 635]].some(([a, b]) => n >= a && n <= b);

interface W { key: string; label: string; level: Level; why: string; /** beginnings of words (folded); "=x" the whole word only; "*x" anywhere in a word */ w: string[] }
const WORDS: W[] = [
  { key: 'pork', label: 'חזיר', level: 'no', why: 'בעל חיים לא כשר', w: ['*חזיר', 'pork', 'lard', '*schwein', '*schmalz', '=speck', '=porc', '=porcine', 'saindoux', 'maiale', 'suin', '=strutto', 'cerdo', '=tocino', 'wieprz', 'smalec', 'bacon', '=ham', 'schinken', 'jambon', 'prosciutto', '=jamon'] },
  { key: 'carmine', label: 'קרמין', level: 'no', why: 'מופק מחרקים (E120)', w: ['*קרמין', '*קוכיניל', '=carmine', '=carmin', '=carminio', '=karmin', '*karminsaure', 'cochineal', 'cochenille', 'cochinilla', 'cocciniglia', 'koszenil'] },
  { key: 'shell', label: 'פירות ים', level: 'no', why: 'לא כשרים', w: ['*שרימפס', '*חסילון', '*סרטנאים', '*קלמרי', '*צדפ', 'shrimp', 'prawn', '=crab', 'lobster', 'squid', 'calamar', 'octopus', 'mussel', 'oyster', 'crustacea', 'shellfish', '*garnele', '*krebstier', '*muschel', 'crevette', 'crustace', 'gamber', 'crostace', 'krewet', 'skorupiak'] },
  { key: 'insect', label: 'חרקים', level: 'no', why: 'לא כשרים', w: ['*insekt', 'insect', 'acheta', 'tenebrio'] },
  { key: 'shellac', label: 'שלאק', level: 'no', why: 'הפרשה של חרק (E904). הרשימות של פראג והלסינקי לא מקבלות אותו', w: ['=שלק', '=שלאק', 'shellac', 'schellack', 'gommalacca', '=szelak'] },
  { key: 'cysteine', label: 'ציסטאין', level: 'no', why: 'עשוי לבוא משיער (E920)', w: ['*ציסטאין', 'cystein', 'cistein', 'cysteine'] },
  { key: 'meat', label: 'בשר או עוף', level: 'no', why: 'רק בהשגחה', w: ['=בשר', '=עוף', '=בקר', '=הודו', 'beef', 'chicken', 'turkey', '=meat', '*fleisch', '=rind', '=huhn', '*hahnchen', '=boeuf', 'poulet', '=viande', '=manzo', '=pollo', '=carne', 'wolow', 'kurcza', '=mieso'] },
  { key: 'fat', label: 'שומן מן החי', level: 'no', why: 'רק בהשגחה', w: ['=tallow', '*talg', '=suif', 'animal fat', 'tierisch', 'graisse animale', 'grasso animale', 'grasa animal', 'tluszcz zwierz', 'שומן מן החי', 'שומן מהחי', '=sebo'] },
  { key: 'gelatin', label: 'ג׳לטין', level: 'ask', why: 'בדרך כלל מהחי. צריך הכשר', w: ['*גלטין', '*gelatin', '*zelatyn', '*gelatyn'] },
  { key: 'collagen', label: 'קולגן', level: 'ask', why: 'מהחי. צריך הכשר', w: ['*קולגן', 'collagen', '*kollagen', 'collagene', 'colageno'] },
  { key: 'rennet', label: 'אנזימים או קיבה', level: 'ask', why: 'עשויים לבוא מהחי', w: ['*אנזימ', 'rennet', 'enzym', '=lab', '=presure', 'caglio', '=cuajo', 'podpuszcz'] },
  { key: 'cheese', label: 'גבינה או מי גבינה', level: 'ask', why: 'גבינה צריכה השגחה', w: ['*גבינ', 'cheese', '*kase', 'fromage', 'formaggio', '=queso', '=ser', '=whey', '*molke', 'lactoserum', 'siero', 'suero', 'serwatk'] },
  { key: 'wine', label: 'יין או אלכוהול מענבים', level: 'ask', why: 'צריך השגחה', w: ['=יין', '=ביין', '=מיין', '=ברנדי', '=קוניאק', '=wine', '=wein', '*weinessig', '=vin', '=vino', '=wino', 'brandy', 'cognac', 'marsala', '=sherry', 'balsami', 'בלסמי'] },
  { key: 'grape', label: 'ענבים', level: 'ask', why: 'מיץ ענבים ורכיבי ענבים צריכים השגחה', w: ['*ענבים', '=ענב', 'grape', '*trauben', '=traube', '=uva', 'winogron', 'jus de raisin', 'mout de raisin'] },
  { key: 'tartar', label: 'טרטר', level: 'ask', why: 'עשוי לבוא מיין', w: ['*טרטר', 'tartar', 'tartr', '*weinstein', '*weinsaure', 'tartaric'] },
  { key: 'lyso', label: 'ליזוזים', level: 'ask', why: 'מחלבון ביצה (E1105)', w: ['*ליזוזים', 'lysozym', 'lisozim', 'lizozym'] },
  { key: 'glyc', label: 'גליצרין', level: 'ask', why: 'מהצומח או מהחי (E422)', w: ['*גליצרין', '*גליצרול', 'glycerin', 'glycerol', 'glicerin', 'glicerol', 'gliceryn'] },
  { key: 'mono', label: 'מונו ודיגליצרידים', level: 'ask', why: 'מהצומח או מהחי (E471)', w: ['*דיגליצריד', '*diglycerid', '*digliceri', '*digliceryd', '*monoglycerid'] },
  { key: 'stear', label: 'סטארט', level: 'ask', why: 'מהצומח או מהחי', w: ['*סטארט', '*סטאראט', 'stearat', 'stearic', '*stearin', 'stearyn'] },
  { key: 'emuls', label: 'מתחלב בלי פירוט', level: 'ask', why: 'עשוי לבוא מהחי', w: ['*מתחלב', 'emulsif', '*emulgator', 'emulsion', 'emulgent', 'emulgujac'] },
  { key: 'flavour', label: 'חומרי טעם', level: 'ask', why: 'המקור לא מפורט', w: ['חומרי טעם', 'חומר טעם', 'תמצית טעם', 'flavour', 'flavor', '*aroma', '=arome', '=aromes'] },
  { key: 'fish', label: 'דגים', level: 'ask', why: 'תלוי במין הדג', w: ['=דג', '=דגים', '=אנשובי', '=fish', '*fisch', 'anchov', 'sardelle', '=poisson', '=pesce', 'acciugh', '=pescado', '=ryba', '=ryby', '=caviar', '=קוויאר'] },
  { key: 'liqueur', label: 'ליקר או רום', level: 'ask', why: 'צריך בירור', w: ['=ליקר', '=רום', 'liqueur', 'likor', '=rum', '=rhum', 'liquore', '=licor'] },
  { key: 'milk', label: 'חלב', level: 'milk', why: 'המוצר חלבי', w: ['=חלב', '=החלב', '=וחלב', '=בחלב', '=מחלב', '=חמאה', '=שמנת', '*לקטוז', '*קזאין', 'milk', '*milch', '=lait', '=latte', '=leche', 'mlek', 'butter', '=beurre', '=burro', '=mantequilla', '=maslo', '=cream', '*sahne', '=creme', '=panna', '=nata', 'smietan', 'lactos', '*laktos', 'lattosio', 'casein', '*kasein', 'yogurt', '*joghurt', '=יוגורט'] },
  { key: 'grain', label: 'דגן', level: 'pesach', why: 'חשש חמץ', w: ['*חיטה', '*שעורה', '*שיבולת', '*שיפון', '*כוסמין', '*לתת', 'wheat', 'barley', '=oat', '=oats', '=rye', 'spelt', '=malt', '*weizen', '*gerste', '*hafer', '*roggen', '=ble', '=orge', '=avoine', '=grano', 'frumento', '=orzo', 'trigo', 'cebada', 'pszen', 'jeczmien'] },
];
/** Words that look like one of the above and are not. */
const NOT = /(חלב|שמנת|קרם) (קוקוס|שקדים|סויה|אורז|שיבולת שועל)|חמאת (קקאו|בוטנים|שקדים|שיאה)|(coconut|almond|soya?|oat|rice) (milk|cream)|kokos(nuss)?milch|(cocoa|cacao|peanut|almond|shea) butter|kakaobutter|(beurre|burro) de? ?(di )?cacao|manteca de cacao|maslo kakaowe|lait de (coco|soja|amande)|latte di (cocco|soia|mandorla)|leche de (coco|soja|almendra)|traubenzucker|creme? de coco/g;
const NEG = /(?:^| )(ללא|בלי|אינו מכיל|לא מכיל|no|without|ohne|sans|senza|sin|bez|not contain)(?: (?:תוספת|חומרי|added|artificial|any))? $/;
const TRACE = /עלול(ה|ים)? להכיל|עשוי(ה)? להכיל|may contain|kann (auch )?(spuren|andere)|spuren von|traces|peut contenir|puo contenere|tracce|puede contener|trazas|moze zawierac|sladowe/;

/** Letters that a camera takes for digits, only right after an E. */
const digits = (s: string) => s.replace(/[oO]/g, '0').replace(/[lI|]/g, '1').replace(/[sS]/g, '5').replace(/[Bß]/g, '8');
export function eNumbers(text: string): { n: number; raw: string; at: number }[] {
  const out: { n: number; raw: string; at: number }[] = [];
  for (const m of text.matchAll(/(?<![\p{L}\p{N}])[EeЕ€£][\s.-]{0,2}([0-9oOlI|sSB]{3,4})(?:\s?\(?([a-i]|i{1,3})\)?)?(?![\p{L}\p{N}])/gu)) if (/\d/.test(m[1])) out.push({ n: +digits(m[1]), raw: m[0].trim(), at: m.index! });
  for (const m of text.matchAll(/[([]\s*((?:\d{3,4}[a-f]?)(?:\s*[,;/&+]\s*\d{3,4}[a-f]?)*)\s*[)\]]/g)) for (const x of m[1].match(/\d{3,4}/g)!) if (+x >= 100 && +x <= 1525) out.push({ n: +x, raw: x, at: m.index! });
  // in Hebrew print the E is often read as another sign or digit: "(5120)", "(471=)"
  for (const m of text.matchAll(/[([]\s*([^\d\sA-Za-z%]?)([3568]?)(\d{3})([^\d\sA-Za-z%]?)\s*[)\]]/g)) if ((m[1] || m[2] || m[4]) && !(m[2] && m[1])) out.push({ n: +m[3], raw: m[0].replace(/[()[\]\s]/g, ''), at: m.index! });
  return out;
}
/** One misread letter at the beginning of a long word (never the first letter: "thicken" is not "chicken"). */
const near = (x: string, w: string) => x[0] === w[0] && [w.length - 1, w.length, w.length + 1].some(n => distance(x.slice(0, n), w, 1) <= 1);
export function analyse(text: string, opt: { pesach?: boolean } = {}): Finding[] {
  const out = new Map<string, Finding>(), put = (f: Finding) => { const o = out.get(f.key); if (!o || o.trace && !f.trace) out.set(f.key, f); };
  const parts = text.replace(/\s+/g, ' ').split(/(?<=[.;•])\s/), RANK = { no: 0, ask: 1, milk: 2, pesach: 3 };
  for (const part of parts) {
    for (const x of eNumbers(part)) { const a = ADDITIVES.find(q => x.n >= q.a && x.n <= q.b); if (a) put({ key: `e${x.n}`, label: `E${x.n}, ${a.name}`, level: a.no ? 'no' : 'ask', why: a.why ?? 'ברשימת הבירור', found: x.raw, src: `הרבנות של פראג, 2026, עמוד ${a.p}: ${a.no ? 'לא כשר' : 'צריך בירור'}${FI(x.n) ? '. גם ברשימה של הלסינקי' : ''}` }); }
    const t = ` ${fold(part)} `.replace(/cream of tartar/g, 'tartar').replace(NOT, m => '_'.repeat(m.length)), tr = TRACE.exec(t), toks = [...t.matchAll(/[^\s_]+/g)];
    for (const g of WORDS) {
      if (g.level === 'pesach' && !opt.pesach) continue;
      for (const w0 of g.w) {
        const any = w0[0] === '*', whole = w0[0] === '=', w = any || whole ? w0.slice(1) : w0; let at = -1, raw = '';
        if (w.includes(' ')) { at = t.indexOf(' ' + w); raw = w; }
        else { const k = toks.find(x => (whole ? x[0] === w : any ? x[0].includes(w) : x[0].startsWith(w)) && !NEG.test(t.slice(0, x.index))) ?? (w.length >= 7 ? toks.find(x => x[0].length >= 6 && near(x[0], w) && !NEG.test(t.slice(0, x.index))) : undefined); if (k) { at = k.index!; raw = k[0]; } }
        if (at < 0) continue;
        if (g.key === 'emuls' && /^\S*\s+(?:\S+\s+){0,3}?(lecit|leci|lezit|soja|soy|לציטין|e?\d{3})/.test(t.slice(at).trimStart() + ' ')) continue;
        put({ key: g.key, label: g.label, level: g.level, why: g.why, found: raw, trace: !!tr && at > tr.index }); break;
      }
    }
  }
  return [...out.values()].sort((a, b) => +!!a.trace - +!!b.trace || RANK[a.level] - RANK[b.level]);
}

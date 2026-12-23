// Holiday preparation checklists, derived from the actual calendar (IL vs diaspora, day of week).
import type { Place } from './cities';
import type { ZmanimSettings } from './zmanim';
import { computeZmanim } from './zmanim';
import { jewishRange } from './jewish';
import { dayKey, addDays, fromDayKey } from './hebrew';

export interface PrepItem { id: string; holiday: string; title: string; due: string; note?: string; time?: Date }

export function holidayPrep(from: Date, days: number, place: Place, zs: ZmanimSettings): PrepItem[] {
  const r = jewishRange(addDays(from, -1), addDays(from, days + 10), place, zs);
  const keys = [...r.keys()].sort();
  const has = (k: string, re: RegExp) => !!r.get(k)?.items.some(i => re.test(i.desc));
  const out: PrepItem[] = [];
  const add = (holiday: string, title: string, due: string, note?: string, time?: Date) => {
    out.push({ id: `${holiday}|${due}|${title}`, holiday, title, due, note, time });
  };
  const prev = (k: string, n = 1) => dayKey(addDays(fromDayKey(k), -n));
  const zman = (k: string, key: string) => computeZmanim(place, fromDayKey(k), zs).find(z => z.key === key)?.time ?? undefined;

  for (const k of keys) {
    const d = fromDayKey(k);
    // Pesach
    if (has(k, /^Erev Pesach$/)) {
      const bdika = d.getDay() === 6 ? prev(k, 2) : prev(k);
      add('פסח', 'בדיקת חמץ (בלילה, אחרי צאת הכוכבים)', bdika, d.getDay() === 6 ? 'ערב פסח חל בשבת – הבדיקה מוקדמת ליום חמישי בלילה' : undefined, zman(bdika, 'tzeit'));
      if (d.getDay() === 6) {
        add('פסח', 'שריפת חמץ (מוקדמת ליום שישי)', prev(k), undefined, zman(prev(k), 'chametzBurn'));
        add('פסח', 'סוף זמן אכילת חמץ (בשבת)', k, undefined, zman(k, 'chametzEat'));
      } else {
        add('פסח', 'סוף זמן אכילת חמץ', k, undefined, zman(k, 'chametzEat'));
        add('פסח', 'שריפת חמץ וביטול', k, undefined, zman(k, 'chametzBurn'));
      }
      add('פסח', 'מכירת חמץ (מול רב / בית הכנסת)', prev(k, 3));
      add('פסח', 'הכנות לליל הסדר: מצות, יין, מרור, חרוסת, הגדות', prev(k, 2));
      add('פסח', 'תענית בכורות / השתתפות בסיום מסכת', k);
    }
    if (has(k, /^Erev Rosh Hashana$/)) {
      add('ראש השנה', 'סימנים לליל החג (תפוח, דבש, רימון…)', prev(k));
      add('ראש השנה', 'הכנת בגדי חג, נרות ושופר', prev(k));
    }
    if (has(k, /^Erev Yom Kippur$/)) {
      add('יום כיפור', 'כפרות (לפי המנהג)', k);
      add('יום כיפור', 'סעודה מפסקת – לסיים לפני השקיעה', k, undefined, zman(k, 'sunset'));
      add('יום כיפור', 'נר נשמה ליזכור', k);
      add('יום כיפור', 'נעליים שאינן של עור, טלית, כיטל', prev(k));
    }
    if (has(k, /^Erev Sukkot$/)) {
      add('סוכות', 'בניית הסוכה וקישוטה', prev(k, 4));
      add('סוכות', 'קניית ארבעת המינים', prev(k, 3));
    }
    if (has(k, /^Chanukah: 1 Candle$/)) add('חנוכה', 'הכנת חנוכייה, שמן/נרות ופתילות', k);
    if (has(k, /^Erev Purim$/)) {
      add('פורים', 'הכנת משלוחי מנות', prev(k));
      add('פורים', 'מתנות לאביונים', k);
      add('פורים', 'מחצית השקל', k);
    }
    if (has(k, /^Erev Shavuot$/)) add('שבועות', 'קישוט הבית בירק; תכנון תיקון ליל שבועות', k);
    if (has(k, /^Erev Tish'a B'Av$/)) {
      add('תשעה באב', 'סעודה מפסקת – לסיים לפני השקיעה', k, undefined, zman(k, 'sunset'));
      add('תשעה באב', 'הכנת נעליים שאינן של עור, קינות ומגילת איכה', k);
    }
    // Yizkor days: ner neshama lit the evening before
    const yizkor = place.il ? /^(Shmini Atzeret|Pesach VII|Shavuot)$/ : /^(Shmini Atzeret|Pesach VIII|Shavuot II)$/;
    if (has(k, yizkor)) add('יזכור', 'נר נשמה ליזכור', prev(k));
    // Eruv tavshilin: a Yom Tov day on Friday (followed by Shabbat). Made on the eve of the Yom Tov sequence.
    const info = r.get(k);
    if (info?.yomTov && d.getDay() === 5) {
      let first = k;
      while (r.get(prev(first))?.yomTov) first = prev(first);
      add('עירוב תבשילין', 'עירוב תבשילין (יום טוב שחל ביום שישי)', prev(first), 'מניחים פת ותבשיל ומברכים "על מצוות עירוב"');
    }
  }
  const fromK = dayKey(from), toK = dayKey(addDays(from, days));
  const seen = new Set<string>();
  return out.filter(i => i.due >= fromK && i.due <= toK && (seen.has(i.id) ? false : (seen.add(i.id), true)))
    .sort((a, b) => a.due.localeCompare(b.due) || (a.time?.getTime() ?? 0) - (b.time?.getTime() ?? 0));
}

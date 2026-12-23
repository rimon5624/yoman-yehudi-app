// Seasonal prayer changes and other once-a-year reminders, from the real calendar (Israel vs. diaspora, nusach).
//  • משיב הרוח – from Musaf of Shemini Atzeret until Musaf of the first day of Pesach; then מוריד הטל (Israel, and
//    Sephardi / Edot HaMizrach also abroad; Ashkenazim abroad say nothing).
//  • ותן טל ומטר / ברך עלינו – Israel: from Maariv of 7 Cheshvan; abroad: from Maariv of 4 December (5 December when
//    the following civil year is a leap year; valid 1900–2099); until Mincha before Pesach.
//  • ברכת האילנות – month of Nisan. Rosh Chodesh / Chol HaMoed – יעלה ויבוא; Chanukah / Purim – על הניסים;
//    Aseret Yemei Teshuva – המלך הקדוש ושינויי הנוסח. Yizkor – the four days it is said (Ashkenazi custom).
// Verify with your rabbi / siddur; customs differ (documented in docs/LIMITATIONS.he.md).
import { HDate, months } from '@hebcal/core';
import type { Place } from './cities';
import { dayKey, addDays } from './hebrew';

export interface SeasonalItem { key: string; day: string; time: string; title: string; body: string; kind: 'prayer' | 'yizkor' | 'mitzva' }
export type Nusach = 'ashkenaz' | 'sephard' | 'edot';

/** Civil date (Y-M-D) of the evening Tal uMatar begins abroad: 4 Dec, or 5 Dec before a civil leap year. */
export function diasporaTalUmatarEvening(civilYear: number): string {
  const next = civilYear + 1;
  const leap = (next % 4 === 0 && next % 100 !== 0) || next % 400 === 0;
  return `${civilYear}-12-${leap ? '05' : '04'}`;
}

export function seasonalItems(from: Date, days: number, place: Place, nusach: Nusach, opts: { yizkor: boolean; names?: string[] } = { yizkor: false }): SeasonalItem[] {
  const out: SeasonalItem[] = [];
  const il = place.il;
  const ashk = nusach === 'ashkenaz';
  const talWord = ashk ? '"ותן טל ומטר לברכה"' : '"ברך עלינו" (במקום "ברכנו")';
  for (let i = 0; i < days; i++) {
    const g = addDays(from, i), d = dayKey(g), h = new HDate(g);
    const m = h.getMonth(), dd = h.getDate(), y = h.getFullYear();
    const add = (key: string, time: string, title: string, body: string, kind: SeasonalItem['kind'] = 'prayer') => out.push({ key: `${key}:${d}`, day: d, time, title, body, kind });
    // Shemini Atzeret – משיב הרוח
    // (on the eve, at noon – the day itself is Yom Tov, when the app sends no reminders)
    const erev = dayKey(addDays(g, -1));
    if (m === months.TISHREI && dd === 22) out.push({ key: `mashiv:${d}`, day: erev, time: '12:00', title: 'מחר מתחילים "משיב הרוח ומוריד הגשם"', body: 'מתפילת מוסף של שמיני עצרת' + (!ashk || il ? ' (במקום "מוריד הטל")' : '') + '. מי שטעה – יבדוק בסידור מתי חוזרים.', kind: 'prayer' });
    // Pesach first day – stop משיב הרוח and טל ומטר
    if (m === months.NISAN && dd === 15) out.push({ key: `morid:${d}`, day: erev, time: '12:00', kind: 'prayer', title: 'מחר מפסיקים "משיב הרוח"' + (il || !ashk ? ' ואומרים "מוריד הטל"' : ''), body: `ממוסף של יום טוב ראשון של פסח${il || !ashk ? ' אומרים "מוריד הטל"' : ' לא אומרים לא "משיב הרוח" ולא "מוריד הטל"'}. ממנחה: ${ashk ? '"ותן ברכה"' : '"ברכנו"'} במקום ${talWord}.` });
    // Tal uMatar – Israel: evening that begins 7 Cheshvan (civil day of 6 Cheshvan)
    if (il && m === months.CHESHVAN && dd === 6) add('tal', '17:00', `הערב מתחילים לשאול ${talWord}`, 'מתפילת ערבית של ליל ז׳ בחשוון.');
    if (!il && d === diasporaTalUmatarEvening(g.getFullYear())) add('tal', '17:00', `הערב מתחילים לשאול ${talWord}`, 'בחוץ לארץ – מתפילת ערבית של 4 בדצמבר (5 בדצמבר לפני שנה מעוברת).');
    // Nisan – ברכת האילנות
    if (m === months.NISAN && dd === 1) add('ilanot', '09:00', 'חודש ניסן – זמן ברכת האילנות', 'מברכים על עצי פרי מלבלבים (פעם בשנה, עדיף בתחילת החודש).', 'mitzva');
    // Rosh Chodesh – יעלה ויבוא
    if ((dd === 1 && m !== months.TISHREI) || dd === 30) add('rc', '06:30', 'ראש חודש – "יעלה ויבוא"', `בתפילה ובברכת המזון; חצי הלל ומוסף${m === months.KISLEV || (m === months.TEVET && dd <= 2) ? '. גם "על הניסים" (חנוכה)' : ''}.`);
    // Chol HaMoed
    const cholHamoed = (m === months.TISHREI && dd >= (il ? 16 : 17) && dd <= 21) /* incl. Hoshana Rabba */ || (m === months.NISAN && dd >= (il ? 16 : 17) && dd <= 20);
    if (cholHamoed) add('chm', '06:30', 'חול המועד – "יעלה ויבוא"', 'בתפילה ובברכת המזון.');
    // Chanukah, Purim – על הניסים
    if (m === months.KISLEV && dd === 25) add('alhanisim', '06:30', 'חנוכה – "על הניסים"', 'מוסיפים בתפילה ובברכת המזון כל שמונת ימי חנוכה; הלל שלם.');
    const adar = HDate.isLeapYear(y) ? months.ADAR_II : months.ADAR_I;
    if (m === adar && dd === 14) add('purim', '06:30', 'פורים – "על הניסים"', 'בתפילה ובברכת המזון (בירושלים – בשושן פורים, ט״ו באדר).');
    // Aseret Yemei Teshuva
    if (m === months.TISHREI && dd === 3) add('ayt', '06:30', 'עשרת ימי תשובה – שינויי נוסח', '"המלך הקדוש", "המלך המשפט", "זכרנו לחיים", "מי כמוך", "וכתוב לחיים", "בספר חיים" ו"עושה השלום" – עד יום כיפור.');
    // Yizkor (evening before at 12:00: light a yahrzeit candle before the holiday)
    if (opts.yizkor) {
      const yz = (m === months.TISHREI && (dd === 10 || dd === 22)) || (m === months.NISAN && dd === (il ? 21 : 22)) || (m === months.SIVAN && dd === (il ? 6 : 7));
      if (yz) {
        const prev = dayKey(addDays(g, -1));
        out.push({ key: `yizkor:${d}`, day: prev, time: '12:00', title: 'מחר אומרים יזכור', body: `להדליק נר נשמה לפני כניסת החג${opts.names?.length ? ' – לזכר ' + opts.names.join(', ') : ''}. נהוג לתת צדקה לעילוי הנשמה.`, kind: 'yizkor' });
      }
    }
  }
  return out;
}

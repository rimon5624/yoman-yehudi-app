// What to add / change in the prayers and blessings on a given Hebrew day (Israel vs. diaspora, nusach).
// Computed from the Hebrew date itself; fasts come from @hebcal/core (they move when they fall on Shabbat).
// Sources: Shulchan Aruch OC 114 (משיב הרוח), 117 (טל ומטר), 188 (רצה/יעלה ויבוא בברכת המזון), 208 (מעין שלוש),
// 422 (יעלה ויבוא בתפילה), 582 (עשרת ימי תשובה), 682/693 (על הנסים), 565 (עננו), 422/488/644/683 (הלל).
// Customs differ – the screen says so and points to the siddur / rabbi.
import { HDate, HebrewCalendar, flags } from '@hebcal/core';
import { diasporaTalUmatarEvening, type Nusach } from './seasonal';
import { dayKey } from './hebrew';

const { NISAN, IYYAR, SIVAN, TISHREI, CHESHVAN, KISLEV, TEVET, ADAR_I, ADAR_II } = { NISAN: 1, IYYAR: 2, SIVAN: 3, TISHREI: 7, CHESHVAN: 8, KISLEV: 9, TEVET: 10, ADAR_I: 12, ADAR_II: 13 };

export interface DayStatus {
  shabbat: boolean;
  roshChodesh: boolean;
  yomTov: string | null;        // name when the day is Yom Tov (incl. Rosh Hashana)
  cholHamoed: string | null;    // 'פסח' | 'סוכות'
  chanukah: boolean;
  purim: boolean;               // 14 Adar, or 15 in Jerusalem (walled city)
  fast: string | null;          // fast day name (not Yom Kippur)
  yomKippur: boolean;
  aseret: boolean;              // 1–10 Tishrei
}

export function dayStatus(hd: HDate, il: boolean, walled = false): DayStatus {
  const m = hd.getMonth(), d = hd.getDate(), y = hd.getFullYear();
  const civil = hd.greg();
  const shabbat = civil.getDay() === 6;
  const roshChodesh = (d === 30) || (d === 1 && m !== TISHREI);
  let yomTov: string | null = null, cholHamoed: string | null = null;
  if (m === TISHREI && (d === 1 || d === 2)) yomTov = 'ראש השנה';
  if (m === TISHREI && d === 15) yomTov = 'סוכות';
  if (m === TISHREI && d === 16 && !il) yomTov = 'סוכות';
  if (m === TISHREI && d === 22) yomTov = 'שמיני עצרת';
  if (m === TISHREI && d === 23 && !il) yomTov = 'שמחת תורה';
  if (m === TISHREI && d >= (il ? 16 : 17) && d <= 21) cholHamoed = 'סוכות';
  if (m === NISAN && (d === 15 || d === 21)) yomTov = 'פסח';
  if (m === NISAN && (d === 16 || d === 22) && !il) yomTov = 'פסח';
  if (m === NISAN && d >= (il ? 16 : 17) && d <= 20) cholHamoed = 'פסח';
  if (m === SIVAN && (d === 6 || (d === 7 && !il))) yomTov = 'שבועות';
  const kislevDays = HDate.daysInMonth(KISLEV, y);
  const chanukah = (m === KISLEV && d >= 25) || (m === TEVET && d <= (kislevDays === 30 ? 2 : 3));
  const adar = HDate.isLeapYear(y) ? ADAR_II : ADAR_I;
  const purim = m === adar && d === (walled ? 15 : 14);
  let fast: string | null = null;
  for (const ev of HebrewCalendar.getHolidaysOnDate(hd, il) ?? []) {
    const f = ev.getFlags();
    if ((f & (flags.MINOR_FAST | flags.MAJOR_FAST)) && !/Yom Kippur/.test(ev.getDesc())) fast = ev.render('he').replace(/[֑-ׇ]/g, '');
  }
  return { shabbat, roshChodesh, yomTov, cholHamoed, chanukah, purim, fast, yomKippur: m === TISHREI && d === 10, aseret: m === TISHREI && d <= 10 };
}

export interface Insert { where: string; what: string; note?: string }
export interface DayInserts { status: DayStatus; amidah: Insert[]; birkat: Insert[]; meein: Insert[]; hallel: string | null; summary: string }

/** Prayer/blessing additions for Hebrew day `hd`. `civilEveOf` (optional) is the civil date whose evening starts hd. */
export function dayInserts(hd: HDate, opts: { il: boolean; nusach: Nusach; walled?: boolean }): DayInserts {
  const { il, nusach } = opts;
  const s = dayStatus(hd, il, opts.walled);
  const m = hd.getMonth(), d = hd.getDate();
  const ashk = nusach === 'ashkenaz';
  const amidah: Insert[] = [], birkat: Insert[] = [], meein: Insert[] = [];

  // --- Amidah: rain / dew
  const winter = (m === TISHREI && d >= 22) || m === CHESHVAN || m === KISLEV || m === TEVET || m === 11 || m === ADAR_I || m === ADAR_II || (m === NISAN && d <= 15);
  if (m === TISHREI && d === 22) amidah.push({ where: 'גבורות', what: 'משיב הרוח ומוריד הגשם', note: 'מתחילים במוסף של שמיני עצרת (בשחרית עדיין לא)' });
  else if (m === NISAN && d === 15) amidah.push({ where: 'גבורות', what: il || !ashk ? 'מוריד הטל' : 'בלי משיב הרוח (מנהג אשכנז בחו״ל)', note: 'משמוסף של יום א׳ של פסח (בשחרית עדיין "משיב הרוח")' });
  else if (winter) amidah.push({ where: 'גבורות', what: 'משיב הרוח ומוריד הגשם' });
  else if (il || !ashk) amidah.push({ where: 'גבורות', what: 'מוריד הטל' });

  // --- Amidah: tal umatar (weekday amidah only)
  if (!s.shabbat && !s.yomTov) {
    // the Hebrew day began on the evening of the previous civil day (its Maariv belongs to it)
    const civil = hd.greg();
    const eve = dayKey(new Date(civil.getFullYear(), civil.getMonth(), civil.getDate() - 1, 12));
    const summer = (m === NISAN && d > 14) || (m >= IYYAR && m <= 6);
    const fallYear = new HDate(1, TISHREI, hd.getFullYear()).greg().getFullYear();
    const rainy = !summer && (il
      ? !(m === TISHREI || (m === CHESHVAN && d < 7))
      : eve >= diasporaTalUmatarEvening(fallYear));
    if (rainy) amidah.push({ where: 'ברכת השנים', what: ashk ? 'ותן טל ומטר לברכה' : 'ברך עלינו (נוסח החורף)', note: m === NISAN && d === 14 ? 'עד מנחה של ערב פסח (כולל)' : undefined });
    else amidah.push({ where: 'ברכת השנים', what: ashk ? 'ותן ברכה' : 'ברכנו (נוסח הקיץ)' });
  }
  if (s.aseret) amidah.push({ where: 'כל העמידה', what: 'עשרת ימי תשובה: זכרנו לחיים, מי כמוך, המלך הקדוש, המלך המשפט, וכתוב, ובספר חיים', note: 'שכח "המלך הקדוש" או "המלך המשפט" – בדוק בסידור מתי חוזרים' });
  if (s.roshChodesh || s.cholHamoed) amidah.push({ where: 'רצה', what: `יעלה ויבוא (${s.cholHamoed ? 'חול המועד ' + s.cholHamoed : 'ראש חודש'})`, note: 'שכח בשחרית או במנחה – חוזר לרצה (בערבית של ראש חודש – אינו חוזר)' });
  if (s.chanukah || s.purim) amidah.push({ where: 'מודים', what: `על הנסים (${s.chanukah ? 'חנוכה' : 'פורים'})`, note: 'שכח – אינו חוזר' });
  if (s.fast) amidah.push({ where: 'שומע תפילה', what: `עננו (${s.fast})`, note: 'ביחיד – בשומע תפילה; הש״ץ – ברכה בפני עצמה. מנהג אשכנז: היחיד אומר רק במנחה – לפי מנהגך' });
  if (s.fast && /באב/.test(s.fast)) amidah.push({ where: 'בונה ירושלים', what: 'נחם (במנחה)' });

  // --- Hallel
  let hallel: string | null = null;
  if (s.yomTov && !(m === NISAN && d >= 21) && !(m === TISHREI && d <= 2)) hallel = 'הלל שלם';
  if (s.yomTov === 'פסח' && d >= 21) hallel = 'חצי הלל';
  if (s.cholHamoed === 'סוכות') hallel = 'הלל שלם';
  if (s.cholHamoed === 'פסח') hallel = 'חצי הלל';
  if (s.chanukah) hallel = 'הלל שלם';
  if (s.roshChodesh && !s.chanukah) hallel = hallel ?? 'חצי הלל';
  if (m === TISHREI && d <= 2) hallel = null;   // Rosh Hashana: no Hallel

  // --- Birkat HaMazon
  if (s.shabbat) birkat.push({ where: 'בונה ירושלים', what: 'רצה והחליצנו', note: 'שכח – יש "ברוך... שנתן שבתות" לפני הטוב והמטיב; בדוק בסידור' });
  const yv = s.yomTov ? s.yomTov : s.cholHamoed ? `חול המועד ${s.cholHamoed}` : s.roshChodesh ? 'ראש חודש' : null;
  if (yv) birkat.push({ where: 'בונה ירושלים', what: `יעלה ויבוא (${yv})` });
  if (s.chanukah || s.purim) birkat.push({ where: 'נודה לך', what: `על הנסים (${s.chanukah ? 'חנוכה' : 'פורים'})`, note: 'שכח – אומר "הרחמן הוא יעשה לנו נסים..." בהרחמן' });
  const harach: string[] = [];
  if (s.shabbat) harach.push('הרחמן הוא ינחילנו יום שכולו שבת');
  if (s.yomTov) harach.push('הרחמן הוא ינחילנו יום שכולו טוב');
  if (s.roshChodesh) harach.push('הרחמן הוא יחדש עלינו את החודש הזה');
  if (s.cholHamoed === 'סוכות' || s.yomTov === 'סוכות' || (m === TISHREI && d >= 15 && d <= 21)) harach.push('הרחמן הוא יקים לנו את סוכת דוד הנופלת');
  if (m === TISHREI && d <= 2) harach.push('הרחמן הוא יחדש עלינו את השנה הזאת');
  if (harach.length) birkat.push({ where: 'הרחמן', what: harach.join(' · ') });
  if (ashk && (s.shabbat || s.yomTov || s.roshChodesh || s.cholHamoed)) birkat.push({ where: 'סוף ברכת המזון', what: 'מגדול (במקום "מגדיל")' });

  // --- Me'ein Shalosh (על המחיה / על הגפן / על העץ)
  if (s.shabbat) meein.push({ where: 'לפני "כי אתה ה׳ טוב"', what: 'ורצה והחליצנו ביום השבת הזה' });
  if (yv) meein.push({ where: 'לפני "כי אתה ה׳ טוב"', what: `וזכרנו לטובה ביום ${yv.replace('חול המועד ', '')} הזה` });

  const tags = [s.shabbat && 'שבת', s.yomTov, s.cholHamoed && `חול המועד ${s.cholHamoed}`, s.roshChodesh && 'ראש חודש', s.chanukah && 'חנוכה', s.purim && 'פורים', s.fast, s.aseret && 'עשרת ימי תשובה'].filter(Boolean) as string[];
  return { status: s, amidah, birkat, meein, hallel, summary: tags.length ? tags.join(' · ') : 'יום חול' };
}

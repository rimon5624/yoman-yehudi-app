// Pure notification planner – decides WHAT to notify and WHEN. Delivery is handled by notifications.ts.
import type { CalEvent, Task, SpecialDate, Settings } from '../data/types';
import type { Place } from '../engine/cities';
import { eventInstances, at } from '../data/agenda';
import { occurrencesBetween } from '../engine/anniversary';
import { jewishRange } from '../engine/jewish';
import { computeZmanim, getSunset } from '../engine/zmanim';
import { dayKey, addDays, fromDayKey } from '../engine/hebrew';
import { learningFor } from '../engine/learning';
import { expand } from '../engine/recurrence';
import { omerDayOf, omerText, omerSefirah } from '../engine/omer';
import { holidayPrep } from '../engine/prep';
import { weekSummary, summaryDay } from './weekSummary';
import { daySummary } from './daySummary';
import { HDate } from '@hebcal/core';
import { calcTahara, DEFAULT_TAHARA } from '../engine/tahara';
import { levana } from '../engine/extras';
import { seasonalItems } from '../engine/seasonal';
import { tripInfo, localAt } from '../engine/trip';
import { shulTimesFor } from '../engine/shul';

export type Channel = 'events' | 'tasks' | 'special' | 'shabbat' | 'learning' | 'zmanim' | 'quiet';
export interface Planned { key: string; at: Date; title: string; body: string; channel: Channel; route: string; action?: 'prayer'; meta?: Record<string, string> }

function hashId(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return Math.abs(h | 0) % 2147483000 + 1;
}
/** Ids from here up belong to snoozed reminders, which a new plan leaves alone. */
export const SNOOZE_BASE = 1_000_000_000;
/** Planned reminders stay below the snoozed ones. (Until 1.5.77 about half of them landed above the line, were taken for
 *  snoozed ones and were never cancelled – a reminder of a deleted event could still arrive.) */
export const notificationId = (key: string) => hashId(key) % (SNOOZE_BASE - 1) + 1;
export const oldNotificationId = hashId;

function inQuiet(d: Date, start: string, end: string): boolean {
  if (!start || !end || start === end) return false;
  const m = d.getHours() * 60 + d.getMinutes();
  const [sh, sm] = start.split(':').map(Number), [eh, em] = end.split(':').map(Number);
  const a = sh * 60 + sm, b = eh * 60 + em;
  return a < b ? m >= a && m < b : m >= a || m < b;
}

export interface PlanInput { events: CalEvent[]; tasks: Task[]; specials: SpecialDate[]; settings: Settings; place: Place; categories?: any[]; omerCounted?: (dayKey: string) => boolean; kosher?: import('./kosherMine').Saved[] }

/** The plan reaches two months ahead, so reminders go on when the app is not opened for weeks. Android allows an app
 *  about 500 alarms; the rest is left for snoozed reminders. */
export const HORIZON_DAYS = 60;
export const MAX_PLANNED = 400;
export function planNotifications(inp: PlanInput, now: Date, horizonDays = HORIZON_DAYS, max = MAX_PLANNED): Planned[] {
  const s = inp.settings, n = s.notifications;
  if (!n.enabled) return [];
  const out: Planned[] = [];
  const from = dayKey(now), to = dayKey(addDays(now, horizonDays));
  const push = (p: Planned) => { if (p.at.getTime() > now.getTime() + 5000 && p.at.getTime() < now.getTime() + horizonDays * 864e5) out.push(p); };
  const t2 = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const fmtPlace = (d: Date) => { try { return new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: inp.place.tz }).format(d); } catch { return t2(d); } };

  if (n.events) {
    const lookFrom = dayKey(addDays(now, -1));
    for (const i of eventInstances(inp.events, lookFrom, to, [])) {
      const e = inp.events.find(x => x.id === i.refId)!;
      if (i.day !== i.occurrence) continue; // only the first day of multi-day spans
      const start = i.start ?? at(i.day, '09:00');
      for (const m of e.alerts) {
        push({ key: `ev:${e.id}:${i.occurrence}:${m}`, at: new Date(start.getTime() - m * 60000), title: e.isPrivate ? 'אירוע פרטי' : i.title || 'אירוע',
          body: e.isPrivate ? 'יש לך אירוע' : `${i.allDay ? 'כל היום' : t2(start)}${i.sub ? ' · ' + i.sub : ''}${m ? ` (בעוד ${m >= 1440 ? Math.round(m / 1440) + ' ימים' : m >= 60 ? m / 60 + ' שעות' : m + ' דקות'})` : ''}`,
          channel: 'events', route: `/event/${e.id}?occ=${i.occurrence}` });
      }
    }
  }
  if (n.tasks) {
    for (const t of inp.tasks) {
      if (t.done || t.archived || !t.dueDate) continue;
      const due = at(t.dueDate, t.dueTime || '09:00');
      for (const m of t.alerts) push({ key: `tk:${t.id}:${t.dueDate}:${m}`, at: new Date(due.getTime() - m * 60000), title: `משימה: ${t.title}`, body: t.dueTime ? `יעד: ${t.dueTime}` : 'יעד: היום', channel: 'tasks', route: `/task/${t.id}` });
      if (t.repeatAlertMins > 0) {
        let k = Math.max(due.getTime(), now.getTime());
        // align repeats to the due time grid
        k = due.getTime() + Math.ceil((k - due.getTime()) / (t.repeatAlertMins * 60000)) * t.repeatAlertMins * 60000;
        for (let c = 0; c < 6; c++, k += t.repeatAlertMins * 60000) push({ key: `tkr:${t.id}:${k}`, at: new Date(k), title: `משימה באיחור: ${t.title}`, body: 'המשימה עדיין פתוחה', channel: 'tasks', route: `/task/${t.id}` });
      }
    }
  }
  if (n.special) {
    for (const sp of inp.specials) {
      if (sp.archived || sp.disabled) continue;
      for (const o of occurrencesBetween(sp, from, dayKey(addDays(now, horizonDays + 31)))) {
        for (const d of sp.alertDaysBefore) {
          const when = d === 0 && sp.kind === 'yahrzeit' ? (getSunset(inp.place, addDays(fromDayKey(o.date), -1), s.zmanim) ?? at(o.date, '08:00')) : at(dayKey(addDays(fromDayKey(o.date), -d)), '08:00');
          const label = sp.kind === 'birthday' ? `יום הולדת ${o.years} ל${sp.name}` : sp.kind === 'anniversary' ? `${o.years} שנות נישואין – ${sp.name}` : sp.kind === 'yahrzeit' ? `אזכרה – ${sp.name}` : sp.name;
          push({ key: `sp:${sp.id}:${o.date}:${d}`, at: when, title: label + (o.which && o.which !== 'both' ? (o.which === 'heb' ? ' (תאריך עברי)' : ' (תאריך לועזי)') : ''), body: d === 0 ? (sp.kind === 'yahrzeit' ? 'האזכרה מתחילה הערב בשקיעה' : 'היום!') : d === 1 ? 'מחר' : `בעוד ${d} ימים`, channel: 'special', route: sp.kind === 'yahrzeit' ? `/azkara/${sp.id}?date=${o.date}` : `/special/${sp.id}` });
        }
      }
    }
  }
  if (n.shabbat || n.fasts) {
    const r = jewishRange(now, addDays(now, horizonDays), inp.place, s.zmanim);
    for (const [day, v] of r) {
      for (const i of v.items) {
        if (n.shabbat && i.timeKind === 'candles' && i.time) {
          if (n.shabbatMinsBefore) push({ key: `sh:${day}:pre`, at: new Date(i.time.getTime() - n.shabbatMinsBefore * 60000), title: 'שבת / חג מתקרבים', body: `הדלקת נרות ב-${fmtPlace(i.time)} (${inp.place.name})`, channel: 'shabbat', route: '/zmanim' });
          if (n.candlesMinsBefore) push({ key: `sh:${day}:candles`, at: new Date(i.time.getTime() - n.candlesMinsBefore * 60000), title: 'הדלקת נרות', body: `בעוד ${n.candlesMinsBefore} דקות – ${fmtPlace(i.time)}`, channel: 'shabbat', route: '/zmanim' });
        }
        if (n.fasts && i.category === 'fast') {
          const eve = at(dayKey(addDays(fromDayKey(day), -1)), '20:00');
          push({ key: `fast:${day}`, at: eve, title: `מחר ${i.title}`, body: 'בדוק את זמני תחילת הצום וסיומו', channel: 'shabbat', route: '/zmanim' });
        }
        if (n.fasts && i.timeKind === 'fastStart' && i.time) push({ key: `fs:${day}`, at: new Date(i.time.getTime() - 30 * 60000), title: 'הצום מתחיל בעוד 30 דקות', body: fmtPlace(i.time), channel: 'shabbat', route: '/zmanim' });
      }
    }
  }
  if (n.zmanReminders.length) {
    for (let k = 0; k < Math.min(horizonDays, 30); k++) {
      const d = addDays(now, k);
      const list = computeZmanim(inp.place, d, s.zmanim);
      for (const zr of n.zmanReminders) {
        const z = list.find(x => x.key === zr.key);
        if (z?.time) push({ key: `zm:${dayKey(d)}:${zr.key}`, at: new Date(z.time.getTime() - zr.minsBefore * 60000), title: `${z.label} בעוד ${zr.minsBefore} דקות`, body: `${fmtPlace(z.time)} · ${inp.place.name}`, channel: 'zmanim', route: '/zmanim' });
      }
    }
  }
  if (n.prayer && (n.prayer.shma || n.prayer.tfila)) {
    for (let k = 0; k < Math.min(horizonDays, 30); k++) {
      const d = addDays(now, k), dk = dayKey(d);
      const list = computeZmanim(inp.place, d, s.zmanim);
      for (const [id, key, label] of [['shma', 'shma', 'קריאת שמע'], ['tfila', 'tfila', 'תפילת שחרית']] as const) {
        if (!n.prayer[id] || s.prayerDone?.[dk]?.includes(id)) continue;
        const z = list.find(x => x.key === key)?.time;
        if (z) push({ key: `pray:${dk}:${id}`, at: new Date(z.getTime() - n.prayer.minsBefore * 60000), title: `תזכורת: ${label}`, body: `סוף הזמן ב-${fmtPlace(z)} (${inp.place.name})`, channel: 'zmanim', route: '/', action: 'prayer', meta: { prayer: id, date: dk } });
      }
    }
  }
  if (n.erevShabbat && s.shabbatChecklist?.length) {
    const r = jewishRange(now, addDays(now, horizonDays), inp.place, s.zmanim);
    for (const [day, v] of r) {
      const candles = v.items.find(i => i.timeKind === 'candles' && i.time);
      if (!candles) continue;
      const open = s.shabbatChecklist.filter(c => !s.checklistDone?.[day]?.includes(c.id));
      if (!open.length) continue;
      const noon = at(day, '12:00');
      const when = candles.time!.getTime() - noon.getTime() < 2 * 3600000 ? new Date(candles.time!.getTime() - 2 * 3600000) : noon;
      push({ key: `erev:${day}`, at: when, title: fromDayKey(day).getDay() === 5 ? 'ערב שבת – הכנות' : 'ערב חג – הכנות', body: `הדלקת נרות ב-${fmtPlace(candles.time!)} · ${open.map(c => c.text).join(' · ')}`.slice(0, 300), channel: 'shabbat', route: '/' });
    }
  }
  if (n.backupReminder !== false && (s.lastBackupAt ?? 0) > 0 && now.getTime() - s.lastBackupAt > 30 * 864e5) {
    const when = at(dayKey(now), '10:00');
    push({ key: `backup-old:${dayKey(now)}`, at: when.getTime() > now.getTime() + 60000 ? when : at(dayKey(addDays(now, 1)), '10:00'), title: 'לא בוצע גיבוי כבר חודש', body: 'מומלץ לגבות את היומן: הגדרות ← נתונים ופרטיות', channel: 'learning', route: '/settings/data' });
  }
  if (s.tahara?.remember && s.tahara.reminders && s.tahara.last) {
    // discreet: the text says only "personal reminder"
    const L = s.tahara.last;
    const hd = (p: { d: number; m: number; y: number }) => new HDate(Math.min(p.d, HDate.daysInMonth(p.m, p.y)), p.m, p.y);
    try {
      const r = calcTahara(hd(L.start), L.onah, { ...DEFAULT_TAHARA, ...(s.tahara.opts ?? {}) }, inp.place, s.zmanim, L.prev ? hd(L.prev) : undefined);
      for (const x of r.separations) if (x.from && x.to) push({ key: `th:${x.hd.abs()}:${x.onah}`, at: x.from, title: 'תזכורת אישית', body: `עד ${fmtPlace(x.to)}`, channel: 'events', route: '/tahara' });
    } catch { /* ignore bad saved data */ }
  }
  if (s.levana?.remind) {
    // Kiddush Levana: the first Motzei Shabbat in the window, and the last night – unless marked as said
    const seenMonths = new Set<string>();
    for (let k = -16; k <= horizonDays; k += 8) {
      const hd = new HDate(addDays(now, k));
      const mk = `${hd.getFullYear()}-${hd.getMonth()}`;
      if (seenMonths.has(mk) || s.levanaDone?.[mk]) continue;
      seenMonths.add(mk);
      const l = levana(hd, s.levana.startDays, s.levana.endRule);
      const r = jewishRange(l.start, l.end, inp.place, s.zmanim);
      // Tishrei: after Yom Kippur; Av: after Tisha B'Av (common custom)
      const notBefore = hd.getMonth() === 7 ? new HDate(11, 7, hd.getFullYear()).greg() : hd.getMonth() === 5 ? new HDate(10, 5, hd.getFullYear()).greg() : l.start;
      const from = notBefore > l.start ? notBefore : l.start;
      const hav = [...r.values()].flatMap(v => v.items).find(i => (i.timeKind === 'havdalah' || /Yom Kippur|Tish'a B'Av/.test(i.desc) && i.timeKind === 'fastEnd') && i.time && i.time >= from && i.time < l.end);
      if (hav?.time) push({ key: `levana:${mk}:motzash`, at: new Date(hav.time.getTime() + 20 * 60000), title: 'ברכת הלבנה', body: `אפשר לברך הלילה – עד ${fmtPlace(l.end)} ב${l.end.toLocaleDateString('he-IL', { weekday: 'long' })}`, channel: 'zmanim', route: '/levana' });
      const lastEve = new Date(l.end.getTime() - 12 * 3600e3);
      const tz = computeZmanim(inp.place, lastEve, s.zmanim).find(z => z.key === 'tzeit')?.time;
      if (tz && tz < l.end && tz > l.start && (!hav?.time || Math.abs(tz.getTime() - hav.time.getTime()) > 6 * 3600e3)) push({ key: `levana:${mk}:last`, at: tz, title: 'ברכת הלבנה – לילה אחרון', body: `סוף הזמן ${fmtPlace(l.end)}`, channel: 'zmanim', route: '/levana' });
    }
  }
  if (s.challah?.remind) {
    for (let k = 0; k < horizonDays; k++) {
      const d = addDays(now, k);
      if (d.getDay() === s.challah.weekday) push({ key: `challah:${dayKey(d)}`, at: at(dayKey(d), s.challah.time || '09:00'), title: 'הפרשת חלה', body: 'תזכורת להפריש חלה מהבצק', channel: 'learning', route: '/challah' });
    }
  }
  if (n.learning) {
    for (let k = 0; k < Math.min(horizonDays, 30); k++) {
      const d = addDays(now, k);
      const items = s.learningPrograms.slice(0, 2).map(p => learningFor(d, p, inp.place.il)).filter(x => x.available).map(x => x.title);
      push({ key: `lr:${dayKey(d)}`, at: at(dayKey(d), n.learningTime), title: 'תזכורת ללימוד היומי', body: items.join(' · ') || 'הלימוד היומי מחכה לך', channel: 'learning', route: '/learning' });
    }
  }
  if (n.leaveBy) {
    for (const i of eventInstances(inp.events.filter(e => (e.travelMins ?? 0) > 0), dayKey(addDays(now, -1)), to, [])) {
      const e = inp.events.find(x => x.id === i.refId)!;
      if (i.day !== i.occurrence || !i.start || e.allDay) continue;
      const leave = new Date(i.start.getTime() - (e.travelMins ?? 0) * 60000);
      push({ key: `leave:${e.id}:${i.occurrence}`, at: leave, title: `הגיע הזמן לצאת: ${e.isPrivate ? 'אירוע פרטי' : i.title}`, body: `מתחיל ב-${t2(i.start)}${e.location && !e.isPrivate ? ' · ' + e.location : ''} (נסיעה ${e.travelMins} דק׳)`, channel: 'events', route: `/event/${e.id}?occ=${i.occurrence}` });
    }
  }
  if (n.morningSummary) {
    for (let k = 0; k < Math.min(horizonDays, 30); k++) {
      const d = addDays(now, k);
      const sum = daySummary({ events: inp.events, tasks: inp.tasks, specials: inp.specials, categories: inp.categories ?? [], settings: s, place: inp.place }, d, { short: true });
      push({ key: `morning:${dayKey(d)}`, at: at(dayKey(d), n.morningTime || '07:00'), title: `בוקר טוב · ${sum.title}`, body: sum.lines.join(' · ').slice(0, 400), channel: 'learning', route: '/', meta: n.morningSpeak ? { speak: '1' } : undefined });
    }
  }
  if (n.weekSummary !== false) {
    for (let k = 0; k < Math.min(horizonDays, 30); k++) {
      const d = addDays(now, k); if (d.getDay() !== 5) continue;
      const w = weekSummary({ events: inp.events, tasks: inp.tasks, specials: inp.specials, categories: inp.categories ?? [], settings: s, place: inp.place }, d);
      push({ key: `week:${dayKey(d)}`, at: at(dayKey(summaryDay(d, inp.place.il)), n.weekSummaryTime || '10:00'), title: w.title, body: w.body, channel: 'shabbat', route: '/' });
    }
  }
  if (n.omer) {
    for (let k = 0; k < horizonDays; k++) {
      const d = addDays(now, k);
      const nNight = omerDayOf(addDays(d, 1));
      if (!nNight) continue;
      const tz = computeZmanim(inp.place, d, s.zmanim).find(z => z.key === 'tzeit')?.time;
      if (tz) push({ key: `omer:${dayKey(d)}`, at: tz, title: `ספירת העומר – ${nNight} לעומר · ${omerSefirah(nNight)}`, body: omerText(nNight, s.nusach), channel: 'shabbat', route: '/' });
      // next morning: reminder if last night was not marked as counted
      const morning = at(dayKey(addDays(d, 1)), '08:30');
      if (inp.omerCounted && !inp.omerCounted(dayKey(addDays(d, 1)))) push({ key: `omer-missed:${dayKey(d)}`, at: morning, title: 'שכחת לספור ספירת העומר?', body: `אפשר לספור היום בלי ברכה: ${omerText(nNight, s.nusach)}`, channel: 'shabbat', route: '/' });
    }
  }
  if (n.erevChag) {
    for (const i of holidayPrep(now, horizonDays, inp.place, s.zmanim)) {
      const when = i.time ? new Date(i.time.getTime() - 30 * 60000) : at(i.due, '10:00');
      push({ key: `prep:${i.id}`, at: when, title: `${i.holiday}: ${i.title}`, body: i.time ? `ב-${fmtPlace(i.time)}${i.note ? ' · ' + i.note : ''}` : (i.note ?? 'הכנה לחג'), channel: 'shabbat', route: '/' });
    }
  }
  // seasonal prayer changes, ברכת האילנות, Yizkor (the day before)
  if (n.seasonal !== false || n.yizkor) {
    const names = inp.specials.filter(x => x.kind === 'yahrzeit' && !x.archived && !x.disabled).map(x => x.name).slice(0, 6);
    for (const it of seasonalItems(addDays(now, -1), horizonDays + 2, inp.place, s.nusach, { yizkor: !!n.yizkor, names })) {
      if (it.kind !== 'yizkor' && n.seasonal === false) continue;
      push({ key: `ss:${it.key}`, at: at(it.day, it.time), title: it.title, body: it.body, channel: it.kind === 'yizkor' ? 'special' : 'zmanim', route: it.kind === 'yizkor' ? '/azkara' : '/' });
    }
  }
  // synagogue times
  if (n.shul?.on && s.shulTimes?.length) {
    for (let d = 0; d <= horizonDays; d++) {
      const day = addDays(now, d);
      for (const o of shulTimesFor(new Date(day.getFullYear(), day.getMonth(), day.getDate(), 12), s.shulTimes, inp.place, s.zmanim))
        push({ key: `shul:${o.id}:${dayKey(day)}`, at: new Date(o.time.getTime() - n.shul.mins * 60000), title: `${o.name} בעוד ${n.shul.mins} דק׳`, body: `${o.name}${s.shulName ? ' ב' + s.shulName : ''} ב-${fmtPlace(o.time)}`, channel: 'zmanim', route: '/zmanim' });
    }
  }
  // saved products whose approval is about to end
  for (const p of inp.kosher ?? []) if (p.exp && p.alert && /^\d{4}-\d\d-\d\d$/.test(p.exp)) {
    const day = p.exp.split('-').reverse().map(Number).join('.');
    for (const b of [p.alert, 0]) push({ key: `kosher:${p.id}:${p.exp}:${b}`, at: at(dayKey(addDays(at(p.exp, '12:00'), -b)), '10:00'), title: b ? `אישור הכשרות של ${p.name} מסתיים בעוד ${b} ימים` : `אישור הכשרות של ${p.name} מסתיים היום`, body: `התוקף שרשום ברשימה: ${day}. לבדוק אם חודש.`, channel: 'tasks', route: '/kashrut' });
  }
  // trips: Tefillat HaDerech on leaving, candle lighting at the destination
  for (const tr of s.trips ?? []) {
    if (!tr.remind) continue;
    for (const [v, tz, label] of [[tr.departAt, inp.place.tz, 'יציאה'], [tr.returnAt, tr.place.tz, 'חזרה']] as const) {
      const d = localAt(v, tz);
      if (d) push({ key: `trip:${tr.id}:${label}`, at: d, title: `תפילת הדרך – ${label === 'יציאה' ? 'נסיעה ל' + tr.place.name : 'חזרה הביתה'}`, body: 'אומרים אחרי היציאה מהעיר (טקסט במסך הטיול)', channel: 'events', route: '/trip' });
    }
    if (n.shabbat) for (const day of tripInfo(tr, inp.place, s.zmanim).days) for (const i of day.items) if (i.kind === 'candles' && i.time) {
      const tzFmt = new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tr.place.tz }).format(i.time);
      push({ key: `trip:${tr.id}:c:${day.day}`, at: new Date(i.time.getTime() - (n.candlesMinsBefore || 15) * 60000), title: `הדלקת נרות ב${tr.place.name} ב-${tzFmt}`, body: `${i.title} (שעון מקומי ביעד)`, channel: 'shabbat', route: '/trip' });
    }
  }
  // meat → dairy timer (works even with all other reminders off)
  if (s.meatMilk?.startedAt) {
    const mm = s.meatMilk, end = mm.startedAt! + (mm.kind === 'meat' ? mm.hours * 60 : mm.dairyMins) * 60000;
    push({ key: `meatmilk:${mm.startedAt}`, at: new Date(end), title: mm.kind === 'meat' ? 'אפשר לאכול חלבי' : 'אפשר לאכול בשרי', body: `עברו ${mm.kind === 'meat' ? mm.hours + ' שעות' : mm.dairyMins + ' דקות'} מהאכילה`, channel: 'events', route: '/meatmilk' });
  }
  // Shabbat mode: no reminders (other than Shabbat/holiday ones) between candle lighting and havdalah
  if (s.shabbatMode === 'auto' || (s.shabbatMode === 'manual')) {
    const r = jewishRange(addDays(now, -1), addDays(now, horizonDays + 1), inp.place, s.zmanim);
    const times = [...r.values()].flatMap(v => v.items).filter(i => i.time && (i.timeKind === 'candles' || i.timeKind === 'havdalah')).sort((a, b) => a.time!.getTime() - b.time!.getTime());
    const windows: [number, number][] = [];
    let open: number | null = null;
    for (const i of times) {
      if (i.timeKind === 'candles' && open == null) open = i.time!.getTime();
      if (i.timeKind === 'havdalah' && open != null) { windows.push([open, i.time!.getTime()]); open = null; }
    }
    for (let i = out.length - 1; i >= 0; i--) {
      const ts = out[i].at.getTime();
      if (out[i].channel !== 'shabbat' && windows.some(([a, b]) => ts > a && ts < b)) out.splice(i, 1);
    }
  }
  out.sort((a, b) => a.at.getTime() - b.at.getTime());
  for (const p of out) if (inQuiet(p.at, n.quietStart, n.quietEnd) && p.channel !== 'shabbat') p.channel = 'quiet';
  // de-duplicate by key
  const seen = new Set<string>();
  const all = out.filter(p => (seen.has(p.key) ? false : (seen.add(p.key), true)));
  if (!all.length || horizonDays < 30) return all.slice(0, max);
  // the last one asks to open the app, before the plan runs out (every opening moves it further away)
  const kept = all.slice(0, max - 1);
  let last = all.length > kept.length ? kept[kept.length - 1].at : addDays(now, horizonDays - 2);
  if (last.getDay() >= 5) last = addDays(last, 4 - last.getDay());
  const when = at(dayKey(last), '18:00');
  if (when.getTime() > now.getTime() + 5 * 864e5) kept.push({ key: 'renew', at: when, title: 'כדי שהתזכורות ימשיכו', body: 'פתח את יומן יהודי לרגע. התזכורות מתוכננות מראש ומתחדשות בכל פתיחה.', channel: 'events', route: '/' });
  return kept.sort((a, b) => a.at.getTime() - b.at.getTime());
}

export { expand };

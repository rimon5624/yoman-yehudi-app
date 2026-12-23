// Printable month calendar (PDF, A4 landscape, one month per page): Hebrew + Gregorian dates, holidays, parsha,
// candle lighting / havdalah, family dates and (optionally) events. Drawn on canvas so Hebrew shapes correctly.
import { HDate } from '@hebcal/core';
import { agenda, type Instance } from '../data/agenda';
import { events, tasks, specials, categories, settings, currentPlace, now } from '../data/store';
import { dayKey, fromDayKey, addDays, gem, hebMonthName, GREG_MONTHS, HEB_WEEKDAYS } from '../engine/hebrew';
import { monthStartOf, monthEndOf } from '../screens/calendarViews';
import { deliverFile } from './exportDoc';

export interface PrintOpts { start: string; months: number; basis: 'greg' | 'heb'; events: boolean; family: boolean; times: boolean }

const hm = (d?: Date) => d ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : '';

/** Lines to print in a day cell (pure: used by the renderer and by tests). */
export function cellLines(items: Instance[], o: Pick<PrintOpts, 'events' | 'family' | 'times'>): { text: string; kind: 'holiday' | 'times' | 'family' | 'event' }[] {
  const out: { text: string; kind: 'holiday' | 'times' | 'family' | 'event' }[] = [];
  for (const i of items) {
    if (i.kind === 'jewish') out.push({ text: i.title, kind: 'holiday' });
    else if (i.kind === 'times') { if (o.times) out.push({ text: `${i.jewish?.timeKind === 'candles' ? 'נרות' : i.jewish?.timeKind === 'havdalah' ? 'צאת' : i.title} ${hm(i.start)}`, kind: 'times' }); }
    else if (['birthday', 'anniversary', 'yahrzeit', 'other'].includes(i.kind)) { if (o.family) out.push({ text: i.title, kind: 'family' }); }
    else if (i.kind === 'event') { if (o.events) out.push({ text: `${i.allDay ? '' : hm(i.start) + ' '}${i.title}`, kind: 'event' }); }
  }
  return out;
}

export function monthsToPrint(o: Pick<PrintOpts, 'start' | 'months' | 'basis'>): { first: string; last: string }[] {
  const out: { first: string; last: string }[] = [];
  let k = monthStartOf(o.start, o.basis);
  for (let i = 0; i < o.months; i++) {
    const last = monthEndOf(k, o.basis);
    out.push({ first: k, last });
    k = dayKey(addDays(fromDayKey(last), 1));
  }
  return out;
}

function title(first: string, last: string, basis: 'greg' | 'heb') {
  const a = fromDayKey(first), b = fromDayKey(last);
  const ha = new HDate(a), hb = new HDate(b);
  const heb = ha.getMonth() === hb.getMonth() ? `${hebMonthName(ha.getMonth(), ha.getFullYear())} ${gem(ha.getFullYear())}` : `${hebMonthName(ha.getMonth(), ha.getFullYear())}–${hebMonthName(hb.getMonth(), hb.getFullYear())} ${gem(hb.getFullYear())}`;
  const greg = a.getMonth() === b.getMonth() ? `${GREG_MONTHS[a.getMonth()]} ${a.getFullYear()}` : `${GREG_MONTHS[a.getMonth()]}–${GREG_MONTHS[b.getMonth()]} ${b.getFullYear()}`;
  return basis === 'heb' ? [heb, greg] : [greg, heb];
}

export function renderMonth(first: string, last: string, o: PrintOpts, W = 1754, H = 1240): HTMLCanvasElement {
  const s = settings.value, place = currentPlace.value;
  const ag = agenda({ events: events.value, tasks: tasks.value, specials: specials.value, categories: categories.value,
    settings: { ...s, layers: { ...s.layers, events: o.events, tasks: false, birthdays: o.family, yahrzeits: o.family, shabbat: o.times, holidays: true } },
    place, today: dayKey(now.value) }, first, last);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d')!;
  const F = '"Rubik","Heebo","Assistant","Noto Sans Hebrew",Arial,sans-serif';
  c.fillStyle = '#fff'; c.fillRect(0, 0, W, H);
  c.direction = 'rtl'; c.textBaseline = 'top';
  const M = 60;
  const [t1, t2] = title(first, last, o.basis);
  c.fillStyle = '#1d1b18'; c.textAlign = 'right'; c.font = `700 52px ${F}`; c.fillText(t1, W - M, M - 10);
  c.fillStyle = '#6b6560'; c.font = `400 30px ${F}`; c.fillText(`${t2} · ${place.name}`, W - M, M + 52);
  c.textAlign = 'left'; c.font = `400 22px ${F}`; c.fillText('יומן יהודי', M, M + 10);
  // grid
  const top = M + 110, wh = 40, cols = 7;
  const firstD = fromDayKey(first);
  const lead = (firstD.getDay() - s.weekStart + 7) % 7;
  const days = Math.round((fromDayKey(last).getTime() - firstD.getTime()) / 864e5) + 1;
  const rows = Math.ceil((lead + days) / 7);
  const cw = (W - 2 * M) / cols, ch = (H - top - wh - M) / rows;
  c.textAlign = 'center'; c.font = `600 24px ${F}`; c.fillStyle = '#1d1b18';
  for (let i = 0; i < 7; i++) {
    const x = W - M - (i + 1) * cw; // RTL: first weekday on the right
    c.fillStyle = '#f1ede6'; c.fillRect(x, top, cw, wh);
    c.fillStyle = '#1d1b18'; c.fillText(HEB_WEEKDAYS[(i + s.weekStart) % 7], x + cw / 2, top + 8);
  }
  c.strokeStyle = '#cfc8bd'; c.lineWidth = 1.5;
  for (let r = 0; r < rows; r++) for (let i = 0; i < 7; i++) {
    const x = W - M - (i + 1) * cw, y = top + wh + r * ch;
    const n = r * 7 + i - lead;
    const inMonth = n >= 0 && n < days;
    if (!inMonth) { c.fillStyle = '#faf8f4'; c.fillRect(x, y, cw, ch); }
    c.strokeRect(x, y, cw, ch);
    if (!inMonth) continue;
    const d = addDays(firstD, n), k = dayKey(d), h = new HDate(d);
    const items = ag.get(k) ?? [];
    const shabbat = d.getDay() === 6 || items.some(i => i.jewish?.yomTov);
    if (shabbat) { c.fillStyle = '#f3efe4'; c.fillRect(x + 1, y + 1, cw - 2, ch - 2); }
    const big = o.basis === 'heb' ? gem(h.getDate()) : String(d.getDate());
    const small = o.basis === 'heb' ? String(d.getDate()) + (d.getDate() === 1 ? ` ${GREG_MONTHS[d.getMonth()]}` : '') : gem(h.getDate()) + (h.getDate() === 1 ? ` ${hebMonthName(h.getMonth(), h.getFullYear())}` : '');
    c.textAlign = 'right'; c.fillStyle = '#1d1b18'; c.font = `700 30px ${F}`; c.fillText(big, x + cw - 10, y + 8);
    c.textAlign = 'left'; c.fillStyle = '#8a8178'; c.font = `400 20px ${F}`; c.fillText(small, x + 10, y + 12);
    // lines
    c.textAlign = 'right';
    let ly = y + 46;
    const lines = cellLines(items, o);
    for (const [idx, l] of lines.entries()) {
      if (ly > y + ch - 24) { c.fillStyle = '#8a8178'; c.font = `400 18px ${F}`; c.fillText(`+${lines.length - idx} נוספים`, x + cw - 10, ly); break; }
      c.fillStyle = l.kind === 'holiday' ? '#5b3fa8' : l.kind === 'times' ? '#9a5b07' : l.kind === 'family' ? '#b0306a' : '#1f4e8c';
      c.font = `${l.kind === 'holiday' ? 600 : 400} 19px ${F}`;
      let t = l.text;
      while (c.measureText(t).width > cw - 16 && t.length > 3) t = t.slice(0, -2);
      if (t !== l.text) t = t.slice(0, -1) + '…';
      c.fillText(t, x + cw - 10, ly);
      ly += 24;
    }
  }
  return cv;
}

export async function printCalendarPdf(o: PrintOpts): Promise<number> {
  const { PDFDocument } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  pdf.setTitle('לוח שנה'); pdf.setCreator('יומן יהודי');
  const months = monthsToPrint(o);
  for (const m of months) {
    const cv = renderMonth(m.first, m.last, o);
    const png = await pdf.embedPng(cv.toDataURL('image/png'));
    const page = pdf.addPage([841.89, 595.28]); // A4 landscape
    page.drawImage(png, { x: 0, y: 0, width: 841.89, height: 595.28 });
  }
  const bytes = await pdf.save();
  await deliverFile(`calendar-${o.start.slice(0, 7)}.pdf`, bytes, 'application/pdf', 'לוח שנה להדפסה');
  return months.length;
}

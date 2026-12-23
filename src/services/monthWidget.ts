// Renders the current month (Gregorian or Hebrew, per the "primary date" setting) as a PNG for the Android month widget.
import { HDate } from '@hebcal/core';
import { settings, events, tasks, specials, categories, currentPlace } from '../data/store';
import { agenda } from '../data/agenda';
import { dayKey, fromDayKey, addDays, gem, HEB_WEEKDAYS_SHORT } from '../engine/hebrew';
import { monthStartOf, monthEndOf, monthTitle } from '../screens/calendarViews';
import { isNative } from './platform';

export const W = 600, H = 540;

export function renderMonthCanvas(now = new Date()): HTMLCanvasElement {
  const s = settings.value, place = currentPlace.value, today = dayKey(now);
  const basis = s.dateDisplay === 'hebFirst' ? 'heb' : 'greg';
  const first = monthStartOf(today, basis), last = monthEndOf(today, basis);
  const f = fromDayKey(first);
  const start = addDays(f, -((f.getDay() - s.weekStart + 7) % 7));
  const cells: string[] = [];
  for (let x = start; ; x = addDays(x, 1)) { const k = dayKey(x); cells.push(k); if (cells.length % 7 === 0 && k >= last) break; }
  const ag = agenda({ events: events.value, tasks: tasks.value, specials: specials.value, categories: categories.value, settings: s, place, today }, cells[0], cells[cells.length - 1]);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d')!;
  const font = '"Rubik","Heebo","Assistant","Noto Sans Hebrew",Arial,sans-serif';
  c.fillStyle = '#1F4E8C'; c.fillRect(0, 0, W, H);
  c.direction = 'rtl'; c.textBaseline = 'top';
  const { title, subtitle } = monthTitle(first, basis);
  c.fillStyle = '#fff'; c.font = `700 30px ${font}`; c.textAlign = 'right'; c.fillText(title, W - 18, 12);
  c.fillStyle = '#C9D8F0'; c.font = `400 18px ${font}`; c.textAlign = 'left'; c.fillText(subtitle, 18, 20);
  const top = 56, wdH = 24, pad = 8, cw = (W - pad * 2) / 7, rows = cells.length / 7, ch = (H - top - wdH - pad) / rows;
  c.textAlign = 'center'; c.font = `600 16px ${font}`; c.fillStyle = '#C9D8F0';
  for (let i = 0; i < 7; i++) c.fillText(HEB_WEEKDAYS_SHORT[(i + s.weekStart) % 7], W - pad - cw * i - cw / 2, top);
  cells.forEach((k, i) => {
    const col = i % 7, row = Math.floor(i / 7);
    const x = W - pad - cw * (col + 1), y = top + wdH + ch * row;
    const d = fromDayKey(k), inMonth = k >= first && k <= last;
    c.fillStyle = k === today ? '#FFFFFF' : d.getDay() === 6 ? 'rgba(255,255,255,.16)' : 'rgba(255,255,255,.08)';
    c.beginPath(); (c as any).roundRect ? (c as any).roundRect(x + 2, y + 2, cw - 4, ch - 4, 8) : c.rect(x + 2, y + 2, cw - 4, ch - 4); c.fill();
    const fg = k === today ? '#1F4E8C' : inMonth ? '#FFFFFF' : 'rgba(255,255,255,.45)';
    c.fillStyle = fg; c.textAlign = 'right'; c.font = `700 19px ${font}`;
    c.fillText(basis === 'heb' ? gem(new HDate(d).getDate()) : String(d.getDate()), x + cw - 7, y + 6);
    c.textAlign = 'left'; c.font = `400 12px ${font}`; c.fillStyle = k === today ? '#4A6FA5' : 'rgba(255,255,255,.6)';
    c.fillText(basis === 'heb' ? String(d.getDate()) : gem(new HDate(d).getDate()), x + 7, y + 9);
    const items = (ag.get(k) ?? []).filter(it => it.kind !== 'times' && !(it.kind === 'jewish' && it.jewish?.category === 'omer'));
    const max = Math.max(0, Math.floor((ch - 34) / 17));
    items.slice(0, max).forEach((it, j) => {
      const ty = y + 30 + j * 17;
      if (it.kind === 'jewish') { c.fillStyle = it.color; c.fillRect(x + cw - 8, ty + 1, 3, 13); c.fillStyle = k === today ? '#334' : 'rgba(255,255,255,.85)'; }
      else { c.fillStyle = it.color || '#3b6fd8'; c.fillRect(x + 5, ty, cw - 10, 15); c.fillStyle = '#fff'; }
      c.save(); c.beginPath(); c.rect(x + 6, ty, cw - 16, 16); c.clip();
      c.textAlign = 'right'; c.font = `500 12px ${font}`; c.fillText(it.title, x + cw - (it.kind === 'jewish' ? 12 : 8), ty + 1);
      c.restore();
    });
    if (items.length > max && max > 0) { c.fillStyle = fg; c.textAlign = 'left'; c.font = `600 11px ${font}`; c.fillText(`+${items.length - max}`, x + 6, y + ch - 18); }
  });
  return cv;
}

/** Write the month image where MonthWidgetProvider reads it (app files dir). */
export async function writeMonthWidgetImage() {
  if (!isNative()) return;
  const { Filesystem, Directory } = await import('@capacitor/filesystem');
  const data = renderMonthCanvas().toDataURL('image/png').split(',')[1];
  await Filesystem.writeFile({ path: 'widget_month.png', data, directory: Directory.Data });
}

// Renders a shareable image card (PNG) with Hebrew + Gregorian dates and shares it (WhatsApp etc.).
import { dayKey } from '../engine/hebrew';
import { HDate } from '@hebcal/core';
import { isNative } from './platform';
import { events, specials, currentPlace, settings, showToast } from '../data/store';
import { formatHeb, fromDayKey, HEB_WEEKDAYS } from '../engine/hebrew';
import { jewishDay } from '../engine/jewish';
import { computeZmanim } from '../engine/zmanim';
import { nextOccurrence, originalHDate } from '../engine/anniversary';

export interface CardContent { kicker: string; title: string; lines: string[]; footer?: string; theme?: 'blue' | 'gold' | 'gray' | 'purple' }

const THEMES = {
  blue: { bg1: '#1f4e8c', bg2: '#2c66b0', fg: '#ffffff', accent: '#f2cf83' },
  gold: { bg1: '#8a5a12', bg2: '#c4902e', fg: '#ffffff', accent: '#fff3d6' },
  gray: { bg1: '#2f343a', bg2: '#4a5058', fg: '#ffffff', accent: '#d9dde2' },
  purple: { bg1: '#4b2e8a', bg2: '#6c4bb3', fg: '#ffffff', accent: '#f0e6ff' },
};

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(' ');
  const out: string[] = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (ctx.measureText(t).width > maxW && cur) { out.push(cur); cur = w; } else cur = t;
  }
  if (cur) out.push(cur);
  return out;
}

export function renderCard(c: CardContent): HTMLCanvasElement {
  const W = 1080, H = 1080;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d')!;
  const th = THEMES[c.theme ?? 'blue'];
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, th.bg1); g.addColorStop(1, th.bg2);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // decorative frame
  ctx.strokeStyle = th.accent; ctx.globalAlpha = 0.5; ctx.lineWidth = 4;
  ctx.strokeRect(48, 48, W - 96, H - 96);
  ctx.globalAlpha = 1;
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  const font = '"Rubik","Heebo","Assistant","Noto Sans Hebrew",Arial,sans-serif';
  let y = 210;
  ctx.fillStyle = th.accent; ctx.font = `600 46px ${font}`;
  ctx.fillText(c.kicker, W / 2, y);
  y += 110;
  ctx.fillStyle = th.fg; ctx.font = `800 86px ${font}`;
  for (const l of wrap(ctx, c.title, W - 200).slice(0, 3)) { ctx.fillText(l, W / 2, y); y += 100; }
  y += 30;
  ctx.font = `500 50px ${font}`;
  for (const line of c.lines) {
    for (const l of wrap(ctx, line, W - 220)) { ctx.fillText(l, W / 2, y); y += 68; }
    if (y > H - 200) break;
  }
  if (c.footer) {
    ctx.fillStyle = th.accent; ctx.font = `400 34px ${font}`;
    ctx.fillText(c.footer, W / 2, H - 110);
  }
  return cv;
}

export async function shareCard(c: CardContent, fileName = 'yoman-card.png') {
  const cv = renderCard(c);
  const dataUrl = cv.toDataURL('image/png');
  const text = `${c.title}\n${c.lines.join('\n')}`;
  try {
    if (isNative()) {
      const { Filesystem, Directory } = await import('@capacitor/filesystem');
      const { Share } = await import('@capacitor/share');
      const r = await Filesystem.writeFile({ path: fileName, data: dataUrl.split(',')[1], directory: Directory.Cache });
      await Share.share({ title: c.title, text, files: [r.uri], dialogTitle: 'שיתוף' });
      return;
    }
    const blob: Blob = await new Promise(res => cv.toBlob(b => res(b!), 'image/png'));
    const file = new File([blob], fileName, { type: 'image/png' });
    const nav: any = navigator;
    if (nav.canShare?.({ files: [file] })) { await nav.share({ files: [file], title: c.title, text }); return; }
    const a = document.createElement('a'); a.href = dataUrl; a.download = fileName; a.click();
    showToast('התמונה נשמרה בהורדות', 'ok');
  } catch (e: any) {
    if (e?.name !== 'AbortError') showToast('השיתוף בוטל או נכשל', 'info');
  }
}

const greg = (d: Date) => `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}`;

export function eventCard(eventId: string, occ?: string): CardContent | null {
  const e = events.value.find(x => x.id === eventId);
  if (!e) return null;
  const day = occ ?? e.date;
  const d = fromDayKey(day);
  const ov = e.overrides[day];
  const lines = [`יום ${HEB_WEEKDAYS[d.getDay()]}, ${formatHeb(new HDate(d))}`, greg(d)];
  if (!e.allDay) lines.push(`בשעה ${ov?.startTime ?? e.startTime}`);
  if (ov?.location ?? e.location) lines.push(`📍 ${ov?.location ?? e.location}`);
  return { kicker: 'הזמנה', title: ov?.title ?? e.title, lines, footer: 'נשמח לראותכם', theme: e.categoryId === 'simcha' ? 'gold' : 'blue' };
}

export function specialCard(id: string): CardContent | null {
  const s = specials.value.find(x => x.id === id);
  if (!s) return null;
  const today = dayKey(new Date()); // local date (toISOString is UTC – wrong between midnight and 2–3 am in Israel)
  const o = nextOccurrence(s, today);
  if (!o) return null;
  const d = fromDayKey(o.date);
  if (s.kind === 'yahrzeit') {
    const prev = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1);
    return {
      kicker: 'יום השנה לפטירת', title: s.name,
      lines: [`${formatHeb(o.hd)}`, `האזכרה תתקיים ביום ${HEB_WEEKDAYS[d.getDay()]}, ${greg(d)}`, `(מתחילה בערב ${greg(prev)} עם השקיעה)`],
      footer: 'ת.נ.צ.ב.ה', theme: 'gray',
    };
  }
  return {
    kicker: s.kind === 'birthday' ? 'יום הולדת שמח!' : s.kind === 'anniversary' ? 'מזל טוב ליום הנישואין!' : 'יום מיוחד',
    title: s.name,
    lines: [s.kind === 'birthday' ? `בן/בת ${o.years}` : s.kind === 'anniversary' ? `${o.years} שנים` : '', formatHeb(o.hd), greg(d)].filter(Boolean),
    footer: `התאריך המקורי: ${formatHeb(originalHDate(s))}`, theme: s.kind === 'birthday' ? 'purple' : 'gold',
  };
}

export function dayCard(day: string): CardContent {
  const d = fromDayKey(day);
  const s = settings.value, place = currentPlace.value;
  const jd = jewishDay(d, place, s.zmanim);
  const lines = [greg(d)];
  const hol = jd.items.filter(i => i.category !== 'times' && i.category !== 'omer').map(i => i.title);
  if (hol.length) lines.push(hol.join(' · '));
  for (const t of jd.items.filter(i => i.category === 'times')) lines.push(`${t.title}: ${t.time ? new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: place.tz }).format(t.time) : ''}`);
  if (!jd.items.some(i => i.category === 'times')) {
    const z = computeZmanim(place, d, s.zmanim);
    const f = (k: string) => { const t = z.find(x => x.key === k)?.time; return t ? new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: place.tz }).format(t) : '—'; };
    lines.push(`הנץ ${f('sunrise')} · שקיעה ${f('sunset')}`);
  }
  return { kicker: `יום ${HEB_WEEKDAYS[d.getDay()]}`, title: formatHeb(new HDate(d)), lines, footer: place.name, theme: d.getDay() === 6 || jd.yomTov ? 'purple' : 'blue' };
}

export async function shareDayCard(day: string) { await shareCard(dayCard(day), `day-${day}.png`); }

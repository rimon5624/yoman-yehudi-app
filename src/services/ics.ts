// iCalendar (RFC 5545) import/export for personal events. Hebrew-calendar recurrences cannot be expressed in RRULE,
// so on export they are expanded into individual dated occurrences (next 10 years) and marked in the description.
import type { CalEvent } from '../data/types';
import type { Recurrence } from '../engine/recurrence';
import { expand } from '../engine/recurrence';
import { dayKey, addDays, fromDayKey } from '../engine/hebrew';

const esc = (s: string) => (s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const unesc = (s: string) => s.replace(/\\n/gi, '\n').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\');
const d8 = (k: string) => k.replace(/-/g, '');
const dt = (k: string, hm: string) => `${d8(k)}T${hm.replace(':', '')}00`;

function fold(line: string): string {
  const out: string[] = [];
  let cur = '';
  for (const ch of line) {
    if (new TextEncoder().encode(cur + ch).length > 73) { out.push(cur); cur = ' ' + ch; } else cur += ch;
  }
  out.push(cur);
  return out.join('\r\n');
}

function rrule(r: Recurrence, anchor: string): string | null {
  const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  const a = fromDayKey(anchor);
  const parts: string[] = [];
  switch (r.freq) {
    case 'daily': parts.push('FREQ=DAILY'); break;
    case 'weekly': parts.push('FREQ=WEEKLY', `BYDAY=${(r.byWeekday?.length ? r.byWeekday : [a.getDay()]).map(d => DAYS[d]).join(',')}`); break;
    case 'monthly':
      parts.push('FREQ=MONTHLY');
      if (r.monthlyMode === 'nthWeekday') parts.push(`BYDAY=${Math.ceil(a.getDate() / 7) === 5 ? -1 : Math.ceil(a.getDate() / 7)}${DAYS[a.getDay()]}`);
      else if (r.monthlyMode === 'lastWeekday') parts.push(`BYDAY=-1${DAYS[a.getDay()]}`);
      break;
    case 'yearly': parts.push('FREQ=YEARLY'); break;
    default: return null;
  }
  if (r.interval > 1) parts.push(`INTERVAL=${r.interval}`);
  if (r.until) parts.push(`UNTIL=${d8(r.until)}T235959`);
  else if (r.count) parts.push(`COUNT=${r.count}`);
  return parts.join(';');
}

export function exportICS(events: CalEvent[]): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Yoman Yehudi//HE', 'CALSCALE:GREGORIAN'];
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const horizon = dayKey(addDays(new Date(), 3650));
  const emit = (e: CalEvent, date: string, endDate: string, uid: string, rule: string | null, note = '') => {
    lines.push('BEGIN:VEVENT', `UID:${uid}`, `DTSTAMP:${stamp}`);
    if (e.allDay) { lines.push(`DTSTART;VALUE=DATE:${d8(date)}`, `DTEND;VALUE=DATE:${d8(dayKey(addDays(fromDayKey(endDate), 1)))}`); }
    else { lines.push(`DTSTART:${dt(date, e.startTime)}`, `DTEND:${dt(endDate, e.endTime)}`); }
    lines.push(fold(`SUMMARY:${esc(e.title)}`));
    if (e.notes || note) lines.push(fold(`DESCRIPTION:${esc(e.notes + note)}`));
    if (e.location) lines.push(fold(`LOCATION:${esc(e.location)}`));
    if (e.url) lines.push(fold(`URL:${esc(e.url)}`));
    if (e.isPrivate) lines.push('CLASS:PRIVATE');
    if (rule) lines.push(`RRULE:${rule}`);
    for (const x of e.exdates) if (rule) lines.push(e.allDay ? `EXDATE;VALUE=DATE:${d8(x)}` : `EXDATE:${dt(x, e.startTime)}`);
    for (const m of e.alerts) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', fold(`DESCRIPTION:${esc(e.title)}`), `TRIGGER:-PT${m}M`, 'END:VALARM');
    lines.push('END:VEVENT');
  };
  for (const e of events) {
    const span = Math.round((fromDayKey(e.endDate).getTime() - fromDayKey(e.date).getTime()) / 864e5);
    const rule = rrule(e.recurrence, e.date);
    if (e.recurrence.freq === 'hebYearly' || e.recurrence.freq === 'hebMonthly') {
      for (const occ of expand(e.recurrence, e.date, e.date, horizon)) {
        if (e.exdates.includes(occ) || e.overrides[occ]?.deleted) continue;
        emit(e, occ, dayKey(addDays(fromDayKey(occ), span)), `${e.id}-${occ}@yoman-yehudi`, null, '\n(מופע של אירוע חוזר לפי התאריך העברי)');
      }
    } else emit(e, e.date, e.endDate, `${e.id}@yoman-yehudi`, rule);
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

// Windows time-zone names used by Outlook/Exchange → IANA
const WIN_TZ: Record<string, string> = {
  'Israel Standard Time': 'Asia/Jerusalem', 'Jerusalem Standard Time': 'Asia/Jerusalem', 'UTC': 'UTC', 'GMT Standard Time': 'Europe/London',
  'W. Europe Standard Time': 'Europe/Berlin', 'Romance Standard Time': 'Europe/Paris', 'Central Europe Standard Time': 'Europe/Budapest',
  'E. Europe Standard Time': 'Europe/Bucharest', 'FLE Standard Time': 'Europe/Kiev', 'GTB Standard Time': 'Europe/Athens', 'Russian Standard Time': 'Europe/Moscow',
  'Eastern Standard Time': 'America/New_York', 'Central Standard Time': 'America/Chicago', 'Mountain Standard Time': 'America/Denver',
  'Pacific Standard Time': 'America/Los_Angeles', 'AUS Eastern Standard Time': 'Australia/Sydney', 'India Standard Time': 'Asia/Kolkata',
  'China Standard Time': 'Asia/Shanghai', 'Tokyo Standard Time': 'Asia/Tokyo', 'South Africa Standard Time': 'Africa/Johannesburg',
  'Arabian Standard Time': 'Asia/Dubai', 'Turkey Standard Time': 'Europe/Istanbul', 'E. South America Standard Time': 'America/Sao_Paulo',
  'Argentina Standard Time': 'America/Argentina/Buenos_Aires',
};

function zoneWallToLocal(y: number, mo: number, d: number, h: number, mi: number, tz: string): Date {
  const guess = new Date(Date.UTC(y, mo - 1, d, h, mi));
  try {
    const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
    const p = Object.fromEntries(f.formatToParts(guess).map(x => [x.type, x.value]));
    const asTz = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute);
    return new Date(guess.getTime() - (asTz - guess.getTime()));
  } catch { return new Date(y, mo - 1, d, h, mi); }
}

function parseDT(v: string, params: string): { day: string; time: string; allDay: boolean } {
  if (/VALUE=DATE(?!-)/.test(params) || /^\d{8}$/.test(v)) return { day: `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}`, time: '', allDay: true };
  const m = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/);
  if (!m) return { day: '', time: '', allDay: true };
  const tzid = params.match(/TZID="?([^;:"]+)"?/)?.[1];
  let d: Date | null = null;
  if (m[7] === 'Z') d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]));
  else if (tzid) {
    const iana = WIN_TZ[tzid] ?? (tzid.includes('/') ? tzid : undefined);
    if (iana) d = zoneWallToLocal(+m[1], +m[2], +m[3], +m[4], +m[5], iana);
  }
  if (d) return { day: dayKey(d), time: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, allDay: false };
  return { day: `${m[1]}-${m[2]}-${m[3]}`, time: `${m[4]}:${m[5]}`, allDay: false };
}

export interface ParsedIcsEvent { recurrenceId?: string; cancelled?: boolean; uid: string; title: string; notes: string; location: string; url: string; allDay: boolean; date: string; startTime: string; endDate: string; endTime: string; recurrence: Recurrence; exdates: string[]; alerts: number[] }

export function parseICS(text: string): ParsedIcsEvent[] {
  const raw = text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
  const out: ParsedIcsEvent[] = [];
  let cur: any = null, inAlarm = false;
  for (const line of raw) {
    if (line === 'BEGIN:VEVENT') { cur = { exdates: [], alerts: [] }; continue; }
    if (line === 'END:VEVENT') {
      if (cur?.start?.day) {
        const end = cur.end ?? cur.start;
        let endDay = end.day;
        if (cur.start.allDay && cur.end && endDay > cur.start.day) endDay = dayKey(addDays(fromDayKey(endDay), -1)); // DTEND exclusive
        out.push({
          uid: cur.uid ?? '', title: cur.summary ?? '', notes: cur.description ?? '', location: cur.location ?? '', url: cur.url ?? '',
          allDay: cur.start.allDay, date: cur.start.day, startTime: cur.start.time || '09:00', endDate: endDay || cur.start.day, endTime: end.time || cur.start.time || '10:00',
          recurrence: cur.rrule ?? { freq: 'none', interval: 1 }, exdates: cur.exdates, alerts: cur.alerts,
          recurrenceId: cur.recurrenceId, cancelled: cur.cancelled,
        });
      }
      cur = null; continue;
    }
    if (!cur) continue;
    if (line === 'BEGIN:VALARM') { inAlarm = true; continue; }
    if (line === 'END:VALARM') { inAlarm = false; continue; }
    const idx = line.indexOf(':');
    if (idx < 0) continue;
    const [name, ...pp] = line.slice(0, idx).split(';');
    const params = pp.join(';');
    const val = line.slice(idx + 1);
    if (inAlarm) {
      if (name === 'TRIGGER') { const m = val.match(/^-?P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/); if (m) cur.alerts.push((+(m[1] || 0)) * 1440 + (+(m[2] || 0)) * 60 + (+(m[3] || 0))); }
      continue;
    }
    switch (name) {
      case 'UID': cur.uid = val; break;
      case 'SUMMARY': cur.summary = unesc(val); break;
      case 'DESCRIPTION': cur.description = unesc(val); break;
      case 'LOCATION': cur.location = unesc(val); break;
      case 'URL': cur.url = val; break;
      case 'RECURRENCE-ID': cur.recurrenceId = parseDT(val, params).day; break;
      case 'STATUS': if (/CANCELLED/i.test(val)) cur.cancelled = true; break;
      case 'DTSTART': cur.start = parseDT(val, params); break;
      case 'DTEND': cur.end = parseDT(val, params); break;
      case 'EXDATE': for (const v of val.split(',')) { const p = parseDT(v, params); if (p.day) cur.exdates.push(p.day); } break;
      case 'RRULE': {
        const kv = Object.fromEntries(val.split(';').map(x => x.split('=')));
        const f = ({ DAILY: 'daily', WEEKLY: 'weekly', MONTHLY: 'monthly', YEARLY: 'yearly' } as any)[kv.FREQ];
        if (f) {
          const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
          const r: Recurrence = { freq: f, interval: +(kv.INTERVAL || 1) };
          if (kv.UNTIL) r.until = `${kv.UNTIL.slice(0, 4)}-${kv.UNTIL.slice(4, 6)}-${kv.UNTIL.slice(6, 8)}`;
          if (kv.COUNT) r.count = +kv.COUNT;
          if (f === 'weekly' && kv.BYDAY) r.byWeekday = kv.BYDAY.split(',').map((d: string) => DAYS.indexOf(d.slice(-2))).filter((x: number) => x >= 0);
          if (f === 'monthly' && kv.BYDAY) r.monthlyMode = /^-1/.test(kv.BYDAY) ? 'lastWeekday' : 'nthWeekday';
          cur.rrule = r;
        }
        break;
      }
    }
  }
  return out;
}

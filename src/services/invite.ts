// "Send invitation by e-mail": opens the user's mail app with the attendees, a readable summary and the event as an
// .ics attachment. The user reviews and sends – the app never sends mail by itself.
import { HDate } from '@hebcal/core';
import type { CalEvent } from '../data/types';
import { exportICS } from './ics';
import { isNative } from './platform';
import { WidgetBridge } from './widget';
import { saveTextFile } from './files';
import { showToast } from '../data/store';
import { formatHeb, fromDayKey } from '../engine/hebrew';
import { describeRecurrence } from '../engine/recurrence';

export function inviteContent(e: CalEvent) {
  const d = fromDayKey(e.date);
  const greg = d.toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const when = e.allDay ? (e.endDate !== e.date ? `${greg} עד ${fromDayKey(e.endDate).toLocaleDateString('he-IL', { day: 'numeric', month: 'long' })}` : `${greg} (כל היום)`)
    : `${greg}, ${e.startTime}–${e.endTime}${e.endDate !== e.date ? ` (עד ${fromDayKey(e.endDate).toLocaleDateString('he-IL', { day: 'numeric', month: 'long' })})` : ''}`;
  const lines = [
    `שלום,`, ``, `הנך מוזמן/ת: ${e.title || 'אירוע'}`, ``,
    `מתי: ${when}`, `תאריך עברי: ${formatHeb(new HDate(d))}`,
    e.recurrence.freq !== 'none' ? `חוזר: ${describeRecurrence(e.recurrence, e.date)}` : '',
    e.location ? `איפה: ${e.location}` : '',
    e.url ? `קישור: ${e.url}` : '',
    e.notes ? `\n${e.notes}` : '',
    ``, `מצורף קובץ להוספה ליומן (Google / Outlook / iPhone) – פתח/י אותו כדי לשמור את האירוע.`,
  ].filter((l, i, a) => l !== '' || a[i - 1] !== '');
  const safe = (e.title || 'event').replace(/[\\/:*?"<>|]/g, '_').slice(0, 40);
  return { to: e.attendees, subject: `הזמנה: ${e.title || 'אירוע'} – ${greg}`, body: lines.join('\n'), ics: toUtcIcs(exportICS([e])), fileName: `${safe}.ics` };
}

export async function sendInvite(e: CalEvent) {
  if (!e.attendees.length) { showToast('הוסף לפחות משתתף אחד', 'error'); return; }
  const c = inviteContent(e);
  if (isNative()) {
    try { await WidgetBridge.sendInvite(c); }
    catch (err: any) { showToast(String(err?.message ?? err).includes('no-email-app') ? 'לא נמצאה אפליקציית דוא״ל במכשיר' : 'לא ניתן היה לפתוח את אפליקציית הדוא״ל', 'error'); }
    return;
  }
  // Web: mailto cannot carry attachments – download the .ics and open the mail draft
  await saveTextFile(c.fileName, 'text/calendar', c.ics);
  const href = `mailto:${c.to.map(encodeURIComponent).join(',')}?subject=${encodeURIComponent(c.subject)}&body=${encodeURIComponent(c.body)}`;
  window.location.href = href;
  showToast('הקובץ ירד למחשב – צרף אותו למייל שנפתח', 'info');
}

/** Floating local times (DTSTART:20261102T170000) → UTC (…Z), so recipients in other time zones see the right time. */
export function toUtcIcs(ics: string): string {
  return ics.replace(/^(DTSTART|DTEND|EXDATE):(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(?=\r?$)/gm, (_m, k, y, mo, d, h, mi, s) => {
    const u = new Date(+y, +mo - 1, +d, +h, +mi, +s).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    return `${k}:${u}`;
  }).replace('VERSION:2.0', 'VERSION:2.0\r\nMETHOD:PUBLISH');
}

import { dayKey } from '../engine/hebrew';
import { isNative } from './platform';
import * as DB from '../data/db';
import { loadAll, showToast, events, saveEvent, newEvent, uid } from '../data/store';
import { exportICS, parseICS } from './ics';
import { encryptText, decryptText, isEncrypted, withoutSecrets, keepLocalSecrets } from './backupCrypto';

/** Save/share a text file. Web: browser download. App: write to cache and open the Android share sheet. */
export async function saveTextFile(name: string, mime: string, content: string) {
  if (isNative()) {
    const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
    const { Share } = await import('@capacitor/share');
    const r = await Filesystem.writeFile({ path: name, data: content, directory: Directory.Cache, encoding: Encoding.UTF8 });
    await Share.share({ title: name, url: r.uri, dialogTitle: 'שמירה או שיתוף של הקובץ' });
    return;
  }
  const blob = new Blob([content], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

export function pickTextFile(accept: string): Promise<string | null> {
  return new Promise(resolve => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = accept;
    inp.onchange = async () => { const f = inp.files?.[0]; resolve(f ? await f.text() : null); };
    inp.click();
  });
}

const stamp = () => dayKey(new Date());

/** The text of a backup file: encrypted when a backup password is set. API keys are never included. */
export async function backupText(): Promise<{ text: string; encrypted: boolean }> {
  const text = JSON.stringify({ app: 'yoman-yehudi', format: 1, exportedAt: new Date().toISOString(), data: withoutSecrets(await DB.dumpAll()) });
  const pass = await DB.getKV<string>('backupPass');
  return pass ? { text: JSON.stringify(await encryptText(text, pass)), encrypted: true } : { text, encrypted: false };
}

export async function exportBackup() {
  const { text, encrypted } = await backupText();
  await saveTextFile(`yoman-backup-${stamp()}${encrypted ? '-encrypted' : ''}.json`, 'application/json', text);
  await DB.setKV('lastBackup', Date.now());
  const { saveSettings } = await import('../data/store');
  await saveSettings({ lastBackupAt: Date.now(), lastBackupWhere: 'קובץ ששמרת' });
}

/** Reads a chosen backup file; asks for the password when it is encrypted. Null = cancelled or not a backup. */
async function readBackup(): Promise<Record<string, any[]> | null> {
  const text = await pickTextFile('application/json,.json');
  if (!text) return null;
  let payload: any;
  try { payload = JSON.parse(text); } catch { showToast('הקובץ אינו קובץ גיבוי תקין', 'error'); return null; }
  if (isEncrypted(payload)) {
    const { promptDialog } = await import('../ui/ui');
    const saved = await DB.getKV<string>('backupPass');
    let plain: string | null = saved ? await decryptText(payload, saved).catch(() => null) : null;
    for (let wrong = false; plain == null; wrong = true) {
      const pass = await promptDialog('הגיבוי מוצפן', { detail: wrong ? 'הסיסמה שגויה, או שהקובץ נפגם. נסה שוב.' : 'הקלד את הסיסמה שנקבעה לגיבוי.', label: 'סיסמת הגיבוי', password: true, ok: 'פתיחה' });
      if (pass == null) return null;
      plain = await decryptText(payload, pass).catch(() => null);
    }
    payload = JSON.parse(plain);
  }
  if (payload?.app !== 'yoman-yehudi' || !payload.data || typeof payload.data !== 'object') { showToast('הקובץ אינו גיבוי של יומן יהודי', 'error'); return null; }
  for (const k of Object.keys(payload.data)) if (!Array.isArray(payload.data[k])) { showToast('קובץ הגיבוי פגום', 'error'); return null; }
  return payload.data;
}

export async function importBackup(): Promise<boolean> {
  const data = await readBackup();
  if (!data) return false;
  await DB.restoreAll(keepLocalSecrets(data, await DB.dumpAll()));
  await loadAll();
  showToast('הנתונים שוחזרו מהגיבוי', 'ok');
  return true;
}

/** Merge a backup from another device (or an older backup) into the current data. */
export async function mergeBackup(): Promise<boolean> {
  const incoming = await readBackup();
  if (!incoming) return false;
  const { mergeData } = await import('./merge');
  const { trash } = await import('../data/store');
  const local = await DB.dumpAll();
  const { data, stats } = mergeData(local, incoming, new Set(trash.value.map(x => x.id)));
  await DB.restoreAll(data);
  await loadAll();
  showToast(`מוזג: ${stats.added} חדשים, ${stats.updated} עודכנו${stats.skippedDeleted ? `, ${stats.skippedDeleted} שנמחקו כאן לא הוחזרו` : ''}`, 'ok');
  return true;
}

export async function exportCalendarICS() {
  await saveTextFile(`yoman-${stamp()}.ics`, 'text/calendar', exportICS(events.value.filter(e => e.calendarId === 'local')));
}

export async function importCalendarICS() {
  const text = await pickTextFile('text/calendar,.ics');
  if (!text) return;
  await importIcsText(text);
}

export async function importIcsText(text: string) {
  if (!/BEGIN:VCALENDAR/.test(text)) { showToast('הקובץ אינו קובץ יומן (ICS)', 'error'); return; }
  const list = parseICS(text).filter(p => !p.cancelled);
  let added = 0, skipped = 0;
  for (const p of list) {
    // de-duplicate: same UID imported before, or same title+date+time
    const dup = events.value.find(e => (p.uid && e.notes.includes(`[ics:${p.uid}]`)) || (e.title === p.title && e.date === p.date && e.startTime === p.startTime && e.allDay === p.allDay));
    if (dup) { skipped++; continue; }
    await saveEvent(newEvent(p.date, {
      id: uid(), title: p.title, notes: p.notes + (p.uid ? `\n[ics:${p.uid}]` : ''), location: p.location, url: p.url, allDay: p.allDay,
      startTime: p.startTime, endDate: p.endDate, endTime: p.endTime, recurrence: p.recurrence, exdates: p.exdates, alerts: p.alerts.length ? p.alerts : [], calendarId: 'local',
    }), { skipSync: true });
    added++;
  }
  showToast(`יובאו ${added} אירועים${skipped ? `, ${skipped} כפולים דולגו` : ''}`, 'ok');
}

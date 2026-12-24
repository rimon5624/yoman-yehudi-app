// Files the app keeps up to date on its own: weekly backup and the family .ics export.
// Android: written to Documents/YomanYehudi when the system allows it (files created by the app), otherwise to the
// app's private storage (kept until the app is uninstalled). Web: nothing is written automatically.
import { dayKey } from '../engine/hebrew';
import { isNative } from './platform';
import * as DB from '../data/db';
import { settings, saveSettings, events } from '../data/store';
import { exportICS } from './ics';
import type { CalEvent } from '../data/types';

const FOLDER = 'YomanYehudi';
export const KEEP_BACKUPS = 5;

async function fs() { return import('@capacitor/filesystem'); }

/** Write a text file; returns a human-readable location, or null when nothing could be written (web). */
export async function writeOut(name: string, content: string): Promise<string | null> {
  if (!isNative()) return null;
  const { Filesystem, Directory, Encoding } = await fs();
  try {
    await Filesystem.writeFile({ path: `${FOLDER}/${name}`, data: content, directory: Directory.Documents, encoding: Encoding.UTF8, recursive: true });
    return `Documents/${FOLDER}`;
  } catch {
    await Filesystem.writeFile({ path: `${FOLDER}/${name}`, data: content, directory: Directory.Data, encoding: Encoding.UTF8, recursive: true });
    return 'זיכרון האפליקציה';
  }
}

async function prune(prefix: string, keep: number) {
  if (!isNative()) return;
  const { Filesystem, Directory } = await fs();
  for (const dir of [Directory.Documents, Directory.Data]) {
    try {
      const r = await Filesystem.readdir({ path: FOLDER, directory: dir });
      const names = r.files.map((f: any) => (typeof f === 'string' ? f : f.name)).filter((n: string) => n.startsWith(prefix)).sort();
      for (const n of names.slice(0, Math.max(0, names.length - keep))) await Filesystem.deleteFile({ path: `${FOLDER}/${n}`, directory: dir }).catch(() => { });
    } catch { /* folder missing */ }
  }
}

export interface BackupTarget { uri: string; name: string; at?: number; error?: string }
export interface BackupResult { where: string | null; encrypted: boolean; outside?: 'ok' | 'error' }

/** Writes the backup to the phone's own folder and, when chosen, over the copy outside it (cloud drive, card). */
export async function backupNow(): Promise<BackupResult> {
  const { backupText } = await import('./files');
  const { text, encrypted } = await backupText();
  const where = await writeOut(`backup-${encrypted ? 'enc-' : ''}${dayKey(new Date())}.json`, text);
  if (!where) return { where, encrypted };
  await prune('backup-enc-', KEEP_BACKUPS);
  // once encrypted copies exist, the older readable ones are removed; otherwise keep the last few
  await prune('backup-2', encrypted ? 0 : KEEP_BACKUPS);
  let outside: BackupResult['outside'];
  const t = await DB.getKV<BackupTarget>('backupTarget');
  if (t && encrypted) {
    try {
      const { WidgetBridge } = await import('./widget');
      await WidgetBridge.writeBackupFile({ uri: t.uri, content: text });
      await DB.setKV('backupTarget', { ...t, at: Date.now(), error: undefined }); outside = 'ok';
    } catch (e: any) { await DB.setKV('backupTarget', { ...t, error: String(e?.message ?? e) }); outside = 'error'; }
  }
  await saveSettings({ lastBackupAt: Date.now(), lastBackupWhere: where + (outside === 'ok' ? ` + ${t!.name}` : '') });
  return { where, encrypted, outside };
}

/** The user chooses where the outside copy is kept; the same file is replaced on every backup. */
export async function chooseBackupTarget(): Promise<BackupTarget | null> {
  const { WidgetBridge } = await import('./widget');
  const r = await WidgetBridge.pickBackupFile({ name: 'yoman-backup-encrypted.json' });
  if (!r.uri) return null;
  const t: BackupTarget = { uri: r.uri, name: r.name || 'קובץ חיצוני' };
  await DB.setKV('backupTarget', t);
  return t;
}

/** Weekly automatic backup – called when the app starts or comes to the foreground. */
export async function autoBackupIfDue() {
  const s = settings.value;
  if (!s.autoBackup || !isNative()) return;
  if (Date.now() - (s.lastBackupAt || 0) < 7 * 864e5) return;
  try { await backupNow(); } catch (e) { console.warn('auto backup failed', e); }
}

export function familyEvents(list: CalEvent[], categoryIds: string[]): CalEvent[] {
  return list.filter(e => categoryIds.includes(e.categoryId) && !e.calendarId.startsWith('ics:'));
}

let famTimer: number | undefined;
/** Re-write the family .ics a few seconds after changes. */
export function scheduleFamilyExport() {
  const f = settings.value.familyExport;
  if (!f?.enabled || !f.categoryIds.length || !isNative()) return;
  clearTimeout(famTimer);
  famTimer = window.setTimeout(async () => {
    try {
      const ics = exportICS(familyEvents(events.value, f.categoryIds));
      const where = await writeOut(`${f.name || 'family'}.ics`, ics);
      if (where) await saveSettings({ familyExport: { ...settings.value.familyExport, lastWritten: Date.now(), where } });
    } catch (e) { console.warn('family export failed', e); }
  }, 4000);
}

export function familyIcsText(): string {
  const f = settings.value.familyExport;
  return exportICS(familyEvents(events.value, f.categoryIds));
}

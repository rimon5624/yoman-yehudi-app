// Files attached to events, tasks and special dates (a wedding invitation, a conference schedule…). Kept on this device in IndexedDB as base64
// (so backups and merges carry them); opened with the phone's viewer (Android) or a new tab (web). Files that nothing
// – also in the trash – refers to any more are removed at start-up (after a day, so an unsaved editor is safe).
import * as DB from '../data/db';
import type { Attachment } from '../data/types';
import { isNative } from './platform';

export interface StoredFile extends Attachment { data: string; createdAt: number }
export const MAX_BYTES = 15 * 1024 * 1024;

const uid = () => (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36));

export function readAsBase64(f: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).replace(/^data:[^,]*,/, ''));
    r.onerror = () => rej(r.error ?? new Error('read failed'));
    r.readAsDataURL(f);
  });
}

/** Stores picked files; returns the attachments to put on the event and the names that were too big. */
export async function addFiles(files: FileList | File[]): Promise<{ added: Attachment[]; tooBig: string[] }> {
  const added: Attachment[] = [], tooBig: string[] = [];
  for (const f of Array.from(files)) {
    if (f.size > MAX_BYTES) { tooBig.push(f.name); continue; }
    const a: Attachment = { id: uid(), name: f.name || 'קובץ', type: f.type || guessType(f.name), size: f.size };
    await DB.put<StoredFile>('files', { ...a, data: await readAsBase64(f), createdAt: Date.now() });
    added.push(a);
  }
  return { added, tooBig };
}

export async function getFile(id: string): Promise<StoredFile | undefined> {
  return (await DB.db()).get('files', id) as Promise<StoredFile | undefined>;
}

export function guessType(name: string): string {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  return ({ pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', heic: 'image/heic',
    doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    txt: 'text/plain', ics: 'text/calendar' } as Record<string, string>)[ext] ?? 'application/octet-stream';
}
export const isImage = (a: Attachment) => /^image\/(png|jpe?g|webp|gif)$/.test(a.type);
export function fmtSize(n: number): string {
  return n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;
}
export function dataUrl(f: StoredFile): string { return `data:${f.type};base64,${f.data}`; }

/** Opens the file in the phone's viewer (PDF, image, Word…) or, on the web, in a new tab. */
export async function openAttachment(a: Attachment): Promise<void> {
  const f = await getFile(a.id);
  if (!f) throw new Error('הקובץ לא נמצא במכשיר (אולי נמחק או שהפריט הגיע מגיבוי בלי קבצים)');
  if (isNative()) {
    const { WidgetBridge } = await import('./widget');
    await WidgetBridge.openFile({ name: f.name, mime: f.type, data: f.data });
    return;
  }
  const bin = atob(f.data), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type: f.type }));
  const w = window.open(url, '_blank');
  if (!w) { const l = document.createElement('a'); l.href = url; l.download = f.name; l.click(); }
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export async function shareAttachment(a: Attachment): Promise<void> {
  const f = await getFile(a.id);
  if (!f) throw new Error('הקובץ לא נמצא במכשיר');
  const bin = atob(f.data), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const { deliverFile } = await import('./exportDoc');
  await deliverFile(f.name, bytes, f.type, f.name);
}

/** Ids of files still referenced by an event, task or special date, also in the trash. */
export function referencedFileIds(items: { attachments?: Attachment[] }[], trashed: unknown[]): Set<string> {
  const ids = new Set<string>();
  for (const e of [...items, ...trashed.map((t: any) => t?.item ?? t)] as any[]) for (const a of e?.attachments ?? []) ids.add(a.id);
  return ids;
}

/** Deletes stored files nobody refers to (older than a day). Returns how many were removed. */
export async function cleanupFiles(items: { attachments?: Attachment[] }[], trashed: unknown[], now = Date.now()): Promise<number> {
  const keep = referencedFileIds(items, trashed);
  const d = await DB.db();
  const all = await d.getAll('files') as StoredFile[];
  let n = 0;
  for (const f of all) if (!keep.has(f.id) && now - (f.createdAt ?? 0) > 864e5) { await d.delete('files', f.id); n++; }
  return n;
}

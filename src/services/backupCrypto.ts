// What a backup file holds, and its encryption. AES-256-GCM with a key derived from the user's password (PBKDF2-SHA256).
// The password is never written into a backup; without it an encrypted file cannot be opened by anyone.
const ITER = 600_000;
const b64 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));

async function keyOf(password: string, salt: Uint8Array, iterations: number) {
  const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations }, raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export interface EncryptedBackup { app: 'yoman-yehudi'; format: 2; exportedAt: string; enc: { alg: 'AES-256-GCM'; kdf: 'PBKDF2-SHA256'; iter: number; salt: string; iv: string; data: string } }
export const isEncrypted = (p: any): p is EncryptedBackup => p?.app === 'yoman-yehudi' && !!p?.enc?.data;

export async function encryptText(text: string, password: string, iter = ITER): Promise<EncryptedBackup> {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyOf(password, salt, iter), new TextEncoder().encode(text)));
  return { app: 'yoman-yehudi', format: 2, exportedAt: new Date().toISOString(), enc: { alg: 'AES-256-GCM', kdf: 'PBKDF2-SHA256', iter, salt: b64(salt), iv: b64(iv), data: b64(data) } };
}
/** Throws when the password is wrong or the file was changed. */
export async function decryptText(p: EncryptedBackup, password: string): Promise<string> {
  const { iter, salt, iv, data } = p.enc;
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await keyOf(password, unb64(salt), iter), unb64(data)));
}

/** Values that stay on this phone and never enter a backup file. */
export const LOCAL_ONLY = ['backupPass', 'backupTarget'];
/** Removes the backup password, the backup location and the user's API keys from the data. */
export function withoutSecrets(data: Record<string, any[]>): Record<string, any[]> {
  const kv = (data.kv ?? []).filter(r => !LOCAL_ONLY.includes(r.key)).map(r => r.key === 'settings' && r.value?.places
    ? { ...r, value: { ...r.value, places: { ...r.value.places, googleKey: '', fsqKey: '' } } } : r);
  return { ...data, kv };
}
/** Restoring replaces everything – except what a backup never holds, which is taken from this phone. */
export function keepLocalSecrets(incoming: Record<string, any[]>, local: Record<string, any[]>): Record<string, any[]> {
  if (!incoming.kv) return incoming;
  const mine = (local.kv ?? []), places = mine.find(r => r.key === 'settings')?.value?.places;
  const kv = incoming.kv.filter(r => !LOCAL_ONLY.includes(r.key)).map(r => r.key === 'settings' && r.value?.places
    ? { ...r, value: { ...r.value, places: { ...r.value.places, googleKey: r.value.places.googleKey || places?.googleKey || '', fsqKey: r.value.places.fsqKey || places?.fsqKey || '' } } } : r);
  return { ...incoming, kv: [...kv, ...mine.filter(r => LOCAL_ONLY.includes(r.key))] };
}

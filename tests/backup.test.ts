import { describe, it, expect } from 'vitest';
import { encryptText, decryptText, isEncrypted, withoutSecrets, keepLocalSecrets } from '../src/services/backupCrypto';

const data = { events: [{ id: '1', title: 'אירוע' }], kv: [{ key: 'settings', value: { nusach: 'edot', places: { osm: true, googleKey: 'AIzaX', fsqKey: 'fsqX' } } }, { key: 'backupPass', value: 'סיסמה' }, { key: 'backupTarget', value: { uri: 'content://x' } }, { key: 'trash', value: [] }] };
describe('backup files', () => {
  it('hold no password, location or API keys', () => {
    const t = JSON.stringify(withoutSecrets(data));
    for (const s of ['AIzaX', 'fsqX', 'סיסמה', 'content://x']) expect(t).not.toContain(s);
    expect(t).toContain('אירוע'); expect(t).toContain('trash');
    expect((data.kv[0].value as any).places.googleKey).toBe("AIzaX");     // the live data is not touched
  });
  it('encryption: opens with the password only, and nothing readable is left in the file', async () => {
    const e = await encryptText(JSON.stringify(data), 'סיסמה ארוכה', 1000);
    expect(isEncrypted(JSON.parse(JSON.stringify(e)))).toBe(true);
    expect(JSON.stringify(e)).not.toContain('אירוע');
    expect(JSON.parse(await decryptText(e, 'סיסמה ארוכה'))).toEqual(data);
    await expect(decryptText(e, 'אחרת')).rejects.toThrow();
    const bad = JSON.parse(JSON.stringify(e)); bad.enc.data = 'A' + bad.enc.data.slice(1) === bad.enc.data ? 'B' + bad.enc.data.slice(1) : 'A' + bad.enc.data.slice(1);
    await expect(decryptText(bad, 'סיסמה ארוכה')).rejects.toThrow();
    expect((await encryptText('x', 'p', 1000)).enc.iv).not.toBe((await encryptText('x', 'p', 1000)).enc.iv);
  });
  it('restoring keeps this phone\'s password, location and keys', () => {
    const r = keepLocalSecrets(withoutSecrets({ ...data, kv: [{ key: 'settings', value: { nusach: 'ashkenaz', places: { googleKey: '', fsqKey: '' } } }] }), data);
    const g = (k: string) => r.kv.find(x => x.key === k)?.value;
    expect(g('settings').nusach).toBe('ashkenaz'); expect(g('settings').places.googleKey).toBe('AIzaX'); expect(g('backupPass')).toBe('סיסמה');
  });
});

import { describe, it, expect } from 'vitest';
import { parseRelease, buildOf } from '../src/services/update';

const rel = (tag: string) => ({ tag_name: tag, html_url: 'https://github.com/x/y/releases/tag/' + tag, body: 'notes',
  assets: [{ name: 'yoman-yehudi-1.4.60-debug.apk', browser_download_url: 'https://e/a.apk' }, { name: 'yoman-yehudi.apk', browser_download_url: 'https://e/yoman-yehudi.apk' }] });
describe('update check', () => {
  it('compares build numbers numerically (1.4.100 > 1.4.99)', () => {
    expect(buildOf('1.4.100')).toBeGreaterThan(buildOf('1.4.99'));
    expect(buildOf('1.5.1')).toBeGreaterThan(buildOf('1.4.999'));
  });
  it('newer release → "new" with the fixed-name APK link', () => {
    const r = parseRelease(rel('v1.4.60'), '1.4.57');
    expect(r).toMatchObject({ state: 'new', latest: '1.4.60', url: 'https://e/yoman-yehudi.apk' });
  });
  it('same or older → current; garbage → error', () => {
    expect(parseRelease(rel('v1.4.57'), '1.4.57').state).toBe('current');
    expect(parseRelease(rel('v1.4.50'), '1.4.57').state).toBe('current');
    expect(parseRelease({ tag_name: 'latest' }, '1.4.57').state).toBe('error');
  });
});

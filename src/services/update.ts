// In-app update check: reads the latest release of the app's public repository (GitHub API, no key) and
// compares its version with this build. Downloading opens the APK link in the browser; Android then offers to install.
// If the repository is not set up yet (404) the check says so – nothing else happens.
import { isNative } from './platform';

declare const __APP_VERSION__: string;
export const RELEASES_REPO = 'rimon5624/yoman-yehudi-app';

export interface UpdateInfo { state: 'new' | 'current' | 'not-set-up' | 'error'; latest?: string; url?: string; page?: string; notes?: string; error?: string }

/** "1.4.57" → 57 (the build number), comparable across releases. */
export function buildOf(v: string): number { const m = /(\d+)\.(\d+)\.(\d+)/.exec(v); return m ? +m[1] * 1e6 + +m[2] * 1e4 + +m[3] : 0; }

/** Android installs an update only over a copy signed with the same key: the project-key build and the private-key
 *  (release) build each follow their own file. */
export const APK_NAME = { debug: 'yoman-yehudi.apk', release: 'yoman-yehudi-release.apk' };
export function parseRelease(j: any, current: string, release = false): UpdateInfo {
  const tag = String(j?.tag_name ?? j?.name ?? '');
  const latest = /(\d+\.\d+\.\d+)/.exec(tag)?.[1];
  if (!latest) return { state: 'error', error: 'תשובה לא צפויה' };
  const apk = (j.assets ?? []).find((a: any) => a.name === APK_NAME[release ? 'release' : 'debug']);
  if (!apk) return { state: 'current', latest: current };      // nothing published for this signature
  return { state: buildOf(latest) > buildOf(current) ? 'new' : 'current', latest, url: apk?.browser_download_url, page: j.html_url, notes: j.body };
}

export async function checkForUpdate(current = __APP_VERSION__): Promise<UpdateInfo> {
  const u = `https://api.github.com/repos/${RELEASES_REPO}/releases/latest`;
  try {
    let status: number, data: any;
    if (isNative()) {
      const { CapacitorHttp } = await import('@capacitor/core');
      const r = await CapacitorHttp.get({ url: u, headers: { Accept: 'application/vnd.github+json' }, connectTimeout: 8000, readTimeout: 10000 });
      status = r.status; data = typeof r.data === 'string' ? JSON.parse(r.data || 'null') : r.data;
    } else {
      const r = await fetch(u, { headers: { Accept: 'application/vnd.github+json' } });
      status = r.status; data = r.ok ? await r.json() : null;
    }
    if (status === 404) return { state: 'not-set-up' };
    if (status !== 200) return { state: 'error', error: `HTTP ${status}` };
    const release = isNative() ? (await (await import('./widget')).WidgetBridge.buildInfo().catch(() => ({ release: false }))).release : false;
    return parseRelease(data, current, release);
  } catch (e: any) { return { state: 'error', error: String(e?.message ?? e) }; }
}

// Barcode reading with ZXing (WebAssembly, on the phone, no network). A code is accepted only if its check digit is right.
import { checkDigitOk } from '../engine/kosherLists';

let lib: Promise<any> | null = null;
export function reader(): Promise<any> {
  return lib ??= (async () => {
    const [z, wasm] = await Promise.all([import('zxing-wasm/reader'), import('zxing-wasm/reader/zxing_reader.wasm?url')]);
    await z.prepareZXingModule({ overrides: { locateFile: (p: string, prefix: string) => p.endsWith('.wasm') ? new URL(wasm.default, location.href).href : prefix + p }, fireImmediately: true });
    return z;
  })().catch(e => { lib = null; throw e; });
}
/** UPC-E (8 digits, small packages in America) → the full 12-digit code that lists use. */
export function expandUpcE(c: string): string {
  if (!/^[01]\d{7}$/.test(c)) return c; const n = c[0], d = c.slice(1, 7), k = c[7], l = d[5];
  const b = '012'.includes(l) ? d.slice(0, 2) + l + '0000' + d.slice(2, 5) : l === '3' ? d.slice(0, 3) + '00000' + d.slice(3, 5) : l === '4' ? d.slice(0, 4) + '00000' + d[4] : d.slice(0, 5) + '0000' + l;
  return n + b + k;
}
export async function readCode(img: ImageData | Blob): Promise<string | null> {
  const z = await reader(), r = await z.readBarcodes(img, { formats: ['EAN13', 'EAN8', 'UPCA', 'UPCE'], tryHarder: true, maxNumberOfSymbols: 1 });
  const x = r.find((q: any) => q.isValid !== false && q.text); if (!x) return null;
  const t = String(x.text).replace(/\D/g, ''), code = /UPC-?E/i.test(x.symbology ?? x.format ?? '') || /UPC-?E/i.test(x.format ?? '') ? expandUpcE(t) : t;
  return checkDigitOk(code) ? code : null;
}
export interface Camera { stop: () => void; torch: ((on: boolean) => Promise<void>) | null }
/** Shows the back camera in `video` and calls `onCode` once the same code was read twice in a row. `keep`: goes on to the next
 *  product; the same code counts again only after it was out of sight for two seconds. */
export async function openCamera(video: HTMLVideoElement, onCode: (code: string) => void, keep = false): Promise<Camera> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('unsupported');
  const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
  let live = true, last = '', told = '', seen = 0; const track = stream.getVideoTracks()[0], stop = () => { live = false; stream.getTracks().forEach(t => t.stop()); video.srcObject = null; };
  try {
    video.srcObject = stream; await video.play(); await reader();
  } catch (e) { stop(); throw e; }
  const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!;
  const loop = async () => {
    if (!live) return;
    if (video.videoWidth && !document.hidden) {
      // the middle of the picture, where the frame is drawn
      const w = video.videoWidth, h = video.videoHeight, sw = Math.round(w * 0.9), sh = Math.round(h * 0.6), k = Math.min(1, 1000 / sw); c.width = Math.round(sw * k); c.height = Math.round(sh * k);
      g.drawImage(video, (w - sw) / 2, (h - sh) / 2, sw, sh, 0, 0, c.width, c.height);
      const code = await readCode(g.getImageData(0, 0, c.width, c.height)).catch(() => null);
      if (!live) return; if (keep && code && code === told) { if (Date.now() - seen < 2000) { seen = Date.now(); last = ''; setTimeout(loop, 120); return; } told = ''; }
      if (code && code === last) { if (!keep) { stop(); onCode(code); return; } told = code; seen = Date.now(); onCode(code); } last = code ?? '';
    }
    setTimeout(loop, 120);
  };
  loop();
  const caps: any = track.getCapabilities?.() ?? {};
  return { stop, torch: caps.torch ? on => track.applyConstraints({ advanced: [{ torch: on } as any] }) : null };
}

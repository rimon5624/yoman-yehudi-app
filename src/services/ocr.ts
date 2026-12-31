// Reading the text of a photo with Tesseract (WebAssembly). Runs on the phone, with files that come with the app; the photo is
// neither sent nor kept.
let worker: Promise<any> | null = null, report: ((p: number) => void) | null = null;
function start(): Promise<any> {
  return worker ??= (async () => {
    const { createWorker } = await import('tesseract.js'), base = new URL('./ocr/', location.href.split('#')[0]).href;
    return createWorker(['heb', 'eng'], 1, { workerPath: base + 'worker.min.js', corePath: base + 'tesseract-core-simd-lstm.wasm.js', langPath: base.replace(/\/$/, ''), gzip: false, workerBlobURL: false, cacheMethod: 'none', logger: (m: any) => { if (m.status === 'recognizing text') report?.(m.progress); } });
  })().catch(e => { worker = null; throw e; });
}
/** Below this words are surely missing, and the user is told so. Found on real photos of packages. */
export const WEAK = 75;
/** Grey, evenly lit and large enough for small print. */
async function prepare(f: Blob, plain = false): Promise<HTMLCanvasElement> {
  const b = await createImageBitmap(f, { imageOrientation: 'from-image' }), long = Math.max(b.width, b.height), k = Math.min(plain ? 3 : 2, 2400 / long), c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k);
  const g = c.getContext('2d', { willReadFrequently: true })!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(b, 0, 0, c.width, c.height); b.close(); if (plain) return c;
  const im = g.getImageData(0, 0, c.width, c.height), d = im.data, w = c.width, h = c.height, L = new Float32Array(w * h); for (let i = 0; i < L.length; i++) L[i] = d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114;
  // the background is estimated in blocks; light print on a dark label is turned over
  const B = Math.max(24, Math.round(w / 40)), nx = Math.ceil(w / B), ny = Math.ceil(h / B), lo = new Float32Array(nx * ny), hi = new Float32Array(nx * ny); let mean = 0;
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const v: number[] = []; for (let j = y * B; j < Math.min(h, (y + 1) * B); j += 2) for (let i = x * B; i < Math.min(w, (x + 1) * B); i += 2) v.push(L[j * w + i]); v.sort((a, b) => a - b); lo[y * nx + x] = v[Math.floor(v.length * 0.05)]; hi[y * nx + x] = v[Math.floor(v.length * 0.95)]; mean += v[Math.floor(v.length / 2)] - (lo[y * nx + x] + hi[y * nx + x]) / 2; }
  const dark = mean < 0, at = (a: Float32Array, x: number, y: number) => { const fx = Math.min(nx - 1, Math.max(0, x / B - 0.5)), fy = Math.min(ny - 1, Math.max(0, y / B - 0.5)), x0 = fx | 0, y0 = fy | 0, x1 = Math.min(nx - 1, x0 + 1), y1 = Math.min(ny - 1, y0 + 1), u = fx - x0, v = fy - y0; return (a[y0 * nx + x0] * (1 - u) + a[y0 * nx + x1] * u) * (1 - v) + (a[y1 * nx + x0] * (1 - u) + a[y1 * nx + x1] * u) * v; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = at(lo, x, y), z = at(hi, x, y), r = Math.max(50, z - a); let v = dark ? (a + r - L[y * w + x]) / r : (L[y * w + x] - (z - r)) / r; v = Math.max(0, Math.min(1, v)) * 255; const i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
  g.putImageData(im, 0, 0); return c;
}
let now = 'heb+eng';
const lang = async (w: any, l: string) => { if (now !== l) { await w.reinitialize(l); now = l; } };
export async function readText(f: Blob, onProgress?: (p: number) => void): Promise<{ text: string; confidence: number; /** what the other readings of a weak picture gave */ others: string[] }> {
  let pass = 0; const all: string[] = []; report = p => onProgress?.(Math.min(0.99, pass ? 0.5 + (pass - 1 + p) / 8 : p / 2)); const [w, c] = await Promise.all([start(), prepare(f)]);
  const read = async (x: HTMLCanvasElement) => { const r = await w.recognize(x, { rotateAuto: true }); pass++; const text = String(r.data.text).replace(/[\u200e\u200f\u202a-\u202e]/g, '').replace(/\n{2,}/g, '\n').trim(); all.push(text); return { text, confidence: r.data.confidence as number }; };
  const done = (b: { text: string; confidence: number }) => ({ ...b, others: all.filter(t => t !== b.text) });
  // a label without Hebrew is read again as Latin letters alone; one that still reads badly, without the cleaning and lying on its side
  const good = (r: { text: string; confidence: number }) => r.confidence * Math.min(1, r.text.length / 60);
  try {
    const t0 = Date.now(); await lang(w, 'heb+eng'); let best = await read(c); if (good(best) >= 88) return done(best);
    const he = (best.text.match(/[א-ת]/g) ?? []).length, la = (best.text.match(/[a-z]/gi) ?? []).length;
    if (la > he * 2) { await lang(w, 'eng'); const r = await read(c); if (good(r) > good(best) - 5) best = r; }
    if (good(best) >= WEAK) return done(best);
    for (const make of [() => prepare(f, true), async () => turn(c, 1), async () => turn(c, -1)]) { if (Date.now() - t0 > 20000) break; const r = await read(await make()); if (good(r) > good(best) + 3) best = r; if (good(best) >= WEAK) break; }
    return done(best);
  } finally { report = null; }
}
function turn(c: HTMLCanvasElement, way: 1 | -1): HTMLCanvasElement { const o = document.createElement('canvas'); o.width = c.height; o.height = c.width; const g = o.getContext('2d')!; g.translate(o.width / 2, o.height / 2); g.rotate(way * Math.PI / 2); g.drawImage(c, -c.width / 2, -c.height / 2); return o; }
/** Frees the memory (some 100 MB) when the screen closes. */
export function stopOcr() { const w = worker; worker = null; now = 'heb+eng'; w?.then(x => x.terminate()).catch(() => { }); }

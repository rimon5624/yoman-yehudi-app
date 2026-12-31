// Reading the text of a photo with Tesseract (WebAssembly). Runs on the phone, with files that come with the app; the photo is
// neither sent nor kept.
let worker: Promise<any> | null = null, report: ((p: number) => void) | null = null;
function start(): Promise<any> {
  return worker ??= (async () => {
    const { createWorker } = await import('tesseract.js'), base = new URL('./ocr/', location.href.split('#')[0]).href;
    return createWorker(['heb', 'eng'], 1, { workerPath: base + 'worker.min.js', corePath: base + 'tesseract-core-simd-lstm.wasm.js', langPath: base.replace(/\/$/, ''), gzip: false, workerBlobURL: false, cacheMethod: 'none', logger: (m: any) => { if (m.status === 'recognizing text') report?.(m.progress); } });
  })().catch(e => { worker = null; throw e; });
}
/** Grey, evenly lit and large enough for small print. */
async function prepare(f: Blob): Promise<HTMLCanvasElement> {
  const b = await createImageBitmap(f, { imageOrientation: 'from-image' }), long = Math.max(b.width, b.height), k = Math.min(2, 2400 / long), c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k);
  const g = c.getContext('2d', { willReadFrequently: true })!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(b, 0, 0, c.width, c.height); b.close();
  const im = g.getImageData(0, 0, c.width, c.height), d = im.data, w = c.width, h = c.height, L = new Float32Array(w * h); for (let i = 0; i < L.length; i++) L[i] = d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114;
  // the background is estimated in blocks; light print on a dark label is turned over
  const B = Math.max(24, Math.round(w / 40)), nx = Math.ceil(w / B), ny = Math.ceil(h / B), lo = new Float32Array(nx * ny), hi = new Float32Array(nx * ny); let mean = 0;
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const v: number[] = []; for (let j = y * B; j < Math.min(h, (y + 1) * B); j += 2) for (let i = x * B; i < Math.min(w, (x + 1) * B); i += 2) v.push(L[j * w + i]); v.sort((a, b) => a - b); lo[y * nx + x] = v[Math.floor(v.length * 0.05)]; hi[y * nx + x] = v[Math.floor(v.length * 0.95)]; mean += v[Math.floor(v.length / 2)] - (lo[y * nx + x] + hi[y * nx + x]) / 2; }
  const dark = mean < 0, at = (a: Float32Array, x: number, y: number) => { const fx = Math.min(nx - 1, Math.max(0, x / B - 0.5)), fy = Math.min(ny - 1, Math.max(0, y / B - 0.5)), x0 = fx | 0, y0 = fy | 0, x1 = Math.min(nx - 1, x0 + 1), y1 = Math.min(ny - 1, y0 + 1), u = fx - x0, v = fy - y0; return (a[y0 * nx + x0] * (1 - u) + a[y0 * nx + x1] * u) * (1 - v) + (a[y1 * nx + x0] * (1 - u) + a[y1 * nx + x1] * u) * v; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = at(lo, x, y), z = at(hi, x, y), r = Math.max(50, z - a); let v = dark ? (a + r - L[y * w + x]) / r : (L[y * w + x] - (z - r)) / r; v = Math.max(0, Math.min(1, v)) * 255; const i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
  g.putImageData(im, 0, 0); return c;
}
export async function readText(f: Blob, onProgress?: (p: number) => void): Promise<{ text: string; confidence: number }> {
  report = onProgress ?? null; const [w, c] = await Promise.all([start(), prepare(f)]);
  try { const r = await w.recognize(c, { rotateAuto: true }); return { text: String(r.data.text).replace(/[\u200e\u200f\u202a-\u202e]/g, '').replace(/\n{2,}/g, '\n').trim(), confidence: r.data.confidence }; } finally { report = null; }
}
/** Frees the memory (some 100 MB) when the screen closes. */
export function stopOcr() { const w = worker; worker = null; w?.then(x => x.terminate()).catch(() => { }); }

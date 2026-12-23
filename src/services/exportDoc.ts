// One shareable "document" (title + sections of rows) → WhatsApp text, PDF, Excel or Word.
//  • PDF: pages are drawn on a canvas (the browser shapes Hebrew/RTL correctly) and wrapped with pdf-lib.
//  • Excel: write-excel-file, one sheet per section, right-to-left.  • Word: docx, bidirectional paragraphs/tables.
// Libraries load only when used. In the app the file is handed to the Android share sheet (WhatsApp, Drive, mail…).
import { isNative } from './platform';
import { showToast } from '../data/store';

export interface DocSection { heading: string; columns?: string[]; rows: string[][] }
export interface ShareDoc { title: string; subtitle?: string; sections: DocSection[]; footer?: string; fileBase: string }
export type ShareFormat = 'whatsapp' | 'text' | 'pdf' | 'xlsx' | 'docx';

const clean = (s: string) => (s ?? '').replace(/\s+/g, ' ').trim();

/** Plain text, WhatsApp style (*bold* headings, bullets). */
export function toText(d: ShareDoc): string {
  const out: string[] = [`*${d.title}*`];
  if (d.subtitle) out.push(d.subtitle);
  for (const s of d.sections) {
    if (!s.rows.length) continue;
    out.push('', `*${s.heading}*`);
    for (const r of s.rows) out.push('• ' + r.map(clean).filter(Boolean).join(' – '));
  }
  if (d.footer) out.push('', d.footer);
  return out.join('\n');
}

// ---------------------------------------------------------------- PDF (canvas pages → pdf-lib)
const FONT = '"Rubik","Heebo","Assistant","Noto Sans Hebrew",Arial,sans-serif';
export function renderPages(d: ShareDoc, W = 1240, H = 1754): HTMLCanvasElement[] {
  const pages: HTMLCanvasElement[] = [];
  const M = 90, inner = W - 2 * M;
  let cv!: HTMLCanvasElement, ctx!: CanvasRenderingContext2D, y = 0;
  const newPage = () => {
    cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    ctx = cv.getContext('2d')!; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    ctx.direction = 'rtl'; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
    pages.push(cv); y = M;
    ctx.fillStyle = '#888'; ctx.font = `400 20px ${FONT}`; ctx.textAlign = 'left';
    ctx.fillText(`${pages.length}`, M, H - 50); ctx.textAlign = 'right';
  };
  const ensure = (h: number) => { if (y + h > H - M) newPage(); };
  const wrap = (text: string, maxW: number): string[] => {
    const words = clean(text).split(' '); const lines: string[] = []; let cur = '';
    for (const w of words) { const t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
    if (cur) lines.push(cur); return lines.length ? lines : [''];
  };
  newPage();
  ctx.fillStyle = '#1f4e8c'; ctx.font = `700 48px ${FONT}`;
  for (const l of wrap(d.title, inner)) { y += 56; ctx.fillText(l, W - M, y); }
  if (d.subtitle) { ctx.fillStyle = '#555'; ctx.font = `400 28px ${FONT}`; for (const l of wrap(d.subtitle, inner)) { y += 40; ctx.fillText(l, W - M, y); } }
  y += 20;
  for (const s of d.sections) {
    if (!s.rows.length) continue;
    ensure(120);
    y += 30; ctx.fillStyle = '#1f4e8c'; ctx.font = `700 34px ${FONT}`; y += 36; ctx.fillText(s.heading, W - M, y);
    y += 14; ctx.strokeStyle = '#1f4e8c'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(M, y); ctx.lineTo(W - M, y); ctx.stroke(); y += 8;
    const ncol = Math.max(1, s.columns?.length ?? Math.max(...s.rows.map(r => r.length)));
    const colW = inner / ncol;
    const drawRow = (cells: string[], bold: boolean) => {
      ctx.font = `${bold ? 700 : 400} 26px ${FONT}`;
      const wrapped = Array.from({ length: ncol }, (_, i) => wrap(cells[i] ?? '', colW - 20));
      const h = Math.max(...wrapped.map(w => w.length)) * 34 + 16;
      ensure(h);
      if (bold) { ctx.fillStyle = '#eef3fb'; ctx.fillRect(M, y, inner, h); }
      ctx.fillStyle = '#222';
      wrapped.forEach((lines, i) => { const x = W - M - i * colW - 10; lines.forEach((l, k) => ctx.fillText(l, x, y + 34 + k * 34)); });
      y += h; ctx.strokeStyle = '#ddd'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(M, y); ctx.lineTo(W - M, y); ctx.stroke();
    };
    if (s.columns?.length) drawRow(s.columns, true);
    for (const r of s.rows) drawRow(r, false);
  }
  if (d.footer) { ensure(60); y += 50; ctx.fillStyle = '#888'; ctx.font = `400 22px ${FONT}`; ctx.fillText(d.footer, W - M, y); }
  return pages;
}
export async function toPdf(d: ShareDoc): Promise<Uint8Array> {
  const { PDFDocument } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  pdf.setTitle(d.title); pdf.setCreator('יומן יהודי');
  for (const cv of renderPages(d)) {
    const png = await pdf.embedPng(cv.toDataURL('image/png'));
    const page = pdf.addPage([595.28, 841.89]); // A4 in points
    page.drawImage(png, { x: 0, y: 0, width: 595.28, height: 841.89 });
  }
  return pdf.save();
}

// ---------------------------------------------------------------- Excel
export async function toXlsx(d: ShareDoc): Promise<Blob> {
  const { default: writeXlsxFile } = await import('write-excel-file');
  const secs = d.sections.filter(s => s.rows.length);
  const names: string[] = [];
  const data = secs.map(s => {
    const ncol = Math.max(1, s.columns?.length ?? Math.max(...s.rows.map(r => r.length)));
    const head = (s.columns ?? Array.from({ length: ncol }, () => '')).map(v => ({ value: v, fontWeight: 'bold' as const, backgroundColor: '#EEF3FB' }));
    const rows = s.rows.map(r => Array.from({ length: ncol }, (_, i) => ({ value: r[i] ?? '' })));
    let n = s.heading.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'גיליון'; while (names.includes(n)) n = n.slice(0, 28) + names.length;
    names.push(n);
    return s.columns?.length ? [head, ...rows] : rows;
  });
  if (!data.length) data.push([[{ value: d.title }]]), names.push('גיליון');
  return await (writeXlsxFile as any)(data, { sheets: names, rightToLeft: true, columns: data.map(sh => Array.from({ length: (sh[0] as any[])?.length ?? 1 }, () => ({ width: 28 }))) });
}

// ---------------------------------------------------------------- Word
export async function toDocx(d: ShareDoc): Promise<Blob> {
  const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, HeadingLevel, WidthType, AlignmentType } = await import('docx');
  const p = (text: string, o: { bold?: boolean; heading?: any; size?: number } = {}) => new Paragraph({ bidirectional: true, alignment: AlignmentType.RIGHT, heading: o.heading, children: [new TextRun({ text, bold: o.bold, rightToLeft: true, size: o.size, font: 'Arial' })] });
  const children: any[] = [p(d.title, { heading: HeadingLevel.TITLE })];
  if (d.subtitle) children.push(p(d.subtitle));
  for (const s of d.sections) {
    if (!s.rows.length) continue;
    children.push(p(s.heading, { heading: HeadingLevel.HEADING_2 }));
    const ncol = Math.max(1, s.columns?.length ?? Math.max(...s.rows.map(r => r.length)));
    if (ncol === 1 && !s.columns) { for (const r of s.rows) children.push(new Paragraph({ bidirectional: true, alignment: AlignmentType.RIGHT, bullet: { level: 0 }, children: [new TextRun({ text: r[0] ?? '', rightToLeft: true, font: 'Arial' })] })); continue; }
    const row = (cells: string[], bold = false) => new TableRow({ tableHeader: bold, children: Array.from({ length: ncol }, (_, i) => new TableCell({ width: { size: Math.floor(100 / ncol), type: WidthType.PERCENTAGE }, children: [p(cells[i] ?? '', { bold })] })) });
    children.push(new Table({ visuallyRightToLeft: true, width: { size: 100, type: WidthType.PERCENTAGE }, rows: [...(s.columns ? [row(s.columns, true)] : []), ...s.rows.map(r => row(r))] }));
  }
  if (d.footer) children.push(p(d.footer, { size: 18 }));
  return Packer.toBlob(new Document({ creator: 'יומן יהודי', title: d.title, sections: [{ properties: {}, children }] }));
}

// ---------------------------------------------------------------- delivery
const MIME: Record<string, string> = { pdf: 'application/pdf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
async function toBase64(data: Blob | Uint8Array): Promise<string> {
  const buf = data instanceof Uint8Array ? data : new Uint8Array(await data.arrayBuffer());
  let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
}
export async function deliverFile(name: string, data: Blob | Uint8Array, mime: string, title: string) {
  if (isNative()) {
    const { Filesystem, Directory } = await import('@capacitor/filesystem');
    const { Share } = await import('@capacitor/share');
    const r = await Filesystem.writeFile({ path: name, data: await toBase64(data), directory: Directory.Cache });
    await Share.share({ title, files: [r.uri], dialogTitle: 'שיתוף' });
    return;
  }
  const blob = data instanceof Blob ? data : new Blob([data as any], { type: mime });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}

export async function shareDoc(d: ShareDoc, f: ShareFormat) {
  try {
    if (f === 'whatsapp') { window.open(`https://wa.me/?text=${encodeURIComponent(toText(d))}`, '_blank'); return; }
    if (f === 'text') { const { shareText } = await import('./share'); await shareText(d.title, toText(d)); return; }
    const name = `${d.fileBase}.${f}`;
    const data = f === 'pdf' ? await toPdf(d) : f === 'xlsx' ? await toXlsx(d) : await toDocx(d);
    await deliverFile(name, data, MIME[f], d.title);
  } catch (e: any) {
    if (e?.name !== 'AbortError' && !/cancel/i.test(String(e?.message))) showToast(`השיתוף נכשל: ${e?.message ?? e}`, 'error');
  }
}

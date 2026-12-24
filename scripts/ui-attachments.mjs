// UI checks for files attached to events: attach a PDF and an image, thumbnail, save, 📎 in the agenda, open, remove,
// survives a reload, included in the backup, kept by the clean-up while referenced.
// Usage: npx vite preview --port 4173 & node scripts/ui-attachments.mjs <outDir>
import puppeteer from 'puppeteer-core';
import { openAll } from './open-all.mjs';
import { writeFileSync, mkdirSync, readFileSync, readdirSync, unlinkSync } from 'node:fs';
const OUT = process.argv[2] ?? 'attach-out';
const BASE = process.env.BASE ?? 'http://localhost:4173/';
mkdirSync(OUT + '/att', { recursive: true });
// test files: a one-page PDF (pdf-lib) and a small PNG
const { PDFDocument } = await import('pdf-lib');
const pdf = await PDFDocument.create(); pdf.addPage([200, 200]);
writeFileSync(OUT + '/att/invitation.pdf', await pdf.save());
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAHUlEQVR42mP8z8BQz0AEYBxVSF+FAAhKDveksOjmAAAAAElFTkSuQmCC', 'base64');
writeFileSync(OUT + '/att/schedule.png', PNG);

const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/opt/google/chrome/chrome', headless: true, args: ['--no-sandbox'] });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const page = await b.newPage();
const fail = async (m) => { console.log('FAIL: ' + m); try { await page.screenshot({ path: OUT + '/attach-fail.png' }); } catch { } await b.close(); process.exit(1); };
const step = async (name, fn) => { try { await fn(); console.log('✓ ' + name); } catch (e) { await fail(`${name}: ${e.message}`); } };
await page.setRequestInterception(true);
page.on('request', req => req.url().startsWith(BASE) ? req.continue() : req.respond({ status: 404, body: '' }));
page.on('pageerror', e => fail('page error ' + e.message));
await page.setViewport({ width: 393, height: 852, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await page.emulateTimezone('Asia/Jerusalem');
await page.goto(BASE, { waitUntil: 'load' }); await page.waitForFunction(() => document.querySelectorAll('button').length > 0, { timeout: 20000 }); await new Promise(r => setTimeout(r, 400));
await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.includes('התחלה'))?.click());
const go = async (h) => { await page.evaluate(x => { location.hash = x; }, h); await sleep(700);  await page.evaluate(openAll); await sleep(80); };
const clickText = (t, sel = 'button, a, label') => page.evaluate((t, s) => { const el = [...document.querySelectorAll(s)].find(e => e.textContent.trim().includes(t) && e.offsetParent !== null); if (el) el.click(); return !!el; }, t, sel);
const idb = (store) => page.evaluate(s => new Promise(r => { const q = indexedDB.open('yoman-yehudi'); q.onsuccess = () => { const g = q.result.transaction(s).objectStore(s).getAll(); g.onsuccess = () => r(g.result); }; }), store);
const atts = () => page.$$eval('[data-att]', l => l.map(e => e.dataset.att));

await step('database upgraded to v2 with a files store', async () => {
  const v = await page.evaluate(() => new Promise(r => { const q = indexedDB.open('yoman-yehudi'); q.onsuccess = () => r([q.result.version, [...q.result.objectStoreNames]]); }));
  if (v[0] !== 2 || !v[1].includes('files')) throw new Error(JSON.stringify(v));
});
let id;
await step('attach a PDF and an image to a new event, thumbnail shown, save', async () => {
  await go('/event/new?date=2026-12-24&time=19:00');
  await page.type('main input.input', 'חתונה של דני');
  const input = await page.$('[data-attachments] input[type=file][multiple]');
  await input.uploadFile(OUT + '/att/invitation.pdf', OUT + '/att/schedule.png');
  await page.waitForFunction(() => document.querySelectorAll('[data-att]').length === 2, { timeout: 5000 });
  await page.waitForSelector('[data-att="schedule.png"] img', { timeout: 3000 });
  if (!(await page.$eval('[data-att="schedule.png"] img', e => e.src)).startsWith('data:image/png')) throw new Error('no thumbnail');
  if (await page.$eval('[data-att="invitation.pdf"]', e => e.innerText).then(t => !/PDF/.test(t))) throw new Error('no PDF badge');
  await page.evaluate(() => document.querySelector('[data-attachments]').scrollIntoView());
  await page.screenshot({ path: OUT + '/attach-editor.png' });
  await clickText('שמירה', 'header button'); await sleep(600);
  const ev = (await idb('events')).find(e => e.title === 'חתונה של דני');
  if (ev?.attachments?.length !== 2) throw new Error('not saved on event: ' + JSON.stringify(ev?.attachments));
  id = ev.id;
  const files = await idb('files');
  const pdfRow = files.find(f => f.name === 'invitation.pdf');
  if (!pdfRow || pdfRow.type !== 'application/pdf' || Buffer.from(pdfRow.data, 'base64').toString('latin1', 0, 5) !== '%PDF-') throw new Error('pdf bytes');
});
await step('📎 in the agenda; opening hands the file to the browser', async () => {
  await go('/day/2026-12-24'); await sleep(300);
  if (!(await page.evaluate(() => document.body.innerText)).includes('📎')) throw new Error('no clip in agenda');
  await go('/event/' + id);
  await page.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(String(u)); return {}; }; });
  await page.click('[data-att="invitation.pdf"] .att-open'); await sleep(400);
  const opened = await page.evaluate(() => window.__opened);
  if (!opened.length || !opened[0].startsWith('blob:')) throw new Error('open: ' + opened);
  const type = await page.evaluate(u => fetch(u).then(r => r.blob()).then(b => b.type + ' ' + b.size), opened[0]);
  if (!type.startsWith('application/pdf')) throw new Error('blob ' + type);
});
await step('survives a reload; removing one keeps the other', async () => {
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => document.querySelectorAll('button').length > 0, { timeout: 20000 }); await new Promise(r => setTimeout(r, 400)); await go('/event/' + id);
  if ((await atts()).length !== 2) throw new Error('after reload ' + await atts());
  await page.click('button[aria-label="הסרת schedule.png"]'); await sleep(200);
  await clickText('שמירה', 'header button'); await sleep(600);
  const ev = (await idb('events')).find(e => e.id === id);
  if (ev.attachments.map(a => a.name).join() !== 'invitation.pdf') throw new Error(JSON.stringify(ev.attachments));
});
await step('backup file contains the attached file', async () => {
  const dir = OUT + '/dl'; mkdirSync(dir, { recursive: true }); for (const f of readdirSync(dir)) unlinkSync(dir + '/' + f);
  const cdp = await page.createCDPSession(); await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dir });
  await go('/settings/data');
  if (!await clickText('יצירת גיבוי', 'button')) throw new Error('no export button');
  for (let i = 0; i < 30 && !readdirSync(dir).some(f => f.endsWith('.json')); i++) await sleep(200);
  const f = readdirSync(dir).find(x => x.endsWith('.json'));
  const j = JSON.parse(readFileSync(dir + '/' + f, 'utf8'));
  if (!j.data.files?.some(x => x.name === 'invitation.pdf')) throw new Error('files missing from backup');
});
await step('clean-up keeps referenced files and removes old unreferenced ones', async () => {
  const r = await page.evaluate(async () => {
    const m = await import('/src/services/attachments.ts').catch(() => null);
    return m ? 'dev' : 'built';
  });
  // the built app has no module path: check the effect instead – an old orphan row is gone after a resume
  await page.evaluate(() => new Promise(res => { const q = indexedDB.open('yoman-yehudi'); q.onsuccess = () => { const t = q.result.transaction('files', 'readwrite'); t.objectStore('files').put({ id: 'orphan', name: 'x.txt', type: 'text/plain', size: 1, data: 'eA==', createdAt: 0 }); t.oncomplete = res; }; }));
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => document.querySelectorAll('button').length > 0, { timeout: 20000 }); await new Promise(r => setTimeout(r, 400)); await sleep(1500);
  const names = (await idb('files')).map(f => f.id === 'orphan' ? 'orphan' : f.name);
  if (names.includes('orphan')) throw new Error('orphan kept ' + r);
  if (!names.includes('invitation.pdf')) throw new Error('referenced file removed');
});
await b.close();
console.log('attachments OK');

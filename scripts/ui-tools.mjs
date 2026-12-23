// UI checks for the small tools: mourning, gematria, Kiddush Levana (+ home card), challah, maaser.
// Usage: npx vite preview --port 4173 & node scripts/ui-tools.mjs <outDir>
import puppeteer from 'puppeteer-core';
const OUT = process.argv[2] ?? 'tools-out';
const BASE = process.env.BASE ?? 'http://localhost:4173/';
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/opt/google/chrome/chrome', headless: true, args: ['--no-sandbox'] });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const page = await b.newPage();
const fail = async (m) => { console.log('FAIL: ' + m); try { await page.screenshot({ path: OUT + '/tools-fail.png' }); } catch { } await b.close(); process.exit(1); };
const step = async (name, fn) => { try { await fn(); console.log('✓ ' + name); } catch (e) { await fail(`${name}: ${e.message}`); } };
await page.setViewport({ width: 393, height: 852, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await page.emulateTimezone('Asia/Jerusalem');
// fixed clock: 20 Oct 2026 21:00 – inside the Kiddush Levana window of Cheshvan 5787 (14–26 Oct)
await page.evaluateOnNewDocument(() => { const fixed = new Date('2026-10-20T21:00:00+03:00').getTime(), start = Date.now(), R = Date;
  // eslint-disable-next-line no-global-assign
  Date = class extends R { constructor(...a) { if (a.length) super(...a); else super(fixed + (R.now() - start)); } static now() { return fixed + (R.now() - start); } }; });
page.on('pageerror', e => fail('page error ' + e.message));
page.on('dialog', d => d.accept());
await page.goto(BASE, { waitUntil: 'load' }); await page.waitForFunction(() => document.querySelectorAll('button').length > 0, { timeout: 20000 }); await new Promise(r => setTimeout(r, 400));
await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.includes('התחלה'))?.click());
const go = async (h) => { await page.evaluate(x => { location.hash = x; }, h); await sleep(700); };
const text = () => page.$eval('body', e => e.innerText);
const clickText = (t, sel = 'button, a, label') => page.evaluate((t, s) => { const el = [...document.querySelectorAll(s)].find(e => e.textContent.trim().includes(t) && e.offsetParent !== null); if (el) el.click(); return !!el; }, t, sel);
const setDate = async (idx, v) => page.evaluate((i, v) => { const el = document.querySelectorAll('input[type=date]')[i]; const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); }, idx, v);

await step('More has the tool tiles', async () => {
  await go('/more'); const t = await text();
  for (const s of ['מחשבון אבלות', 'ברכת הלבנה', 'הפרשת חלה', 'מעשר כספים', 'גימטריה']) if (!t.includes(s)) throw new Error(s);
});
await step('Kiddush Levana card on the home screen, hidden after "said"', async () => {
  await go('/'); let t = await text();
  if (!/ברכת הלבנה/.test(t) || !/אפשר לברך עד/.test(t)) throw new Error('card missing');
  await clickText('בירכתי'); await sleep(300); t = await text();
  if (/אפשר לברך עד/.test(t)) throw new Error('card still shown');
});
await step('Kiddush Levana screen: molad, times, settings', async () => {
  await go('/levana'); const t = await text();
  if (!/המולד/.test(t) || !/מתחילים לברך/.test(t) || !/סוף הזמן/.test(t) || !/✓ בירכתי/.test(t)) throw new Error('missing');
  await page.screenshot({ path: OUT + '/tool-levana.png' });
});
await step('mourning calculator (parent): shiva, sheloshim, kaddish, 12 months, yahrzeit; save as yahrzeit', async () => {
  await go('/mourning'); await setDate(0, '2026-10-21'); await setDate(1, '2026-10-22'); await sleep(300);
  const t = await text();
  for (const s of ['שבעה', 'שלושים', 'אמירת קדיש – 11 חודשים', '12 חודשי אבלות', 'יארצייט ראשון']) if (!t.includes(s)) throw new Error(s);
  if (!/עד הבוקר של .*28 באוקטובר 2026/.test(t)) throw new Error('shiva end');
  await page.type('main input.input', 'אברהם בן יצחק'); await clickText('שמירה כאזכרה ביומן'); await sleep(500);
  await go('/special'); if (!(await text()).includes('אברהם בן יצחק')) throw new Error('yahrzeit not saved');
});
await step('gematria', async () => {
  await go('/gematria'); await page.type('main input.input', 'שלום'); await sleep(200);
  const t = await text(); if (!/376/.test(t) || !/936/.test(t)) throw new Error('values');
});
await step('challah: thresholds and bracha text', async () => {
  await go('/challah'); let t = await text();
  if (!/מפרישים חלה בברכה/.test(t) || !/לְהַפְרִישׁ חַלָּה/.test(t)) throw new Error('2 kg → bracha');
  await page.evaluate(() => { const r = document.querySelector('input[type=range]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(r, '1.4'); r.dispatchEvent(new Event('input', { bubbles: true })); }); await sleep(200);
  t = await text(); if (!/בלי ברכה/.test(t)) throw new Error('1.4 kg → no bracha');
});
await step('maaser: income, donation, balance', async () => {
  await go('/maaser');
  await page.type('input[placeholder="סכום ₪"]', '12000'); await clickText('הוספה', '.card button'); await sleep(300);
  await clickText('תרומה / צדקה', '.seg button'); await page.type('input[placeholder="סכום ₪"]', '500'); await clickText('הוספה', '.card button'); await sleep(300);
  const t = await text(); if (!/700/.test(t) || !/נותר לתת/.test(t)) throw new Error('balance: ' + t.slice(0, 300));
  await page.screenshot({ path: OUT + '/tool-maaser.png' });
});
await step('automatic GPS failure on launch is silent; settings "location check" explains', async () => {
  await go('/settings/jewish'); if (!(await clickText('עדכון מיקום אוטומטי (GPS)', 'label'))) throw new Error('toggle not found'); await sleep(300);
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => document.querySelectorAll('button').length > 0, { timeout: 20000 }); await new Promise(r => setTimeout(r, 400)); await sleep(1500); // no geolocation permission in this browser
  const toast = await page.$eval('.toast', e => e.textContent).catch(() => '');
  if (/מיקום/.test(toast)) throw new Error('error toast on launch: ' + toast);
  await go('/settings/jewish'); await clickText('בדיקת מיקום');
  for (let i = 0; i < 40 && !/✗|✓/.test(await text()); i++) await sleep(1000);
  if (!/✗|✓/.test(await text())) throw new Error('no diagnostic result');
});
await b.close();
console.log('tools OK');

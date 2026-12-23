// UI checks for entering a date without knowing the year: Hebrew date + Gregorian year, Hebrew date + "years passed",
// Gregorian date + "years passed", and the editable "age today" field on a birthday.
// Usage: npx vite preview --port 4173 & node scripts/ui-datepick.mjs <outDir>
import puppeteer from 'puppeteer-core';
const OUT = process.argv[2] ?? 'datepick-out';
const BASE = process.env.BASE ?? 'http://localhost:4173/';
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/opt/google/chrome/chrome', headless: true, args: ['--no-sandbox'] });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const page = await b.newPage();
const fail = async (m) => { console.log('FAIL: ' + m); try { await page.screenshot({ path: OUT + '/datepick-fail.png' }); } catch { } await b.close(); process.exit(1); };
const step = async (name, fn) => { try { await fn(); console.log('✓ ' + name); } catch (e) { await fail(`${name}: ${e.message}`); } };
await page.setRequestInterception(true);
page.on('request', req => req.url().startsWith(BASE) ? req.continue() : req.respond({ status: 404, body: '' }));
await page.setViewport({ width: 393, height: 852, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await page.emulateTimezone('Asia/Jerusalem');
await page.evaluateOnNewDocument(() => { // Friday 13 Nov 2026 (3 Kislev 5787), 10:00
  const fixed = new Date('2026-11-13T10:00:00+02:00').getTime(), start = Date.now(), R = Date;
  // eslint-disable-next-line no-global-assign
  Date = class extends R { constructor(...a) { if (a.length) super(...a); else super(fixed + (R.now() - start)); } static now() { return fixed + (R.now() - start); } };
});
page.on('pageerror', e => fail('page error ' + e.message));
await page.goto(BASE, { waitUntil: 'load' }); await page.waitForFunction(() => document.querySelectorAll('button').length > 0, { timeout: 20000 }); await new Promise(r => setTimeout(r, 400));
await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.includes('התחלה'))?.click());
const go = async (h) => { await page.evaluate(x => { location.hash = x; }, h); await sleep(600); };
const text = () => page.$eval('body', e => e.innerText);
const sheetText = () => page.$eval('.sheet', e => e.innerText);
const clickText = (t, sel = 'button, a, label') => page.evaluate((t, s) => { const el = [...document.querySelectorAll(s)].find(e => e.textContent.trim().includes(t) && e.offsetParent !== null); if (el) el.click(); return !!el; }, t, sel);
const pick = (i, v) => page.evaluate((i, v) => { const s = document.querySelectorAll('.sheet select')[i]; s.value = String(v); s.dispatchEvent(new Event('change', { bubbles: true })); }, i, v);
const typeIn = async (sel, v) => { await page.$eval(sel, e => { e.value = ''; }); await page.type(sel, v); await sleep(150); };
const dateVal = () => page.$eval('main input[type=date]', e => e.value);

await step('Hebrew date with a Gregorian year: 15 Shevat 1974 → 7 Feb 1974', async () => {
  await go('/special/new?kind=birthday');
  if (!await clickText('לפי תאריך עברי')) throw new Error('no picker button');
  await sleep(300);
  if (!await clickText('שנה לועזית', '.sheet button')) throw new Error('no Gregorian-year mode');
  await sleep(200);
  await pick(1, 11); await pick(0, 15);
  await typeIn('.sheet input[data-greg-year]', '1974');
  const t = await sheetText();
  if (!/ט״ו בשבט תשל״ד/.test(t)) throw new Error('preview: ' + t);
  await page.screenshot({ path: OUT + '/datepick-greg-year.png' });
  await clickText('בחירה', '.sheet button'); await sleep(300);
  if (await dateVal() !== '1974-02-07') throw new Error('date ' + await dateVal());
});
await step('Tevet date that falls twice in 1990 offers both', async () => {
  await clickText('לפי תאריך עברי'); await sleep(300);
  await clickText('שנה לועזית', '.sheet button'); await sleep(200);
  await pick(1, 10); await pick(0, 10);
  await typeIn('.sheet input[data-greg-year]', '1990');
  const t = await sheetText();
  if (!/פעמיים בשנת 1990/.test(t)) throw new Error('no double notice: ' + t);
  await page.screenshot({ path: OUT + '/datepick-twice.png' });
  await typeIn('.sheet input[data-greg-year]', '1992'); await pick(0, 15);
  if (!/לא חל בשנת 1992/.test(await sheetText())) throw new Error('no "not in year" notice');
  await clickText('ביטול', '.sheet button'); await sleep(300);
});
await step('Hebrew date + years passed: 1 Kislev, age 52 → 5735', async () => {
  await clickText('לפי תאריך עברי'); await sleep(300);
  if (!await clickText('מספר שנים', '.sheet button')) throw new Error('no years mode');
  await sleep(200);
  await pick(1, 9); await pick(0, 1);
  await typeIn('.sheet input[data-ago-heb]', '52');
  const t = await sheetText();
  if (!/א׳ בכסלו תשל״ה/.test(t)) throw new Error('preview: ' + t);
  await page.screenshot({ path: OUT + '/datepick-ago-heb.png' });
  await clickText('בחירה', '.sheet button'); await sleep(300);
  if (await dateVal() !== '1974-11-15') throw new Error('date ' + await dateVal());
  if (await page.$eval('input[data-years-field]', e => e.value) !== '52') throw new Error('age field');
});
await step('editable "age today" field moves the year (Hebrew basis)', async () => {
  await typeIn('input[data-years-field]', '40');
  if (!/א׳ בכסלו תשמ״ז/.test(await text())) throw new Error('hebrew after age 40: ' + (await text()).slice(0, 400));
  if (await dateVal() !== '1986-12-03') throw new Error('date ' + await dateVal());
});
await step('Gregorian date + years passed', async () => {
  if (!await clickText('לא זוכר את השנה')) throw new Error('no Gregorian helper');
  await sleep(300);
  await pick(1, 11); await pick(0, 14);
  await typeIn('.sheet input[data-ago-greg]', '52');
  await page.screenshot({ path: OUT + '/datepick-ago-greg.png' });
  await clickText('בחירה', '.sheet button'); await sleep(300);
  if (await dateVal() !== '1973-11-14') throw new Error('date ' + await dateVal());
});
await step('after-sunset birth: picking a Hebrew date stores the evening before', async () => {
  await go('/special/new?kind=birthday');
  await clickText('האירוע היה אחרי השקיעה', 'label'); await sleep(200);
  await clickText('לפי תאריך עברי'); await sleep(300);
  await clickText('שנה לועזית', '.sheet button'); await sleep(200);
  await pick(1, 11); await pick(0, 15);
  await typeIn('.sheet input[data-greg-year]', '1974');
  await clickText('בחירה', '.sheet button'); await sleep(300);
  if (await dateVal() !== '1974-02-06') throw new Error('date ' + await dateVal());
  if (!/ט״ו בשבט תשל״ד/.test(await text())) throw new Error('hebrew shown');
});
await b.close();
console.log('datepick OK');

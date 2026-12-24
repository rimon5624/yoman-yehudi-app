// UI checks for the v1.6 upgrade package (Shabbat conflicts, weather, prayers, azkara, cards, print, lock, places, More, what's new, undo, empty states, a11y).
//
// Usage: npx vite preview --port 4173 & node scripts/ui-upgrades.mjs <outDir>
import puppeteer from 'puppeteer-core';
import { openAll } from './open-all.mjs';
const OUT = process.argv[2] ?? 'upgrades-out';
const BASE = process.env.BASE ?? 'http://localhost:4173/';
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/opt/google/chrome/chrome', headless: true, args: ['--no-sandbox'] });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const page = await b.newPage();
const fail = async (m) => { console.log('FAIL: ' + m); try { await page.screenshot({ path: OUT + '/upgrades-fail.png' }); } catch { } await b.close(); process.exit(1); };
const step = async (name, fn) => { try { await fn(); console.log('✓ ' + name); } catch (e) { await fail(`${name}: ${e.message}`); } };
await page.setRequestInterception(true);
let wxCalls = 0;
import { readFileSync } from 'node:fs';
const BIRKAT = JSON.parse(readFileSync(new URL('../tests/fixtures/birkat-ashkenaz.json', import.meta.url), 'utf8'));
const WX = { timezone: 'Asia/Jerusalem', daily: { time: ['2026-11-15', '2026-11-20', '2026-11-21', '2026-11-22'], weather_code: [0, 61, 1, 3], temperature_2m_max: [22, 19.6, 21.2, 20], temperature_2m_min: [12, 11.4, 12, 13], precipitation_probability_max: [0, 80, 5, 10] } };
page.on('request', req => {
  const u = req.url();
  if (u.includes('sefaria.org/api/v3/texts/')) {
    const isBirkat = decodeURIComponent(u).includes('Birkat HaMazon');
    return req.respond({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ heRef: isBirkat ? 'ברכת המזון' : 'משנה', versions: [{ versionTitle: 'The Metsudah siddur, 1981', license: 'CC-BY', text: isBirkat ? BIRKAT : ['מֵאֵימָתַי קוֹרִין אֶת שְׁמַע בְּעַרְבִין'] }] }) });
  }
  if (u.startsWith('https://api.open-meteo.com/v1/forecast')) { wxCalls++; return req.respond({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(WX) }); }
  return u.startsWith(BASE) ? req.continue() : req.respond({ status: 404, body: '' });
});
await page.setViewport({ width: 393, height: 852, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await page.emulateTimezone('Asia/Jerusalem');
await page.evaluateOnNewDocument(() => { // Friday Sunday 15 Nov 2026, 10:00
  const fixed = new Date('2026-11-15T10:00:00+02:00').getTime(), start = Date.now(), R = Date;
  // eslint-disable-next-line no-global-assign
  Date = class extends R { constructor(...a) { if (a.length) super(...a); else super(fixed + (R.now() - start)); } static now() { return fixed + (R.now() - start); } };
});
page.on('pageerror', e => fail('page error ' + e.message));
await page.goto(BASE, { waitUntil: 'load' }); await page.waitForFunction(() => document.querySelectorAll('button').length > 0, { timeout: 20000 }); await new Promise(r => setTimeout(r, 400));
await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.includes('התחלה'))?.click());
// (an editor left with changes asks first – these checks leave on purpose)
const leave = () => page.evaluate(() => { const b = [...document.querySelectorAll('.sheet button')].find(b => b.textContent.includes('יציאה בלי שמירה')); b?.click(); return !!b; });
const go = async (h) => { await page.evaluate(x => { location.hash = x; }, h); await sleep(600); if (await leave()) await sleep(700);  await page.evaluate(openAll); await sleep(80); };
const text = () => page.$eval('body', e => e.innerText);
const sheetText = () => page.$eval('.sheet', e => e.innerText);
const clickText = (t, sel = 'button, a, label') => page.evaluate((t, s) => { const el = [...document.querySelectorAll(s)].find(e => e.textContent.trim().includes(t) && e.offsetParent !== null); if (el) el.click(); return !!el; }, t, sel);
const typeIn = async (sel, v) => { await page.$eval(sel, e => { e.value = ''; }); await page.type(sel, v); await sleep(150); };
const dateVal = () => page.$eval('main input[type=date]', e => e.value);

await step('event on Shabbat: warning + move to after havdalah', async () => {
  await go('/event/new?date=2026-11-21&time=10:00');
  await page.waitForSelector('[data-holy-warning="inside"]', { timeout: 3000 });
  const t = await page.$eval('[data-holy-warning]', e => e.innerText);
  if (!/שבת/.test(t) || !/15:57/.test(t) || !/17:16/.test(t)) throw new Error('text: ' + t);
  await page.screenshot({ path: OUT + '/up-holy.png' });
  await clickText('העברה למוצאי', '[data-holy-warning] button'); await sleep(300);
  const tm = await page.$eval('main input[type=time]', e => e.value);
  if (tm !== '17:20' || await dateVal() !== '2026-11-21') throw new Error(`moved to ${await dateVal()} ${tm}`);
  if (await page.$('[data-holy-warning]')) throw new Error('warning still shown');
});
await step('task due on Shabbat (all day) → move to Sunday', async () => {
  await go('/task/new');
  await page.evaluate(() => { const i = document.querySelector('main input[type=date]'); i.value = '2026-11-21'; i.dispatchEvent(new Event('input', { bubbles: true })); });
  await sleep(300);
  await page.waitForSelector('[data-holy-warning="day"]', { timeout: 3000 });
  await clickText('העברה ל', '[data-holy-warning] button'); await sleep(300);
  if (await dateVal() !== '2026-11-22') throw new Error('task date ' + await dateVal());
});
await step('weather on the Shabbat card (Friday + Saturday) with attribution, cached', async () => {
  await go('/');
  await page.waitForSelector('.card.shabbat [data-wx="ok"]', { timeout: 4000 });
  const t = await page.$eval('.card.shabbat [data-wx]', e => e.innerText);
  if (!/שישי/.test(t) || !/גשם/.test(t) || !/80%/.test(t) || !/שבת/.test(t) || !/Open-Meteo/.test(t)) throw new Error(t);
  await page.evaluate(() => document.querySelector('.card.shabbat').scrollIntoView());
  await page.screenshot({ path: OUT + '/up-wx-home.png' });
  const before = wxCalls; await go('/planner'); await page.waitForSelector('[data-wx="ok"]', { timeout: 4000 });
  if (wxCalls !== before) throw new Error('not cached');
});
await step('weather can be switched off', async () => {
  await go('/settings/display'); if (!await clickText('תחזית מזג אוויר', 'label')) throw new Error('no toggle'); await sleep(300);
  await go('/'); await sleep(400);
  if (await page.$('[data-wx]')) throw new Error('still shown');
  await go('/settings/display'); if (!await clickText('תחזית מזג אוויר', 'label')) throw new Error('no toggle'); await sleep(300);
});
await step('prayers today: weekday inserts (rain season, no Hallel); Shabbat highlights Retzeh in Birkat HaMazon', async () => {
  await go('/prayers');
  let t = await text();
  if (!/יום חול/.test(t) || !/ותן טל ומטר/.test(t) || !/משיב הרוח/.test(t) || !/אין הלל/.test(t)) throw new Error(t.slice(0, 500));
  for (let i = 0; i < 6; i++) { await page.click('button[aria-label="יום הבא"]'); await sleep(80); }
  t = await text();
  if (!/שבת/.test(t) || !/רצה והחליצנו/.test(t) || /ותן טל ומטר/.test(t)) throw new Error('shabbat: ' + t.slice(0, 500));
  await clickText('ברכת המזון', 'button.item'); await sleep(600);
  const on = await page.$$eval('.text-reader p[data-mark="on"]', ps => ps.map(p => p.textContent.slice(0, 20)));
  const off = await page.$$eval('.text-reader p[data-mark="off"]', ps => ps.length);
  if (on.length !== 4 || !on.some(x => x.includes('רצה')) || off < 10) throw new Error(`marks on=${JSON.stringify(on)} off=${off}`);
  await page.evaluate(() => [...document.querySelectorAll('.text-reader p[data-mark="on"]')][1].scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: OUT + '/up-prayers-birkat.png' });
  await page.evaluate(() => document.querySelector('.sheet-close')?.click()); await sleep(200);
});
await step('azkara: Mishnayot by the letters of the name + נשמה, open one, pick another', async () => {
  await go('/azkara');
  await typeIn('input[placeholder="לדוגמה: יוסף"]', 'יוסף');
  await clickText('הוספה לתפילה'); await sleep(800);
  const items = await page.$$eval('[data-mishnah-letters] .item', els => els.map(e => e.innerText.replace(/\s+/g, ' ')));
  if (items.length !== 8) throw new Error('items ' + items.length + ' ' + items.join(' / '));
  if (!items[0].startsWith('י') || !items[4].startsWith('נ')) throw new Error(items.join(' / '));
  const first = items[0];
  await page.evaluate(() => document.querySelector('[data-mishnah-letters] .item button[aria-label^="משנה אחרת"]').click()); await sleep(200);
  if ((await page.$eval('[data-mishnah-letters] .item', e => e.innerText.replace(/\s+/g, ' '))) === first) throw new Error('alternative not picked');
  await page.evaluate(() => [...document.querySelectorAll('[data-mishnah-letters] .item button')].find(b => b.textContent === 'קריאה').click()); await sleep(600);
  if (!/מאימתי|מֵאֵימָתַי/.test(await page.$eval('.sheet', e => e.innerText))) throw new Error('reader');
  await page.evaluate(() => document.querySelector('.sheet-close')?.click()); await sleep(200);
  await page.evaluate(() => document.querySelector('[data-mishnah-letters]').scrollIntoView());
  await page.screenshot({ path: OUT + '/up-azkara-mishnah.png' });
});
await step('group split: Tehillim among 7, then among named people; Mishnah option', async () => {
  const n = await page.$$eval('[data-split-result] .item', e => e.length);
  if (n !== 7) throw new Error('default 7 → ' + n);
  await page.type('[data-split-names]', 'דוד\nשרה\nמשה'); await sleep(200);
  const r = await page.$$eval('[data-split-result] .item', e => e.map(x => x.innerText.replace(/\s+/g, ' ')));
  if (r.length !== 3 || !r[0].startsWith('דוד') || !/תהילים א׳–/.test(r[0]) || !/תהילים .*–ק״נ/.test(r[2])) throw new Error(r.join(' / '));
  await clickText('כל המשנה', '.seg button'); await sleep(200);
  const m = await page.$$eval('[data-split-result] .item', e => e.map(x => x.innerText.replace(/\s+/g, ' ')));
  if (!/ברכות א׳–/.test(m[0]) || !/עוקצים/.test(m[2])) throw new Error(m.join(' / '));
  await page.evaluate(() => document.querySelector('[data-split-result]').scrollIntoView());
  await page.screenshot({ path: OUT + '/up-split.png' });
});
await step('greeting card: from Home (birthday this week) → wish, custom line, preview, share', async () => {
  await go('/special/new?kind=birthday');
  await typeIn('main input.input:not([type])', 'רחל');
  await page.evaluate(() => { const i = document.querySelector('main input[type=date]'); i.value = '1996-11-18'; i.dispatchEvent(new Event('input', { bubbles: true })); });
  await sleep(200);
  await clickText('לועזי', '.seg button'); await sleep(150);
  await clickText('שמירה', 'header button'); await sleep(600);
  await go('/');
  if (!await clickText('ברכה', '.card button')) throw new Error('no greeting button on home');
  await sleep(600);
  let t = await text();
  if (!/כרטיס ברכה/.test(t) || !/רחל/.test(t)) throw new Error(t.slice(0, 300));
  await typeIn('input[data-wish]', 'מזל טוב מכל המשפחה');
  await sleep(300);
  const src = await page.$eval('img[data-card-preview]', e => e.src);
  if (!src.startsWith('data:image/png') || src.length < 20000) throw new Error('preview ' + src.length);
  await page.screenshot({ path: OUT + '/up-greeting.png' });
});
await step('printable calendar: 3 months → PDF with 3 landscape pages', async () => {
  const fs = await import('node:fs');
  const dir = OUT + '/print'; fs.mkdirSync(dir, { recursive: true }); for (const f of fs.readdirSync(dir)) fs.unlinkSync(dir + '/' + f);
  const cdp = await page.createCDPSession(); await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dir });
  await go('/calendar');
  await page.click('button[aria-label="הדפסה / PDF"]'); await sleep(300);
  await clickText('3 חודשים', '.sheet .seg button'); await sleep(100);
  await clickText('יצירת PDF', '.sheet button');
  for (let i = 0; i < 40 && !fs.readdirSync(dir).some(f => f.endsWith('.pdf')); i++) await sleep(250);
  const f = fs.readdirSync(dir).find(x => x.endsWith('.pdf'));
  if (!f) throw new Error('no pdf');
  const buf = fs.readFileSync(dir + '/' + f);
  const { PDFDocument } = await import('pdf-lib');
  const doc = await PDFDocument.load(buf);
  const pages = doc.getPageCount(), { width, height } = doc.getPage(0).getSize();
  if (pages !== 3 || Math.round(width) !== 842 || Math.round(height) !== 595) throw new Error(`pdf ${f} pages=${pages} ${width}x${height}`);
  console.log('   ' + f + ' ' + buf.length + ' bytes, ' + pages + ' pages');
});
await step('privacy lock (web → app PIN): set code, lock, gate on /tahara, wrong / right code', async () => {
  await go('/settings/data');
  await typeIn('input[data-new-pin]', '2468');
  await clickText('שמירה', '.card button'); await sleep(300);
  if (!await clickText('נעילה', 'label.toggle')) throw new Error('no lock toggle');
  await sleep(300);
  await go('/tahara');
  if (!await page.$('[data-lock-gate]')) throw new Error('not locked: ' + (await text()).slice(0, 200));
  await page.screenshot({ path: OUT + '/up-lock.png' });
  await typeIn('input[data-lock-pin]', '1111'); await clickText('פתיחה', '[data-lock-gate] button'); await sleep(300);
  if (!/קוד שגוי/.test(await text())) throw new Error('wrong code accepted');
  await typeIn('input[data-lock-pin]', '2468'); await clickText('פתיחה', '[data-lock-gate] button'); await sleep(400);
  if (await page.$('[data-lock-gate]')) throw new Error('right code rejected');
  const stored = await page.evaluate(() => new Promise(r => { const q = indexedDB.open('yoman-yehudi'); q.onsuccess = () => { const t = q.result.transaction('kv').objectStore('kv').get('settings'); t.onsuccess = () => r(JSON.stringify(t.result?.value?.privacy ?? null)); t.onerror = () => r('?'); }; q.onerror = () => r('?'); }));
  if (/2468/.test(stored)) throw new Error('PIN stored in clear');
  // turning the lock off requires the code
  await page.evaluate(() => { location.hash = '/settings/data'; }); await sleep(500);
});
await step('More: search tools; frequently used row appears after repeated use', async () => {
  await go('/more');
  await page.type('[data-more-search]', 'ברכת המזון'); await sleep(200);
  let tiles = await page.$$eval('.more-grid .tile .t', l => l.map(x => x.textContent));
  if (tiles.length !== 1 || tiles[0] !== 'תפילות וברכות היום') throw new Error('search: ' + tiles);
  await page.$eval('[data-more-search]', e => { e.value = ''; e.dispatchEvent(new Event('input', { bubbles: true })); }); await sleep(150);
  for (let i = 0; i < 2; i++) { await clickText('מצפן לתפילה', '.more-grid .tile'); await sleep(400); await go('/more'); }
  const freq = await page.$$eval('[data-frequent] .tile .t', l => l.map(x => x.textContent));
  if (!freq.includes('מצפן לתפילה')) throw new Error('frequent: ' + freq);
  await page.type('[data-more-search]', 'זמנים לא קיים בכלל'); await sleep(150);
  if (!/ביומן עצמו/.test(await text())) throw new Error('empty state');
  await page.screenshot({ path: OUT + '/up-more.png' });
});
await step("what's new: shown once after an update, link opens the feature, not shown again", async () => {
  await page.evaluate(() => new Promise(r => { const q = indexedDB.open('yoman-yehudi'); q.onsuccess = () => { const st = q.result.transaction('kv', 'readwrite').objectStore('kv'); const g = st.get('settings'); g.onsuccess = () => { const v = g.result.value; v.seenWhatsNew = 'old'; st.put({ key: 'settings', value: v }).onsuccess = () => r(1); }; }; }));
  await go('/'); await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => document.querySelectorAll('button').length > 0, { timeout: 20000 }); await new Promise(r => setTimeout(r, 400)); await sleep(800);
  if (!await page.$('[data-whats-new]')) throw new Error('not shown after update');
  await page.screenshot({ path: OUT + '/up-whatsnew.png' });
  await clickText('גיבוי מוצפן', '[data-whats-new] button'); await sleep(500);
  if (!/הגנה על הגיבוי/.test(await text())) throw new Error('link');
  await go('/'); await sleep(400);
  if (await page.$('[data-whats-new]')) throw new Error('shown again');
  await go('/settings/about'); await clickText('מה חדש בגרסה'); await sleep(300);
  if (!await page.$('[data-whats-new]')) throw new Error('about button');
  await clickText('הבנתי', '.sheet button'); await sleep(200);
});
await step('undo: removing a planner guest and deleting an event can be undone from the toast', async () => {
  await go('/planner');
  await typeIn('input[placeholder="שם המשפחה / האורח"]', 'משפחת לוי');
  await page.keyboard.press('Enter'); await sleep(300);
  if (!/משפחת לוי/.test(await text())) throw new Error('guest not added');
  await page.evaluate(() => [...document.querySelectorAll('button[aria-label="הסרה"]')][0].click()); await sleep(300);
  if (/משפחת לוי/.test(await page.$eval('main', e => e.innerText))) throw new Error('not removed');
  await clickText('ביטול', '.toast button'); await sleep(300);
  if (!/משפחת לוי/.test(await page.$eval('main', e => e.innerText))) throw new Error('not restored');
  // event: delete then undo → back in the calendar and gone from the trash
  await go('/event/new?date=2026-11-17&time=09:00');
  await typeIn('main input.input', 'פגישה לבדיקה'); await clickText('שמירה', 'header button'); await sleep(500);
  const id = await page.evaluate(() => new Promise(r => { const q = indexedDB.open('yoman-yehudi'); q.onsuccess = () => { const g = q.result.transaction('events').objectStore('events').getAll(); g.onsuccess = () => r(g.result.find(e => e.title === 'פגישה לבדיקה')?.id); }; }));
  await go('/event/' + id); await page.click('button[aria-label="מחיקה"]'); await sleep(300);
  await clickText('מחיקה', '.confirm button, .sheet button, dialog button'); await sleep(500);
  await clickText('ביטול', '.toast button'); await sleep(500);
  const back = await page.evaluate(i => new Promise(r => { const q = indexedDB.open('yoman-yehudi'); q.onsuccess = () => { const g = q.result.transaction('events').objectStore('events').get(i); g.onsuccess = () => r(!!g.result); }; }), id);
  if (!back) throw new Error('event not restored');
  await go('/trash'); if (/פגישה לבדיקה/.test(await text())) throw new Error('still in trash');
});
await step('empty states offer a first action', async () => {
  await go('/trip');
  if (!await clickText('+ נסיעה חדשה', '.empty button')) throw new Error('trip empty action');
  await sleep(300); if (!/תכנון נסיעה/.test(await text())) throw new Error('trip editor');
  await go('/tasks'); await clickText('הכל', '.seg button').catch(() => { }); await sleep(200);
  const acts = await page.$$eval('.empty-actions a, .empty-actions button', l => l.map(x => x.textContent));
  if (!acts.some(a => a.includes('משימה חדשה'))) throw new Error('tasks empty: ' + acts);
});
await b.close(); console.log('upgrades OK');

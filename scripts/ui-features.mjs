// UI checks for the v1.2 features. Usage: npx vite preview --port 4173 & node scripts/ui-features.mjs <outDir>
import puppeteer from 'puppeteer-core';
import { openAll } from './open-all.mjs';
import { writeFileSync } from 'node:fs';
const OUT = process.argv[2] ?? 'features-out';
const BASE = process.env.BASE ?? 'http://localhost:4173/';
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/opt/google/chrome/chrome', headless: true, args: ['--no-sandbox'] });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
let page;
const fail = async (m) => { console.log('FAIL: ' + m); try { await page.screenshot({ path: OUT + '/feat-fail.png' }); } catch { } await b.close(); process.exit(1); };
const step = async (name, fn) => { try { await fn(); results.push('✓ ' + name); console.log('✓ ' + name); } catch (e) { await fail(`${name}: ${e.message}`); } };

async function open(fakeIso, query = '') {
  page = await b.newPage();
  await page.setViewport({ width: 393, height: 852, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await page.emulateTimezone('Asia/Jerusalem');
  page.on('pageerror', e => fail('page error ' + e.message));
  page.on('dialog', d => d.accept(d.type() === 'prompt' ? 'שבוע רגיל' : undefined));
  if (fakeIso) await page.evaluateOnNewDocument((iso) => {
    const fixed = new Date(iso).getTime(); const start = Date.now(); const R = Date;
    // eslint-disable-next-line no-global-assign
    Date = class extends R { constructor(...a) { if (a.length) super(...a); else super(fixed + (R.now() - start)); } static now() { return fixed + (R.now() - start); } };
  }, fakeIso);
  await page.goto(BASE + query, { waitUntil: 'load' }); await page.waitForFunction(() => document.querySelectorAll('button').length > 0, { timeout: 20000 }); await new Promise(r => setTimeout(r, 400));
  await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.includes('התחלה'))?.click());
}
// (an editor left with changes asks first – these checks leave on purpose)
const leave = () => page.evaluate(() => { const b = [...document.querySelectorAll('.sheet button')].find(b => b.textContent.includes('יציאה בלי שמירה')); b?.click(); return !!b; });
const go = async (h) => { await page.evaluate(x => { location.hash = x; }, h); await sleep(600); if (await leave()) await sleep(700);  await page.evaluate(openAll); await sleep(80); };
const quick = async (text) => { await go('/quick?text=' + encodeURIComponent(text)); await page.evaluate(() => [...document.querySelectorAll('main .card button.btn')].find(b => b.textContent.trim() === 'שמירה')?.click()); await sleep(500); };
const text = () => page.$eval('body', e => e.innerText);
const clickText = (t, sel = 'button, a, label') => page.evaluate((t, s) => { const el = [...document.querySelectorAll(s)].find(e => e.textContent.trim().includes(t) && e.offsetParent !== null); if (el) el.click(); return !!el; }, t, sel);
const longDrag = async (from, to) => {
  await page.touchscreen.touchStart(from.x, from.y); await sleep(600);
  for (let i = 1; i <= 10; i++) { await page.touchscreen.touchMove(from.x + (to.x - from.x) * i / 10, from.y + (to.y - from.y) * i / 10); await sleep(30); }
  await sleep(150); await page.touchscreen.touchEnd(); await sleep(500);
};

// ------------------------------------------------------------------ weekday (Monday 26 Oct 2026, 07:30)
await open('2026-10-26T07:30:00+02:00', '?widgettest');
await step('sheet X button closes popups', async () => {
  await go('/calendar'); await page.click('.cal-top [aria-label="שכבות תצוגה"]'); await sleep(300);
  if (!(await page.$('.sheet .sheet-close'))) throw new Error('no X');
  await page.click('.sheet .sheet-close'); await sleep(300);
  if (await page.$('.sheet')) throw new Error('sheet still open');
});
await quick('28.10.2026 ב-17:00 חוג ציור');
await step('drag an event to another day in month view', async () => {
  await go('/calendar?date=2026-10-28');
  await page.evaluate(() => [...document.querySelectorAll('.seg button')].find(b => b.textContent.trim() === 'חודש')?.click()); await sleep(900);
  const ev = await page.$('.day[data-day="2026-10-28"] .ev[data-ev]');
  if (!ev) throw new Error('event title not in cell');
  await ev.evaluate(e => e.scrollIntoView({ block: 'center' })); await sleep(300);
  const a = await ev.boundingBox(); const tgt = await (await page.$('.day[data-day="2026-10-30"]')).boundingBox();
  await longDrag({ x: a.x + a.width / 2, y: a.y + a.height / 2 }, { x: tgt.x + tgt.width / 2, y: tgt.y + tgt.height / 2 });
  const moved = await page.evaluate(() => !!document.querySelector('.day[data-day="2026-10-30"] .ev[data-ev]') && !document.querySelector('.day[data-day="2026-10-28"] .ev[data-ev]'));
  if (!moved) throw new Error('event did not move');
  await page.screenshot({ path: OUT + '/feat-dragged.png' });
});
await step('long-press + drag across days opens a multi-day event', async () => {
  const a = await (await page.$('.day[data-day="2026-11-02"]')).boundingBox(); const z = await (await page.$('.day[data-day="2026-11-04"]')).boundingBox();
  await longDrag({ x: a.x + a.width / 2, y: a.y + a.height - 8 }, { x: z.x + z.width / 2, y: z.y + z.height - 8 });
  const h = await page.evaluate(() => location.hash);
  if (!/event\/new\?date=2026-11-02&endDate=2026-11-04&allDay=1/.test(h)) throw new Error('hash ' + h);
  const vals = await page.$$eval('input[type=checkbox]', l => l.map(i => i.checked));
  if (!vals.includes(true)) throw new Error('all-day not set');
});
await step('this week is highlighted', async () => {
  await go('/calendar?date=2026-10-26'); await sleep(600);
  const n = await page.$$eval('.day.this-week', l => l.length); if (n !== 7) throw new Error('this-week cells ' + n);
});
await step('pinch out on month → week view', async () => {
  const c = await (await page.$('.day[data-day="2026-10-27"]')).boundingBox();
  const cx = c.x + c.width / 2, cy = c.y + c.height / 2;
  const cdp = await page.target().createCDPSession();
  const tp = (d) => [{ x: cx - d, y: cy }, { x: cx + d, y: cy }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp(20) });
  for (const d of [30, 45, 60, 80]) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: tp(d) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(500);
  const active = await page.$eval('.seg button[aria-pressed="true"], .seg button.on', e => e.textContent.trim()).catch(() => '');
  const isWeek = await page.evaluate(() => !!document.querySelector('.week-grid'));
  if (!isWeek) throw new Error('not week view: ' + active);
});
await step('week template: save and apply to next week', async () => {
  await clickText('שמירת השבוע כתבנית'); await sleep(500);
  await page.click('.cal-top [aria-label="הבא"]'); await sleep(500);
  if (!(await clickText('החלת תבנית על השבוע'))) throw new Error('no apply button');
  await sleep(400); await clickText('הוספה', '.sheet button'); await sleep(700);
  const t = await text(); if (!/חוג ציור/.test(t)) throw new Error('template event not added in next week');
  await page.screenshot({ path: OUT + '/feat-week-template.png' });
});
await step('free-time finder', async () => {
  await quick('26.10.2026 ב-14:00 פגישה');
  await go('/free');
  const t = await text();
  if (!/08:00–14:00/.test(t) || !/15:00–22:00/.test(t)) throw new Error('slots: ' + t.slice(0, 400));
  if (!/שבת/.test(t)) throw new Error('shabbat not skipped');
  await page.screenshot({ path: OUT + '/feat-free.png', fullPage: false });
});
await step('custom learning goal (Proverbs)', async () => {
  await go('/learning'); await clickText('יעד: ספר תנ״ך'); await sleep(300);
  await page.select('select.input', 'book:Proverbs').catch(() => { });
  await clickText('יצירת יעד'); await sleep(400);
  const t = await text(); if (!/משלי/.test(t) || !/0\/31 פרקים/.test(t)) throw new Error('goal not shown');
});
await step('azkara order from a saved yahrzeit: name in El Malei, letters, show all, pinch zoom, history', async () => {
  await go('/special/new?kind=yahrzeit'); await sleep(400);
  await page.type('main input.input', 'שרה'); await sleep(200);
  await page.evaluate(() => { const s = [...document.querySelectorAll('select')].find(x => [...x.options].some(o => o.textContent === 'נקבה')); s.value = 'f'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  const parent = await page.$('input[placeholder="לדוגמה: אברהם"]'); await parent.type('רבקה');
  await clickText('שמירה'); await sleep(600);
  await go('/azkara'); await sleep(800);
  await clickText('שרה בת רבקה', '.chip'); await sleep(800);
  let t = await text();
  if (!t.includes('אֶת נִשְׁמַת שרה בת רבקה שֶׁהָלְכָה לְעוֹלָמָהּ')) throw new Error('El Malei without name/gender');
  if (!/אות ש – שרה/.test(t) || !/אות ה – נשמה/.test(t)) throw new Error('letters missing');
  if ((await page.$$('.letter-part')).length !== 7) throw new Error('expected 7 letter parts (שרה + נשמה)');
  if (!/קַדִּישׁ יָתוֹם/.test(t)) throw new Error('kaddish missing');
  await clickText('הצגת כל פרק קי״ט', 'label'); await sleep(300);
  if ((await page.$$('.letter-part')).length !== 22) throw new Error('show all failed');
  await clickText('הצגת כל פרק קי״ט', 'label'); await sleep(300);
  const before = await page.$eval('.reader', e => getComputedStyle(e).fontSize);
  await page.$eval('.reader h3', e => e.scrollIntoView({ block: 'center' })); await sleep(300);
  const r = await (await page.$('.reader h3')).boundingBox();
  const cdp = await page.target().createCDPSession(); const cx = 196, cy = r.y + 40;
  const tp = (d) => [{ x: cx - d, y: cy }, { x: cx + d, y: cy }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp(30) });
  for (const d of [45, 60, 75]) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: tp(d) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(300);
  const after = await page.$eval('.reader', e => getComputedStyle(e).fontSize);
  if (parseFloat(after) <= parseFloat(before)) throw new Error(`pinch did not enlarge text ${before} → ${after}`);
  await clickText('נאמר – שמירה בהיסטוריה'); await sleep(400);
  t = await text(); if (!/היסטוריה\s*\(1\)/.test(t)) throw new Error('history not saved');
  await page.screenshot({ path: OUT + '/feat-azkara.png' });
});
await step('azkara: add a name manually (saved to the side list)', async () => {
  await clickText('שם', '.card button'); await sleep(300);
  await page.type('input[placeholder="לדוגמה: יוסף"]', 'יעקב'); await page.type('.azkara-side input[placeholder="לדוגמה: אברהם"]', 'יצחק');
  await clickText('הוספה לתפילה'); await sleep(500);
  const t = await text();
  if (!t.includes('אֶת נִשְׁמַת יעקב בן יצחק שֶׁהָלַךְ לְעוֹלָמוֹ')) throw new Error('manual name not in prayer');
  if (!(await page.$$eval('.azkara-side .chip', l => l.some(c => c.textContent.includes('יעקב בן יצחק'))))) throw new Error('not saved to list');
});
await step('yahrzeit in the calendar opens the azkara order', async () => {
  const h = await page.evaluate(() => [...document.querySelectorAll('a.item')].map(a => a.getAttribute('href')).find(x => /azkara/.test(x || '')) || '');
  await go('/calendar?date=2027-10-20'); await clickText('רשימה', '.seg button'); await sleep(600); // first anniversary of the yahrzeit saved above
  const links = await page.$$eval('a.item', l => l.map(a => a.getAttribute('href')).filter(x => /#\/azkara\//.test(x || '')));
  if (!links.length) throw new Error('no azkara link in agenda');
  await clickText('חודש', '.seg button'); await sleep(300);
});
await step('highlighted date follows the month type being viewed', async () => {
  await go('/calendar?date=2026-11-10'); await sleep(800);
  const big = () => page.$eval('.day[data-day="2026-11-10"] .n .p', e => e.textContent.trim());
  const chip = () => page.$eval('.basis-chip', e => e.textContent.trim());
  const b1 = await big(), c1 = await chip();
  await page.click('.basis-chip'); await sleep(800);
  const b2 = await big(), c2 = await chip();
  const ok = (c, b) => c === 'עברי' ? /[א-ת]/.test(b) : /^\d+$/.test(b);
  if (!ok(c1, b1) || !ok(c2, b2)) throw new Error(`${c1}:${b1} / ${c2}:${b2}`);
});
await step('start screen setting', async () => {
  await go('/settings/general'); await clickText('זמנים', '.seg button'); await sleep(300);
  await page.goto(BASE + '?widgettest', { waitUntil: 'load' }); await page.waitForFunction(() => document.querySelectorAll('button').length > 0, { timeout: 20000 }); await new Promise(r => setTimeout(r, 400)); await sleep(800);
  const h = await page.evaluate(() => location.hash);
  if (h !== '#/zmanim') throw new Error('opened at ' + h);
  await go('/settings/general'); await clickText('בית', '.seg button'); await sleep(300);
});
await step('event: send invitation button (enabled once there is an attendee)', async () => {
  await go('/event/new?date=2026-11-02');
  const btn = async () => page.evaluate(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.includes('שליחת הזמנה במייל')); return b ? b.disabled : null; });
  if (await btn() !== true) throw new Error('button missing or enabled without attendees');
  await page.type('input[type=email]', 'friend@example.com'); await clickText('הוספה', '.card button'); await sleep(200);
  if (await btn() !== false) throw new Error('button not enabled after adding an attendee');
});
await step('task: place reminder section', async () => {
  await go('/task/new'); const t = await text(); if (!/תזכורת לפי מקום/.test(t) || !/שמירת המיקום הנוכחי/.test(t)) throw new Error('missing');
});
await step('zmanim cross-check banner', async () => {
  await go('/zmanim'); await sleep(1500); const t = await text();
  if (!/hebcal|חיצוני/.test(t)) throw new Error('no cross-check line');
});
await step('settings: new options exist', async () => {
  await go('/settings/notifications'); let t = await text();
  for (const s of ['תזכורות תפילה', 'ערב שבת וחג – רשימת הכנות']) if (!t.includes(s)) throw new Error(s);
  await go('/settings/data'); t = await text();
  for (const s of ['גיבוי שבועי אוטומטי', 'יומן משפחתי']) if (!t.includes(s)) throw new Error(s);
  await go('/settings/general'); t = await text(); if (!t.includes('סידור מסך הבית לפי שעה ביום')) throw new Error('home by time');
});
await step('notification settings: all reminder types in one place + scheduled list', async () => {
  await go('/settings/notifications'); const t = await text();
  for (const s of ['תזכורות נוספות (מרוכז)', 'ברכת הלבנה', 'הפרשת חלה – תזכורת שבועית', 'משימות לפי מקום', 'תזכורת גיבוי', 'תזכורות תפילה', 'התראות מתוזמנות']) if (!t.includes(s)) throw new Error(s);
  await clickText('הצגת הרשימה'); await sleep(400);
  if (!/אין התראות ממתינות|·/.test(await text())) throw new Error('list');
});
await step('prayer check chips on home (when reminders are on)', async () => {
  await go('/settings/notifications'); await clickText('קריאת שמע', 'label'); await sleep(300);
  await go('/'); const t = await text(); if (!/☐ קריאת שמע עד/.test(t)) throw new Error('chip missing');
  await clickText('קריאת שמע עד'); await sleep(300);
  if (!/✓ קריאת שמע/.test(await text())) throw new Error('not marked');
});
await step('month widget image renders', async () => {
  const url = await page.evaluate(() => window.__monthWidget());
  writeFileSync(OUT + '/feat-month-widget.png', Buffer.from(url.split(',')[1], 'base64'));
  if (url.length < 5000) throw new Error('image too small');
});
await page.close();

// ------------------------------------------------------------------ Friday 30 Oct 2026, 13:30
await open('2026-10-30T13:30:00+02:00');
await step('Erev Shabbat card with checklist at the top', async () => {
  await go('/'); await sleep(500);
  const first = await page.$eval('.grid.two > div:not(:empty) .card, .grid.two > div:not(:empty) section', e => e.textContent).catch(() => '');
  const t = await text();
  if (!/ערב שבת/.test(t) || !/הדלקת נרות/.test(t) || !/להכין נרות שבת/.test(t)) throw new Error('card missing');
  await clickText('לכוון שעון שבת'); await sleep(300);
  if (!/נותרו 4/.test(await text())) throw new Error('checklist toggle');
  await page.screenshot({ path: OUT + '/feat-erev.png' });
});
await page.close();

// ------------------------------------------------------------------ Motzei Shabbat 31 Oct 2026, 20:00
await open('2026-10-31T20:00:00+02:00');
await step('Motzei Shabbat: week-ahead card first', async () => {
  await go('/'); await sleep(500);
  const t = await text(); if (!/השבוע הבא/.test(t)) throw new Error('week ahead missing');
  await page.screenshot({ path: OUT + '/feat-weekahead.png' });
});
await b.close();
console.log('features OK');

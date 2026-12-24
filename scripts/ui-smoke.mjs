// UI smoke test: opens every screen in headless Chrome (phone size), performs real interactions
// (create event / task / birthday / yahrzeit, convert dates, search), fails on any console error.
// Usage: npx vite preview --port 4173 &  node scripts/ui-smoke.mjs [outDir]
import puppeteer from 'puppeteer-core';
import { openAll } from './open-all.mjs';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE ?? 'http://localhost:4173/';
const OUT = process.argv[2] ?? 'smoke-out';
mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/opt/google/chrome/chrome', headless: true, args: ['--no-sandbox', '--lang=he-IL'] });
const page = await browser.newPage();
await page.emulateTimezone('Asia/Jerusalem');
await page.setViewport({ width: 400, height: 860, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const errors = [];
page.on('console', m => { if (m.type() === 'error' && !/ERR_TUNNEL_CONNECTION_FAILED|ERR_NAME_NOT_RESOLVED|ERR_TIMED_OUT|ERR_CONNECTION_(REFUSED|RESET|CLOSED|TIMED_OUT)/.test(m.text())) errors.push(`[console] ${m.text()}`); });
page.on('pageerror', e => errors.push(`[pageerror] ${e.message}`));
page.on('dialog', d => d.accept());

const sleep = ms => new Promise(r => setTimeout(r, ms));
const go = async (hash) => { await page.evaluate(h => { location.hash = h; }, hash); await sleep(400);  await page.evaluate(openAll); await sleep(80); };
const shot = async (name) => page.screenshot({ path: `${OUT}/${name}.png`, fullPage: false });
const setBasis = async (want) => {
  const cur = await page.$eval('.basis-chip', e => e.textContent.trim()).catch(() => null);
  if (cur && (cur === 'עברי') !== (want === 'heb')) { await page.click('.basis-chip'); await new Promise(r => setTimeout(r, 500)); }
};
const clickText = async (text, sel = 'button, a') => {
  const ok = await page.evaluate((t, s) => {
    const el = [...document.querySelectorAll(s)].find(e => e.textContent.trim().includes(t) && e.offsetParent !== null);
    if (el) { el.click(); return true; } return false;
  }, text, sel);
  if (!ok) throw new Error(`no clickable "${text}"`);
  await sleep(300);
};
const type = async (selector, value) => {
  await page.evaluate((s, v) => {
    const el = document.querySelector(s);
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, selector, value);
  await sleep(150);
};
const results = [];
const step = async (name, fn) => {
  try { await fn(); results.push(['✓', name]); } catch (e) { results.push(['✗', name, e.message]); await shot('FAIL-' + name.replace(/\W+/g, '_')); }
};

await page.goto(BASE, { waitUntil: 'load' }); await page.waitForFunction(() => document.querySelectorAll('button').length > 0, { timeout: 20000 }); await new Promise(r => setTimeout(r, 400));
await sleep(800);
await step('onboarding visible', async () => { await shot('00-onboarding'); await clickText('התחלה'); });
await step('home', async () => { await shot('01-home'); const t = await page.$eval('main', m => m.textContent); if (!/תשפ/.test(t)) throw new Error('hebrew date missing'); });

await step('create one-off event', async () => {
  await go('/event/new?date=2026-11-02');
  await type('main input.input', 'פגישת צוות');
  await clickText('שמירה');
  await sleep(500);
});
await step('create Hebrew-yearly event', async () => {
  await go('/event/new?date=2027-05-21'); // 14 Iyar 5787
  await type('main input.input', 'פסח שני משפחתי');
  await page.evaluate(() => { const sel = [...document.querySelectorAll('select')].find(s => [...s.options].some(o => o.value === 'hebYearly')); sel.value = 'hebYearly'; sel.dispatchEvent(new Event('change', { bubbles: true })); });
  await sleep(300);
  const txt = await page.$eval('main', m => m.textContent);
  if (!/אייר/.test(txt)) throw new Error('recurrence description missing Iyar: ' + txt.slice(0, 200));
  await shot('02-event-hebyearly');
  await clickText('שמירה');
});
await step('calendar month view', async () => { await go('/calendar?date=2026-11-02'); await shot('03-calendar-month');
  // default "primary date" is Hebrew → month opens on the Hebrew month (2 Nov 2026 = Cheshvan 5787)
  const tt = await page.$eval('.cal-title .a', e => e.textContent); if (!/חשוון|חשון/.test(tt)) throw new Error('month did not open in Hebrew basis: ' + tt);
  await setBasis('greg'); const t = await page.$eval('main', m => m.textContent); if (!/פגישת צוות/.test(t)) throw new Error('event not shown'); });
await step('calendar swipe + period strip', async () => {
  // paged month mode + month strip are optional settings (default: continuous vertical scroll, no strip)
  await go('/settings/general'); await clickText('חודש בכל עמוד'); await clickText('פס חודשים מעל הלוח', 'label'); await sleep(200);
  await go('/calendar?date=2026-11-02'); await setBasis('greg');
  const title = () => page.$eval('.cal-title .a', e => e.textContent);
  const t0 = await title();
  const box = await (await page.$('.swipe-area')).boundingBox();
  const y = box.y + 120;
  // RTL: finger moves to the right → next month
  await page.touchscreen.touchStart(box.x + 60, y);
  for (let i = 1; i <= 8; i++) await page.touchscreen.touchMove(box.x + 60 + i * 30, y + 2);
  await page.touchscreen.touchEnd();
  await sleep(500);
  const t1 = await title();
  if (!/דצמבר/.test(t1)) throw new Error(`swipe right should go to next month: ${t0} -> ${t1}`);
  await page.touchscreen.touchStart(box.x + 320, y);
  for (let i = 1; i <= 8; i++) await page.touchscreen.touchMove(box.x + 320 - i * 30, y + 2);
  await page.touchscreen.touchEnd();
  await sleep(500);
  { const t2 = await title(); if (t2 !== t0) throw new Error(`swipe left should go back: ${t1} -> ${t2}`); }
  // vertical scroll gesture must NOT change month
  await page.touchscreen.touchStart(box.x + 200, y);
  for (let i = 1; i <= 8; i++) await page.touchscreen.touchMove(box.x + 203, y - i * 25);
  await page.touchscreen.touchEnd();
  await sleep(400);
  if (await title() !== t0) throw new Error('vertical drag changed the month');
  await page.evaluate(() => [...document.querySelectorAll('.period-strip button')].find(b => b.textContent.includes('מרץ') && b.textContent.includes('2027')).click());
  await sleep(400);
  if (!/מרץ 2027/.test(await title())) throw new Error('period strip jump failed: ' + await title());
  await shot('03b-calendar-strip');
  await setBasis('heb');
  await shot('03c-calendar-strip-heb');
  await setBasis('greg');
  await go('/settings/general'); await clickText('רציפה למטה'); await clickText('פס חודשים מעל הלוח', 'label'); await sleep(200);
});
await step('agenda infinite scroll', async () => {
  await go('/calendar?date=2026-11-01');
  await clickText('רשימה', '.seg button');
  const last1 = await page.$$eval('[id^=ag-]', els => els[els.length - 1].id);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await sleep(800);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await sleep(800);
  const last2 = await page.$$eval('[id^=ag-]', els => els[els.length - 1].id);
  if (!(last2 > last1)) throw new Error(`agenda did not extend: ${last1} -> ${last2}`);
  await clickText('חודש');
});
await step('calendar week/day/agenda', async () => {
  await clickText('שבוע'); await shot('04-calendar-week');
  await clickText('יום', '.seg button'); await shot('05-calendar-day');
  await clickText('רשימה', '.seg button'); await shot('06-calendar-agenda');
  await clickText('חודש');
  await setBasis('heb'); await shot('07-calendar-hebmonth');
});
await step('recurring event in a future year', async () => {
  await go('/calendar?date=2030-05-01');
  await clickText('רשימה', '.seg button');
  const t = await page.$eval('main', m => m.textContent);
  if (!/פסח שני משפחתי/.test(t)) throw new Error('hebrew yearly occurrence missing in 2030');
  await clickText('חודש');
});
await step('tasks', async () => {
  await go('/tasks');
  await type('main input[aria-label="הוספת משימה מהירה"]', 'לקנות נרות שבת');
  await page.keyboard.press('Enter');
  await page.focus('main input[aria-label="הוספת משימה מהירה"]'); await page.keyboard.press('Enter');
  await sleep(300);
  await shot('08-tasks');
  const t = await page.$eval('main', m => m.textContent);
  if (!/לקנות נרות שבת/.test(t)) throw new Error('task not created');
  await page.click('main .item button.iconbtn');
  await sleep(400);
});
await step('task editor', async () => { await go('/task/new?date=2026-11-03'); await type('main input.input', 'משימה עם תתי משימות'); await shot('09-task-editor'); await clickText('שמירה'); });
await step('special: yahrzeit', async () => {
  await go('/special/new?kind=yahrzeit');
  await type('main input.input', 'סבא משה');
  await type('main input[type=date]', '2025-03-10'); // 10 Adar 5785 (ordinary year)
  await sleep(300);
  await shot('10-yahrzeit');
  const t = await page.$eval('main', m => m.textContent);
  if (!/אדר/.test(t)) throw new Error('hebrew date not shown');
  await clickText('שמירה');
});
await step('special: birthday', async () => {
  await go('/special/new?kind=birthday');
  await type('main input.input', 'נועה');
  await type('main input[type=date]', '2015-12-20');
  await clickText('שניהם', '.seg button'); await sleep(200);
  if (!/גם ביום השנה העברי וגם ביום השנה הלועזי/.test(await page.$eval('main', m => m.textContent))) throw new Error('both-dates option');
  await clickText('שמירה');
  await go('/special'); await shot('11-special-list');
  const t = await page.$eval('main', m => m.textContent);
  if (!/נועה/.test(t) || !/2015|דצמבר/.test(t) || !/טבת|כסלו/.test(t)) throw new Error('both dates not listed: ' + t.slice(0, 300));
});
await step('zmanim', async () => { await go('/zmanim'); await shot('12-zmanim'); const t = await page.$eval('main', m => m.textContent); if (!/סוף זמן קריאת שמע/.test(t)) throw new Error('zmanim missing'); });
await step('zmanim settings change', async () => {
  await go('/settings/jewish');
  await page.evaluate(() => { const sel = [...document.querySelectorAll('select')].find(s => [...s.options].some(o => o.value === 'MGA72')); sel.value = 'MGA72'; sel.dispatchEvent(new Event('change', { bubbles: true })); });
  await sleep(300); await shot('13-settings-jewish');
  await go('/zmanim'); const t = await page.$eval('main', m => m.textContent); if (!/מגן אברהם/.test(t)) throw new Error('method not applied');
});
await step('place picker', async () => { await go('/zmanim'); await clickText('ירושלים', 'button.btn'); await type('.sheet input.input', 'new york'); await sleep(200); await shot('14-place-picker'); await clickText('ניו יורק', '.sheet .item button'); await sleep(300); const t = await page.$eval('main', m => m.textContent); if (!/ניו יורק/.test(t)) throw new Error('place not changed'); });
await step('holidays', async () => { await go('/holidays'); await shot('15-holidays'); await clickText('שבועות', 'a.item'); await sleep(300); await shot('16-holiday-detail'); });
await step('converter', async () => { await go('/converter'); await shot('17-converter'); await clickText('עברי ← לועזי'); await type('main input.input', 'תשפח'); await shot('18-converter-h2g'); });
await step('learning', async () => { await go('/learning'); await shot('19-learning'); await clickText('סמן כהושלם'); });
await step('compass + map', async () => { await go('/compass'); await sleep(3300); await shot('20-compass'); await clickText('מפה'); await sleep(1500); await shot('21-compass-map'); });
await step('search hebrew date', async () => { await go('/search'); await type('main input[type=search]', 'י״ד אייר'); await shot('22-search'); const t = await page.$eval('main', m => m.textContent); if (!/פסח שני משפחתי|תאריך/.test(t)) throw new Error('date search failed'); });
await step('search final letters', async () => { await type('main input[type=search]', 'פגישת צות'); });
await step('search name', async () => { await type('main input[type=search]', 'סבא משה'); const t = await page.$eval('main', m => m.textContent); if (!/סבא משה/.test(t)) throw new Error('name search failed'); });
await step('settings pages', async () => { for (const s of ['general', 'calendars', 'notifications', 'data', 'categories', 'about']) { await go('/settings/' + s); await shot('23-settings-' + s); } });
await step('dark mode', async () => {
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
  await go('/'); await sleep(300); await shot('24-home-dark'); await go('/calendar'); await shot('25-calendar-dark');
});
await step('tablet layout', async () => { await page.setViewport({ width: 1100, height: 800 }); await go('/'); await shot('26-tablet-home'); await go('/calendar'); await shot('27-tablet-calendar'); });

await step('quick add (Hebrew free text)', async () => {
  await go('/quick');
  await type('main input.input', 'מחר ב-17:30 רופא שיניים לחצי שעה');
  await sleep(300);
  const t = await page.$eval('main', m => m.textContent);
  if (!/17:30/.test(t)) throw new Error('time not recognised');
  await shot('30-quick-add');
  await clickText('שמירה', 'main .card button.btn');
  await sleep(400);
});
await step('year view', async () => { await go('/calendar?date=2026-11-02'); await clickText('שנה', '.seg button'); await sleep(500); await shot('31-year'); await setBasis('heb'); await shot('32-year-heb'); await setBasis('greg'); });
await step('3-day time grid', async () => {
  await go('/calendar?date=2026-11-02'); await clickText('3 ימים'); await sleep(500); await shot('33-3day');
  const n = await page.$$eval('.tg-ev', e => e.length); if (!n) throw new Error('no events in time grid');
});
await step('drag event in day view', async () => {
  await go('/calendar?date=2026-11-02'); await clickText('יום', '.seg button'); await sleep(500);
  const ev = await page.$('.tg-ev:not(.locked)'); if (!ev) throw new Error('no draggable event');
  const b = await ev.boundingBox();
  const hh = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.tg')).getPropertyValue('--hh')));
  await page.mouse.move(b.x + b.width / 2, b.y + 8);
  await page.mouse.down();
  await sleep(500);
  for (let i = 1; i <= 6; i++) { await page.mouse.move(b.x + b.width / 2, b.y + 8 + i * hh / 6); await sleep(30); }
  await page.mouse.up();
  await sleep(600);
  await shot('34-day-dragged');
  if (!(await page.evaluate(() => location.hash)).startsWith('#/calendar')) throw new Error('drag opened the editor');
  const t = await page.$eval('main', m => m.textContent);
  if (!/10:00–11:00|10:00-11:00/.test(t)) throw new Error('event not moved by one hour');
  await clickText('חודש', '.seg button');
});
await step('long press day menu', async () => {
  await go('/calendar?date=2026-11-02'); await clickText('חודש', '.seg button'); await sleep(300);
  const cell = await page.$('.day.sel'); await cell.evaluate(e => e.scrollIntoView({ block: 'center' })); await sleep(200); const b = await cell.boundingBox();
  await page.mouse.move(b.x + 10, b.y + 10); await page.mouse.down(); await sleep(700); await page.mouse.up(); await sleep(300);
  const t = await page.$eval('.sheet', m => m.textContent); if (!/הוספה מהירה ליום זה/.test(t)) throw new Error('menu missing');
  await shot('35-day-menu'); await page.keyboard.press('Escape');
});
await step('person card', async () => { await go('/person/' + encodeURIComponent('נועה')); await shot('36-person'); });
await step('settings: shul, templates, display', async () => {
  await go('/settings/shul'); await clickText('+ מנחה (לפני השקיעה)'); await sleep(300); await shot('37-shul');
  await go('/settings/templates'); await shot('38-templates');
  await go('/settings/display'); await shot('39-display');
});
await step('learning goals + daf progress', async () => {
  await go('/learning'); await clickText('יעד: סיום מסכת'); await clickText('יצירת יעד'); await sleep(300); await shot('40-learning-goal');
});
await step('home new cards', async () => { await go('/'); await sleep(500); await shot('41-home-new'); const t = await page.$eval('main', m => m.textContent); if (!/בעוד|אחר כך/.test(t)) throw new Error('smart bar missing'); });
await step('shabbat mode (manual)', async () => {
  await go('/settings/display'); await clickText('ידני'); await sleep(200);
  await page.evaluate(() => [...document.querySelectorAll('label.toggle')].find(l => l.textContent.includes('מצב שבת פעיל'))?.querySelector('input').click());
  await sleep(500); await shot('42-shabbat-mode');
  const t = await page.evaluate(() => document.body.textContent); if (!/יציאה ממצב שבת/.test(t)) throw new Error('shabbat screen not shown');
  await clickText('יציאה ממצב שבת'); await sleep(300);
  await go('/settings/display'); await clickText('כבוי');
});
await step('one-hand + holiday theme render', async () => {
  await go('/settings/display');
  await page.evaluate(() => [...document.querySelectorAll('label.toggle')].find(l => l.textContent.includes('מצב יד אחת'))?.querySelector('input').click());
  await sleep(300); await go('/'); await shot('43-onehand');
  await go('/settings/display');
  await page.evaluate(() => [...document.querySelectorAll('label.toggle')].find(l => l.textContent.includes('מצב יד אחת'))?.querySelector('input').click());
});
await step('ics subscription error is reported (web)', async () => {
  await go('/settings/calendars');
  await type('input[placeholder^="https://"]', 'https://example.invalid/cal.ics');
  await clickText('הוספה', 'main button.btn.small');
  await sleep(1500);
  await shot('44-subscription');
});
await step('home after data', async () => { await page.setViewport({ width: 400, height: 860, deviceScaleFactor: 2, isMobile: true }); await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]); await go('/'); await shot('28-home-filled'); });
await step('persistence after reload', async () => {
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => document.querySelectorAll('button').length > 0, { timeout: 20000 }); await new Promise(r => setTimeout(r, 400)); await sleep(800);
  await go('/special'); const t = await page.$eval('main', m => m.textContent); if (!/נועה/.test(t)) throw new Error('data lost after reload');
});

for (const r of results) console.log(r.join(' '));
console.log(errors.length ? `\nCONSOLE ERRORS:\n${errors.join('\n')}` : '\nno console errors');
await browser.close();
process.exit(results.some(r => r[0] === '✗') || errors.length ? 1 : 0);

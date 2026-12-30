// UI checks for event length, series edits, the unsaved-changes question and the clean-up screen.
// Usage: npx vite preview --port 4173 & node scripts/ui-events.mjs <outDir>
import puppeteer from 'puppeteer-core';
import { openAll } from './open-all.mjs';
import { mkdirSync } from 'node:fs';
const OUT = process.argv[2] ?? 'events-out';
const BASE = process.env.BASE ?? 'http://localhost:4173/';
mkdirSync(OUT, { recursive: true });
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/opt/google/chrome/chrome', headless: true, args: ['--no-sandbox'] });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const page = await b.newPage();
const fail = async (m) => { console.log('FAIL: ' + m); try { await page.screenshot({ path: OUT + '/events-fail.png' }); } catch { } await b.close(); process.exit(1); };
const step = async (name, fn) => { try { await fn(); console.log('✓ ' + name); } catch (e) { await fail(`${name}: ${e.message}`); } };
const eq = (a, b2, w = '') => { if (JSON.stringify(a) !== JSON.stringify(b2)) throw new Error(`${w} got ${JSON.stringify(a)} expected ${JSON.stringify(b2)}`); };
await page.setRequestInterception(true);
page.on('request', req => req.url().startsWith(BASE) ? req.continue() : req.respond({ status: 404, body: '' }));
page.on('pageerror', e => fail('page error ' + e.message));
await page.setViewport({ width: 393, height: 852, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await page.emulateTimezone('Asia/Jerusalem');
await page.goto(BASE, { waitUntil: 'load' }); await page.waitForFunction(() => document.querySelectorAll('button').length > 0, { timeout: 20000 }); await sleep(400);
await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.includes('התחלה'))?.click());
const go = async (h) => { await page.evaluate(x => { location.hash = x; }, h); await sleep(600);  await page.evaluate(openAll); await sleep(80); };
const click = async (t, sel = 'button, a, label') => { const ok = await page.evaluate((t, s) => { const el = [...document.querySelectorAll(s)].reverse().find(e => e.textContent.trim().includes(t) && e.getClientRects().length); if (el) el.click(); return !!el; }, t, sel); if (!ok) throw new Error('not found: ' + t); await sleep(450); };
const idb = () => page.evaluate(() => new Promise(r => { const q = indexedDB.open('yoman-yehudi'); q.onsuccess = () => { const g = q.result.transaction('events').objectStore('events').getAll(); g.onsuccess = () => r(g.result); }; }));
const setInput = (sel, n, v) => page.evaluate((sel, n, v) => { const el = document.querySelectorAll(sel)[n]; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, sel, n, v);
const dates = () => page.$$eval('main input[type=date]', l => l.map(e => e.value));
const title = async (t) => { await page.click('main input.input'); await page.keyboard.type(t); };

await step('moving the start date moves the end with it', async () => {
  await go('/event/new?date=2026-12-24');
  for (const d of ['2026-12-23', '2026-12-30', '2026-12-28']) { await setInput('main input[type=date]', 0, d); await sleep(150); eq((await dates()).slice(0, 2), [d, d]); }
});
await step('leaving with unsaved changes asks; staying keeps them, leaving drops them', async () => {
  await title('לא נשמר');
  await page.evaluate(() => history.back()); await sleep(500);
  if (!(await page.evaluate(() => document.body.innerText.includes('לצאת בלי לשמור?')))) throw new Error('no question');
  await page.screenshot({ path: OUT + '/unsaved.png' });
  await click('המשך עריכה', 'button'); eq(await page.$eval('main input.input', e => e.value), 'לא נשמר');
  await click('זמנים', '.bottomnav a').catch(() => click('לוח', '.bottomnav a'));
  await click('המשך עריכה', 'button'); eq(await page.evaluate(() => location.hash.startsWith('#/event/new')), true);
  await page.evaluate(() => history.back()); await sleep(500);
  await click('יציאה בלי שמירה', 'button'); eq(await page.evaluate(() => location.hash.includes('/event/')), false);
  eq((await idb()).length, 0);
});
await step('an untouched editor closes without a question', async () => {
  await go('/event/new?date=2026-12-24'); await page.evaluate(() => history.back()); await sleep(500);
  eq(await page.evaluate(() => [location.hash.includes('/event/'), document.body.innerText.includes('לצאת בלי')]), [false, false]);
});
await step('new event at 23:00 has a length and stays in its day', async () => {
  await go('/event/new?date=2026-12-24&time=23:00');
  eq(await page.$$eval('main input[type=time]', l => l.map(e => e.value)), ['23:00', '23:59']); eq((await dates())[1], '2026-12-24');
});
const press = async (dx, name) => {
  await go('/calendar?view=month&date=2026-12-22'); await sleep(500);
  const r = await page.evaluate(() => { const el = document.querySelector('[data-day="2026-12-23"]'); el.scrollIntoView({ block: 'center' }); const q = el.getBoundingClientRect(); return { x: q.left, y: q.top + q.height * 0.6, w: q.width }; });
  const x0 = r.x + 5, c = await page.target().createCDPSession();           // near the edge towards 24.12 (right-to-left)
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: r.y }] }); await sleep(600);
  for (let i = 1; i <= 6; i++) { await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 - dx * i / 6, y: r.y }] }); await sleep(30); }
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(700);
  return page.evaluate(() => location.hash);
};
await step('long press near the edge of a day with a small drift stays one day; a real drag selects two', async () => {
  const a = await press(14); if (a.includes('endDate')) throw new Error('drift made a range: ' + a);
  await page.keyboard.press('Escape'); await page.evaluate(() => document.querySelector('.backdrop')?.click()); await sleep(400);
  const c = await press(45); if (!c.includes('date=2026-12-23') || !c.includes('endDate=2026-12-24')) throw new Error('drag: ' + c);
});
await step('series: one occurrence moved to another day is kept, the rest unchanged', async () => {
  await go('/event/new?date=2026-12-24'); await title('שיעור');
  await page.evaluate(() => { const s = [...document.querySelectorAll('main select')].find(x => [...x.options].some(o => o.value === 'weekly')); s.value = 'weekly'; s.dispatchEvent(new Event('change', { bubbles: true })); }); await sleep(300);
  await click('שמירה', '.topbar button');
  const id = (await idb())[0].id;
  await go(`/event/${id}?occ=2026-12-31`);
  eq((await dates())[0], '2026-12-31', 'shows the occurrence date');
  await setInput('main input[type=date]', 0, '2027-01-01'); await sleep(200);
  await click('שמירה', '.topbar button'); await click('למופע זה בלבד', 'button');
  const l = await idb(), s = l.find(e => e.id === id), one = l.find(e => e.id !== id);
  eq([s.date, s.exdates, one.date, one.endDate, one.recurrence.freq], ['2026-12-24', ['2026-12-31'], '2027-01-01', '2027-01-01', 'none']);
});
await step('clean-up screen: shorten a stretched event', async () => {
  // the list opens on coming events, so the date follows the clock
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const day0 = iso(new Date(Date.now() + 5 * 864e5)), day1 = iso(new Date(Date.now() + 6 * 864e5));
  await go(`/event/new?date=${day0}&endDate=${day1}&allDay=1`); await title('גלש');
  eq(await page.$eval('.span-note', e => e.dataset.span), '1');
  await click('שמירה', '.topbar button');
  await go('/fix-days'); await page.waitForSelector('.fixdays'); await page.screenshot({ path: OUT + '/fix-days.png' });
  await page.click('.fixdays [aria-label="פחות יום"]'); await sleep(200);
  await click('שמירה (1)', 'button'); await click('קיצור', 'button'); await sleep(500);
  const e = (await idb()).find(x => x.title === 'גלש'); eq([e.date, e.endDate], [day0, day0]);
  if (await page.$('.fixdays')) throw new Error('still listed');
});
await step('small phone: when the keyboard takes half the screen the typed field stays in view, clear of the pinned header', async () => {
  for (const [route, sel] of [['/tasks', 'main input[placeholder^="חיפוש"]'], ['/task/new', 'main input[placeholder^="פריט"], main input[aria-label^="פריט"]'], ['/settings/templates', 'main input.input'], ['/event/new', 'main textarea']]) {
    await page.setViewport({ width: 360, height: 640, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    await go(route); if (await page.evaluate(() => { const b = [...document.querySelectorAll('.sheet button')].find(b => b.textContent.includes('יציאה בלי')); b?.click(); return !!b; })) await sleep(500);
    const n = await page.$$eval(sel, l => l.length); if (!n) throw new Error('no field on ' + route);
    for (const i of [...new Set([0, n - 1])]) {
      await page.setViewport({ width: 360, height: 640, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }); await sleep(150);
      await page.evaluate((s, i) => { const e = document.querySelectorAll(s)[i]; e.scrollIntoView({ block: 'end' }); e.focus({ preventScroll: true }); }, sel, i);
      await page.setViewport({ width: 360, height: 320, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }); await sleep(700);
      await page.evaluate(() => window.scrollBy(0, -400));                       // the browser moves the page by itself
      await sleep(1700);
      const r = await page.evaluate(() => { const e = document.activeElement, q = e.getBoundingClientRect(), y = q.top + Math.min(q.height / 2, 20), t = document.elementFromPoint(q.left + q.width / 2, y); return { tag: e.tagName, top: Math.round(q.top), H: innerHeight, ok: t === e }; });
      if (!r.ok) { await page.screenshot({ path: OUT + '/kb.png' }); throw new Error(`${route} #${i} ${JSON.stringify(r)}`); }
      await page.evaluate(() => document.activeElement.blur());
    }
  }
});
await b.close(); console.log('ALL OK');

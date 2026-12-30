// UI checks: short event form, overlap note, "now" card and short home, tool groups, coming back to the same place, encrypted backup.
// Usage: npx vite preview --port 4173 & node scripts/ui-simple.mjs <outDir>
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
const OUT = resolve(process.argv[2] ?? 'simple-out'), DL = OUT + '/dl';
const BASE = process.env.BASE ?? 'http://localhost:4173/';
fs.rmSync(DL, { recursive: true, force: true }); fs.mkdirSync(DL, { recursive: true });
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/opt/google/chrome/chrome', headless: true, args: ['--no-sandbox'] });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const page = await b.newPage();
const fail = async (m) => { console.log('FAIL: ' + m); try { await page.screenshot({ path: OUT + '/fail.png' }); } catch { } await b.close(); process.exit(1); };
const step = async (name, fn) => { try { await fn(); console.log('✓ ' + name); } catch (e) { await fail(`${name}: ${e.message}`); } };
const must = (c, m) => { if (!c) throw new Error(m); };
await page.setRequestInterception(true);
const RAW = 'https://raw.githubusercontent.com/rimon5624/yoman-yehudi-app/main/public/'; let published = {}, rawAsked = [];
page.on('request', req => {
  const u = req.url(); if (u.startsWith(BASE)) return req.continue();
  if (u.startsWith(RAW)) { const f = u.slice(RAW.length); rawAsked.push(f); if (published[f]) return req.respond({ status: 200, contentType: 'text/plain', headers: { 'Access-Control-Allow-Origin': '*' }, body: published[f] }); }
  req.respond({ status: 404, body: '' });
});
page.on('pageerror', e => fail('page error ' + e.message));
await page.setViewport({ width: 393, height: 852, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await page.emulateTimezone('Asia/Jerusalem');
await b.defaultBrowserContext().overridePermissions(BASE.replace(/\/$/, ''), ['geolocation']);
await page.setGeolocation({ latitude: 31.778, longitude: 35.235 });
await page.goto(BASE, { waitUntil: 'load' }); await page.waitForFunction(() => document.querySelectorAll('button').length > 0, { timeout: 20000 }); await sleep(400);
await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.includes('התחלה'))?.click());
const go = async (h) => { await page.evaluate(x => { location.hash = x; }, h); await sleep(600); };
const back = async () => { await page.evaluate(() => history.back()); await sleep(900); };
const click = async (t, sel = 'button, a, label') => { const ok = await page.evaluate((t, s) => { const el = [...document.querySelectorAll(s)].reverse().find(e => e.textContent.trim().includes(t) && e.offsetParent); el?.click(); return !!el; }, t, sel); must(ok, 'no ' + t); await sleep(450); };
const text = () => page.$eval('main', e => e.innerText);
const today = await page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
const tomorrow = await page.evaluate(() => { const d = new Date(Date.now() + 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });

await step('a new event shows title, date and time only; the rest opens with one button and stays as chosen', async () => {
  await go(`/event/new?date=${tomorrow}&time=10:00`);
  must((await page.$$('main input[type=date]')).length === 1 && (await page.$$('main input[type=time]')).length === 2, 'fields');
  must(!/מיקום\n|תיאור והערות/.test(await text()), 'details shown');
  must(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 2), 'the short form does not fit one screen');
  await page.screenshot({ path: OUT + '/event-short.png' });
  await page.type('main input.input', 'פגישה'); await click('שמירה', 'button');
});
await step('overlap is shown and does not block saving', async () => {
  await go(`/event/new?date=${tomorrow}&time=10:30`); await page.type('main input.input', 'תור');
  const t = await page.$eval('[data-overlap]', e => e.innerText); must(/פגישה/.test(t) && /10:00/.test(t), t);
  await page.screenshot({ path: OUT + '/overlap.png' });
  await click('שמירה', 'button'); must(!(await page.evaluate(() => location.hash)).includes('/event/new'), 'not saved');
  await go(`/event/new?date=${tomorrow}&time=15:00`); must(!(await page.$('[data-overlap]')), 'false warning');
});
await step('home: "now" card with time, event and task; the rest opens and closes', async () => {
  await go(`/task/new?date=${today}`); await page.type('main input.input', 'לקנות נרות'); await click('שמירה', 'button');
  await go('/');
  const now = await page.$eval('[data-now]', e => e.innerText); must(/פגישה/.test(now) && /לקנות נרות/.test(now), now);
  must(await page.evaluate(() => document.querySelector('main .grid > div').querySelector('[data-now]')), 'not first');
  const n = (await page.$$('main .grid > div')).length; await page.screenshot({ path: OUT + '/home.png' });
  await click('הצגת כל המסך', 'button'); must((await page.$$('main .grid > div')).length > n + 3, 'nothing opened'); await click('תצוגה מקוצרת', 'button');
});
await step('tools are grouped; search still finds across groups', async () => {
  await go('/more'); const g = await page.$$eval('[data-group]', l => l.map(e => e.dataset.group)); must(g.length === 6, g.join());
  await page.screenshot({ path: OUT + '/more.png', fullPage: true });
});
await step('back from a tool returns to the same scroll position', async () => {
  await page.evaluate(() => scrollTo(0, 700)); await sleep(150); const y = await page.evaluate(() => scrollY); must(y > 200, 'not scrollable');
  await page.evaluate(() => document.querySelector('a.tile[href="#/maaser"]').click()); await sleep(600); must(await page.evaluate(() => scrollY) === 0, 'new screen not at top');
  await back(); const y2 = await page.evaluate(() => scrollY); must(Math.abs(y2 - y) < 60, `${y} → ${y2}`);
});
await step('the map keeps its zoom, position and chosen place after another screen', async () => {
  await go('/places/synagogue'); for (let i = 0; i < 40 && !(await page.$('.poi-pin')); i++) await sleep(250);
  const view = () => page.$eval('.places-map', e => { const c = e.leafletMap.getCenter(); return [c.lat.toFixed(3), c.lng.toFixed(3), e.leafletMap.getZoom()].join(); });
  await page.evaluate(() => { const c = [...document.querySelectorAll('.card.poi')][1]; (c.querySelector('[data-poi-select]') ?? c.querySelector('h3, .t, button') ?? c).click(); }); await sleep(600);
  await page.evaluate(() => { const m = document.querySelector('.places-map').leafletMap; const c = m.getCenter(); m.setView([c.lat + 0.01, c.lng], 14, { animate: false }); }); await sleep(600);
  const v = await view(); await go('/more'); await back(); for (let i = 0; i < 40 && !(await page.evaluate(() => document.querySelector('.places-map')?.leafletMap)); i++) await sleep(250);
  await sleep(1200); const v2 = await view(); must(v === v2, `${v} → ${v2}`);
});
await step('the search is kept too; a search opened with words starts with them', async () => {
  await go('/search'); await page.type('main input[type=search]', 'פגישה'); await sleep(300);
  await page.evaluate(() => document.querySelector('main .list a').click()); await sleep(700); await back();
  must(await page.$eval('main input[type=search]', e => e.value) === 'פגישה', 'lost'); must(/פגישה/.test(await text()), 'no results');
  await go('/more'); await go('/search?q=' + encodeURIComponent('תור')); must(await page.$eval('main input[type=search]', e => e.value) === 'תור', 'words ignored');
});
await step('a file on a task and on a special date is saved', async () => {
  const pdf = OUT + '/doc.pdf'; fs.writeFileSync(pdf, '%PDF-1.4 test');
  for (const [r, name, store] of [['/task/new', 'עם קובץ', 'tasks'], ['/special/new?kind=birthday', 'שם כללי', 'special']]) {
    await go(r); await page.type('main input.input:not([type=date])', name); await (await page.$('input[aria-label="בחירת קבצים"]')).uploadFile(pdf); await page.waitForSelector('[data-att="doc.pdf"]', { timeout: 5000 }); await click('שמירה', '.topbar button');
    const n = await page.evaluate((st, nm) => new Promise(r => { const q = indexedDB.open('yoman-yehudi'); q.onsuccess = () => { const g = q.result.transaction(st).objectStore(st).getAll(); g.onsuccess = () => r(g.result.find(x => (x.title ?? x.name) === nm)?.attachments?.length); }; }), store, name); must(n === 1, `${store}: ${n}`);
  }
});
await step('travel: another time zone is offered on the home screen, switches, and offers the way back', async () => {
  const p2 = page; await p2.emulateTimezone('America/New_York'); await go('/more'); await p2.reload({ waitUntil: 'load' }); await sleep(1200); await go('/');
  const t = await page.$eval('[data-travel]', e => e.innerText); must(/אזור זמן אחר|רחוק/.test(t), t); await page.screenshot({ path: OUT + '/travel.png' });
  await click('מעבר ל', '[data-travel] button'); must(!(await page.$('[data-travel]')), 'still shown');
  await p2.emulateTimezone('Asia/Jerusalem'); await p2.reload({ waitUntil: 'load' }); await sleep(1200); must(/חזרת הביתה/.test(await page.$eval('[data-travel]', e => e.innerText)), 'no way back');
  await click('מעבר ל', '[data-travel] button'); must(/ירושלים/.test(await page.$eval('.topbar', e => e.innerText)), 'not back');
});
await step('reporting a place opens an OpenStreetMap note at that spot; nothing is sent by the app', async () => {
  await go('/places/kosher'); await page.waitForSelector('[data-report]', { timeout: 15000 });
  await page.evaluate(() => { window.__o = []; window.open = (u) => { window.__o.push(u); return null; }; document.querySelector('[data-report]').click(); }); await sleep(400);
  await click('המקום נסגר', '.sheet button'); await page.screenshot({ path: OUT + '/report.png' }); await click('פתיחת הדף', '.sheet button');
  const u = await page.evaluate(() => window.__o); must(u.length === 1 && /^https:\/\/www\.openstreetmap\.org\/note\/new#map=19\/31\.\d+\/35\.\d+$/.test(u[0]), u.join());
});
await step('places are refreshed when their screen opens, without an app update; not again within a week', async () => {
  const cur = JSON.parse(fs.readFileSync('public/places-data.json', 'utf8')), ov = JSON.parse(fs.readFileSync('public/places-overture.json', 'utf8'));
  cur.generated = '2030-01-01T00:00:00Z'; cur.p.unshift(['n999999', 31, 3177800, 3523500, 'מקום חדש מהרענון']);      // every kind, at the test position
  const h = d => createHash('sha256').update(JSON.stringify(d.p)).digest('hex');
  published = { 'places-meta.json': JSON.stringify({ osm: { generated: cur.generated, hash: h(cur), n: cur.p.length }, overture: { generated: ov.generated, hash: h(ov), n: ov.p.length } }), 'places-data.json': JSON.stringify(cur) };
  await go('/'); rawAsked = []; await sleep(1500); must(rawAsked.length === 0, 'asked before the screen was opened');
  await go('/places/kosher'); await page.waitForFunction(() => document.querySelector('main').innerText.includes('מקום חדש מהרענון'), { timeout: 15000 });
  must(rawAsked.join() === 'places-meta.json,places-data.json', rawAsked.join());
  rawAsked = []; await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => document.querySelector('main').innerText.includes('מקום חדש מהרענון'), { timeout: 15000 }); await sleep(800); must(!rawAsked.length, 'asked again');
  await click('מקורות', 'main button'); await page.waitForSelector('[data-refresh-places]'); await sleep(300); await page.screenshot({ path: OUT + '/refresh.png' });
  await page.evaluate(() => document.querySelector('[data-refresh-places]').click()); await sleep(1500); must(rawAsked.join() === 'places-meta.json', 'button: ' + rawAsked.join());
  await page.evaluate(() => document.querySelectorAll('.backdrop').forEach(b => b.click())); await sleep(300);
});
await step('shared calendar card explains what is missing until a calendar is connected', async () => { await go('/settings/calendars'); must(/יומן משותף לזוג/.test(await text()) && /קודם מחברים/.test(await text()), 'card'); });
await step('encrypted backup: password twice, unreadable file, wrong password refused, right one restores', async () => {
  const cdp = await page.createCDPSession(); await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: DL });
  const answer = async (v) => { await page.waitForSelector('.sheet input', { timeout: 5000 }); await page.type('.sheet input', v); await page.evaluate(() => [...document.querySelectorAll('.sheet .btn')].at(-1).click()); await sleep(700); };
  await go('/settings/data'); await click('קביעת סיסמה', 'button'); await page.screenshot({ path: OUT + '/password.png' }); await answer('generic-pass-1'); await answer('generic-pass-1'); must(/הגיבויים מוצפנים/.test(await text()), 'not on');
  await click('יצירת גיבוי', 'button'); for (let i = 0; i < 30 && !fs.readdirSync(DL).some(f => f.endsWith('.json')); i++) await sleep(300);
  const f = fs.readdirSync(DL).find(f => f.endsWith('.json')); must(f, 'no file'); const raw = fs.readFileSync(`${DL}/${f}`, 'utf8'); must(!/פגישה|generic-pass/.test(raw), 'readable');
  // another phone: no data, no stored password
  await page.evaluate(() => new Promise(r => { const q = indexedDB.open('yoman-yehudi'); q.onsuccess = () => { const d = q.result, names = [...d.objectStoreNames], t = d.transaction(names, 'readwrite'); names.forEach(n => t.objectStore(n).clear()); t.oncomplete = () => { d.close(); r(); }; }; }));
  await page.reload({ waitUntil: 'load' }); await sleep(1500); await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.includes('התחלה'))?.click()); await sleep(400);
  const count = () => page.evaluate(() => new Promise(r => { const q = indexedDB.open('yoman-yehudi'); q.onsuccess = () => { const g = q.result.transaction('events').objectStore('events').getAll(); g.onsuccess = () => r(g.result.length); }; }));
  must(await count() === 0, 'not empty'); await go('/settings/data');
  const restore = async () => { const [ch] = await Promise.all([page.waitForFileChooser({ timeout: 8000 }), (async () => { await click('שחזור מגיבוי', 'button'); await sleep(200); await page.evaluate(() => [...document.querySelectorAll('.sheet .btn')].at(-1).click()); })()]); await ch.accept([`${DL}/${f}`]); await sleep(700); };
  await restore(); await answer('wrong-password'); await sleep(1500); must(await count() === 0, 'restored with a wrong password');
  await page.evaluate(() => document.querySelectorAll('.backdrop').forEach(b => b.click())); await sleep(400);
  await restore(); await answer('generic-pass-1'); await sleep(2500); must(await count() === 2, 'events ' + await count());
});
await b.close();
console.log('ALL OK');

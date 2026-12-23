// Pinned header + colored titles in month cells. Usage: npx vite preview --port 4173 & node scripts/ui-sticky.mjs <outDir>
import puppeteer from 'puppeteer-core';
const OUT = process.argv[2];
const b = await puppeteer.launch({ executablePath: '/opt/google/chrome/chrome', headless: true, args: ['--no-sandbox'] });
const p = await b.newPage(); await p.setViewport({ width: 393, height: 852, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const errs = []; p.on('pageerror', e => errs.push(e.message));
const sleep = ms => new Promise(r => setTimeout(r, ms));
await p.goto('http://localhost:4173/', { waitUntil: 'load' }); await p.waitForFunction(() => document.querySelectorAll('button').length > 0, { timeout: 20000 }); await new Promise(r => setTimeout(r, 400));
await p.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.includes('התחלה'))?.click());
for (const text of ['2.11.2026 ב-10:00 פגישה עם רואה חשבון', '2.11.2026 ב-17:00 חוג', '4.11.2026 ב-20:00 אסיפת הורים', 'משימה: 5.11.2026 לקנות מתנה', '9.11.2026 ב-08:00 טיפול לרכב']) {
  await p.evaluate(t => { location.hash = '/quick?text=' + encodeURIComponent(t); }, text); await sleep(450);
  await p.evaluate(() => [...document.querySelectorAll('main .card button.btn')].find(b => b.textContent.trim() === 'שמירה')?.click()); await sleep(450);
}
await p.evaluate(() => { location.hash = '/calendar?date=2026-11-02'; }); await sleep(600);
await p.evaluate(() => [...document.querySelectorAll('.seg button')].find(b => b.textContent.trim() === 'חודש')?.click()); await sleep(400);
await p.evaluate(() => { const c = document.querySelector('.basis-chip'); if (c && c.textContent.trim() === 'עברי') c.click(); }); await sleep(600);
await p.screenshot({ path: OUT + '/st-month.png' });
await p.evaluate(() => window.scrollTo(0, 500)); await sleep(300);
const pinned = async () => p.evaluate(() => { const h = document.querySelector('.sticky-head'); return h ? Math.round(h.getBoundingClientRect().top) : null; });
const ct = await pinned(); console.log('calendar head top after scroll', ct); if (ct !== 0) { console.log('FAIL: calendar header not pinned'); process.exit(1); }
const tc = await p.evaluate(() => [...document.querySelectorAll('.month.titles-mode .day .ev:not(.soft)')].filter(e => getComputedStyle(e).display !== 'none').length); console.log('visible colored titles', tc); if (!tc) { console.log('FAIL: titles hidden'); process.exit(1); }
await p.screenshot({ path: OUT + '/st-month-scrolled.png' });
for (const r of ['/zmanim', '/tasks']) {
  await p.evaluate(h => { location.hash = h; }, r); await sleep(600);
  await p.evaluate(() => window.scrollTo(0, 600)); await sleep(300);
  console.log(r, 'head top', await pinned(), 'scrollY', await p.evaluate(() => scrollY));
  await p.screenshot({ path: OUT + `/st-${r.slice(1)}.png` });
}
await p.setViewport({ width: 852, height: 393, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await p.evaluate(() => { location.hash = '/calendar?date=2026-11-03'; }); await sleep(600);
await p.evaluate(() => window.scrollTo(0, 400)); await sleep(300);
await p.screenshot({ path: OUT + '/st-land.png' });
console.log('errors', errs);
if (errs.length) { await b.close(); process.exit(1); }
console.log('sticky header OK');
await b.close();

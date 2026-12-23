// Month view: compact header, whole month visible without scrolling, continuous vertical scroll (title follows,
// more months load at both ends), paged mode, landscape. Usage: npx vite preview --port 4173 & node scripts/ui-month.mjs <outDir>
import puppeteer from 'puppeteer-core';
const OUT = process.argv[2] ?? 'month-out';
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/opt/google/chrome/chrome', headless: true, args: ['--no-sandbox'] });
const p = await b.newPage();
const fail = async (m) => { console.log('FAIL: ' + m); await p.screenshot({ path: OUT + '/month-fail.png' }); await b.close(); process.exit(1); };
await p.setViewport({ width: 393, height: 852, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await p.emulateTimezone('Asia/Jerusalem');
const errs = []; p.on('pageerror', e => errs.push(e.message));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const title = () => p.$eval('.cal-top .cal-title .a', e => e.textContent);
await p.goto('http://localhost:4173/', { waitUntil: 'load' }); await p.waitForFunction(() => document.querySelectorAll('button').length > 0, { timeout: 20000 }); await new Promise(r => setTimeout(r, 400));
await p.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.includes('התחלה'))?.click());
for (const text of ['2.11.2026 ב-10:00 פגישה עם רואה חשבון', '2.11.2026 ב-17:00 חוג', '4.11.2026 ב-20:00 אסיפת הורים', '24.11.2026 ב-08:00 טיפול לרכב']) {
  await p.evaluate(t => { location.hash = '/quick?text=' + encodeURIComponent(t); }, text); await sleep(450);
  await p.evaluate(() => [...document.querySelectorAll('main .card button.btn')].find(b => b.textContent.trim() === 'שמירה')?.click()); await sleep(450);
}
const fits = async (label) => {
  return p.evaluate((label) => {
    const nav = document.querySelector('.bottomnav'); const navTop = nav && nav.getBoundingClientRect().top > innerHeight / 2 ? nav.getBoundingClientRect().top : innerHeight;
    const head = document.querySelector('.sticky-head'); const headBottom = head && getComputedStyle(head).position === 'sticky' ? head.getBoundingClientRect().bottom : 0;
    const l = label ? document.querySelector(`.month-label[data-mstart="${label}"]`) : null;
    const days = [...document.querySelectorAll('.day:not(.other)')].filter(d => !label || (d.dataset.day >= label && d.dataset.day < label.slice(0, 5) + String(+label.slice(5, 7) + 1).padStart(2, '0') + '-01'));
    const last = days[days.length - 1]?.getBoundingClientRect();
    return { headH: Math.round(headBottom), labelTop: l ? Math.round(l.getBoundingClientRect().top) : null, lastBottom: Math.round(last?.bottom ?? 0), navTop: Math.round(navTop), n: days.length };
  }, label);
};
// --- continuous (default)
await p.evaluate(() => { location.hash = '/calendar?date=2026-11-10'; }); await sleep(700);
await p.evaluate(() => [...document.querySelectorAll('.seg button')].find(b => b.textContent.trim() === 'חודש')?.click()); await sleep(800);
if (await p.evaluate(() => document.querySelector('.period-strip'))) await fail('period strip should be hidden by default');
// switch to Gregorian basis for a predictable check
if ((await p.$eval('.basis-chip', e => e.textContent)) === 'עברי') { await p.click('.basis-chip'); await sleep(900); }
let t = await title(); console.log('title', t);
if (!/נובמבר 2026/.test(t)) await fail('title ' + t);
let f = await fits('2026-11-01'); console.log('continuous fit', f);
if (f.headH > 150) await fail('header too tall: ' + f.headH);
if (f.labelTop == null || f.labelTop < f.headH - 4 || f.labelTop > f.headH + 20) await fail('month not aligned under header');
if (f.lastBottom > f.navTop + 2) await fail('month does not fit on one screen');
await p.screenshot({ path: OUT + '/m-cont.png' });
// scroll down 2 months
for (let i = 0; i < 8; i++) { await p.evaluate(() => window.scrollBy(0, 220)); await sleep(120); }
await sleep(400); t = await title(); console.log('after scroll down', t);
if (/נובמבר 2026/.test(t)) await fail('title did not follow scroll');
await p.screenshot({ path: OUT + '/m-cont-down.png' });
// next arrow aligns next month
await p.click('.cal-top [aria-label="הבא"]'); await sleep(700); const t2 = await title(); console.log('after next', t2);
// jump to today and then far up (prepend)
await p.evaluate(() => window.scrollTo(0, 0)); await sleep(900);
const before = await title(); console.log('at top', before, 'scrollY', await p.evaluate(() => scrollY));
if (await p.evaluate(() => scrollY) < 200) await fail('earlier months were not prepended at the top');
await p.screenshot({ path: OUT + '/m-cont-top.png' });
// --- landscape
await p.setViewport({ width: 852, height: 393, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }); await sleep(500);
await p.screenshot({ path: OUT + '/m-land.png' });
const sw = await p.evaluate(() => document.documentElement.scrollWidth); if (sw > 853) await fail('landscape horizontal overflow ' + sw);
// --- paged mode
await p.setViewport({ width: 393, height: 852, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await p.evaluate(() => { location.hash = '/settings/general'; }); await sleep(600);
await p.evaluate(() => [...document.querySelectorAll('.seg button')].find(b => b.textContent.includes('חודש בכל עמוד'))?.click()); await sleep(300);
await p.evaluate(() => { location.hash = '/calendar?date=2026-11-10'; }); await sleep(900);
f = await fits(null); console.log('paged fit', f);
if (f.lastBottom > f.navTop + 2) await fail('paged month does not fit');
await p.screenshot({ path: OUT + '/m-paged.png' });
if (errs.length) await fail('errors ' + errs.join('; '));
console.log('month view OK');
await b.close();

// Day-peek sheet, swipe-to-dismiss and editor start/end coupling. Usage: npx vite preview --port 4173 & node scripts/ui-daypeek.mjs <outDir>
import puppeteer from 'puppeteer-core';
const OUT = process.argv[2];
const b = await puppeteer.launch({ executablePath: '/opt/google/chrome/chrome', headless: true, args: ['--no-sandbox'] });
const p = await b.newPage(); await p.setViewport({ width: 393, height: 852, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const errs = []; p.on('pageerror', e => errs.push(e.message));
const sleep = ms => new Promise(r => setTimeout(r, ms));
await p.goto('http://localhost:4173/', { waitUntil: 'load' }); await p.waitForFunction(() => document.querySelectorAll('button').length > 0, { timeout: 20000 }); await new Promise(r => setTimeout(r, 400));
await p.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.includes('התחלה'))?.click());
await p.evaluate(() => { location.hash = '/quick?text=' + encodeURIComponent('2.11.2026 ב-10:00 פגישה עם רואה חשבון'); }); await sleep(500);
await p.evaluate(() => [...document.querySelectorAll('main .card button.btn')].find(b => b.textContent.trim() === 'שמירה')?.click()); await sleep(500);
await p.evaluate(() => { location.hash = '/calendar?date=2026-11-02'; }); await sleep(600);
await p.evaluate(() => [...document.querySelectorAll('.seg button')].find(b => b.textContent.trim() === 'חודש')?.click()); await sleep(400);
const cell = await p.$('.day[aria-pressed="true"]'); const bx = await cell.boundingBox();
await p.touchscreen.tap(bx.x + bx.width / 2, bx.y + bx.height / 2); await sleep(500);
const r1 = await p.evaluate(() => ({ open: !!document.querySelector('.sheet.peek'), text: document.querySelector('.sheet.peek')?.textContent.slice(0, 200) }));
console.log('peek', r1);
await p.screenshot({ path: OUT + '/peek-1.png' });
// quick add inside peek
await p.type('.peek-add input', '18:30 חוג שחייה'); await sleep(200);
await p.screenshot({ path: OUT + '/peek-2.png' });
await p.click('.peek-add .btn'); await sleep(500);
console.log('after add', await p.evaluate(() => document.querySelector('.sheet.peek .list')?.textContent));
// next day arrow
await p.evaluate(() => document.querySelector('.peek-head [aria-label="היום הבא"]').click()); await sleep(300);
console.log('next', await p.evaluate(() => document.querySelector('.peek-title')?.textContent));
// swipe down closes
const sh = await (await p.$('.sheet.peek')).boundingBox();
await p.touchscreen.touchStart(sh.x + 100, sh.y + 10);
for (let i = 1; i <= 8; i++) await p.touchscreen.touchMove(sh.x + 100, sh.y + 10 + i * 20);
await p.touchscreen.touchEnd(); await sleep(300);
console.log('closed by swipe', !(await p.$('.sheet.peek')));
// landscape
await p.setViewport({ width: 852, height: 393, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }); await sleep(300);
const c2 = await p.$('.day[aria-pressed="true"]'); await c2.evaluate(e => e.scrollIntoView({ block: 'center' })); await sleep(200); const b2 = await c2.boundingBox(); await p.touchscreen.tap(b2.x + b2.width / 2, b2.y + 10); await sleep(400);
await p.screenshot({ path: OUT + '/peek-land.png' }); console.log('land open', !!(await p.$('.sheet.peek')));
// event editor: start time shift
await p.setViewport({ width: 393, height: 852, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await p.evaluate(() => { location.hash = '/event/new?date=2026-11-02&time=10:00'; }); await sleep(500);
await p.evaluate(() => { const i = document.querySelectorAll('input[type=time]')[0]; const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, '14:30'); i.dispatchEvent(new Event('input', { bubbles: true })); }); await sleep(200);
console.log('times', await p.evaluate(() => [...document.querySelectorAll('input[type=time]')].map(i => i.value)));
console.log('errors', errs);
const times = await p.evaluate(() => [...document.querySelectorAll('input[type=time]')].map(i => i.value));
if (!r1.open || times[1] !== '15:30' || errs.length) { console.log('FAIL'); await b.close(); process.exit(1); }
console.log('day peek OK');
await b.close();

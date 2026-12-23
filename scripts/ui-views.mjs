// Layout audit: every screen × several viewports (portrait, landscape, small phone, tablet).
// Fails if anything overflows horizontally or the month grid is wider than the screen.
// Usage: npx vite preview --port 4173 &  node scripts/ui-views.mjs [outDir] [fakeDateISO]
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE ?? 'http://localhost:4173/';
const OUT = process.argv[2] ?? 'views-out';
const FAKE = process.argv[3] ?? '2027-04-30T21:15:00+03:00'; // 23 Nisan 5787 evening → Omer 9 tonight
mkdirSync(OUT, { recursive: true });
const VIEWPORTS = [
  { name: 'phone', width: 393, height: 852, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  { name: 'small', width: 360, height: 740, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  { name: 'landscape', width: 852, height: 393, isMobile: true, hasTouch: true, deviceScaleFactor: 2, isLandscape: true },
  { name: 'tablet', width: 1024, height: 768, isMobile: true, hasTouch: true, deviceScaleFactor: 1 },
];
const ROUTES = ['/', '/calendar', '/calendar#month', '/calendar#week', '/calendar#3day', '/calendar#day', '/calendar#year', '/calendar#agenda', '/tasks', '/zmanim', '/more', '/holidays', '/converter', '/learning', '/compass', '/search', '/special', '/settings/notifications', '/quick', '/lifecycle', '/tahara', '/places/synagogue', '/azkara', '/free', '/meatmilk', '/kaddish', '/trip', '/planner', '/shabbat-share', '/trash', '/import-birthdays', '/settings/general', '/settings/data'];

const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/opt/google/chrome/chrome', headless: true, args: ['--no-sandbox'] });
const problems = [];
for (const vp of VIEWPORTS) {
  const page = await browser.newPage();
  await page.emulateTimezone('Asia/Jerusalem');
  await page.setViewport(vp);
  await page.evaluateOnNewDocument((iso) => {
    const fixed = new Date(iso).getTime(); const start = Date.now(); const R = Date;
    // eslint-disable-next-line no-global-assign
    Date = class extends R { constructor(...a) { if (a.length) super(...a); else super(fixed + (R.now() - start)); } static now() { return fixed + (R.now() - start); } };
  }, FAKE);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(BASE, { waitUntil: 'load' }); await page.waitForFunction(() => document.querySelectorAll('button').length > 0, { timeout: 20000 }); await new Promise(r => setTimeout(r, 400));
  await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.includes('התחלה'))?.click());
  // seed an event with a very long title and a multi-day event
  for (const text of ['היום ב-10:00 ישיבת תכנון שנתית ארוכה מאוד עם כל צוות הפיתוח וההנהלה הבכירה לשעתיים', 'מחר ב-12:00 ארוחת צהריים עם המשפחה המורחבת', 'משימה: להתקשר לבית הספר לגבי טיול שנתי']) {
    await page.evaluate(t => { location.hash = '/quick?text=' + encodeURIComponent(t); }, text);
    await new Promise(res => setTimeout(res, 400));
    await page.evaluate(() => [...document.querySelectorAll('main .card button.btn')].find(b => b.textContent.trim() === 'שמירה')?.click());
    await new Promise(res => setTimeout(res, 400));
  }
  for (const r of ROUTES) {
    const [path, view] = r.split('#');
    await page.evaluate(h => { location.hash = h; }, path);
    await new Promise(res => setTimeout(res, 350));
    if (view) {
      const label = { month: 'חודש', week: 'שבוע', '3day': '3 ימים', day: 'יום', year: 'שנה', agenda: 'רשימה' }[view];
      await page.evaluate(l => [...document.querySelectorAll('.seg button')].find(b => b.textContent.trim() === l)?.click(), label);
      await new Promise(res => setTimeout(res, 400));
    }
    const m = await page.evaluate(() => {
      const sw = document.documentElement.scrollWidth, iw = window.innerWidth;
      const month = document.querySelector('.month')?.getBoundingClientRect();
      const wide = [...document.querySelectorAll('main *')].filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.right > iw + 1 || b.left < -1) && !e.closest('.period-strip') && !e.closest('.leaflet-container') && !e.closest('.swipe-area.slide-next,.swipe-area.slide-prev'); })
        .slice(0, 3).map(e => `${e.tagName}.${(e.className || '').toString().split(' ')[0]} ${Math.round(e.getBoundingClientRect().left)}..${Math.round(e.getBoundingClientRect().right)}`);
      return { sw, iw, monthW: month ? Math.round(month.width) : 0, wide };
    });
    const name = `${vp.name}-${(path + (view ? '-' + view : '')).replace(/\W+/g, '_')}`;
    await page.screenshot({ path: `${OUT}/${name}.png` });
    if (m.sw > m.iw + 1 || m.wide.length || (m.monthW && m.monthW > m.iw)) problems.push(`${name}: scrollWidth ${m.sw} > ${m.iw}; month ${m.monthW}; ${m.wide.join(' | ')}`);
  }
  if (errors.length) problems.push(`${vp.name}: errors ${errors.join('; ')}`);
  await page.close();
}
await browser.close();
console.log(problems.length ? 'PROBLEMS:\n' + problems.join('\n') : 'all views fit');
process.exit(problems.length ? 1 : 0);

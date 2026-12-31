// Layout on every screen and sheet, for several phone sizes, with a clock bar and navigation buttons, large text and
// landscape: nothing tappable under the bars or cut off, nothing wider than the screen. (The real keyboard and the real
// system bars are checked on the emulator – scripts/emu.)   Usage: vite preview --port 4173 & node scripts/ui-insets.mjs <outDir>
import puppeteer from 'puppeteer-core';
import { openAll } from './open-all.mjs';
import { mkdirSync } from 'node:fs';
const OUT = process.argv[2] ?? 'insets-out'; mkdirSync(OUT, { recursive: true });
const BASE = process.env.BASE ?? 'http://localhost:4173/';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const CONFIGS = [
  { id: 'small-large-text', w: 360, h: 640, top: 34, bottom: 48, text: 130 },
  { id: 'narrow', w: 320, h: 568, top: 24, bottom: 48, text: 100 },
  { id: 'phone', w: 411, h: 914, top: 49, bottom: 48, text: 100 },
  { id: 'landscape', w: 914, h: 411, top: 24, bottom: 0, left: 49, right: 48, text: 100 },
  { id: 'onehand-landscape', w: 914, h: 411, top: 24, bottom: 0, left: 49, right: 48, text: 100, onehand: true },
  { id: 'tablet', w: 853, h: 1024, top: 30, bottom: 24, text: 100 },
].filter(c => !process.env.ONLY || process.env.ONLY.split(',').includes(c.id));
const ROUTES = ['/', '/calendar', '/event/new', '/quick', '/task/new', '/tasks', '/special/new?kind=yahrzeit', '/special', '/zmanim', '/more', '/search', '/converter', '/learning', '/holidays', '/free', '/azkara', '/lifecycle', '/tahara', '/places', '/places/kosher', '/kashrut', '/mourning', '/gematria', '/levana', '/challah', '/maaser', '/meatmilk', '/kaddish', '/trip', '/trash', '/planner', '/prayers', '/shabbat-share', '/import-birthdays', '/compass', '/fix-days', '/settings', '/settings/general', '/settings/jewish', '/settings/calendars', '/settings/notifications', '/settings/data', '/settings/categories', '/settings/shul', '/settings/templates', '/settings/display', '/settings/about'];
const SKIP = 'שיתוף|ייצוא|ייבוא|הורד|התחבר|הדפס|מחיק|ניווט|קובץ|וואטסאפ|שמירה|איפוס|ניתוק|המיקום|GPS|הקלט|דיבור|צילום|גיבוי|שחזור|כהה|בהיר|אוטומטי|רקע';
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/opt/google/chrome/chrome', headless: true, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
for (const c of CONFIGS) {
  const page = await b.newPage();
  await page.setRequestInterception(true);
  page.on('request', q => q.url().startsWith(BASE) || q.url().startsWith('data:') || q.url().startsWith('blob:') ? q.continue() : q.respond({ status: 404, body: '' }));
  await page.setViewport({ width: c.w, height: c.h, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  const cdp = await page.target().createCDPSession();
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: c.top, bottom: c.bottom, left: c.left ?? 0, right: c.right ?? 0 } });
  await page.evaluateOnNewDocument((t) => { addEventListener('DOMContentLoaded', () => { document.documentElement.style.setProperty('-webkit-text-size-adjust', t + '%'); document.documentElement.style.setProperty('text-size-adjust', t + '%'); }); }, c.text);
  await page.goto(BASE, { waitUntil: 'load' }); await page.waitForFunction(() => document.querySelectorAll('button').length > 0, { timeout: 20000 }); await sleep(500);
  const audit = async (where) => {
    for (const end of ['top', 'bottom']) {
      for (let k = 0; k < 3; k++) { await page.evaluate((e) => { const s = [...document.querySelectorAll('.sheet')].pop() ?? document.scrollingElement; s.scrollTop = e === 'top' ? 0 : s.scrollHeight; }, end); await sleep(60); }
      const l = await page.evaluate((c, end) => {
        const sheet = [...document.querySelectorAll('.sheet')].pop(), root = sheet ?? document, out = [];
        const n = (e) => `${e.tagName.toLowerCase()} "${(e.getAttribute('aria-label') || e.placeholder || e.textContent || e.closest('label,.field')?.textContent || '').trim().slice(0, 30)}"`;
        const W = Math.max(document.scrollingElement.scrollWidth, innerWidth) - screen.width; if (W > 1) {
          const wide = [...document.querySelectorAll('main *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.left < -1 || r.right > screen.width + 1); }).slice(0, 3).map(e => `${e.tagName}.${e.className}`); out.push(`page wider than the screen by ${W}px (${wide.join(' , ')})`); }
        if (sheet && sheet.getBoundingClientRect().top < c.top) out.push(`sheet starts under the clock bar (${Math.round(sheet.getBoundingClientRect().top)})`);
        for (const e of root.querySelectorAll('button,a[href],input,select,textarea')) {
          const r0 = e.getBoundingClientRect(); if (!e.checkVisibility()) continue; if (r0.width < 4 || r0.height < 4 || e.disabled || getComputedStyle(e).visibility === 'hidden') continue;
          let t = r0.top, btm = r0.bottom, clipped = false;
          for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (/auto|scroll|hidden/.test(getComputedStyle(p).overflowY)) { const q = p.getBoundingClientRect(); t = Math.max(t, q.top); btm = Math.min(btm, q.bottom); if (r0.bottom > q.bottom + 1 || r0.top < q.top - 1) clipped = p !== sheet; }
          if (btm - t < 4) continue;
          const x = r0.left + r0.width / 2, y = (t + btm) / 2; if (x < 0 || x > innerWidth) continue;
          const top = y >= 0 && y <= innerHeight ? document.elementFromPoint(x, y) : null, mine = top && (e.contains(top) || top.contains(e) || top.closest('label')?.contains(e));
          if (y > innerHeight && end === 'bottom' && !clipped) { out.push(`${n(e)} cannot be scrolled into view`); continue; }
          if (!top) continue;
          if (!mine) { const cov = top.closest('.bottomnav,.topbar,.fab'); if (cov && ((end === 'bottom' && cov.matches('.bottomnav')) || (end === 'top' && cov.matches('.topbar')))) out.push(`${n(e)} hidden behind .${cov.className.split(' ')[0]}`); continue; }
          if (t < c.top - 2 && end === 'top') out.push(`${n(e)} under the clock bar`);
          if (btm > innerHeight - c.bottom + 2 && (end === 'bottom' || e.closest('.bottomnav,.fab'))) out.push(`${n(e)} under the navigation buttons by ${Math.round(btm - innerHeight + c.bottom)}`);
          if (!e.closest('.sticky-head,.hscroll,.period-strip') && r0.left < (c.left ?? 0) - 2 || !e.closest('.sticky-head,.period-strip') && r0.right > innerWidth - (c.right ?? 0) + 2) out.push(`${n(e)} under a side bar / cut off at the side`);
        }
        return [...new Set(out)];
      }, c, end);
      if (l.length) { const f = `${OUT}/${c.id}-${problems.length}.png`; await page.screenshot({ path: f }); for (const m of l.slice(0, 5)) problems.push(`${c.id} ${where} [${end}] ${m}`); }
    }
  };
  await audit('welcome');
  await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.includes('התחלה'))?.click()); await sleep(300);
  if (c.onehand) { await page.evaluate(() => new Promise(r => { location.hash = '/settings/display'; setTimeout(() => { const l = [...document.querySelectorAll('label')].find(e => /יד אחת/.test(e.textContent)); (l?.querySelector('input,button') ?? l)?.click(); setTimeout(r, 400); }, 600); })); }
  const go = async (r) => { await page.evaluate((x) => { document.querySelectorAll('.backdrop').forEach(b => b.click()); location.hash = x; }, r); await sleep(260); if (await page.evaluate(() => { const b = [...document.querySelectorAll('.sheet button')].find(b => b.textContent.includes('יציאה בלי')); b?.click(); return !!b; })) await sleep(300);  await page.evaluate(openAll); await sleep(80); };
  for (const r of ROUTES) {
    await go(r); await sleep(120); await audit(r);
    const n = await page.evaluate((re) => { const seen = new Set(); return [...document.querySelectorAll('main button')].map((b, i) => [i, (b.getAttribute('aria-label') || b.textContent).trim().replace(/\d+/g, '#'), b]).filter(([, t, b]) => b.offsetParent && !b.disabled && !new RegExp(re).test(t) && !seen.has(t) && seen.add(t)).map(x => x[0]).slice(0, 14); }, SKIP);
    const titles = new Set();
    for (const i of n) {
      await page.evaluate((i) => document.querySelectorAll('main button')[i]?.click(), i); await sleep(200);
      const t = await page.evaluate(() => { const s = [...document.querySelectorAll('.sheet')].pop(); return s ? s.textContent.slice(0, 24) : null; });
      if (t && !titles.has(t)) { titles.add(t); await sleep(120); await audit(`${r} › ${t}`); }
      if (t || await page.evaluate((r) => location.hash.slice(1) !== r, r)) { await go('/zz'); await go(r); }
    }
  }
  await page.close(); console.log(`${c.id} checked`); for (const p of problems.filter(p => p.startsWith(c.id + ' '))) console.log('✗ ' + p);
}
await b.close();
if (problems.length) { console.log(`FAIL: ${problems.length} layout problems`); process.exit(1); } console.log('ALL OK');

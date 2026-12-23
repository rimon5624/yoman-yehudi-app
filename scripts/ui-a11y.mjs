// Accessibility check (axe-core, WCAG 2.1 A/AA rules) on every main screen, light and dark theme. Fails on "serious" or "critical" issues;
// lists the rest. Usage: npx vite preview --port 4173 & node scripts/ui-a11y.mjs <outDir>
import puppeteer from 'puppeteer-core';
import { readFileSync } from 'node:fs';
const OUT = process.argv[2] ?? 'a11y-out';
const BASE = process.env.BASE ?? 'http://localhost:4173/';
const AXE = readFileSync(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/opt/google/chrome/chrome', headless: true, args: ['--no-sandbox'] });
const page = await b.newPage();
const sleep = ms => new Promise(r => setTimeout(r, ms));
await page.setRequestInterception(true);
page.on('request', req => req.url().startsWith(BASE) ? req.continue() : req.respond({ status: 404, body: '' }));
await page.setViewport({ width: 393, height: 852, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
await page.emulateTimezone('Asia/Jerusalem');
await page.goto(BASE, { waitUntil: 'load' }); await page.waitForFunction(() => document.querySelectorAll('button').length > 0, { timeout: 20000 }); await new Promise(r => setTimeout(r, 400));
await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.includes('התחלה'))?.click());
await sleep(400);
const ROUTES = ['/', '/calendar', '/tasks', '/zmanim', '/more', '/event/new', '/task/new', '/special', '/special/new', '/holidays', '/converter', '/learning',
  '/prayers', '/azkara', '/planner', '/trip', '/meatmilk', '/kaddish', '/mourning', '/maaser', '/settings', '/settings/general', '/settings/display', '/settings/data', '/search', '/lifecycle'];
let serious = 0;
const seen = new Map();
for (const theme of ['light', 'dark']) for (const r of ROUTES) {
  await page.evaluate(x => { location.hash = x; }, r); await sleep(500);
  await page.evaluate(t => { document.documentElement.dataset.theme = t; }, theme); await sleep(100);
  await page.evaluate(AXE);
  const res = await page.evaluate(async () => {
    const out = await window.axe.run(document.querySelector('main') ?? document.body, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }, rules: { 'color-contrast': { enabled: true } } });
    return out.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, n: v.nodes.length, target: v.nodes.slice(0, 8).map(n => n.target.join(' ')) }));
  });
  for (const v of res) {
    const k = `${v.id}|${v.impact}`;
    if (!seen.has(k)) seen.set(k, { ...v, routes: [] });
    seen.get(k).routes.push(theme === 'dark' ? r + ' (dark)' : r);
    if (v.impact === 'serious' || v.impact === 'critical') serious++;
  }
}
for (const v of seen.values()) console.log(`${v.impact === 'serious' || v.impact === 'critical' ? 'FAIL' : 'note'} ${v.impact} ${v.id}: ${v.help} – ${v.routes.join(', ')} – e.g. ${v.target.join(' | ')}`);
await b.close();
if (serious) { console.log(`FAIL: ${serious} serious/critical issue groups`); process.exit(1); }
console.log('a11y OK');

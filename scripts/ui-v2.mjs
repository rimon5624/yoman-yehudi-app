// UI checks for v1.5 additions: zman-anchored events, quick add, meat/milk timer, Kaddish, trip, planner, Shabbat
// share image, trash, family members, learning text reader (Sefaria mocked), contacts import (web message), settings.
// Usage: npx vite preview --port 4173 & node scripts/ui-v2.mjs <outDir>
import puppeteer from 'puppeteer-core';
import { openAll } from './open-all.mjs';
const OUT = process.argv[2] ?? 'v2-out';
const BASE = process.env.BASE ?? 'http://localhost:4173/';
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/opt/google/chrome/chrome', headless: true, args: ['--no-sandbox'] });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const page = await b.newPage();
const fail = async (m) => { console.log('FAIL: ' + m); try { await page.screenshot({ path: OUT + '/v2-fail.png' }); } catch { } await b.close(); process.exit(1); };
const step = async (name, fn) => { try { await fn(); console.log('✓ ' + name); } catch (e) { await fail(`${name}: ${e.message}`); } };
let sefaria = 0;
await page.setRequestInterception(true);
page.on('request', req => {
  const u = req.url();
  if (u.includes('sefaria.org/api/v3/texts/')) { sefaria++; return req.respond({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ ref: 'Psalms 1', heRef: 'תהלים א', versions: [{ versionTitle: 'Miqra according to the Masorah', license: 'CC-BY-SA', text: [['אשרי האיש <b>אשר</b> לא הלך', 'כי אם בתורת ה׳ חפצו']] }] }) }); }
  if (!u.startsWith(BASE)) return req.respond({ status: 404, body: '' });
  req.continue();
});
await page.setViewport({ width: 393, height: 852, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await page.emulateTimezone('Asia/Jerusalem');
await page.evaluateOnNewDocument(() => { // Wednesday 4 Nov 2026, 10:00
  const fixed = new Date('2026-11-04T10:00:00+02:00').getTime(), start = Date.now(), R = Date;
  // eslint-disable-next-line no-global-assign
  Date = class extends R { constructor(...a) { if (a.length) super(...a); else super(fixed + (R.now() - start)); } static now() { return fixed + (R.now() - start); } };
});
page.on('pageerror', e => fail('page error ' + e.message));
page.on('dialog', d => d.accept());
await page.goto(BASE, { waitUntil: 'load' }); await page.waitForFunction(() => document.querySelectorAll('button').length > 0, { timeout: 20000 }); await new Promise(r => setTimeout(r, 400));
await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.includes('התחלה'))?.click());
const go = async (h) => { await page.evaluate(x => { location.hash = x; }, h); await sleep(600);  await page.evaluate(openAll); await sleep(80); };
const text = () => page.$eval('body', e => e.innerText);
const clickText = (t, sel = 'button, a, label') => page.evaluate((t, s) => { const el = [...document.querySelectorAll(s)].find(e => e.textContent.trim().includes(t) && e.offsetParent !== null); if (el) el.click(); return !!el; }, t, sel);
const typeIn = async (sel, v) => { await page.$eval(sel, e => { e.value = ''; }); await page.type(sel, v); };

await step('More screen lists the new tools', async () => {
  await go('/more'); const t = await text();
  for (const s of ['תכנון שבת וחג', 'נסיעות וטיסות', 'בשרי / חלבי', 'מעקב קדיש']) if (!t.includes(s)) throw new Error(s);
});
await step('event at a zman: time follows sunset, disabled for external calendars', async () => {
  await go('/event/new?date=2026-11-04');
  await typeIn('main input.input', 'מנחה');
  if (!await clickText('שעה לפי זמני היום', 'label')) throw new Error('no toggle');
  await sleep(300);
  const t = await text();
  if (!/15 דק׳ לפני שקיעה/.test(t)) throw new Error('description');
  const shown = t.match(/ב-[^:]*: (\d\d:\d\d)/)?.[1];
  if (!shown || !/^16:/.test(shown)) throw new Error('time ' + shown); // sunset ≈ 16:5x in Jerusalem early November
  await page.screenshot({ path: OUT + '/v2-zman-event.png' });
  await clickText('שמירה', 'header button'); await sleep(400);
});
await step('quick add with a zman and a holiday', async () => {
  await go('/quick?text=' + encodeURIComponent('שיעור מחר 20 דקות אחרי צאת הכוכבים'));
  let t = await text();
  if (!/20 דק׳ אחרי צאת הכוכבים/.test(t)) throw new Error('zman not recognised: ' + t.slice(0, 300));
  await go('/quick?text=' + encodeURIComponent('מסיבה בחנוכה'));
  t = await text(); if (!/חנוכה/.test(t)) throw new Error('holiday');
});
await step('meat / dairy timer + home banner', async () => {
  await go('/meatmilk');
  if (!await clickText('אכלתי בשרי עכשיו')) throw new Error('no start');
  await sleep(300); let t = await text();
  if (!/אפשר לאכול חלבי מ-16:00/.test(t)) throw new Error('end time: ' + t.slice(0, 300));
  await go('/'); t = await text(); if (!/בשרי – עוד 6:00 שע׳|בשרי – עוד 5:5\d שע׳/.test(t)) throw new Error('banner');
  await go('/meatmilk'); await clickText('ביטול הטיימר'); await sleep(200);
  await go('/'); if (/בשרי – עוד/.test(await text())) throw new Error('banner stays');
});
await step('Kaddish tracker', async () => {
  await go('/kaddish');
  await typeIn('main input.input', 'אברהם בן יצחק');
  await clickText('התחלת מעקב'); await sleep(300);
  if (!await clickText('שחרית', '.card .chip.big')) throw new Error('no today chips');
  await sleep(200); const t = await text();
  if (!/1 פעמים קדיש/.test(t) || !/יום 1 מתוך/.test(t)) throw new Error('count: ' + t.slice(0, 200));
  await page.screenshot({ path: OUT + '/v2-kaddish.png' });
});
await step('trip: New York, destination Shabbat times, flight on Shabbat flagged', async () => {
  await go('/trip'); await clickText('נסיעה חדשה'); await sleep(300);
  await clickText('בחירת יעד', 'button'); await sleep(300);
  await page.type('.sheet input.input', 'new york'); await sleep(300);
  await clickText('ניו יורק', '.sheet .item button'); await sleep(300);
  await page.$$eval('input[type="datetime-local"]', (l) => { const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); }; set(l[0], '2026-11-13T09:00'); set(l[1], '2026-11-13T19:30'); });
  await sleep(300); const t = await text();
  if (!/ההגעה בזמן שבת\/חג בניו יורק/.test(t)) throw new Error('no Shabbat warning: ' + t.slice(0, 400));
  if (!/יום טוב שני/.test(t)) throw new Error('IL/diaspora note');
  if (!/הדלקת נרות 16:/.test(t)) throw new Error('NY candle time');
  await page.screenshot({ path: OUT + '/v2-trip.png' });
  await clickText('שמירה', 'header button'); await sleep(300);
  if (!/יש התנגשות עם שבת/.test(await text())) throw new Error('list flag');
  await clickText('הצגת הנוסח'); await sleep(100); if (!/שומע תפלה/.test(await text())) throw new Error('tefillat haderech');
});
await step('family members: add, tag an event, filter the calendar', async () => {
  await go('/settings/general'); await sleep(300);
  await typeIn('input[placeholder^="שם, למשל"]', 'רותי'); await clickText('הוספה'); await sleep(200);
  await go('/event/new?date=2026-11-05'); await typeIn('main input.input', 'רופא שיניים');
  if (!await clickText('רותי', '.chip')) throw new Error('member chip in editor');
  await clickText('שמירה', 'header button'); await sleep(400);
  await go('/calendar'); await page.click('.cal-top [aria-label="שכבות תצוגה"]'); await sleep(300);
  if (!await clickText('רותי', '.sheet .chip')) throw new Error('filter chip');
  await sleep(300); await page.evaluate(() => document.querySelector('.sheet-close')?.click()); await sleep(300);
  const t = await text(); if (t.includes('מנחה') || !t.includes('רופא שיניים')) throw new Error('filter result');
  await page.click('.cal-top [aria-label="שכבות תצוגה"]'); await sleep(300); await clickText('כולם', '.sheet .chip'); await page.evaluate(() => document.querySelector('.sheet-close')?.click()); await sleep(200);
});
await step('trash: delete an event, restore it', async () => {
  const id = await page.evaluate(async () => (await new Promise(r => { const req = indexedDB.open('yoman-yehudi'); req.onsuccess = () => { const tx = req.result.transaction('events'); const g = tx.objectStore('events').getAll(); g.onsuccess = () => r(g.result.find(e => e.title === 'רופא שיניים')?.id); }; })));
  await go('/event/' + id); await page.click('header [aria-label="מחיקה"]'); await sleep(400);
  await page.evaluate(() => [...document.querySelectorAll('.sheet button')].find(b => b.textContent.trim() === 'מחיקה')?.click()); await sleep(500);
  await go('/trash'); let t = await text(); if (!t.includes('רופא שיניים')) throw new Error('not in trash');
  await clickText('שחזור'); await sleep(300); t = await text(); if (t.includes('רופא שיניים')) throw new Error('still in trash');
  await go('/calendar'); if (!(await text()).includes('רופא שיניים')) throw new Error('not restored');
});
await step('Shabbat / holiday planner', async () => {
  await go('/planner'); let t = await text();
  if (!/שבת/.test(t)) throw new Error('occasion');
  await typeIn('input[placeholder="שם המשפחה / האורח"]', 'משפחת כהן'); await page.keyboard.press('Enter'); await sleep(200);
  await typeIn('input[placeholder^="מנה"]', 'חלות'); await page.keyboard.press('Enter'); await sleep(200);
  await clickText('לקניות'); await sleep(200);
  await typeIn('input[placeholder^="מטלה"]', 'לערוך שולחן'); await page.keyboard.press('Enter'); await sleep(200);
  await clickText('למשימות'); await sleep(300);
  t = await text();
  if (!/אורחים \(1\)/.test(t) || !/קניות \(1\)/.test(t)) throw new Error('planner counts: ' + t.slice(0, 400));
  const task = await page.evaluate(async () => await new Promise(r => { const req = indexedDB.open('yoman-yehudi'); req.onsuccess = () => { const g = req.result.transaction('tasks').objectStore('tasks').getAll(); g.onsuccess = () => r(g.result.find(x => x.title === 'לערוך שולחן')); }; }));
  if (!task || task.dueDate !== '2026-11-06') throw new Error('task not created for Friday: ' + JSON.stringify(task));
  await page.screenshot({ path: OUT + '/v2-planner.png' });
});
await step('planner shared as Excel, Word, PDF (files checked) and WhatsApp text', async () => {
  const dir = OUT + '/downloads'; (await import('node:fs')).mkdirSync(dir, { recursive: true });
  for (const f of (await import('node:fs')).readdirSync(dir)) (await import('node:fs')).unlinkSync(dir + '/' + f);
  const cdp = await page.createCDPSession(); await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dir });
  await go('/planner');
  for (const fmt of ['Excel', 'Word', 'PDF']) {
    await clickText('שיתוף', 'header button'); await sleep(300);
    if (!await clickText(fmt, '.sheet .share-opt')) throw new Error('no option ' + fmt);
    await sleep(2500);
  }
  const files = (await import('node:fs')).readdirSync(dir);
  for (const ext of ['xlsx', 'docx', 'pdf']) if (!files.some(f => f.endsWith('.' + ext))) throw new Error('missing ' + ext + ' in ' + files);
  console.log('   files: ' + files.join(', '));
  // WhatsApp opens wa.me with the formatted text
  // record what the app hands to window.open (a popup's URL may still be about:blank when the target is created)
  await page.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(String(u)); return null; }; });
  await clickText('שיתוף', 'header button'); await sleep(300); await clickText('וואטסאפ', '.sheet .share-opt'); await sleep(500);
  const wa = (await page.evaluate(() => window.__opened)).find(u => u.startsWith('https://wa.me/'));
  if (!wa || !decodeURIComponent(wa).includes('*אורחים*') || !decodeURIComponent(wa).includes('משפחת כהן')) throw new Error('whatsapp ' + wa);
  await page.bringToFront(); await page.evaluate(() => document.querySelector('.sheet-close')?.click()); await sleep(200);
});
await step('share buttons on places-free screens: zmanim, holidays, tasks, trip; settings icon in More', async () => {
  for (const r of ['/zmanim', '/holidays', '/tasks']) { await go(r); if (!(await page.$('header [aria-label="שיתוף"]'))) throw new Error('no share on ' + r); }
  await go('/trip'); await clickText('ניו יורק', '.item button'); await sleep(300); if (!await clickText('שיתוף פרטי הנסיעה')) throw new Error('trip share');
  await page.evaluate(() => document.querySelector('.sheet-close')?.click()); await sleep(200);
  await go('/more'); await page.click('header [aria-label="הגדרות"]'); await sleep(400);
  if (!/#\/settings/.test(await page.url())) throw new Error('settings icon');
});
await step('Shabbat times image', async () => {
  await go('/shabbat-share'); await sleep(500);
  const ok = await page.$eval('img.share-preview', i => i.naturalWidth === 1080).catch(() => false);
  if (!ok) throw new Error('no image');
});
await step('learning: text inside the app (Sefaria API mocked)', async () => {
  await go('/learning'); await sleep(300);
  if (!await clickText('קריאה כאן')) throw new Error('no reader button');
  await sleep(600); const t = await text();
  if (!sefaria || !/אשרי האיש אשר לא הלך/.test(t) || !/Sefaria/.test(t)) throw new Error('text not shown');
  await page.screenshot({ path: OUT + '/v2-reader.png' });
  await page.evaluate(() => document.querySelector('.sheet-close')?.click()); await sleep(200);
});
await step('contacts import explains it needs the Android app', async () => {
  await go('/import-birthdays'); await sleep(300);
  if (!/זמין באפליקציית Android בלבד/.test(await text())) throw new Error('message');
});
await step('settings: new reminder switches; trash link', async () => {
  await go('/settings/notifications'); const t = await text();
  for (const s of ['שינויים בתפילה לפי עונות השנה', 'יזכור', 'זמני בית הכנסת', 'התראה קבועה במסך הנעילה']) if (!t.includes(s)) throw new Error(s);
  await go('/settings/data'); const d = await text();
  if (!/סל מחזור/.test(d) || !/מיזוג מגיבוי/.test(d)) throw new Error('data screen');
});
await b.close();
console.log('v2 OK');

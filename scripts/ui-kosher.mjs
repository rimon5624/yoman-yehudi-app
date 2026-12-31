// UI checks of the kosher product check, with invented lists in the published formats (no real list is copied here).
// Usage: npx vite preview --port 4173 & node scripts/ui-kosher.mjs <outDir>
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { resolve } from 'node:path';
const OUT = resolve(process.argv[2] ?? 'kosher-out'); fs.mkdirSync(OUT, { recursive: true });
const BASE = process.env.BASE ?? 'http://localhost:4173/';
const CODE = '4006381333931', CODE2 = '96385074';
const digit = b => String((10 - [...b].reverse().reduce((s, d, i) => s + +d * (i % 2 ? 1 : 3), 0) % 10) % 10);

// ---- a camera picture of a barcode (y4m)
{
  const A = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'], par = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
  const inv = s => [...s].map(c => c === '1' ? '0' : '1').join(''), rev = s => [...s].reverse().join(''), d = [...CODE].map(Number);
  const bits = '101' + d.slice(1, 7).map((x, i) => par[d[0]][i] === 'L' ? A[x] : rev(inv(A[x]))).join('') + '01010' + d.slice(7).map(x => inv(A[x])).join('') + '101';
  const W = 640, H = 480, Y = Buffer.alloc(W * H, 235), uv = Buffer.alloc(W * H / 2, 128), m = 4, x0 = Math.round((W - bits.length * m) / 2);
  for (let y = 150; y < 330; y++) for (let i = 0; i < bits.length; i++) if (bits[i] === '1') Y.fill(16, y * W + x0 + i * m, y * W + x0 + (i + 1) * m);
  fs.writeFileSync(OUT + '/cam.y4m', Buffer.concat([Buffer.from(`YUV4MPEG2 W${W} H${H} F10:1 Ip A1:1 C420mpeg2\n`), ...Array(5).fill([Buffer.from('FRAME\n'), Y, uv]).flat()]));
}
// ---- lists
const pdf = async pages => { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica); for (const rows of pages) { const p = d.addPage([595, 842]); for (const [y, x, s, size] of rows) p.drawText(s, { x, y, size, font: f }); } return Buffer.from(await d.save()); };
const swissPages = [[[760, 120, 'Koscherliste', 20], [700, 120, 'Januar 2026', 14]]]; let k = 0;
for (let n = 0; n < 15; n++) {
  const r = [[800, 36, `Kategorie ${n}`, 14], [785, 36, 'Fabrik', 12], [770, 36, 'IGFKL D', 9]]; let y = 750;
  if (n === 0) { r.push([y, 41, 'SAMPLO DARK 100G', 11], [y, 339, 'm', 12], [y, 353, CODE, 11], [y, 438, 'Tafel', 11], [y - 13, 36, 'Achtung! Nur mit dem Logo', 10]); y -= 30; }
  for (let i = 0; i < 38; i++, y -= 18) { const b = '76100' + String(++k).padStart(7, '0'); r.push([y, 41, `ARTIKEL ${k}`, 11], [y, 353, b + digit(b), 11]); }
  swissPages.push(r);
}
const swiss = await pdf(swissPages), update = await pdf([[[700, 99, 'Milchig', 16], [680, 99, 'Marke Neu', 11], [660, 99, 'Nur mit Produktionscode A', 11], [600, 105, 'Samplo Neu', 11], [600, 386, CODE2, 11]]]);
const riga = await pdf([[[760, 100, 'Kosher Food Guide Riga', 16], [740, 100, 'October 2026', 12], [700, 60, 'Chocolate', 11], [700, 180, 'Samplo', 11], [700, 306, 'Dark, only if produced in', 11], [687, 306, 'Holland', 11]]]);
const it = { anno: 5786, costruita: '2026-09-29', prodotti: [{ id: 1, sezione: '2 - Dolci', marca: 'Samplo', nome: 'Dark 100g', hekhsher: 'OU', stato: 'P', codici: [CODE], simbolo: true }, { id: 2, sezione: '2 - Dolci', marca: 'Samplo', nome: 'Latte', hekhsher: 'OU', stato: 'L', codici: [] }] };
const files = {
  'https://www.comunitaebraicabologna.it/it/cultura/casherut/prodotti-kosher': ['text/html', '<a href="/images/kasher/5786/kasher.json">'], 'https://www.comunitaebraicabologna.it/images/kasher/5786/kasher.json': ['application/json', JSON.stringify(it)],
  'https://koshervkc.com/wp-content/uploads/kosher/productos-kosher.csv': ['text/csv', 'Nombre;Marca;Estatus;Categoria;Fábricante;Observaciones\nSamplo leche;Samplo;Lácteo;Chocolate;F;Jalav Stam\n'],
  'https://www.shomre-hadas.be/assets/kosher/products.csv': ['text/csv', 'Source,Product,Brand,Category,Article code,Document,Status,Certificate / list URL\nSH,Samplo drink,Samplo,D,,K1,Valid until 2020-12-31 (K1),https://www.shomre-hadas.be/x.pdf\n'],
  'https://www.igb.ch/kaschrut/': ['text/html', '<a href="https://igb.ch/wp-content/uploads/2026/05/Koscherliste.IGB_.20260106.pdf"><a href="https://igb.ch/wp-content/uploads/2026/12/Koscherupdate_17.12.2026.pdf">'],
  'https://igb.ch/wp-content/uploads/2026/05/Koscherliste.IGB_.20260106.pdf': ['application/pdf', swiss], 'https://igb.ch/wp-content/uploads/2026/12/Koscherupdate_17.12.2026.pdf': ['application/pdf', update],
  'https://www.chabad.lv/media/pdf/1063/OxGI10635681.pdf': ['application/pdf', riga],
  [`https://world.openfoodfacts.org/api/v2/product/${CODE}.json`]: ['application/json', JSON.stringify({ status: 1, product: { product_name: 'Dark 100g', brands: 'Samplo', allergens_tags: ['en:milk'], labels_tags: ['en:kosher'], ingredients_text: 'cocoa, milk, gelatine, E120' } })],
  'https://world.openfoodfacts.org/api/v2/product/96385081.json': ['application/json', JSON.stringify({ status: 1, product: { product_name: 'Samplo 12 Double Cask', brands: 'Samplo', categories_tags: ['en:alcoholic-beverages', 'en:whiskies'] } })],
  'https://world.openfoodfacts.org/api/v2/product/036000291452.json': ['application/json', JSON.stringify({ status: 1, product: { product_name: 'Leche 200g', brands: 'Samplo' } })],
};
let blocked = 0; /* the first answer of one site is a web page, as happens in life */ const asked = []; const LM = 'Tue, 06 Jan 2026 10:00:00 GMT';
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/opt/google/chrome/chrome', headless: true, args: ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${OUT}/cam.y4m`] });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const page = await b.newPage(); const errors = [];
const fail = async m => { console.log('FAIL: ' + m); try { await page.screenshot({ path: OUT + '/fail.png' }); console.log((await page.evaluate(() => document.body.innerText)).slice(0, 1500)); } catch { } await b.close(); process.exit(1); };
const step = async (name, fn) => { try { await fn(); if (errors.length) throw new Error('page error ' + errors[0]); console.log('✓ ' + name); } catch (e) { await fail(`${name}: ${e.message}`); } };
const must = (c, m) => { if (!c) throw new Error(m); };
await page.setRequestInterception(true);
page.on('request', r => {
  const u = r.url(); if (u.startsWith(BASE) || u.startsWith('data:') || u.startsWith('blob:')) return r.continue();
  const f = files[u.split('?')[0]] ?? files[u]; asked.push(`${r.method()} ${u.split('?')[0]}`); const H = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': '*', 'Last-Modified': LM };
  if (r.method() === 'GET' && /productos-kosher\.csv/.test(u) && !blocked++) return r.respond({ status: 200, contentType: 'text/html', headers: H, body: '<!doctype html><title>One moment</title>' });
  if (!f) return r.respond({ status: 404, headers: H, body: '' }); r.respond({ status: 200, contentType: f[0], headers: H, body: r.method() === 'HEAD' ? '' : f[1] });
});
page.on('pageerror', e => errors.push(e.message));
await page.setViewport({ width: 393, height: 852, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }); await page.emulateTimezone('Asia/Jerusalem');
await page.goto(BASE, { waitUntil: 'load' }); await page.waitForFunction(() => document.querySelectorAll('button').length > 0); await sleep(400);
await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.includes('התחלה'))?.click());
const text = () => page.evaluate(() => document.body.innerText);
const wait = (re, ms = 20000) => page.waitForFunction(s => new RegExp(s).test(document.body.innerText), { timeout: ms }, re.source).catch(() => { throw new Error('did not see ' + re); });
const type = async s => { await page.evaluate(v => { const e = document.querySelector('form.places-search input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, v); e.dispatchEvent(new Event('input', { bubbles: true })); }, s); await sleep(600); };
const click = async sel => { await page.waitForSelector(sel, { timeout: 8000 }); await page.evaluate(s => document.querySelector(s).click(), sel); await sleep(500); };
const close = async () => { await page.keyboard.press('Escape'); await sleep(400); if (await page.$('.sheet, [role=dialog]')) { await page.evaluate(() => [...document.querySelectorAll('[role=dialog] button, .sheet button')].find(b => /סגירה|×|✕/.test(b.getAttribute('aria-label') ?? b.textContent))?.click()); await sleep(400); } };

await step('opens from the tools; before downloads only the Israeli list is there, and it says so', async () => {
  await page.evaluate(() => { location.hash = '/kashrut'; }); await wait(/כרגע יש בטלפון רק מוצרים שאושרו ליבוא לישראל/); await page.screenshot({ path: OUT + '/start.png' });
  must(!asked.some(a => /igb|bologna|koshervkc/.test(a)), 'downloaded without being asked');
});
await step('search in the Chief Rabbinate list: Hebrew and English', async () => {
  await type('ragusa'); await wait(/רשומות/); must(await page.$('[data-hit^="il:"]'), 'none'); await type('שוקולד מריר'); must(await page.$('[data-hit^="il:"]'), 'none he'); await page.screenshot({ path: OUT + '/il.png' });
  await click('[data-hit^="il:"]'); const t = await text(); must(/יבואן/.test(t) && /מקור/.test(t) && /הרבנות הראשית/.test(t), 'details'); await page.screenshot({ path: OUT + '/il-item.png' }); await close();
});
await step('nothing found is not "not kosher"', async () => { await type('zzqxw'); await wait(/לא נמצא אין פירושו לא כשר/); await type(''); });
await step('download: every list that answers is read, the others say why', async () => {
  await click('[data-get-all]'); await wait(/רשימות מעודכנות/, 90000); await click('[data-open-lists]');
  const s = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-list]')].map(e => [e.dataset.list, e.innerText]))); await page.screenshot({ path: OUT + '/lists.png' });
  must(/57\d מוצרים/.test(s.ch) && /Januar 2026/.test(s.ch), 'ch: ' + s.ch); for (const [k, re] of [['it', /2 מוצרים/], ['co', /מוצר אחד/], ['be', /מוצר אחד/], ['lv', /October 2026/]]) must(re.test(s[k]), `${k}: ${s[k]}`);
  must(blocked === 2, 'not asked again: ' + blocked); for (const k of ['nz', 'cy', 'fi', 'cz', 'pl']) must(/שגיאה 404/.test(s[k]), `${k}: ${s[k]}`); await close();
});
await step('scanning: the camera reads the barcode, both lists are shown and the contradiction is marked', async () => {
  await click('[data-scan]'); await wait(/הברקוד מופיע ברשימות/, 25000); await wait(/Open Food Facts/);
  const t = await text(); must((await page.$$('[data-hit]')).length >= 2, 'both'); must(/ברקוד זהה/.test(t) && /המקורות אינם מסכימים/.test(t), t.slice(0, 600)); must(/סתירה: ברשימה כתוב פרווה/.test(t), 'milk warning'); await page.screenshot({ path: OUT + '/scan.png' });
  must(await page.evaluate(() => !document.querySelector('video')?.srcObject), 'camera still on');
});
await step('the Swiss record: summary, remark, source, and the original page with the line marked', async () => {
  await click('[data-hit^="ch:"]'); const t = await text(); must(/חלבי/.test(await page.$eval('[data-summary]', e => e.innerText)) && /Achtung! Nur mit dem Logo/.test(t) && /קהילת בזל/.test(t) && /עמוד 2/.test(t), t.slice(0, 900));
  await page.screenshot({ path: OUT + '/item.png' }); await click('[data-page]'); await page.waitForSelector('canvas[data-drawn="2"]', { timeout: 15000 }); await sleep(300); await page.screenshot({ path: OUT + '/page.png' });
  const ink = await page.evaluate(() => { const c = document.querySelector('canvas[data-drawn]'), m = document.querySelector('.kosher-mark'); const y = (parseFloat(m.style.top) + parseFloat(m.style.height) / 2) * c.height / parseFloat(c.style.height), d = c.getContext('2d').getImageData(0, y - 12, c.width, 24).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 100) n++; return n; }); must(ink > 100, 'the mark is not on a line: ' + ink);
  await close(); await close();
});
await step('an update sheet: its condition is shown', async () => { await type(CODE2); await wait(/Samplo Neu/); await click('[data-hit^="ch:u"]'); must(/Nur mit Produktionscode A/.test(await page.$eval('[data-note]', e => e.innerText)), 'condition'); await close(); });
await step('by name in all lists; an expired one is marked; a document shows its lines', async () => {
  await type('samplo'); const src = await page.$$eval('[data-hit]', a => [...new Set(a.map(e => e.dataset.hit.split(':')[0]))]); for (const k of ['ch', 'it', 'co', 'be', 'lv']) must(src.includes(k), k + ' missing: ' + src); must(/התוקף הרשום עבר/.test(await text()), 'expired'); await page.screenshot({ path: OUT + '/names.png' });
  await click('[data-hit^="lv:"]'); must(/Holland/.test(await page.$eval('[data-lines]', e => e.innerText)), 'lines'); await page.screenshot({ path: OUT + '/doc.png' }); await close();
  await page.select('.kosher-country', 'איטליה'); await sleep(300); must((await page.$$eval('[data-hit]', a => a.map(e => e.dataset.hit.split(':')[0]))).every(x => x === 'it'), 'filter'); await page.select('.kosher-country', '');
});
await step('a barcode that is in no list: identified, similar names are kept apart', async () => { await type('036000291452'); await wait(/הברקוד לא מופיע/); await page.waitForSelector('[data-similar] [data-hit]', { timeout: 8000 }); must(/שם דומה, לא אותו ברקוד/.test(await text()), 'title'); await page.screenshot({ path: OUT + '/similar.png' }); await type('4006381333932'); await wait(/אינו ברקוד שלם ותקין/); });
await step('a product that no list names: the rule for its kind, clearly marked as a rule', async () => {
  await type('96385081'); await page.waitForSelector('[data-rule="whisky"]', { timeout: 8000 }); const t = await page.$eval('[data-rule]', e => e.innerText);
  must(/לפי כלל, לא לפי המוצר עצמו/.test(t) && /לא נמצא בשמו ברשימות/.test(t), 'notice'); must(/במוצר מופיע "Double Cask"/i.test(t), 'stop word: ' + t.slice(0, 300)); must(/הגופים לא אומרים אותו דבר/.test(t) && /עמוד 83/.test(t) && /ולפסח צריך הכשר/.test(t), 'rules'); await page.screenshot({ path: OUT + '/rule.png' });
});
await step('an unknown barcode: the kind is chosen by hand; a word brings its rule; a flavour does not', async () => {
  await type('4000417025005'); await page.waitForSelector('[data-kind]', { timeout: 8000 }); must(!(await page.$('[data-rule]')), 'guessed'); await page.select('[data-kind]', 'beer'); await sleep(300); must(await page.$('[data-rule="beer"]'), 'beer'); await page.screenshot({ path: OUT + '/rule-pick.png' });
  await type('וודקה'); must(await page.$('[data-rule="vodka"]'), 'vodka'); await type('zz honey sauce'); must(!(await page.$('[data-rule]')), 'flavour');
});
await step('part of a name, part of a barcode, a spelling mistake', async () => {
  await type('amplo'); must(/נמצא רק באמצע מילה/.test(await text()) && (await page.$$('[data-mid] [data-hit]')).length >= 3, 'middle of a word'); await page.screenshot({ path: OUT + '/mid.png' });
  await type('samplo drin'); must(await page.$('[data-hit^="be:"]'), 'word start');
  await type('4006 3813'); await page.waitForSelector('[data-part] [data-hit^="ch:"]', { timeout: 5000 }); const t = await text(); must(/תחילת הברקוד/.test(t) && /להשוות את כל הספרות/.test(t), 'part: ' + t.slice(0, 400)); await page.screenshot({ path: OUT + '/part.png' });
  await click('[data-part] [data-hit^="ch:"]'); must(/התאמה חלקית/.test(await text()), 'warning'); await close(); await type('3931'); must(await page.$('[data-part] [data-hit^="ch:"]') && /סוף הברקוד/.test(await text()), 'end'); await type('400638133393'); must(await page.$('[data-part] [data-hit^="ch:"]'), 'one digit missing');
  await type('samlpo'); await page.waitForSelector('[data-maybe] button', { timeout: 5000 }); await page.screenshot({ path: OUT + '/maybe.png' }); must((await page.$$eval('[data-maybe] button', a => a.map(e => e.textContent))).includes('samplo'), 'suggestion'); await page.evaluate(() => [...document.querySelectorAll('[data-maybe] button')].find(e => e.textContent === 'samplo').click()); await sleep(500); must(await page.$('[data-hit^="it:"]'), 'after suggestion');
});
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC', 'base64'); fs.writeFileSync(OUT + '/mark.png', png);
await step('certifier badge: details, a photo of the symbol, "mine" comes first and can be the only one shown', async () => {
  await click('[data-badge="ou"]'); must(/U בתוך עיגול/.test(await page.$eval('[data-agency="ou"]', e => e.innerText)), 'words'); await (await page.$('[data-mark-photo]')).uploadFile(OUT + '/mark.png'); await page.waitForSelector('.kosher-mark-photo', { timeout: 5000 }); await page.evaluate(() => document.querySelector('[data-agency] input[type=checkbox], [data-agency] [role=switch]').click()); await sleep(300); await page.screenshot({ path: OUT + '/agency.png' }); await close();
  must(await page.$('[data-badge="ou"] img'), 'photo on the badge'); must(await page.evaluate(() => document.querySelector('[data-hit]').dataset.isMine === 'true'), 'not first'); await page.screenshot({ path: OUT + '/mine.png' }); await click('[data-only-mine]'); must((await page.$$eval('[data-hit]', a => a.map(e => e.dataset.isMine))).every(x => x === 'true'), 'only mine'); await click('[data-only-mine]');
  await type(''); await click('[data-open-guide]'); must(await page.$eval('[data-star="ou"]', e => e.getAttribute('aria-pressed') === 'true'), 'star'); await click('[data-star="belz"]'); must(await page.$eval('[data-star="belz"]', e => e.getAttribute('aria-pressed') === 'true'), 'star 2'); await click('[data-star="belz"]'); await page.screenshot({ path: OUT + '/guide.png' }); await close();
});
await step('a product is saved with an answer, found again by its barcode, and edited', async () => {
  await type(CODE); await wait(/הברקוד מופיע ברשימות/); await click('[data-hit^="it:"]'); await click('[data-save-item]'); await page.waitForSelector('[data-saved-editor]'); must((await page.$eval('[data-saved-name]', e => e.value)).includes('Samplo'), 'name'); await page.type('[data-saved-note]', 'תשובה לדוגמה'); await page.$eval('[data-saved-exp]', e => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, '2020-01-05'); e.dispatchEvent(new Event('input', { bubbles: true })); }); await page.screenshot({ path: OUT + '/save.png' }); await click('[data-saved-save]'); await sleep(400); await close(); await page.waitForSelector('[data-known] [data-saved]', { timeout: 5000 });
  must(/תשובה לדוגמה/.test(await text()) && /תוקף האישור שלפיו שמרת עבר/.test(await text()), 'shown'); await page.screenshot({ path: OUT + '/known.png' }); await type(''); await click('[data-open-saved]'); must((await page.$$('[data-saved]')).length === 1, 'list'); await page.screenshot({ path: OUT + '/saved.png' }); await close();
});
await step('history: what was checked', async () => { await click('[data-open-log]'); const n = (await page.$$('[data-log]')).length; must(n >= 3, 'rows ' + n); must(/Samplo/.test(await text()), 'name'); await page.screenshot({ path: OUT + '/log.png' }); await close(); });
await step('one product after another: the camera stays on, a product is listed once', async () => {
  await click('[data-open-batch]'); await page.waitForSelector(`[data-batch="${CODE}"]`, { timeout: 25000 }); await sleep(3500); must((await page.$$('[data-batch]')).length === 1, 'twice'); must(await page.evaluate(() => !!document.querySelector('video')?.srcObject), 'camera stopped'); must(/המקורות אינם מסכימים/.test(await page.$eval('[data-batch]', e => e.innerText)), 'clash'); await page.screenshot({ path: OUT + '/batch.png' });
  await click('[data-batch-run]'); must(!(await page.$('video')), 'still open'); await page.evaluate(() => document.querySelector('[data-batch] .kosher-open').click()); await sleep(600); must(await page.$eval('form.places-search input', e => e.value) === CODE, 'opens the product');
});
await step('ingredients: from the product, typed, and read from a photo', async () => {
  must(/2 רכיבים צריכים בירור/.test(await text()), 'count on the card'); await click('[data-food]'); must(await page.$('[data-finding="gelatin"]') && await page.$('[data-finding="e120"]') && /הרבנות של פראג, 2026, עמוד 33/.test(await text()), 'from the product'); await page.screenshot({ path: OUT + '/food.png' });
  await page.$eval('[data-ingredients]', e => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(e, 'water, salt'); e.dispatchEvent(new Event('input', { bubbles: true })); }); await sleep(300); must(await page.$('[data-none]') && /לא אומר שהמוצר כשר/.test(await text()), 'none');
  const p2 = await b.newPage(); await p2.setViewport({ width: 800, height: 400 }); await p2.setContent('<div style="font:24px Arial;padding:30px;width:700px">Ingredients: sugar, glucose syrup, pork gelatine, emulsifier (E471), colour (E120), palm oil.</div>'); await p2.screenshot({ path: OUT + '/label.png' }); await p2.close();
  await (await page.$('[data-ocr]')).uploadFile(OUT + '/label.png'); await page.waitForSelector('[data-ocr-conf]', { timeout: 60000 }); for (const k of ['pork', 'gelatin', 'e471', 'e120']) must(await page.$(`[data-finding="${k}"]`), 'read ' + k + ': ' + await page.$eval('[data-ingredients]', e => e.value)); await page.screenshot({ path: OUT + '/ocr.png' }); await close(); await type('');
});
await step('preferences mark what does not suit', async () => {
  await type(''); await page.evaluate(() => [...document.querySelectorAll('label, .toggle, button')].find(e => e.textContent.includes('חלב ישראל בלבד') && (e.querySelector('input') || e.getAttribute('role') === 'switch'))?.querySelector('input')?.click()); await sleep(400); await type('samplo leche'); must(/לא מתאים להעדפה שלך: לא חלב ישראל/.test(await text()), (await text()).slice(0, 700));
});
await step('the guide and the links open', async () => { await type(''); await click('[data-open-guide]'); must(/Star-K/.test(await text()), 'guide'); await page.screenshot({ path: OUT + '/guide.png' }); await close(); await click('[data-open-links]'); must(/ZeKasher/.test(await text()) && /סינגפור/.test(await text()), 'links'); await page.screenshot({ path: OUT + '/links.png' }); await close(); });
await step('kept after a restart, works without a network, and nothing is downloaded again within a week', async () => {
  asked.length = 0; await page.goto('about:blank'); await page.goto(BASE + '#/kashrut', { waitUntil: 'load' }); await page.waitForSelector('form.places-search input'); await sleep(1500); await type(CODE); await wait(/הברקוד מופיע ברשימות/); must((await page.$$('[data-hit]')).length >= 2, 'lost'); must(!asked.some(a => /igb|bologna|vkc|hadas|chabad/.test(a)), 'asked again ' + asked);
});
await step('a week later: checked, and an unchanged file is not downloaded', async () => {
  await page.evaluate(() => new Promise((ok, no) => { const r = indexedDB.open('yoman-yehudi'); r.onsuccess = () => { const t = r.result.transaction('kv', 'readwrite'), s = t.objectStore('kv'), g = s.get('kosherChecked'); g.onsuccess = () => { const v = g.result; for (const k in v.value) v.value[k] -= 8 * 864e5; s.put(v); }; t.oncomplete = () => { r.result.close(); ok(); }; t.onerror = no; }; }));
  asked.length = 0; await page.goto('about:blank'); await page.goto(BASE + '#/kashrut', { waitUntil: 'load' }); await sleep(4000);
  must(asked.some(a => /^HEAD .*Koscherliste/.test(a)), 'not checked ' + asked); must(!asked.some(a => /^GET .*(Koscherliste|OxGI)/.test(a)), 'downloaded again ' + asked);
});
fs.rmSync(OUT + '/cam.y4m'); await b.close(); console.log('all good');

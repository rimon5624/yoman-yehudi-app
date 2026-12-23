// UI checks for places (all outside services mocked), life-cycle calculators and the tahara calculator.
// Usage: npx vite preview --port 4173 & node scripts/ui-places.mjs <outDir>
import puppeteer from 'puppeteer-core';
const OUT = process.argv[2] ?? 'places-out';
const BASE = process.env.BASE ?? 'http://localhost:4173/';
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/opt/google/chrome/chrome', headless: true,
  // newer Chrome no longer falls back to software WebGL on its own (GitHub runners have no GPU) – the vector map needs it
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const page = await b.newPage();
const fail = async (m) => { console.log('FAIL: ' + m); try { await page.screenshot({ path: OUT + '/places-fail.png' }); } catch { } await b.close(); process.exit(1); };
const step = async (name, fn) => { try { await fn(); console.log('✓ ' + name); } catch (e) { await fail(`${name}: ${e.message}`); } };

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64');
// on-device datasets in the packed format (src/services/placesData.ts): bits synagogue=1 mikveh=2 kelim=4 chabad=8 kosher=16
// row: id, mask, lat*1e5, lon*1e5, name, address, phone, website, email, denomination, opening, cuisine, category, kosherOnly
const OSM = { v: 2, generated: '2026-10-25T02:17:00Z', p: [
  ['n1', 1, 3177900, 3523500, 'בית הכנסת הגדול', 'המלך ג׳ורג׳ 56', '02-1234567', 'https://example.org', '', 'ספרדי'],
  ['n2', 1, 3177000, 3522000, 'ישורון', '', '', '', '', 'אשכנזי'],
  ['n3', 2, 3178000, 3522000, 'מקווה רחביה'],
  ['n7', 4, 3178050, 3522050, 'מקווה כלים רחביה'],
  ['n4', 9, 3178100, 3522100, 'בית חב״ד רחביה'],
  ['n5', 9, 1375630, 10050180, 'Chabad House Bangkok', '', '', 'https://chabadthailand.com'],
  ['n6', 16, 3178200, 3521900, 'מסעדה כשרה', '', '', '', '', '', '', 'italian', 'restaurant', '1'],
] };
const OVERTURE = { v: 2, generated: '2026-10-22T00:00:00Z', p: [
  ['ov1', 1, 3177902, 3523498, 'Great Synagogue', '', '+972-2-000', ''],         // same as n1 → merged
  ['ov2', 16, 3188000, 3523500, 'מכולת כשרה', 'רחוב רחוק 1', '', '', '', '', '', '', 'kosher_grocery_store'],  // ~11 km
] };
const GOOGLE = { places: [{ id: 'g1', displayName: { text: 'Google Kosher Grill' }, location: { latitude: 31.7795, longitude: 35.2360 }, formattedAddress: 'Jaffa 1', primaryType: 'restaurant', googleMapsUri: 'https://maps.google.com/?cid=1', businessStatus: 'OPERATIONAL' }] };
const FSQ = { results: [{ fsq_place_id: 'f1', name: 'Square Kosher Cafe', latitude: 31.7790, longitude: 35.2340, location: { formatted_address: 'Ben Yehuda 2' }, categories: [{ name: 'Café' }] },
  { fsq_place_id: 'f2', name: 'Joe Steakhouse', latitude: 31.7792, longitude: 35.2342, location: { formatted_address: 'Hillel 5' }, categories: [{ name: 'Steakhouse' }] }] };
const el = (id, lat, lon, tags) => ({ type: 'node', id, lat, lon, tags });
const LIVE = [el(99, 31.7785, 35.2345, { amenity: 'restaurant', 'diet:kosher': 'yes', name: 'Live Kosher' }), el(98, 31.7787, 35.2346, { amenity: 'place_of_worship', religion: 'jewish', name: 'Live Shul' })];

let overpass = 0, google = 0, fsq = 0, osmTiles = 0, esriTiles = 0, ofm = 0, imagery = 0, topo = 0, googleStatus = 200, lastGoogle = null, lastFsq = null;
await page.setRequestInterception(true);
page.on('request', req => {
  const u = req.url();
  const json = (o, s = 200) => req.respond({ status: s, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }, body: JSON.stringify(o) });
  if (req.method() === 'OPTIONS') return req.respond({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST' } });
  if (u.endsWith('/places-data.json')) return json(OSM);
  if (u.endsWith('/places-overture.json')) return json(OVERTURE);
  if (u.includes('overpass')) { overpass++; return json({ elements: LIVE }); }
  if (u.includes('places.googleapis.com')) { google++; lastGoogle = { h: req.headers(), body: JSON.parse(req.postData() ?? '{}') }; return googleStatus === 200 ? json(GOOGLE) : json({ error: { message: 'API key not valid' } }, googleStatus); }
  if (u.includes('places-api.foursquare.com')) { fsq++; lastFsq = { h: req.headers(), u }; return json(FSQ); }
  if (u.includes('nominatim')) {
    const q = decodeURIComponent(new URL(u).searchParams.get('q') ?? '');
    if (/תאילנד/.test(q)) return json([{ display_name: 'ประเทศไทย Thailand', lat: '14.8', lon: '100.8', osm_type: 'relation', osm_id: 2067731, addresstype: 'country', importance: 0.9, boundingbox: ['5.6', '20.5', '97.3', '105.6'] }]);
    return json([{ display_name: 'Paris, France', lat: '48.85', lon: '2.35', addresstype: 'city', importance: 0.8 }, { display_name: 'Paris, Texas', lat: '33.66', lon: '-95.55', addresstype: 'city', importance: 0.75 }]);
  }
  if (u.includes('tiles.openfreemap.org/styles/')) { ofm++; return json({ version: 8, sources: { pts: { type: 'geojson', data: { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { name: 'Local', 'name:he': 'עברית' }, geometry: { type: 'Point', coordinates: [35.235, 31.778] } }] } } }, layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#e8e4d8' } }, { id: 'pts', type: 'circle', source: 'pts', paint: { 'circle-radius': 6, 'circle-color': '#c00' } }] }); }
  if (u.includes('World_Imagery')) { imagery++; return req.respond({ status: 200, contentType: 'image/png', body: PNG }); }
  if (u.includes('opentopomap.org')) { topo++; return req.respond({ status: 200, contentType: 'image/png', body: PNG }); }
  if (u.includes('tile.openstreetmap.org')) { osmTiles++; return req.respond({ status: 403, body: '' }); } // simulate a blocked provider
  if (u.includes('server.arcgisonline.com')) { esriTiles++; return req.respond({ status: 200, contentType: 'image/png', body: PNG }); }
  if (!u.startsWith(BASE)) return req.respond({ status: 404, body: '' });
  req.continue();
});
await page.setViewport({ width: 393, height: 852, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await page.emulateTimezone('Asia/Jerusalem');
await b.defaultBrowserContext().overridePermissions(BASE.replace(/\/$/, ''), ['geolocation']);
await page.setGeolocation({ latitude: 31.778, longitude: 35.235 });
page.on('pageerror', e => fail('page error ' + e.message));
await page.goto(BASE, { waitUntil: 'load' }); await page.waitForFunction(() => document.querySelectorAll('button').length > 0, { timeout: 20000 }); await new Promise(r => setTimeout(r, 400));
await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.includes('התחלה'))?.click());
const go = async (h) => { await page.evaluate(x => { location.hash = x; }, h); await sleep(900); };
const text = () => page.$eval('body', e => e.innerText);
const clickText = (t, sel = 'button, a, label') => page.evaluate((t, s) => { const el = [...document.querySelectorAll(s)].find(e => e.textContent.trim().includes(t) && e.offsetParent !== null); if (el) el.click(); return !!el; }, t, sel);
const listText = () => page.$eval('.grid', e => e.innerText).catch(() => '');
const tab = async (t) => { if (!await clickText(t, '.seg button')) throw new Error('no tab ' + t); await sleep(250); };
const search = async (s) => { await page.$eval('.places-search input', e => { e.value = ''; }); await page.type('.places-search input', s); await page.keyboard.press('Enter'); await sleep(700); };
const radiusValue = () => page.$eval('select[aria-label="רדיוס"]', s => s.value).catch(() => null);
const mapBox = () => page.$eval('.places-map', e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });

await step('More screen has the new tiles', async () => {
  await go('/more'); const t = await text();
  for (const s of ['מחשבון שמחות', 'בתי כנסת בסביבה', 'מקוואות', 'מקוואות כלים', 'בתי חב״ד', 'אוכל כשר', 'טהרת המשפחה']) if (!t.includes(s)) throw new Error(s);
});
await step('near me from both on-device datasets: merged, sorted, pins, navigation; no server request', async () => {
  await go('/places/synagogue'); await sleep(800);
  const t = await text();
  if (!/3 תוצאות/.test(t)) throw new Error('count: ' + t.slice(0, 400));
  if (t.indexOf('בית הכנסת הגדול') > t.indexOf('ישורון')) throw new Error('sort');
  if (!/ליד: המיקום שלי/.test(t)) throw new Error('GPS not used');
  const badges = await page.$eval('.card.poi', c => [...c.querySelectorAll('.poi-src .tag')].map(x => x.textContent));
  if (!badges.includes('OpenStreetMap') || !badges.includes('Overture')) throw new Error('merge badges ' + badges);
  const pins = await page.$$eval('.poi-pin', l => l.length); if (pins !== 3) throw new Error('pins ' + pins);
  const waze = await page.$eval('.poi a.btn', a => a.getAttribute('href')); if (!waze.startsWith('https://waze.com/ul?ll=31.779,35.235')) throw new Error(waze);
  if (!(await page.$('.poi a[href^="tel:"]'))) throw new Error('no call button');
  // the vector layer is loaded lazily (map library chunk + style); slower CI machines need more than a second
  for (let i = 0; i < 40 && !(ofm && await page.$('.places-map canvas.maplibregl-canvas')); i++) await sleep(250);
  if (!ofm || !(await page.$('.places-map canvas.maplibregl-canvas'))) throw new Error(`vector map (app-language labels) not drawn (style requests ${ofm})`);
  const rtl = await page.evaluate(() => window.maplibregl?.getRTLTextPluginStatus?.());
  if (rtl !== 'loaded') throw new Error('RTL text plugin for Hebrew labels: ' + rtl);
  if (overpass + google + fsq) throw new Error('server requests without online sources');
  if (!(await page.$eval('.places-ctl', e => e.innerText)).includes('שיתוף')) throw new Error('no share button for the list');
  await page.screenshot({ path: OUT + '/places-syn.png' });
});
await step('map types: local names (raster with fallback), satellite, satellite + names, terrain; language choice', async () => {
  const pickStyle = async (label) => {
    if (!await page.$('.map-layers')) await page.click('.map-layers-btn');
    await sleep(150);
    const ok = await page.evaluate(l => { const r = [...document.querySelectorAll('.map-layers label')].find(x => x.textContent.trim() === l); r?.querySelector('input').click(); return !!r; }, label);
    if (!ok) throw new Error('no option ' + label); await sleep(900);
  };
  await page.click('.map-layers-btn'); await sleep(200);
  if (!(await page.$('select[aria-label="שפת המפה"]'))) throw new Error('no language choice');
  if (await page.$eval('select[aria-label="שפת המפה"]', s => s.value) !== 'he') throw new Error('default language not Hebrew');
  await pickStyle('רגילה – שמות מקומיים');
  if (!osmTiles || !esriTiles) throw new Error(`tile fallback not used (osm ${osmTiles}, esri ${esriTiles})`);
  if (await page.$('.places-map canvas.maplibregl-canvas')) throw new Error('vector layer left behind');
  await pickStyle('לוויין'); if (!imagery) throw new Error('no imagery');
  if (await page.$('select[aria-label="שפת המפה"]')) throw new Error('language shown for satellite');
  await pickStyle('לוויין + שמות'); if (!(await page.$('.places-map canvas.maplibregl-canvas'))) throw new Error('no labels layer over satellite');
  await pickStyle('טופוגרפית'); if (!topo) throw new Error('no terrain tiles');
  await page.screenshot({ path: OUT + '/places-layers.png' });
  await pickStyle('רגילה – בשפה שנבחרה');
  await page.evaluate(() => [...document.querySelectorAll('.map-layers button')].find(b => b.textContent.includes('סגירה'))?.click()); await sleep(200);
  if (await page.$('.map-layers')) throw new Error('menu not closed');
  if (await page.$$eval('.poi-pin', l => l.length) !== 3) throw new Error('markers lost after switching');
});
await step('nusach chips filter synagogues', async () => {
  if (!await clickText('אשכנזי', '.places-chips button')) throw new Error('no chip');
  await sleep(200); const t = await text();
  if (!t.includes('ישורון') || t.includes('בית הכנסת הגדול')) throw new Error('filter');
  await clickText('הכל', '.places-chips button'); await sleep(200);
});
await step('every tab; kosher: automatic radius grows, food / shop chips, "kosher only" badge', async () => {
  for (const [tb, name] of [['מקוואות', 'מקווה רחביה'], ['טבילת כלים', 'מקווה כלים רחביה'], ['חב״ד', 'בית חב״ד רחביה']]) { await tab(tb); if (!(await text()).includes(name)) throw new Error(tb); }
  await tab('כשר');
  let t = await text();
  if (!t.includes('מסעדה כשרה') || !t.includes('מכולת כשרה')) throw new Error('kosher list ' + t.slice(0, 500));
  if (!/הרדיוס הורחב אוטומטית ל-15 ק״מ/.test(t)) throw new Error('auto radius');
  if (!t.includes('כשר בלבד')) throw new Error('kosher-only badge');
  await clickText('חנויות ומכולות', '.places-chips button'); await sleep(200); t = await listText();
  if (t.includes('מסעדה כשרה') || !t.includes('מכולת כשרה')) throw new Error('shop chip');
  await clickText('הכל', '.places-chips button'); await sleep(200);
  await page.select('select[aria-label="רדיוס"]', '5'); await sleep(300);
  if ((await listText()).includes('מכולת כשרה') || /הורחב אוטומטית/.test(await text())) throw new Error('fixed radius');
  await page.select('select[aria-label="רדיוס"]', 'auto'); await sleep(200);
});
await step('search a country: chosen automatically, whole-country radius, radius control stays', async () => {
  await tab('חב״ד');
  await search('תאילנד');
  const t = await text();
  if (!/ליד: ประเทศไทย Thailand/.test(t)) throw new Error('not chosen: ' + t.slice(0, 400));
  if (!t.includes('Chabad House Bangkok')) throw new Error('country results');
  if (await radiusValue() !== 'all') throw new Error('radius ' + await radiusValue());
  await page.screenshot({ path: OUT + '/places-country.png' });
});
await step('a second search shows its choices right away (was hidden until "change")', async () => {
  await search('פריז');
  const t = await text();
  if (!t.includes('Paris, France') || !t.includes('Paris, Texas')) throw new Error('choices hidden');
  await clickText('Paris, Texas', '.places-geo .item'); await sleep(400);
  if (!/ליד: Paris/.test(await text())) throw new Error('not chosen');
  if (await radiusValue() == null) throw new Error('radius control missing after a place search');
  if (await page.$('option[value="all"]')) throw new Error('"whole country" offered for a city');
});
await step('back to my location', async () => {
  await clickText('המיקום שלי', '.places-at button'); await sleep(500);
  if (!/ליד: המיקום שלי/.test(await text())) throw new Error('not back');
});
await step('long press on the map searches around that point', async () => {
  await tab('בתי כנסת');
  const m = await mapBox();
  await page.touchscreen.touchStart(m.x + m.w * 0.3, m.y + m.h * 0.4); await sleep(800); await page.touchscreen.touchEnd(); await sleep(500);
  const t = await text();
  if (!/ליד: נקודה במפה/.test(t)) throw new Error('long press ignored');
  await page.screenshot({ path: OUT + '/places-pin.png' });
});
await step('moving the map offers "search this area"', async () => {
  const m = await mapBox();
  await page.mouse.move(m.x + m.w / 2, m.y + m.h / 2); await page.mouse.down();
  await page.mouse.move(m.x + m.w / 2 + 60, m.y + m.h / 2 + 30, { steps: 8 }); await page.mouse.up(); await sleep(300);
  if (!await clickText('חפש באזור הזה', '.map-here')) throw new Error('no button');
  await sleep(400);
  if (!/ליד: האזור שבמפה/.test(await text())) throw new Error('area not used');
  await clickText('המיקום שלי', '.places-at button'); await sleep(500);
});
for (const cat of ['כשר', 'בתי כנסת']) await step(`choosing a place keeps the zoom and position of the map, and lists it first (${cat})`, async () => {
  await tab(cat); await sleep(400);
  const view = () => page.evaluate(() => { const m = document.querySelector('.places-map').leafletMap, c = m.getCenter(); return { z: m.getZoom(), lat: c.lat, lng: c.lng, w: m.getBounds().getEast() - m.getBounds().getWest() }; });
  const same = (a, b2, w, slack = 0.02) => { if (a.z !== b2.z || Math.abs(a.lat - b2.lat) > a.w * slack || Math.abs(a.lng - b2.lng) > a.w * slack) throw new Error(`${w}: ${JSON.stringify(a)} → ${JSON.stringify(b2)}`); };
  const first = () => page.$eval('.card.poi', c => ({ n: c.dataset.poi, sel: c.classList.contains('sel') }));
  const names = await page.$$eval('.card.poi', l => l.map(c => c.dataset.poi)); if (names.length < 2) throw new Error('need two places');
  // a view chosen by the user: another zoom, around the last place of the list
  const target = await page.evaluate(() => { const m = document.querySelector('.places-map').leafletMap; const pins = []; m.eachLayer(l => { if (l.getPopup?.() && l.options.title) pins.push(l); }); const p = pins[pins.length - 1]; m.setView([p.getLatLng().lat - 0.0008, p.getLatLng().lng], 16, { animate: false }); return p.options.title; });
  await sleep(300); const v0 = await view();
  const at = await page.evaluate((t) => { const r = [...document.querySelectorAll('.poi-pin')].find(e => e.title === t).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, target);
  await page.touchscreen.tap(at.x, at.y); await sleep(1100);
  const v1 = await view(); same(v0, v1, 'after tapping a pin', 0.35);                 // the map may shift a little to show the bubble
  if (!(await page.$('.leaflet-popup'))) throw new Error('the bubble closed');
  let f = await first(); if (f.n !== target || !f.sel) throw new Error(`first in the list is ${f.n}, tapped ${target}`);
  const seen = await page.evaluate(() => { const m = document.querySelector('.places-map').getBoundingClientRect(), c = document.querySelector('.card.poi').getBoundingClientRect(); return m.bottom > 100 && c.top < innerHeight - 60; }); if (!seen) throw new Error('map and card are not in view together');
  await page.screenshot({ path: `${OUT}/places-chosen-${cat === 'כשר' ? 'kosher' : 'shul'}.png` });
  // everything else on the screen leaves the map alone too
  await page.evaluate(() => document.querySelector('.card.poi .star').click()); await sleep(400); same(v1, await view(), 'after the star');
  if (!(await page.$('.leaflet-popup'))) throw new Error('the star closed the bubble');
  await page.evaluate(() => document.querySelector('.card.poi .star').click()); await sleep(300);
  await page.type('.places-search input', 'abc'); await sleep(200); same(v1, await view(), 'after typing'); await page.$eval('.places-search input', e => { e.value = ''; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await clickText('מקורות', '.places-ctl button'); await sleep(400); await page.evaluate(() => document.querySelector('.backdrop').click()); await sleep(300); same(v1, await view(), 'after the sources sheet');
  // tapping a card: same zoom, card first
  const other = await page.$$eval('.card.poi', l => l[l.length - 1].dataset.poi);
  await page.evaluate(() => { const l = document.querySelectorAll('.card.poi'); l[l.length - 1].querySelector('b').click(); }); await sleep(900);
  if ((await view()).z !== v0.z) throw new Error('zoom changed after tapping a card'); f = await first(); if (f.n !== other) throw new Error('tapped card is not first');
  // "my location" and a new search still move the map
  await page.click('.map-me'); await sleep(700); if ((await view()).z === v0.z && Math.abs((await view()).lat - v0.lat) < 1e-4) throw new Error('my location did not move the map');
});
await step('sources: live OSM, Google and Foursquare are added and merged with badges', async () => {
  await clickText('מקורות', '.places-ctl button'); await sleep(400);
  await clickText('OpenStreetMap – שרת חי', 'label.toggle'); await sleep(200);
  await page.type('input[placeholder="AIza…"]', 'TESTKEY'); await page.keyboard.press('Tab'); await sleep(200);
  const fsqInput = await page.$$('.sheet input[type=password]'); await fsqInput[1].type('FSQKEY'); await page.keyboard.press('Tab'); await sleep(200);
  await page.keyboard.press('Escape'); await page.evaluate(() => document.querySelector('.sheet-close')?.click()); await sleep(1200);
  const t = await text();
  for (const n of ['Live Shul']) if (!t.includes(n)) throw new Error('live missing');
  if (!overpass || !google || !fsq) throw new Error(`calls overpass ${overpass} google ${google} fsq ${fsq}`);
  if (lastGoogle.h['x-goog-api-key'] !== 'TESTKEY' || !lastGoogle.h['x-goog-fieldmask'] || !lastGoogle.body.locationBias?.circle) throw new Error('google request ' + JSON.stringify(lastGoogle));
  if (lastFsq.h['authorization'] !== 'Bearer FSQKEY' || lastFsq.h['x-places-api-version'] !== '2025-06-17' || !/ll=31\.778/.test(lastFsq.u)) throw new Error('fsq request ' + JSON.stringify(lastFsq));
  await tab('כשר'); await sleep(900);
  const k = await text();
  for (const n of ['Google Kosher Grill', 'Square Kosher Cafe', 'Live Kosher']) if (!k.includes(n)) throw new Error(n);
  const tags = await page.$$eval('.poi-src .tag', l => l.map(x => x.textContent));
  for (const s of ['Google', 'Foursquare', 'OSM חי']) if (!tags.includes(s)) throw new Error('badge ' + s);
  // a text-search hit without any kosher sign is kept but highlighted
  const sus = await page.$$eval('.card.poi.suspect', l => l.map(c => c.innerText));
  if (sus.length !== 1 || !/Joe Steakhouse/.test(sus[0]) || !/חשוד – יש לבדוק/.test(sus[0]) || !/Foursquare/.test(sus[0])) throw new Error('suspect ' + JSON.stringify(sus));
  if (!/✓ השם כולל "Kosher"/.test(k)) throw new Error('reason line');
  await (await page.$('.card.poi.suspect')).screenshot({ path: OUT + '/places-suspect.png' });
  if (!await clickText('הסתר חשודים (1)', '.places-chips button')) throw new Error('no hide chip');
  await sleep(200); if ((await listText()).includes('Joe Steakhouse')) throw new Error('not hidden');
  await clickText('הצג גם חשודים', '.places-chips button'); await sleep(200);
  await page.screenshot({ path: OUT + '/places-sources.png' });
});
await step('my marks: "checked" clears suspect, favourite ★ filter, hide / restore, recent searches', async () => {
  const card = name => page.evaluateHandle(n => [...document.querySelectorAll('.card.poi')].find(c => c.dataset.poi === n), name);
  const press = async (name, label) => { const ok = await page.evaluate((n, l) => { const c = [...document.querySelectorAll('.card.poi')].find(x => x.dataset.poi === n); const b = c && [...c.querySelectorAll('button')].find(x => x.textContent.includes(l) || (x.getAttribute('aria-label') ?? '').includes(l)); b?.click(); return !!b; }, name, label); if (!ok) throw new Error(`no "${label}" on ${name}`); await sleep(300); };
  await press('Joe Steakhouse', 'בדקתי – זה נכון');
  if (await page.$('.card.poi.suspect')) throw new Error('still suspect');
  if (!(await (await card('Joe Steakhouse')).evaluate(c => c.innerText)).includes('בדקת ואישרת')) throw new Error('no verified note');
  await press('Google Kosher Grill', 'הוספה למועדפים');
  if (!await clickText('★ מועדפים (1)', '.places-chips button')) throw new Error('no favourites chip');
  await sleep(200);
  const favs = await page.$$eval('.card.poi', l => l.map(c => c.dataset.poi));
  if (favs.length !== 1 || favs[0] !== 'Google Kosher Grill') throw new Error('favourites ' + favs);
  await clickText('★ מועדפים', '.places-chips button'); await sleep(200);
  await press('Square Kosher Cafe', 'הסתרת');
  if ((await listText()).includes('Square Kosher Cafe')) throw new Error('not hidden');
  if (!await clickText('הוסתרו על ידך (1)', '.places-chips button')) throw new Error('no hidden chip: ' + await page.$eval('.places-chips', e => e.innerText).catch(() => 'no chips'));
  await sleep(200);
  await press('Square Kosher Cafe', 'החזרה לרשימה');
  await clickText('הסתר שוב', '.places-chips button'); await sleep(200);
  if (!(await listText()).includes('Square Kosher Cafe')) throw new Error('not restored');
  // marks survive a reload and are kept in settings (so they are part of the backup)
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => document.querySelectorAll('button').length > 0, { timeout: 20000 }); await new Promise(r => setTimeout(r, 400)); await sleep(1500); await tab('כשר'); await sleep(900);
  if (!await page.$('[data-fav-chip]')) throw new Error('favourite lost after reload');
  const recent = await page.$eval('[data-recent]', e => e.innerText).catch(() => '');
  if (!/🕘/.test(recent)) throw new Error('no recent searches');
  await page.screenshot({ path: OUT + '/places-marks.png' });
  // undo the marks so later steps see the original data
  await press('Joe Steakhouse', 'ביטול'); await press('Google Kosher Grill', 'הסרה מהמועדפים');
});
await step('rejected Google key shows a clear message, other sources still shown', async () => {
  googleStatus = 403;
  await tab('מקוואות'); await sleep(900);
  const t = await text();
  if (!/Google: המפתח נדחה \(403\)/.test(t)) throw new Error('no message');
  if (!t.includes('מקווה רחביה')) throw new Error('offline results lost');
  googleStatus = 200;
});
await step('life-cycle: bar mitzvah parsha, girl/Adar note, brit and pidyon', async () => {
  await go('/lifecycle?date=2014-04-01'); await sleep(500);
  let t = await text(); if (!/תזריע/.test(t) || !/בר מצווה/.test(t)) throw new Error('bar mitzvah');
  await clickText('בת מצווה (12)', '.seg button'); await sleep(300); t = await text(); if (!/בת מצווה/.test(t)) throw new Error('bat');
  await page.screenshot({ path: OUT + '/lifecycle.png' });
  await go('/lifecycle?tab=pidyon&date=2026-10-29'); await sleep(400);
  t = await text(); if (!/נדחה/.test(t) || !/29\.11\.2026|29 בנובמבר 2026/.test(t)) throw new Error('pidyon: ' + t.slice(0, 300));
  await go('/lifecycle?tab=brit&date=2026-10-29'); await sleep(400);
  if (!/5 בנובמבר 2026|5\.11\.2026/.test(await text())) throw new Error('brit');
});
await step('tahara: wheels, onah, calculate, haflaga', async () => {
  await go('/tahara'); await sleep(500);
  if ((await page.$$('.wheel')).length !== 3) throw new Error('wheels');
  await clickText('לילה – בין השקיעה לזריחה', '.t-opt'); await sleep(200);
  await clickText('ידוע לי מתי התחילה הווסת הקודמת', 'label'); await sleep(300);
  await page.click('.t-calc'); await sleep(600);
  const t = await text();
  for (const s of ['וסת החודש', 'עונה בינונית', 'וסת ההפלגה', 'הפסק טהרה', 'ליל טבילה']) if (!t.includes(s)) throw new Error(s);
  if (!/עונת לילה/.test(t)) throw new Error('night onah');
  await page.screenshot({ path: OUT + '/tahara.png' });
  const stored = await page.evaluate(() => JSON.stringify(window.localStorage));
  if (/\"start\"/.test(stored)) throw new Error('data stored without consent');
});
console.log(`mocked calls: overpass ${overpass}, google ${google}, foursquare ${fsq}`);
await b.close();
console.log('places OK');

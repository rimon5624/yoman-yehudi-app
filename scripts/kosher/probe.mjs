// One-time probe: what each published list returns to a plain request (status, type, size, CORS, robots). Files go to a draft release.
import fs from 'node:fs';
import { createHash } from 'node:crypto';
fs.mkdirSync('probe', { recursive: true });
const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36';
const L = {
 il_pkg: 'https://data.gov.il/api/3/action/package_show?id=mazon', il_page: 'https://data.gov.il/he/datasets/rabanot/mazon', il_terms: 'https://data.gov.il/he/terms',
 it: 'https://www.comunitaebraicabologna.it/images/kasher/5786/kasher.json', it_page: 'https://www.comunitaebraicabologna.it/it/cultura/casherut/prodotti-kosher',
 co: 'https://koshervkc.com/wp-content/uploads/kosher/productos-kosher.csv', co_page: 'https://koshervkc.com/productos/',
 be: 'https://www.shomre-hadas.be/kashrut/', be_terms: 'https://www.shomre-hadas.be/terms-conditions/',
 nz: 'https://www.ahc.org.nz/kosher-kiwi',
 ch_page: 'https://www.igb.ch/kaschrut/', ch: 'https://igb.ch/wp-content/uploads/2026/05/Koscherliste.IGB_.20260106.pdf', ch_u1: 'https://igb.ch/wp-content/uploads/2026/12/Koscherupdate_17.12.2026.pdf', ch_imp: 'https://www.igb.ch/impressum/', ch_fr: 'https://comisra.ch/wp-content/uploads/2026/01/ListeProduitsCachers-2026.01.14.pdf', ch_sk: 'https://swiss-koscher.ch/',
 fr: 'https://www.consistoire.org/pdf/Produits2026-2027.pdf',
 lv: 'https://www.chabad.lv/media/pdf/1063/OxGI10635681.pdf', fi: 'https://jchelsinki.fi/wp-content/uploads/2026/01/Finland-Kosher-List-2026.pdf',
 gr: 'https://jewishathens.gr/kosher-list/', cz1: 'https://www.kehilaprag.cz/docs/2726-kosher_list_EN_2026_(rab_sup).pdf', cz2: 'https://www.kehilaprag.cz/docs/2725-kosher_list_EN_2026_(foreign).pdf',
 cl: 'http://www.chilekosher.cl/wp-content/uploads/2025/12/lista-nueva-Chile-Kosher-1.pdf', at: 'https://www.kosherwien.com/wp-content/uploads/2025/11/Kosherliste-November-Cheshvan.docx.pdf',
 no: 'https://www.dmt.oslo.no/en/kosher-list/', se: 'https://www.koshernordic.com/sweden', cy: 'https://www.cypruskosher.org/kosher-list-cyprus', bg: 'https://www.chabadbulgaria.org/templates/articlecco_cdo/aid/1318203/lang/en',
 ph: 'https://siargao-chabad.ph/en/food/5418/', pl: 'https://www.koszernapolska.pl/pesach', pl2: 'https://www.koszernapolska.pl/', ie: 'https://www.chabadireland.org/kosher-guide', me: 'https://kipaonmap.com/montenegro/kosherlist/',
 th: 'https://siam-tours.com/kosher-products-thailand/', sg: 'https://revsh1.wixsite.com/mysite', es: 'https://www.cjmadrid.org/', es_pdf: 'https://www.cjmadrid.org/_files/ugd/f73b39_f8e483c441934a14a5e60d741ab34a25.pdf',
 ar: 'https://kosher.org.ar/listakosher', nl: 'https://kasjroet.nik.nl/nl', ru: 'https://www.kosher.ru/catalog', uy: 'https://kasher.uy/',
 zk: 'https://kosher.global/zekasher?q=nutella', off: 'https://world.openfoodfacts.org/api/v2/product/7610008760009.json?fields=code,product_name,brands,labels_tags,countries_tags,ingredients_text,allergens_tags,quantity,image_front_small_url',
 uk: 'https://isitkosher.uk/', ou: 'https://oukosher.org/product-search/', za: 'https://www.uos.co.za/', au: 'https://www.ka.org.au/product-directory',
};
const out = [];
const robots = {};
for (const [k, u] of Object.entries(L)) {
  const h = new URL(u).origin;
  try {
    robots[h] ??= await fetch(h + '/robots.txt', { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) }).then(async r => r.ok ? (await r.text()).slice(0, 1500) : 'HTTP ' + r.status).catch(e => 'ERR ' + e.message);
    const r = await fetch(u, { headers: { 'User-Agent': UA, 'Accept-Language': 'he,en;q=0.8' }, signal: AbortSignal.timeout(90000) });
    const b = Buffer.from(await r.arrayBuffer()), t = r.headers.get('content-type') ?? '';
    const ext = /pdf/.test(t) ? 'pdf' : /json/.test(t) ? 'json' : /csv/.test(t) ? 'csv' : /html/.test(t) ? 'html' : 'bin';
    fs.writeFileSync(`probe/${k}.${ext}`, b);
    out.push({ k, status: r.status, type: t, size: b.length, cors: r.headers.get('access-control-allow-origin'), mod: r.headers.get('last-modified'), url: r.url });
  } catch (e) { out.push({ k, err: String(e.cause?.code ?? e.message) }); }
}
// Israel: the resources and a few rows
try {
  const p = JSON.parse(fs.readFileSync('probe/il_pkg.json', 'utf8')).result;
  for (const r of p.resources) {
    const x = await fetch(`https://data.gov.il/api/3/action/datastore_search?resource_id=${r.id}&limit=200`, { headers: { 'User-Agent': UA } });
    fs.writeFileSync(`probe/il_rows_${r.id}.json`, await x.text());
    const d = await fetch(r.url, { headers: { 'User-Agent': UA } }).catch(() => null);
    if (d) { const b = Buffer.from(await d.arrayBuffer()); out.push({ k: 'il_file', url: r.url, status: d.status, size: b.length, cors: d.headers.get('access-control-allow-origin') }); fs.writeFileSync(`probe/il_file_${r.id}.${r.format.toLowerCase()}`, b); }
  }
} catch (e) { out.push({ k: 'il', err: e.message }); }
fs.writeFileSync('probe/report.json', JSON.stringify({ out, robots }, null, 1));
for (const o of out) console.log(JSON.stringify(o));

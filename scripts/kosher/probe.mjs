// One-time probe of the published lists.
import fs from 'node:fs';
fs.mkdirSync('probe', { recursive: true });
const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36';
const L = {
 no: 'https://www.dmt.oslo.no/wp-content/uploads/Kosherlist.pdf', be: 'https://www.shomre-hadas.be/assets/kosher/products.csv', be2: 'https://www.shomre-hadas.be/assets/kosher/list-new.pdf',
 nz: 'https://docs.google.com/spreadsheets/d/1f2QufFhNDAVFNMJ2GjQHltPD2UgUE-KIlI7NSXT8cOw/export?format=csv&gid=0', nz2: 'https://www.ahc.org.nz/s/Kosher-Kiwi-Directory-Introduction-Updated-Oct-2025.pdf',
 pl1: 'https://www.koszernapolska.pl/_files/ugd/a8ca8a_744b9180d88d4ef3ad97963fb10e3e67.pdf', pl2: 'https://www.koszernapolska.pl/_files/ugd/a8ca8a_8b9565e6e5f84b3ea478497967e8a092.pdf', pl3: 'https://www.koszernapolska.pl/_files/ugd/a8ca8a_b71cedef518f4cd9aafaa2f83ee729a1.pdf',
 nosite: 'https://koshernorway.shop/', cl: 'https://chilekosher.cl/', at: 'https://www.kosherwien.com/', uoss: 'https://www.uos.co.za/uos/kosher/', se: 'https://www.koshernordic.com/sweden',
 crc: 'https://consumer.crckosher.org/acceptable-kashrus-agencies/',
};
for (const [k, u] of Object.entries(L)) {
  try {
    const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(90000) });
    const b = Buffer.from(await r.arrayBuffer()), t = r.headers.get('content-type') ?? '';
    fs.writeFileSync(`probe/${k}.${/pdf/.test(t) ? 'pdf' : /csv/.test(t) ? 'csv' : /json/.test(t) ? 'json' : 'html'}`, b);
    console.log(JSON.stringify({ k, status: r.status, type: t, size: b.length, mod: r.headers.get('last-modified'), url: r.url }));
  } catch (e) { console.log(JSON.stringify({ k, err: String(e.cause?.code ?? e.message) })); }
}

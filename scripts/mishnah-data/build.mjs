// Builds public/mishnah-data.json from Sefaria (run in GitHub Actions: .github/workflows/mishnah-data.yml).
//  tractates: [en, he, seder, mishnayot-per-chapter[]]   psalms: verses per psalm   letters: { א: [[tractate, chapter, mishnah, words], …] (Shas order) }
// Used for "Mishnayot by the letters of the name" and for dividing the Mishnah among participants.
import { writeFileSync } from 'node:fs';
const strip = s => s.replace(/<[^>]+>/g, '').replace(/[֑-ׇ]/g, '');
const FINAL = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };
const get = async (u, tries = 4) => {
  for (let i = 0; ; i++) {
    try { const r = await fetch(u); if (r.ok) return r.json(); throw new Error('HTTP ' + r.status); }
    catch (e) { if (i >= tries) throw e; await new Promise(r => setTimeout(r, 2000 * (i + 1))); }
  }
};
const index = await get('https://www.sefaria.org/api/index/');
const mishnah = index.find(c => c.category === 'Mishnah');
const tractates = [];
for (const seder of mishnah.contents.filter(c => c.category && /^Seder /.test(c.category)))
  for (const t of seder.contents.filter(x => x.title)) tractates.push({ en: t.title, he: t.heTitle, seder: seder.heCategory });
if (tractates.length !== 63) throw new Error('expected 63 tractates, got ' + tractates.length);
const out = { source: 'Sefaria', built: new Date().toISOString(), versions: {}, tractates: [], letters: {} };
for (const [ti, t] of tractates.entries()) {
  // prefer the complete Torat Emet edition; the default Hebrew version of some tractates is partial
  const complete = v => v && Array.isArray(v.text) && v.text.length && v.text.every(ch => Array.isArray(ch) && ch.length > 0);
  let v = (await get(`https://www.sefaria.org/api/v3/texts/${encodeURIComponent(t.en)}?version=${encodeURIComponent('hebrew|Torat Emet 357')}&return_format=text_only`)).versions?.[0];
  if (!complete(v)) v = (await get(`https://www.sefaria.org/api/v3/texts/${encodeURIComponent(t.en)}?version=hebrew&return_format=text_only`)).versions?.[0];
  if (!complete(v)) throw new Error('incomplete text for ' + t.en + ': ' + JSON.stringify(v?.text?.map(ch => ch?.length)));
  out.versions[`${v.versionTitle} (${v.license})`] = (out.versions[`${v.versionTitle} (${v.license})`] ?? 0) + 1;
  const counts = v.text.map(ch => Array.isArray(ch) ? ch.length : 0);
  out.tractates.push([t.en.replace(/^Mishnah /, ''), t.he.replace(/^משנה /, ''), t.seder, counts]);
  v.text.forEach((ch, ci) => (ch || []).forEach((m, mi) => {
    const plain = strip(String(m)).trim();
    const first = [...plain].find(c => /[א-ת]/.test(c));
    if (!first) return;
    const L = FINAL[first] ?? first;
    (out.letters[L] ??= []).push([ti, ci + 1, mi + 1, plain.split(/\s+/).length]);
  }));
  console.log(`${t.en}: ${counts.length} chapters, ${counts.reduce((a, b) => a + b, 0)} mishnayot`);
}
// verses per psalm (Hebrew numbering incl. superscriptions) – weights for dividing Tehillim
const ps = await get('https://www.sefaria.org/api/v3/texts/Psalms?version=hebrew&return_format=text_only');
out.psalms = ps.versions[0].text.map(ch => ch.length);
if (out.psalms.length !== 150) throw new Error('psalms: ' + out.psalms.length);
out.psalmsVersion = `${ps.versions[0].versionTitle} (${ps.versions[0].license})`;
const total = out.tractates.reduce((a, t) => a + t[3].reduce((x, y) => x + y, 0), 0);
writeFileSync('public/mishnah-data.json', JSON.stringify(out));
const summary = `mishnah | ${out.tractates.length} tractates | ${out.tractates.reduce((a, t) => a + t[3].length, 0)} chapters | ${total} mishnayot | versions ${JSON.stringify(out.versions)} | psalms ${out.psalms.length} chapters ${out.psalms.reduce((a, b) => a + b, 0)} verses (${out.psalmsVersion}) | per letter ${Object.entries(out.letters).map(([k, v]) => k + v.length).join(' ')}`;
writeFileSync('mishnah-summary.txt', summary + '\n');
console.log(summary);

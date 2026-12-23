// One-off discovery (runs only with LIVE_ONLY=discover): dumps prayer paragraph openings as JSON for test fixtures.
import { it } from 'vitest';
import { appendFileSync } from 'node:fs';
import { flattenText } from '../src/services/texts';
import { PRAYER_TEXTS } from '../src/engine/prayerTexts';
const log = (s: string) => { console.log(s); try { appendFileSync('live-results.txt', s + '\n'); } catch { /* ignore */ } };
const ON = process.env.LIVE_ONLY === 'discover';
const strip = (s: string) => s.replace(/[֑-ֽֿ-ׇ]/g, '').replace(/־/g, '-').replace(/<[^>]+>/g, '').trim();
it.runIf(ON)('prayer paragraph openings', async () => {
  for (const t of PRAYER_TEXTS.filter(x => x.id === 'birkat')) for (const ref of Object.values(t.refs)) {
    const j: any = await (await fetch(`https://www.sefaria.org/api/v3/texts/${encodeURIComponent(ref!)}?version=hebrew&return_format=text_only`)).json();
    const paras = flattenText(j.versions?.[0]?.text ?? []).map(p => strip(p).slice(0, 120));
    paras.forEach((p, i) => log(`fx|${ref}|${i}|${p}`));
  }
});

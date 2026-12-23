// Real Sefaria v3 texts API and the public OSRM router – the formats the app parses.
import { it, expect } from 'vitest';
import { appendFileSync } from 'node:fs';
import { flattenText } from '../src/services/texts';
import { travelMinutes } from '../src/services/travelTime';
const log = (s: string) => { console.log(s); try { appendFileSync('live-results.txt', s + '\n'); } catch { /* ignore */ } };

it('Sefaria v3 texts: daf, Rambam, Psalms', async () => {
  for (const ref of ['Bekhorot.42a-42b', 'Mishneh_Torah,_Forbidden_Intercourse.11', 'Psalms.90-96']) {
    const t0 = Date.now();
    const r = await fetch(`https://www.sefaria.org/api/v3/texts/${encodeURIComponent(ref)}?version=hebrew&return_format=text_only`);
    const j: any = await r.json();
    const v = j?.versions?.[0];
    const paras = v ? flattenText(v.text) : [];
    log(`sefaria | ${ref} | HTTP ${r.status} | ${Date.now() - t0} ms | heRef ${j?.heRef} | version ${v?.versionTitle} | license ${v?.license} | ${paras.length} paragraphs | ${(paras[0] ?? '').slice(0, 60)}`);
    expect(paras.length).toBeGreaterThan(0);
  }
});
it('OSRM route Jerusalem → Tel Aviv', async () => {
  const r = await fetch('https://router.project-osrm.org/route/v1/driving/35.2137,31.7683;34.7818,32.0853?overview=false');
  const j: any = await r.json();
  log(`osrm | HTTP ${r.status} | code ${j.code} | ${Math.round(j.routes?.[0]?.distance / 1000)} km | ${Math.round(j.routes?.[0]?.duration / 60)} min → app ${travelMinutes(j.routes?.[0]?.duration ?? 0)} min`);
  expect(j.code).toBe('Ok');
});
it('Open-Meteo daily forecast (Jerusalem, place time zone)', async () => {
  const { forecastUrl, parseForecast, wxText } = await import('../src/services/weather');
  const t0 = Date.now();
  const r = await fetch(forecastUrl(31.778, 35.235, 'Asia/Jerusalem'));
  const j: any = await r.json();
  const f = parseForecast(j);
  const days = Object.values(f.days);
  log(`open-meteo | HTTP ${r.status} | ${Date.now() - t0} ms | tz ${j.timezone} | ${days.length} days ${days[0]?.day}..${days[days.length - 1]?.day} | ${days[0] ? wxText(days[0]) : ''} | units ${JSON.stringify(j.daily_units)}`);
  expect(r.status).toBe(200);
  expect(days.length).toBeGreaterThanOrEqual(7);
  expect(j.timezone).toBe('Asia/Jerusalem');
  expect(j.daily_units?.temperature_2m_max).toMatch(/°C/);
});
it('Sefaria prayer texts: every ref per nusach loads; additions recognised on sample days', async () => {
  const { PRAYER_TEXTS, classifyParagraphs } = await import('../src/engine/prayerTexts');
  const { dayStatus } = await import('../src/engine/inserts');
  const { HDate } = await import('@hebcal/core');
  const days: [string, InstanceType<typeof HDate>][] = [['weekday', new HDate(5, 9, 5787)], ['shabbat', new HDate(11, 9, 5787)], ['rc-chanukah', new HDate(1, 10, 5787)], ['chm-sukkot', new HDate(18, 7, 5787)]];
  for (const t of PRAYER_TEXTS) for (const [nusach, ref] of Object.entries(t.refs)) {
    const r = await fetch(`https://www.sefaria.org/api/v3/texts/${encodeURIComponent(ref!)}?version=hebrew&return_format=text_only`);
    const j: any = await r.json();
    const v = j?.versions?.[0];
    const paras = v ? flattenText(v.text) : [];
    const marks = days.map(([n, d]) => { const c = classifyParagraphs(t, paras, dayStatus(d, true)); return `${n}:${c.filter(x => x === 'on').length}on/${c.filter(x => x === 'off').length}off`; }).join(' ');
    log(`prayer | ${t.id} | ${nusach} | ${ref} | HTTP ${r.status} | ${v?.versionTitle} | ${v?.license} | ${paras.length} paragraphs | ${t.marks.length ? marks : 'no marks'}`);
    expect(paras.length).toBeGreaterThan(0);
  }
});

import { ShareMenu } from '../ui/ShareMenu';
import { useMemo, useState } from 'preact/hooks';
import { HDate, months } from '@hebcal/core';
import { settings, currentPlace, now } from '../data/store';
import { jewishRange, type JewishItem } from '../engine/jewish';
import { holidayInfo } from '../engine/holidayInfo';
import { findCity } from '../engine/cities';
import { dayKey, fromDayKey, addDays, formatHeb, gem } from '../engine/hebrew';
import { TopBar, Card, Seg, fmtTime, fmtGreg, parseRoute, route, Empty, relDay } from '../ui/ui';
import { KIND_COLORS } from '../data/agenda';

const CAT_NAMES: Record<string, string> = { torah: 'מועד מן התורה', rabbinic: 'חג מדרבנן', fast: 'צום', roshchodesh: 'ראש חודש', modern: 'יום לאומי', special: 'שבת מיוחדת', minor: 'מועד' };

export function HolidaysScreen() {
  const s = settings.value, place = currentPlace.value;
  const [hy, setHy] = useState(new HDate(now.value).getFullYear());
  const [filter, setFilter] = useState<'main' | 'all' | 'fast' | 'modern'>('main');
  const start = new HDate(1, months.TISHREI, hy).greg(), end = new HDate(29, months.ELUL, hy).greg();
  const r = useMemo(() => jewishRange(start, end, place, s.zmanim), [hy, place.id, s.zmanim]);
  const today = dayKey(now.value);
  const rows: { day: string; item: JewishItem; times: JewishItem[] }[] = [];
  for (const [day, v] of [...r.entries()].sort()) {
    for (const i of v.items) {
      if (i.category === 'times' || i.category === 'omer' || i.category === 'parsha') continue;
      if (filter === 'main' && !['torah', 'rabbinic', 'fast'].includes(i.category)) continue;
      if (filter === 'fast' && i.category !== 'fast') continue;
      if (filter === 'modern' && i.category !== 'modern') continue;
      rows.push({ day, item: i, times: v.items.filter(x => x.category === 'times') });
    }
  }
  return (
    <div class="screen">
      <TopBar title="חגים ומועדים" sub={`${place.il ? 'מנהג ארץ ישראל' : 'מנהג חו״ל (יום טוב שני)'} · ${place.name}`} backTo="/more"
        actions={<ShareMenu label="" doc={() => ({ title: 'חגים ומועדים', fileBase: 'holidays', subtitle: `${place.name}`, footer: 'נוצר ביומן יהודי',
          sections: [{ heading: 'מועדים', columns: ['תאריך', 'תאריך עברי', 'מועד', 'זמנים'], rows: rows.map(r => [new Date(fromDayKey(r.day)).toLocaleDateString('he-IL', { weekday: 'short', day: 'numeric', month: 'numeric', year: 'numeric' }), formatHeb(new HDate(fromDayKey(r.day))), r.item.title, r.times.filter(x => x.time).map(x => `${x.title} ${fmtTime(x.time!)}`).join(' · ')]) }] })} />} />
      <div class="row between" style={{ marginBottom: 10 }}>
        <button class="btn secondary small" onClick={() => setHy(hy - 1)}>{gem(hy - 1)}</button>
        <b>שנת {gem(hy)} {HDate.isLeapYear(hy) ? '(מעוברת)' : ''}</b>
        <button class="btn secondary small" onClick={() => setHy(hy + 1)}>{gem(hy + 1)}</button>
      </div>
      <Seg value={filter} onChange={setFilter} options={[['main', 'חגים וצומות'], ['fast', 'צומות'], ['modern', 'ימים לאומיים'], ['all', 'הכול']]} />
      <div class="card" style={{ marginTop: 10 }}>
        {rows.length ? <div class="list">{rows.map(({ day, item, times }) => (
          <a href={`#/holiday/${encodeURIComponent(item.desc)}?date=${day}`} class={`item ${day < today ? 'past-item' : ''}`}>
            <span class="bar" style={{ background: KIND_COLORS[item.category] }} />
            <div class="grow">
              <div class="t">{item.title}</div>
              <div class="s">{fmtGreg(fromDayKey(day), { weekday: true })} · {formatHeb(new HDate(fromDayKey(day)), false)} · {CAT_NAMES[item.category] ?? ''}</div>
              {times.length > 0 && <div class="s">{times.map(t => `${t.title} ${fmtTime(t.time)}`).join(' · ')}</div>}
            </div>
          </a>
        ))}</div> : <Empty>אין פריטים</Empty>}
      </div>
    </div>
  );
}

export function HolidayDetail({ desc }: { desc: string }) {
  const { query } = parseRoute(route.value);
  const s = settings.value, place = currentPlace.value;
  const day = query.date || dayKey(now.value);
  const d = fromDayKey(day);
  const info = holidayInfo(desc);
  // Collect the holiday's span and times (2 days before → 9 days after) in the user's place
  const range = jewishRange(addDays(d, -2), addDays(d, 9), place, s.zmanim);
  // An "Erev X" link shows the holiday X itself (the erev's candle lighting is still listed under times).
  const same = (i: JewishItem) => info ? (i.category !== 'times' && !i.desc.startsWith('Erev ') && holidayInfo(i.desc)?.name === info.name) : i.desc === desc;
  const span = [...range.entries()].sort().filter(([, v]) => v.items.some(same));
  const times: { day: string; i: JewishItem }[] = [];
  const firstDay = span[0]?.[0] ?? day, lastDay = span[span.length - 1]?.[0] ?? day;
  for (const [k, v] of [...range.entries()].sort()) if (k >= dayKey(addDays(fromDayKey(firstDay), -1)) && k <= lastDay) for (const i of v.items) if (i.category === 'times') times.push({ day: k, i });
  // Israel vs diaspora comparison
  const jer = findCity('jerusalem')!, ny = findCity('new-york')!;
  const cmp = (p: typeof jer) => {
    const rr = jewishRange(addDays(d, -2), addDays(d, 9), p, s.zmanim);
    return [...rr.entries()].filter(([, v]) => v.items.some(same)).map(([k]) => k).sort();
  };
  const ilDays = cmp(jer), dDays = cmp(ny);
  const title = info?.name ?? span[0]?.[1].items.find(i => i.desc === desc)?.title ?? desc;
  return (
    <div class="screen">
      <TopBar title={title} sub={fmtGreg(d, { weekday: true }) + ' · ' + formatHeb(new HDate(d))} backTo={true} />
      <div class="grid">
        {info && <Card title={info.name} action={<span class="badge primary">{info.kind}</span>}>
          <p style={{ marginTop: 0 }}>{info.about}</p>
          <div class="lbl faint">מנהגים עיקריים</div>
          <ul>{info.customs.map(c => <li>{c}</li>)}</ul>
          <div class="row wrap">
            <a class="btn secondary small" href={`https://he.wikipedia.org/wiki/${info.wiki}`} target="_blank" rel="noopener">ויקיפדיה</a>
            <a class="btn secondary small" href={`https://www.hebcal.com/holidays/${desc.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-+$/, '')}?i=${place.il ? 'on' : 'off'}`} target="_blank" rel="noopener">Hebcal</a>
            <a class="btn secondary small" href={`https://www.sefaria.org/search?q=${encodeURIComponent(info.name)}`} target="_blank" rel="noopener">מקורות בספריא</a>
          </div>
        </Card>}
        <Card title="תאריכים">
          <p style={{ marginTop: 0 }}>מ{fmtGreg(fromDayKey(firstDay), { weekday: true })} עד {fmtGreg(fromDayKey(lastDay), { weekday: true })} ({relDay(firstDay, dayKey(now.value))})</p>
          {ilDays.length !== dDays.length || ilDays.join() !== dDays.join() ? (
            <div class="banner info">
              <span>בארץ ישראל: {ilDays.map(k => fmtGreg(fromDayKey(k), { year: false })).join(', ') || '—'}<br />בחו״ל: {dDays.map(k => fmtGreg(fromDayKey(k), { year: false })).join(', ') || '—'}</span>
            </div>
          ) : <p class="faint">אין הבדל בין ארץ ישראל לחו״ל במועד זה.</p>}
        </Card>
        <Card title={`כניסה ויציאה – ${place.name}`}>
          {times.length ? times.map(({ day, i }) => <div class="zman"><span>{i.title} · {fmtGreg(fromDayKey(day), { weekday: true, year: false })}</span><span class="time num">{fmtTime(i.time)}</span></div>) : <Empty>אין זמני כניסה/יציאה למועד זה (אינו יום טוב).</Empty>}
        </Card>
      </div>
    </div>
  );
}

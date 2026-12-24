import { HDate } from '@hebcal/core';
import { useState } from 'preact/hooks';
import { TILES, filterTiles, frequentTiles, groupTiles } from '../data/tools';
import { settings, saveSettings, events, tasks, specials, categories, currentPlace, now } from '../data/store';
import { agenda } from '../data/agenda';
import { computeZmanim } from '../engine/zmanim';
import { jewishDay, haftaraHe } from '../engine/jewish';
import { learningFor } from '../engine/learning';
import { formatHeb, fromDayKey, dayKey, addDays, gem } from '../engine/hebrew';
import { TopBar, Card, fmtTime, fmtGreg, nav, Empty } from '../ui/ui';
import { InstanceRow } from './Calendar';
import { Icon } from '../ui/icons';



export function MoreScreen() {
  const [q, setQ] = useState('');
  const s = settings.value;
  const visible = TILES.filter(([to]) => to !== '/tahara' || s.showTahara !== false);
  const shown = filterTiles(q, visible);
  const freq = q ? [] : frequentTiles(s.toolUse ?? {}, visible);
  const used = (to: string) => saveSettings({ toolUse: { ...(settings.value.toolUse ?? {}), [to]: ((settings.value.toolUse ?? {})[to] ?? 0) + 1 } });
  const tile = ([to, ic, t, sub]: (typeof TILES)[number]) => <a class="tile" href={'#' + to} onClick={() => used(to)}><span class="ic"><Icon name={ic} size={26} /></span><span class="t">{t}</span><span class="s">{sub}</span></a>;
  return (
    <div class="screen">
      <TopBar title="עוד" actions={<button class="iconbtn" aria-label="הגדרות" onClick={() => nav('/settings')}><Icon name="settings" /></button>} />
      <div class="row places-search"><input class="input grow" type="search" placeholder="חיפוש כלי…" aria-label="חיפוש כלי" value={q} data-more-search onInput={e => setQ((e.target as HTMLInputElement).value)} /></div>
      {freq.length > 0 && <><div class="section-title">בשימוש תדיר</div><div class="more-grid" data-frequent>{freq.map(tile)}</div></>}
      {!q.trim() ? groupTiles(visible).map(g => <section key={g.title} data-group={g.title}><h2 class="section-title">{g.title}</h2><div class="more-grid">{g.tiles.map(tile)}</div></section>)
        : shown.length ? <div class="more-grid">{shown.map(tile)}</div> : <Card><Empty>לא נמצא כלי בשם "{q}". אפשר לחפש גם <a href={`#/search?q=${encodeURIComponent(q)}`}>ביומן עצמו</a>.</Empty></Card>}
    </div>
  );
}

export function DayDetail({ day }: { day: string }) {
  const s = settings.value, place = currentPlace.value;
  const d = fromDayKey(day);
  const today = dayKey(now.value);
  const ag = agenda({ events: events.value, tasks: tasks.value, specials: specials.value, categories: categories.value, settings: s, place, today }, day, day).get(day) ?? [];
  const jd = jewishDay(d, place, s.zmanim);
  const z = computeZmanim(place, d, s.zmanim).filter(x => ['alos', 'sunrise', 'shma', 'tfila', 'chatzot', 'plag', 'sunset', 'tzeit'].includes(x.key));
  const learn = s.learningPrograms.slice(0, 4).map(p => learningFor(d, p, place.il));
  return (
    <div class="screen">
      <TopBar title={fmtGreg(d, { weekday: true })} sub={formatHeb(new HDate(d))} backTo={true} actions={<>
        <button class="iconbtn" aria-label="יום קודם" onClick={() => nav(`/day/${dayKey(addDays(d, -1))}`, true)}><Icon name="prev" /></button>
        <button class="iconbtn" aria-label="יום הבא" onClick={() => nav(`/day/${dayKey(addDays(d, 1))}`, true)}><Icon name="next" /></button>
      </>} />
      <div class="grid two">
        <Card title="ביומן" class="span2">
          {ag.length ? <div class="list">{ag.map(i => <InstanceRow i={i} today={today} />)}</div> : <Empty>אין פריטים</Empty>}
          <div class="row wrap"><button class="btn secondary small" onClick={() => nav(`/event/new?date=${day}`)}><Icon name="add" size={18} /> אירוע</button><button class="btn secondary small" onClick={() => nav(`/task/new?date=${day}`)}><Icon name="add" size={18} /> משימה</button></div>
        </Card>
        {(jd.parsha || jd.omer) && <Card title="תורה">
          {jd.parsha && <div>פרשת השבוע: <b>{jd.parsha}</b>{jd.haftara && s.showHaftara && <div class="faint">הפטרה: <span class="ltr">{haftaraHe(s.nusach === 'ashkenaz' ? jd.haftara : ((jd as any).haftaraSeph ?? jd.haftara))}</span></div>}</div>}
          {jd.omer && <div>ספירת העומר: <b>{gem(jd.omer)} בעומר</b> (בליל אמש)</div>}
        </Card>}
        <Card title={`זמנים – ${place.name}`} action={<a href="#/zmanim">הכול</a>}>
          {z.map(x => <div class="zman"><span>{x.label}</span><span class="time num">{fmtTime(x.time)}</span></div>)}
        </Card>
        <Card title="לימוד">{learn.map(l => <div class="item" style={{ minHeight: 40 }}><div class="grow"><div class="s">{l.program.name}</div><div class="t">{l.title}</div></div>{l.url && <a class="btn ghost small" href={l.url} target="_blank" rel="noopener">טקסט</a>}</div>)}</Card>
      </div>
    </div>
  );
}

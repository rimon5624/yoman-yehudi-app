import { MeatMilkBanner } from './Daily';
import { useMemo, useState } from 'preact/hooks';
import { HDate } from '@hebcal/core';
import { settings, events, tasks, specials, categories, currentPlace, now, allPlaces, placeById, saveSettings, saveSettingsUndoable, saveTask, showToast, learningLog, setLearningDone, saveTask as _st, newTask } from '../data/store';
import { upcomingMoments, shulTimesFor } from '../engine/shul';
import { omerStatus, omerText, omerSefirah } from '../engine/omer';
import { holidayPrep } from '../engine/prep';
import { readDayAloud } from '../services/speech';
import { useKept } from '../ui/kept';
import { orderHome, dayPart, shortHome } from '../engine/homeOrder';
import { levana } from '../engine/extras';
import { levanaKey } from './Tools';
import { markPrayer } from '../services/notifications';
import { locStatus, peekLastFix } from '../services/location';
import { travelHint } from '../engine/travel';
import { locateMe } from '../ui/PlacePicker';
import { OmerTextBlock } from '../ui/OmerText';
import { agenda, type Instance } from '../data/agenda';
import { computeZmanim, getSunset } from '../engine/zmanim';
import { jewishRange, nextShabbatTimes, haftaraHe } from '../engine/jewish';
import { WeatherDays } from '../ui/Weather';
import { dayRange, placeDay } from '../engine/holyCheck';
import { formatHeb, dayKey, addDays, fromDayKey, HEB_WEEKDAYS } from '../engine/hebrew';
import { learningFor, weeklyTehillim, PROGRAMS } from '../engine/learning';
import { nextOccurrence, ageOn } from '../engine/anniversary';
import { SwipeRow, Card, TopBar, fmtTime, fmtGreg, fmtDuration, relDay, nav, useTick, Sheet, Toggle, Empty, priorityClass, priorityLabel } from '../ui/ui';
import { Icon } from '../ui/icons';
import type { HomeWidget, HomeWidgetId } from '../data/types';

const deviceTz = Intl.DateTimeFormat().resolvedOptions().timeZone;   // events are kept in the phone's own time
const WIDGET_NAMES: Record<HomeWidgetId, string> = {
  levana: 'ברכת הלבנה (כשאפשר לברך)', erevShabbat: 'ערב שבת / חג (מהצהריים)', weekAhead: 'השבוע הבא (במוצאי שבת)',
  smartbar: 'מה עכשיו (הזמן הבא, האירוע הקרוב, משימה דחופה)', omer: 'ספירת העומר (בתקופת העומר)', prep: 'הכנות לחג', shul: 'זמני בית הכנסת',
  dates: 'תאריך עברי ולועזי', parsha: 'פרשת השבוע', zmanim: 'זמני היום', shabbat: 'שבת וחג', events: 'אירועים קרובים',
  tasks: 'משימות להיום', special: 'ימי הולדת ואזכרות', learning: 'לימוד יומי', shortcuts: 'קיצורי דרך', holidays: 'חגים ומועדים קרובים',
};

export function Home() {
  useTick(30000);
  const [editing, setEditing] = useState(false);
  const [openAll, setOpenAll] = useKept('home/all', false);
  const s = settings.value;
  const place = currentPlace.value;
  const t = now.value;
  const today = dayKey(t);
  const sunset = getSunset(place, t, s.zmanim);
  const afterSunset = !!(sunset && t.getTime() >= sunset.getTime());
  const hdCivil = new HDate(t);
  const hdHal = afterSunset ? hdCivil.next() : hdCivil;

  const ag = useMemo(() => agenda({ events: events.value, tasks: tasks.value, specials: specials.value, categories: categories.value, settings: s, place, today }, today, dayKey(addDays(t, 14))),
    [events.value, tasks.value, specials.value, categories.value, s, place.id, today]);

  const motzei = useMemo(() => isMotzeiShabbat(t), [Math.floor(t.getTime() / 60000), place.id]);
  const chatzot = computeZmanim(place, t, s.zmanim).find(z => z.key === 'chatzot')?.time ?? null;
  const visible = s.home.filter(w => w.visible);
  const widgets = s.homeByTime ? orderHome(visible, dayPart(t, chatzot, sunset, motzei)) : visible;
  const { shown, folded } = s.homeShort && !openAll ? shortHome(widgets) : { shown: widgets, folded: [] };
  const render = (w: HomeWidget) => {
    switch (w.id) {
      case 'smartbar': return <NowCard key={w.id} ag={ag} today={today} />;
      case 'erevShabbat': return <ErevShabbatCard key={w.id} />;
      case 'levana': return <LevanaCard key={w.id} />;
      case 'weekAhead': return motzei ? <WeekAheadCard key={w.id} /> : null;
      case 'omer': return <OmerCard key={w.id} />;
      case 'prep': return <PrepCard key={w.id} />;
      case 'shul': return <ShulCard key={w.id} />;
      case 'dates': return <DatesCard key={w.id} t={t} hdCivil={hdCivil} hdHal={hdHal} afterSunset={afterSunset} />;
      case 'shabbat': return <ShabbatCard key={w.id} />;
      case 'zmanim': return <ZmanimCard key={w.id} large={w.size === 'large'} />;
      case 'parsha': return <ParshaCard key={w.id} />;
      case 'events': return <EventsCard key={w.id} ag={ag} today={today} large={w.size === 'large'} />;
      case 'tasks': return <TasksCard key={w.id} today={today} large={w.size === 'large'} />;
      case 'special': return <SpecialCard key={w.id} today={today} />;
      case 'learning': return <LearningCard key={w.id} />;
      case 'shortcuts': return <Shortcuts key={w.id} />;
      case 'holidays': return <HolidaysCard key={w.id} />;
    }
  };

  return (
    <div class="screen">
      <TopBar title="יומן יהודי" sub={`${place.name}${s.placeId === 'gps' && locStatus.value && !locStatus.value.ok ? ' · מיקום אחרון ידוע' : ''}`} actions={<>
        <button class="iconbtn" aria-label="הוספה מהירה" onClick={() => nav('/quick')}><Icon name="bolt" /></button>
        <button class="iconbtn" aria-label="הקראת סדר היום" onClick={readDay}><Icon name="volume" /></button>
        <button class="iconbtn" aria-label="חיפוש" onClick={() => nav('/search')}><Icon name="search" /></button>
        <button class="iconbtn" aria-label="התאמת מסך הבית" onClick={() => setEditing(true)}><Icon name="edit" /></button>
      </>} />
      <TravelBanner />
      <MeatMilkBanner />
      <div class="grid two">
        {shown.map(w => { const r = render(w); return r ? <div class={w.size === 'large' ? 'span2' : ''}>{r}</div> : null; })}
      </div>
      {s.homeShort && (folded.length > 0 || openAll) && <div style={{ marginTop: 12 }}><button class="btn secondary block" data-home-more onClick={() => setOpenAll(!openAll)}>{openAll ? 'תצוגה מקוצרת' : 'הצגת כל המסך'}</button></div>}
      <HomeEditor open={editing} onClose={() => setEditing(false)} />
    </div>
  );
}

/** The phone is in another time zone, or far from the chosen place: offer to move the times there (or back home). */
function TravelBanner() {
  const s = settings.value, place = currentPlace.value;
  const last = peekLastFix(), fix = last && Date.now() - last.at < 12 * 3600e3 ? last : null;
  const h = travelHint({ phoneTz: Intl.DateTimeFormat().resolvedOptions().timeZone, now: now.value, place, fix, places: allPlaces(), home: placeById(s.travelFrom || s.homePlaceId), dismissed: s.travelDismissed });
  if (!h) return null;
  const move = async (id: string) => { await saveSettings({ placeId: id, travelFrom: h.back ? '' : place.id !== 'gps' ? place.id : s.travelFrom, travelDismissed: '' }); showToast(`הזמנים עכשיו לפי ${placeById(id)?.name ?? ''}`, 'ok'); };
  return (
    <div class="banner info" data-travel style={{ display: 'block', marginBottom: 12 }}>
      <b>{h.back ? 'חזרת הביתה?' : h.reason === 'zone' ? 'הטלפון באזור זמן אחר' : `נראה שאתה רחוק מ${place.name}`}</b>
      <div class="small">הזמנים מוצגים לפי {place.name}.</div>
      <div class="row wrap" style={{ marginTop: 8, gap: 8 }}>
        {h.target && <button class="btn small" onClick={() => move(h.target!.id)}>מעבר ל{h.target.name}</button>}
        {(!last || !h.target) && <button class="btn secondary small" onClick={async () => { const p = await locateMe(true); if (p) await move('gps'); }}>לפי המיקום שלי</button>}
        <button class="btn ghost small" onClick={() => saveSettings({ travelDismissed: h.key })}>להשאיר</button>
      </div>
    </div>
  );
}

function DatesCard({ t, hdCivil, hdHal, afterSunset }: { t: Date; hdCivil: HDate; hdHal: HDate; afterSunset: boolean }) {
  const s = settings.value;
  const heb = <div class="heb">{formatHeb(hdHal)}</div>;
  const greg = <div class="greg">{fmtGreg(t)}</div>;
  return (
    <Card class="tinted hero-date">
      <a class="card-link" href={`#/day/${dayKey(t)}`} aria-label="פרטי היום המלאים">
      <div class="muted">יום {HEB_WEEKDAYS[t.getDay()]}{afterSunset ? ` · אור ליום ${HEB_WEEKDAYS[(t.getDay() + 1) % 7]}` : ''}</div>
      {s.dateDisplay === 'hebFirst' ? <>{heb}{greg}</> : <><div class="heb">{fmtGreg(t)}</div><div class="greg">{formatHeb(hdHal)}</div></>}
      {afterSunset && <div class="faint">אחרי השקיעה – התאריך העברי התחלף. תאריך עברי אזרחי: {formatHeb(hdCivil)}</div>}
      </a>
    </Card>
  );
}

function ShabbatCard() {
  const s = settings.value, place = currentPlace.value, t = now.value;
  const info = nextShabbatTimes(t, place, s.zmanim);
  if (!info.nextCandles && !info.nextHavdalah) return <Card title="שבת וחג"><Empty>לא ניתן לחשב זמני שבת למיקום זה.</Empty></Card>;
  const c = info.nextCandles?.time, h = info.nextHavdalah?.time;
  return (
    <Card class="shabbat" title={<><Icon name="candle" /> {info.inside ? 'שבת / חג עכשיו' : 'לקראת שבת / חג'}</>} action={<span class="row" style={{ gap: 10 }}><a href="#/planner">תכנון</a><a href="#/holidays">מועדים</a><a href="#/shabbat-share">שיתוף</a></span>}>
      {info.inside ? (
        <>
          <div class="muted">עד צאת השבת/החג</div>
          <div class="countdown">{h ? fmtDuration(h.getTime() - t.getTime()) : '—'}</div>
          <div class="row wrap"><span>צאת: <b class="num">{fmtTime(h)}</b></span></div>
        </>
      ) : (
        <>
          <div class="muted">עד הדלקת הנרות ({c ? relDay(dayKey(c), dayKey(t)) : ''})</div>
          <div class="countdown">{c ? fmtDuration(c.getTime() - t.getTime()) : '—'}</div>
          <div class="row wrap" style={{ gap: 16 }}>
            <span>הדלקת נרות: <b class="num">{fmtTime(c)}</b></span>
            {h && <span>צאת: <b class="num">{fmtTime(h)}</b></span>}
          </div>
        </>
      )}
      <div class="faint">לפי {place.name} · {s.zmanim.candleMins ?? place.candleMins ?? 20} דק׳ לפני השקיעה</div>
      {h && <WeatherDays place={place} compact days={dayRange(placeDay(info.inside ? t : (c ?? t), place.tz), placeDay(h, place.tz))} />}
    </Card>
  );
}

const HOME_ZMANIM = ['alos', 'sunrise', 'shma', 'tfila', 'chatzot', 'minchaGedola', 'plag', 'sunset', 'tzeit'];
function ZmanimCard({ large }: { large: boolean }) {
  const s = settings.value, place = currentPlace.value, t = now.value;
  const list = computeZmanim(place, t, s.zmanim).filter(z => (large ? HOME_ZMANIM : ['sunrise', 'shma', 'sunset', 'tzeit']).includes(z.key));
  const nextIdx = list.findIndex(z => z.time && z.time.getTime() > t.getTime());
  return (
    <Card title={<><Icon name="sun" /> זמני היום</>} action={<a href="#/zmanim">הכול</a>}>
      <div class={large ? 'grid two' : ''} style={{ gap: 0 }}>
        {list.map((z, i) => (
          <div class={`zman ${z.time && z.time.getTime() < t.getTime() ? 'past' : ''} ${i === nextIdx ? 'next' : ''}`}>
            <span class="l">{z.label}</span><span class="time num">{fmtTime(z.time)}</span>
          </div>
        ))}
      </div>
      <PrayerChecks />
      <div class="faint" style={{ marginTop: 6 }}>{place.name} · {s.zmanim.dayHours === 'GRA' ? 'שיטת הגר״א' : 'שיטת מגן אברהם'}</div>
    </Card>
  );
}

function ParshaCard() {
  const s = settings.value, place = currentPlace.value, t = now.value;
  const sat = addDays(t, (6 - t.getDay() + 7) % 7);
  const r = jewishRange(t, addDays(sat, 7), place, s.zmanim);
  let parsha: string | undefined, haft: string | undefined, holidayShabbat: string | undefined;
  const d = r.get(dayKey(sat));
  if (d?.parsha) { parsha = d.parsha; haft = s.nusach === 'ashkenaz' ? d.haftara : ((d as any).haftaraSeph ?? d.haftara); }
  else holidayShabbat = d?.items.find(i => i.category === 'torah' || i.category === 'rabbinic')?.title;
  return (
    <Card title={<><Icon name="book" /> פרשת השבוע</>}>
      {parsha ? <div class="big">{parsha}</div> : <div class="big">{holidayShabbat ? `שבת ${holidayShabbat}` : '—'}</div>}
      {s.showHaftara && haft && <div class="muted small">הפטרה: <span class="ltr">{haftaraHe(haft)}</span> · {s.nusach === 'ashkenaz' ? 'אשכנז' : 'ספרד ועדות המזרח'}</div>}
      {(d as any)?.haftaraReason && <div class="faint">{(d as any).haftaraReason}</div>}
      <div class="faint">שבת {fmtGreg(sat, { year: false })}</div>
    </Card>
  );
}

function EventsCard({ ag, today, large }: { ag: Map<string, Instance[]>; today: string; large: boolean }) {
  const items: Instance[] = [];
  const t = now.value;
  for (const [day, arr] of [...ag.entries()].sort()) for (const i of arr) {
    if (i.kind !== 'event') continue;
    if (day === today && i.end && i.end.getTime() < t.getTime()) continue;
    items.push(i);
  }
  const show = items.slice(0, large ? 6 : 3);
  return (
    <Card title={<><Icon name="calendar" /> אירועים קרובים</>} action={<a href="#/calendar">ללוח</a>}>
      {show.length ? <div class="list">{show.map(i => (
        <a class="item" href={`#/event/${i.refId}?occ=${i.occurrence}`}>
          <span class="bar" style={{ background: i.color }} />
          <div class="grow"><div class="t ellipsis">{i.title || '(ללא כותרת)'}{i.files ? <span aria-label={`${i.files} קבצים מצורפים`}> 📎</span> : null}</div><div class="s">{relDay(i.day, today)} · {i.allDay ? 'כל היום' : <span class="num">{fmtTime(i.start, Intl.DateTimeFormat().resolvedOptions().timeZone)}</span>}{i.sub ? ` · ${i.sub}` : ''}</div></div>
        </a>
      ))}</div> : <Empty actions={[{ label: '+ אירוע', to: '/event/new' }]}>אין אירועים בשבועיים הקרובים</Empty>}
      <button class="btn secondary small" onClick={() => nav(`/event/new?date=${today}`)}><Icon name="add" size={18} /> אירוע חדש</button>
    </Card>
  );
}

function TasksCard({ today, large }: { today: string; large: boolean }) {
  const list = tasks.value.filter(t => !t.archived && !t.done && t.dueDate && t.dueDate <= today)
    .sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1) || b.priority - a.priority);
  const overdue = list.filter(t => t.dueDate < today).length;
  return (
    <Card title={<><Icon name="tasks" /> משימות להיום {overdue > 0 && <span class="badge danger">{overdue} באיחור</span>}</>} action={<a href="#/tasks">הכול</a>}>
      {list.length ? <div class="list">{list.slice(0, large ? 7 : 3).map(t => (
        <SwipeRow onRight={async () => { const { completeTask } = await import('./Tasks'); completeTask(t); }} onLeft={() => { saveTask({ ...t, dueDate: dayKey(addDays(now.value, 1)) }); showToast('נדחה למחר', 'ok'); }}>
        <div class="item">
          <button class="iconbtn" aria-label={`סמן כהושלם: ${t.title}`} onClick={async () => { const { completeTask } = await import('./Tasks'); completeTask(t); }}>
            <span style={{ width: 20, height: 20, borderRadius: 6, border: '2px solid var(--text-3)', display: 'block' }} />
          </button>
          <a class="grow" href={`#/task/${t.id}`} style={{ color: 'inherit', textDecoration: 'none' }}>
            <div class="t ellipsis">{t.title}</div>
            <div class="s">{t.dueDate < today ? <span class="badge danger">באיחור · {relDay(t.dueDate, today)}</span> : 'היום'}{t.dueTime && <> · <span class="num">{t.dueTime}</span></>} {t.priority >= 2 && <span class={`badge ${priorityClass(t.priority)}`}>{priorityLabel(t.priority)}</span>}</div>
          </a>
        </div>
        </SwipeRow>
      ))}</div> : <Empty>אין משימות פתוחות להיום 🎉</Empty>}
      {list.length > 0 && <div class="faint">החלקה ימינה – בוצע · שמאלה – למחר</div>}
      <button class="btn secondary small" onClick={() => nav(`/task/new?date=${today}`)}><Icon name="add" size={18} /> משימה חדשה</button>
    </Card>
  );
}

function SpecialCard({ today }: { today: string }) {
  const up = specials.value.filter(s => !s.archived && !s.disabled)
    .map(s => ({ s, o: nextOccurrence(s, today) }))
    .filter(x => x.o).sort((a, b) => a.o!.date.localeCompare(b.o!.date)).slice(0, 4);
  return (
    <Card title={<><Icon name="cake" /> ימים מיוחדים</>} action={<a href="#/special">הכול</a>}>
      {up.length ? <div class="list">{up.map(({ s, o }) => (
        <a class="item" href={`#/special/${s.id}`}>
          <span class="bar" style={{ background: s.kind === 'yahrzeit' ? '#6b7280' : s.kind === 'birthday' ? '#d0457a' : '#e0a400' }} />
          <div class="grow"><div class="t ellipsis">{s.kind === 'yahrzeit' ? 'אזכרה – ' : s.kind === 'birthday' ? 'יום הולדת – ' : s.kind === 'anniversary' ? 'יום נישואין – ' : ''}{s.name}</div>
            <div class="s">{relDay(o!.date, today)} · {formatHeb(o!.hd, false)}{s.kind === 'birthday' ? ` · יהיה בן/בת ${o!.years}` : s.kind === 'anniversary' ? ` · ${o!.years} שנים` : ''}</div></div>
          {s.kind !== 'yahrzeit' && o!.date <= dayKey(addDays(fromDayKey(today), 7)) && <button class="btn ghost small" aria-label={`כרטיס ברכה ל${s.name}`} onClick={e => { e.preventDefault(); nav(`/greeting/${s.id}`); }}>🎉 ברכה</button>}
        </a>
      ))}</div> : <Empty actions={[{ label: '+ יום הולדת / אזכרה', to: '/special/new' }, { label: 'ייבוא מאנשי הקשר', to: '/import-birthdays', secondary: true }]}>עדיין לא הוספת ימי הולדת, ימי נישואין או אזכרות.</Empty>}
    </Card>
  );
}

function LearningCard() {
  const s = settings.value, t = now.value, il = currentPlace.value.il;
  const items = s.learningPrograms.slice(0, 3).map(p => (p === 'psalms' && s.tehillimMode === 'weekly' ? weeklyTehillim(t) : learningFor(t, p, il))).filter(i => PROGRAMS.some(p => p.id === i.program.id) || i.program.id === 'psalmsweekly');
  return (
    <Card title={<><Icon name="book" /> לימוד יומי</>} action={<a href="#/learning">הכול</a>}>
      {items.map(i => (
        <div class="item" style={{ minHeight: 40 }}>
          <div class="grow"><div class="s">{i.program.name}</div><div class="t">{i.title}</div></div>
          {i.url && <a class="btn ghost small" href={i.url} target="_blank" rel="noopener">ללימוד</a>}
        </div>
      ))}
    </Card>
  );
}

function HolidaysCard() {
  const s = settings.value, place = currentPlace.value, t = now.value;
  const r = jewishRange(t, addDays(t, 60), place, s.zmanim);
  const list: { day: string; title: string; desc: string }[] = [];
  for (const [day, v] of [...r.entries()].sort()) for (const i of v.items) {
    if (['torah', 'rabbinic', 'fast', 'modern', 'roshchodesh', 'special'].includes(i.category) && !list.some(x => x.desc === i.desc)) list.push({ day, title: i.title, desc: i.desc });
  }
  return (
    <Card title={<><Icon name="star" /> מועדים קרובים</>} action={<a href="#/holidays">הכול</a>}>
      {list.length ? <div class="list">{list.slice(0, 4).map(h => (
        <a class="item" href={`#/holiday/${encodeURIComponent(h.desc)}?date=${h.day}`}><div class="grow"><div class="t">{h.title}</div><div class="s">{relDay(h.day, dayKey(t))} · {fmtGreg(new Date(h.day + 'T12:00'), { year: false, weekday: true })}</div></div></a>
      ))}</div> : <Empty>אין מועדים בחודשיים הקרובים</Empty>}
    </Card>
  );
}

function Shortcuts() {
  const today = dayKey(now.value);
  const sc = [
    { ic: 'calendar', l: 'אירוע', to: `/event/new?date=${today}` }, { ic: 'tasks', l: 'משימה', to: `/task/new?date=${today}` },
    { ic: 'search', l: 'חיפוש', to: '/search' }, { ic: 'swap', l: 'ממיר', to: '/converter' },
    { ic: 'compass', l: 'מצפן', to: '/compass' }, { ic: 'cake', l: 'יום מיוחד', to: '/special/new' },
    { ic: 'book', l: 'לימוד', to: '/learning' }, { ic: 'sun', l: 'זמנים', to: '/zmanim' },
  ];
  return (
    <Card title="קיצורי דרך">
      <div class="shortcuts">{sc.map(x => <a class="shortcut" href={'#' + x.to}><span class="ic"><Icon name={x.ic} /></span>{x.l}</a>)}</div>
    </Card>
  );
}

function HomeEditor({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = settings.value, home = s.home;
  const update = (h: HomeWidget[]) => saveSettings({ home: h });
  const move = (i: number, d: number) => {
    const j = i + d; if (j < 0 || j >= home.length) return;
    const h = [...home]; [h[i], h[j]] = [h[j], h[i]]; update(h);
  };
  return (
    <Sheet open={open} onClose={onClose} title="התאמת מסך הבית">
      <Toggle label="מסך בית קצר" hint="למעלה: מה עכשיו, מה שרלוונטי היום ושני הכרטיסים הראשונים. השאר נפתח בכפתור." checked={s.homeShort} onChange={v => saveSettings({ homeShort: v })} />
      <p class="faint">בחר אילו רכיבים יוצגו, באיזה סדר ובאיזה גודל.</p>
      <div class="list">
        {home.map((w, i) => (
          <div class="item">
            <div class="col" style={{ gap: 0 }}>
              <button class="iconbtn" aria-label="הזז למעלה" onClick={() => move(i, -1)} disabled={i === 0} style={{ height: 28, transform: 'rotate(90deg)' }}><Icon name="back" size={18} /></button>
              <button class="iconbtn" aria-label="הזז למטה" onClick={() => move(i, 1)} disabled={i === home.length - 1} style={{ height: 28, transform: 'rotate(-90deg)' }}><Icon name="back" size={18} /></button>
            </div>
            <div class="grow">
              <Toggle label={WIDGET_NAMES[w.id]} checked={w.visible} onChange={v => update(home.map(x => x.id === w.id ? { ...x, visible: v } : x))} />
            </div>
            <button class="chip" aria-label="גודל" onClick={() => update(home.map(x => x.id === w.id ? { ...x, size: x.size === 'large' ? 'small' : 'large' } : x))}>{w.size === 'large' ? 'רחב' : 'צר'}</button>
          </div>
        ))}
      </div>
      <button class="btn block" onClick={onClose}>סיום</button>
    </Sheet>
  );
}


function readDay() { readDayAloud(); }

/** "Now": the next time of the day, the next event and the most urgent task, in one card. */
function NowCard({ ag, today }: { ag: Map<string, Instance[]>; today: string }) {
  useTick(15000);
  const s = settings.value, place = currentPlace.value, t = new Date();
  const list = upcomingMoments(t, place, s.zmanim, s.shulTimes, s.shulName);
  const m = list[0];
  const ms = m ? m.time.getTime() - t.getTime() : 0;
  const mins = Math.round(ms / 60000);
  const cd = mins < 60 ? `${mins} דק׳` : mins < 24 * 60 ? `${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, '0')}` : fmtDuration(ms);
  const urgent = !!m && m.kind === 'deadline' && mins <= 30;
  const second = m && (list.find(x => x !== m && x.kind !== 'zman') ?? list[1]);
  // the next timed event of today or tomorrow, or the one going on
  const ev = [today, dayKey(addDays(fromDayKey(today), 1))].flatMap(d => ag.get(d) ?? [])
    .filter(i => i.kind === 'event' && !i.allDay && i.start && (i.end ?? i.start) > t).sort((a, b) => a.start!.getTime() - b.start!.getTime())[0];
  const on = !!ev && ev.start! <= t;
  const due = tasks.value.filter(x => !x.archived && !x.done && x.dueDate && x.dueDate <= today)
    .sort((a, b) => b.priority - a.priority || (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0) || (a.dueTime || '99').localeCompare(b.dueTime || '99'));
  const task = due[0];
  if (!m && !ev && !task) return null;
  return (
    <section class={`now-card ${urgent ? 'urgent' : m?.kind === 'shabbat' ? 'shabbat' : ''}`} aria-label="מה עכשיו" data-now>
      {m && <a class="now-row" href="#/zmanim" data-now-zman>
        <Icon name={m.kind === 'shabbat' ? 'candle' : m.kind === 'shul' ? 'shul' : 'clock'} />
        <div class="grow">
          <div class="big">{m.label} {mins < 60 ? '' : <>ב-<span class="num">{fmtTime(m.time)}</span></>}</div>
          {second && <div class="sub">אחר כך: {second.label} <span class="num">{fmtTime(second.time)}</span></div>}
        </div>
        <div class="cd">{mins < 60 ? <span>בעוד {cd}</span> : <span class="small">בעוד {cd}</span>}</div>
      </a>}
      {ev && <a class="now-row" href={`#/event/${ev.refId}?occ=${ev.occurrence}`} data-now-event>
        <Icon name="calendar" />
        <div class="grow"><div class="t ellipsis">{ev.title || '(ללא כותרת)'}</div>
          <div class="sub">{on ? 'עכשיו' : relDay(ev.day, today)} · <span class="num">{fmtTime(ev.start, deviceTz)}{ev.end ? `–${fmtTime(ev.end, deviceTz)}` : ''}</span></div></div>
      </a>}
      {task && <a class="now-row" href={`#/task/${task.id}`} data-now-task>
        <Icon name="tasks" />
        <div class="grow"><div class="t ellipsis">{task.title}</div>
          <div class="sub">{task.dueDate < today ? `באיחור · ${relDay(task.dueDate, today)}` : `להיום${task.dueTime ? ` · ${task.dueTime}` : ''}`}{due.length > 1 ? due.length === 2 ? ' · ועוד משימה' : ` · ועוד ${due.length - 1} משימות` : ''}</div></div>
      </a>}
    </section>
  );
}

function OmerCard() {
  const s = settings.value, place = currentPlace.value, t = now.value;
  const ss = getSunset(place, t, s.zmanim);
  const after = !!(ss && t.getTime() >= ss.getTime());
  const counted = (k: string) => learningLog.value.some(l => l.program === 'omer' && l.date === k && l.done);
  const st = omerStatus(t, after, counted);
  if (!st.todayN && !st.tonightN) return null;
  const mark = (k: string) => setLearningDone('omer', k, true);
  return (
    <Card class="accent" title="ספירת העומר">
      {st.tonightN ? (
        <>
          <div class="faint">הלילה – {st.tonightN} לעומר · לספור אחרי צאת הכוכבים{st.missedWholeDay ? ' · בלי ברכה (החסרת יום שלם)' : ''}</div>
          <OmerTextBlock n={st.tonightN} withBracha={!st.missedWholeDay} />
          <button class={`btn small ${st.tonightCounted ? '' : 'secondary'}`} style={{ marginTop: 8 }} onClick={() => mark(st.tonightKey)} disabled={st.tonightCounted}>{st.tonightCounted ? '✓ ספרתי' : 'סימון: ספרתי'}</button>
        </>
      ) : (
        <>
          <div class="muted small">היום {st.todayN} לעומר · {omerSefirah(st.todayN)}</div>
          {!st.todayCounted ? (
            <>
              <div class="banner danger" style={{ marginTop: 6 }}>לא סומן שספרת אמש. אם שכחת – ספור עכשיו, ביום, <b>בלי ברכה</b>, ותמשיך בלילות הבאים בברכה.</div>
              <OmerTextBlock n={st.todayN} withBracha={false} />
              <button class="btn small secondary" onClick={() => mark(st.todayKey)}>ספרתי (בלי ברכה)</button>
            </>
          ) : <div class="faint">✓ נספר. הספירה הבאה הלילה אחרי צאת הכוכבים.</div>}
        </>
      )}
      {st.missedWholeDay && <p class="faint">לפי הסימונים החסרת יום שלם – רוב הפוסקים: ממשיכים לספור בלי ברכה. מומלץ לשאול רב.</p>}
    </Card>
  );
}

function PrepCard() {
  const s = settings.value, place = currentPlace.value, t = now.value;
  const items = holidayPrep(t, 14, place, s.zmanim);
  if (!items.length) return null;
  const doneKey = (id: string) => learningLog.value.some(l => l.program === 'prep:' + id && l.done);
  const holidays = [...new Set(items.map(i => i.holiday))].join(' · ');
  const today = dayKey(t);
  return (
    <Card title={<>✡ הכנות: {holidays}</>} action={<button class="btn ghost small" onClick={async () => {
      let n = 0;
      for (const i of items.filter(i => !doneKey(i.id))) {
        if (tasks.value.some(x => x.title === i.title && x.dueDate === i.due)) continue;
        await saveTask(newTask({ title: i.title, dueDate: i.due, dueTime: i.time ? fmtTime(i.time) : '', notes: i.note ?? '', priority: 2, listId: 'home' }));
        n++;
      }
      showToast(n ? `נוספו ${n} משימות` : 'כל ההכנות כבר ברשימת המשימות', 'ok');
    }}>הוספה למשימות</button>}>
      <div class="list">{items.map(i => {
        const d = doneKey(i.id);
        return (
          <label class={`item ${d ? 'done' : ''}`} style={{ cursor: 'pointer' }}>
            <input type="checkbox" checked={d} onChange={e => setLearningDone('prep:' + i.id, i.due, (e.target as HTMLInputElement).checked)} style={{ width: 20, height: 20 }} />
            <div class="grow"><div class="t">{i.title}</div><div class="s">{relDay(i.due, today)}{i.time ? ` · ${fmtTime(i.time)}` : ''}{i.note ? ` · ${i.note}` : ''}</div></div>
          </label>
        );
      })}</div>
    </Card>
  );
}

function ShulCard() {
  const s = settings.value, place = currentPlace.value, t = now.value;
  if (!s.shulTimes.length) return null;
  const todayT = shulTimesFor(t, s.shulTimes, place, s.zmanim);
  const tom = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1, 12);
  const list = todayT.filter(x => x.time > t);
  const show = list.length ? list : shulTimesFor(tom, s.shulTimes, place, s.zmanim);
  return (
    <Card title={<><Icon name="shul" /> {s.shulName || 'בית הכנסת'}{list.length ? '' : ' – מחר'}</>} action={<a href="#/settings/shul">עריכה</a>}>
      {show.length ? show.map(x => <div class="zman"><span>{x.name}</span><span class="time num">{fmtTime(x.time)}</span></div>) : <Empty actions={[{ label: 'הגדרת זמני בית הכנסת', to: '/settings/shul' }]}>אין תפילות מוגדרות</Empty>}
    </Card>
  );
}

/** "Did I pray yet?" – shown with the zmanim when prayer reminders are on, until the latest time for Shacharit. */
function PrayerChecks() {
  const s = settings.value, pr = s.notifications.prayer, t = now.value, k = dayKey(t);
  if (!pr || (!pr.shma && !pr.tfila)) return null;
  const z = computeZmanim(currentPlace.value, t, s.zmanim);
  const items = ([['shma', 'קריאת שמע'], ['tfila', 'שחרית']] as const).filter(([id]) => pr[id]).map(([id, label]) => ({ id, label, deadline: z.find(x => x.key === id)?.time }));
  if (!items.some(i => i.deadline && i.deadline.getTime() > t.getTime())) return null;
  const done = s.prayerDone?.[k] ?? [];
  return (
    <div class="chips" style={{ marginTop: 8 }}>
      {items.map(i => <button class="chip" aria-pressed={done.includes(i.id)} onClick={() => markPrayer(k, i.id, !done.includes(i.id))}>{done.includes(i.id) ? '✓' : '☐'} {i.label}{i.deadline ? ` עד ${fmtTime(i.deadline)}` : ''}</button>)}
    </div>
  );
}

/** Saturday (or Yom Tov) night after havdalah, until 10:00 the next morning. */
function isMotzeiShabbat(t: Date): boolean {
  const s = settings.value, place = currentPlace.value;
  const r = jewishRange(addDays(t, -1), t, place, s.zmanim);
  const hav = [...r.values()].flatMap(v => v.items).filter(i => i.timeKind === 'havdalah' && i.time && i.time.getTime() <= t.getTime()).pop();
  if (!hav?.time) return false;
  const until = new Date(hav.time); until.setDate(until.getDate() + 1); until.setHours(10, 0, 0, 0);
  return t.getTime() < until.getTime();
}

/** Friday / Erev Yom Tov from midday until candle lighting: times, parsha, shul Mincha and the personal checklist. */
function ErevShabbatCard() {
  useTick(30000);
  const s = settings.value, place = currentPlace.value, t = now.value, k = dayKey(t);
  const [edit, setEdit] = useState(false);
  const [draft, setDraft] = useState('');
  const r = jewishRange(t, addDays(t, 1), place, s.zmanim);
  const candles = r.get(k)?.items.find(i => i.timeKind === 'candles' && i.time)?.time;
  if (!candles || t.getHours() < 12 || t.getTime() > candles.getTime()) return null;
  const tomorrow = r.get(dayKey(addDays(t, 1)));
  const isShabbat = t.getDay() === 5;
  const haft = tomorrow?.haftara ? haftaraHe(s.nusach === 'ashkenaz' ? tomorrow.haftara : ((tomorrow as any).haftaraSeph ?? tomorrow.haftara)) : '';
  const shul = shulTimesFor(t, s.shulTimes, place, s.zmanim).filter(x => x.time.getTime() > t.getTime());
  const done = s.checklistDone?.[k] ?? [];
  const toggle = (id: string) => {
    const next = done.includes(id) ? done.filter(x => x !== id) : [...done, id];
    const keep = Object.fromEntries(Object.entries({ ...(s.checklistDone ?? {}), [k]: next }).filter(([d]) => d >= dayKey(addDays(t, -14))));
    saveSettings({ checklistDone: keep });
  };
  const list = s.shabbatChecklist ?? [];
  const left = list.filter(c => !done.includes(c.id)).length;
  return (
    <Card class="shabbat" title={<><Icon name="candle" /> {isShabbat ? 'ערב שבת' : 'ערב חג'}</>} action={<button class="btn ghost small" onClick={() => setEdit(true)}>עריכת רשימה</button>}>
      <div class="row between">
        <div><div class="muted small">הדלקת נרות</div><div class="big num">{fmtTime(candles)}</div></div>
        <div class="center"><div class="muted small">נותרו</div><div class="bold num">{fmtDuration(candles.getTime() - t.getTime())}</div></div>
      </div>
      {tomorrow?.parsha && <div style={{ marginTop: 6 }}>פרשת {tomorrow.parsha.replace(/^פרשת /, '')}{haft && s.showHaftara ? <span class="muted small"> · הפטרה: <span class="ltr">{haft}</span></span> : null}</div>}
      {shul.length > 0 && <div class="muted small" style={{ marginTop: 4 }}>{shul.map(x => `${x.name} ${fmtTime(x.time)}`).join(' · ')}{s.shulName ? ` · ${s.shulName}` : ''}</div>}
      {list.length > 0 && <>
        <div class="lbl" style={{ marginTop: 10 }}>הכנות {left ? `(נותרו ${left})` : '– הכול מוכן ✓'}</div>
        <div class="list">{list.map(c => (
          <button class={`item ${done.includes(c.id) ? 'done' : ''}`} onClick={() => toggle(c.id)} aria-pressed={done.includes(c.id)}>
            <span class="check">{done.includes(c.id) ? '✓' : ''}</span><div class="grow"><div class="t">{c.text}</div></div>
          </button>))}</div>
      </>}
      <Sheet open={edit} onClose={() => setEdit(false)} title="רשימת הכנות לשבת">
        <div class="list">{list.map(c => (
          <div class="item"><div class="grow"><div class="t">{c.text}</div></div>
            <button class="iconbtn" aria-label={`מחיקת ${c.text}`} onClick={() => saveSettingsUndoable({ shabbatChecklist: list.filter(x => x.id !== c.id) }, 'הוסר מהרשימה')}><Icon name="delete" size={18} /></button></div>))}</div>
        <div class="row" style={{ marginTop: 8 }}>
          <input class="input grow" value={draft} placeholder="פריט חדש, לדוגמה: לשים מגבות נקיות" onInput={e => setDraft((e.target as HTMLInputElement).value)}
            onKeyDown={e => { if (e.key === 'Enter' && draft.trim()) { saveSettings({ shabbatChecklist: [...list, { id: 'c' + Date.now(), text: draft.trim() }] }); setDraft(''); } }} />
          <button class="btn" disabled={!draft.trim()} onClick={() => { saveSettings({ shabbatChecklist: [...list, { id: 'c' + Date.now(), text: draft.trim() }] }); setDraft(''); }}>הוספה</button>
        </div>
        <p class="faint">הרשימה מוצגת בבית מהצהריים בערב שבת ובערב חג, ותזכורת עם הפריטים שנותרו נשלחת בצהריים (אפשר לכבות בהגדרות ההתראות).</p>
      </Sheet>
    </Card>
  );
}

/** Motzei Shabbat: the coming week at a glance. */
function WeekAheadCard() {
  const s = settings.value, place = currentPlace.value, t = now.value;
  const from = dayKey(t.getHours() >= 12 ? addDays(t, 1) : t);
  const to = dayKey(addDays(fromDayKey(from), 6));
  const ag = useMemo(() => agenda({ events: events.value, tasks: tasks.value, specials: specials.value, categories: categories.value, settings: s, place, today: dayKey(t) }, from, to),
    [events.value, tasks.value, specials.value, s, place.id, from]);
  const days = [...ag.keys()].filter(k => k >= from && k <= to).sort();
  const personalCount = days.reduce((n, k) => n + (ag.get(k) ?? []).filter(i => i.kind !== 'jewish' && i.kind !== 'times').length, 0);
  const next = nextShabbatTimes(addDays(fromDayKey(from), 1), place, s.zmanim);
  return (
    <Card title={<><Icon name="calendar" /> השבוע הבא</>} action={<a href="#/calendar">ללוח</a>}>
      <div class="muted small">{personalCount ? `${personalCount} אירועים, משימות וימים מיוחדים` : 'שבוע פנוי – אין אירועים אישיים'}{next.nextCandles?.time ? ` · הדלקת נרות בשישי ${fmtTime(next.nextCandles.time)}` : ''}</div>
      <div class="list" style={{ marginTop: 6 }}>{days.map(k => {
        const items = (ag.get(k) ?? []).filter(i => i.kind !== 'times' && !(i.kind === 'jewish' && i.jewish?.category === 'omer'));
        if (!items.length) return null;
        return (
          <a class="item" href={`#/calendar?date=${k}`}>
            <div class="grow"><div class="t">{relDay(k, dayKey(t))} · {fmtGreg(fromDayKey(k), { weekday: true })}</div>
              <div class="s">{items.slice(0, 4).map(i => i.title).join(' · ')}{items.length > 4 ? ` ועוד ${items.length - 4}` : ''}</div></div>
          </a>);
      })}</div>
    </Card>
  );
}

/** Kiddush Levana: shown while the window is open and it was not marked as said. */
function LevanaCard() {
  const s = settings.value, t = now.value, hd = new HDate(t);
  const l = levana(hd, s.levana.startDays, s.levana.endRule);
  const k = levanaKey(hd);
  if (t < l.start || t > l.end || s.levanaDone?.[k]) return null;
  const left = l.end.getTime() - t.getTime();
  return (
    <Card title={<>🌙 ברכת הלבנה</>} action={<a href="#/levana">פרטים</a>}>
      <div>אפשר לברך עד <b>{l.end.toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'numeric' })} {fmtTime(l.end)}</b>{left < 2 * 864e5 ? <span class="badge danger" style={{ marginInlineStart: 6 }}>מתקרב הסוף</span> : null}</div>
      <div class="row" style={{ marginTop: 8 }}><button class="btn secondary small" onClick={() => saveSettings({ levanaDone: { ...(s.levanaDone ?? {}), [k]: true } })}>✓ בירכתי</button></div>
    </Card>
  );
}

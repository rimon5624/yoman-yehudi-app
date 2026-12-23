import { ShareMenu } from '../ui/ShareMenu';
import type { ShareDoc } from '../services/exportDoc';
// Shabbat / holiday planner: guests, menu per meal, shopping list, preparation tasks (with who does what).
import { useState } from 'preact/hooks';
import { settings, saveSettings, saveSettingsUndoable, currentPlace, now, uid, saveTask, newTask, tasks, showToast } from '../data/store';
import { TopBar, Card, Empty, Seg, parseRoute, route, nav } from '../ui/ui';
import { MemberChips } from './Family';
import { WeatherDays } from '../ui/Weather';
import { dayRange, placeDay } from '../engine/holyCheck';
import { holyWindows } from '../engine/trip';
import { holidayPrep } from '../engine/prep';
import { jewishDay } from '../engine/jewish';
import { dayKey, addDays, fromDayKey } from '../engine/hebrew';
import { shareText } from '../services/share';
import type { MealPlan } from '../data/types';

const MEALS: [string, string][] = [['night', 'סעודת ליל'], ['day', 'סעודת היום'], ['third', 'סעודה שלישית'], ['other', 'אחר']];
const empty = (): MealPlan => ({ guests: [], menu: [], shopping: [], todo: [], notes: '' });

/** Upcoming Shabbatot / Yamim Tovim at the current place: [candle-lighting day, title, start, end]. */
export function upcomingOccasions(from = new Date(), weeks = 8) {
  const place = currentPlace.value, zs = settings.value.zmanim;
  return holyWindows(place, from, addDays(from, weeks * 7), zs).filter(([, b]) => b.getTime() > from.getTime()).map(([a, b]) => {
    const day = dayKey(a);
    const next = jewishDay(addDays(a, 1), place, zs).items;
    const yt = next.find(i => i.yomTov), parsha = next.find(i => i.category === 'parsha'), other = next.find(i => i.chag && !i.yomTov);
    const name = yt ? yt.title : parsha ? `שבת ${parsha.title}${other ? ` · ${other.title}` : ''}` : 'שבת';
    return { day, title: name, start: a, end: b };
  });
}

export function PlannerScreen() {
  const { query } = parseRoute(route.value);
  const occ = upcomingOccasions(now.value);
  const day = query.d ?? occ[0]?.day;
  const [meal, setMeal] = useState('night');
  const [inp, setInp] = useState({ guest: '', menu: '', shop: '', todo: '' });
  const s = settings.value;
  if (!day) return <div class="screen"><TopBar title="תכנון שבת וחג" backTo={true} /><Card><Empty>לא נמצאה שבת קרובה.</Empty></Card></div>;
  const p = s.planners?.[day] ?? empty();
  const cur = occ.find(o => o.day === day);
  const save = (np: Partial<MealPlan>, undoMsg?: string) => {
    // keep only current and future plans (older ones are dropped)
    const keep = Object.fromEntries(Object.entries(s.planners ?? {}).filter(([k]) => k >= dayKey(addDays(now.value, -2))));
    const patch = { planners: { ...keep, [day]: { ...p, ...np } } };
    if (undoMsg) saveSettingsUndoable(patch, undoMsg); else saveSettings(patch);
  };
  const add = (k: keyof typeof inp, fn: (v: string) => void) => { const v = inp[k].trim(); if (!v) return; fn(v); setInp({ ...inp, [k]: '' }); };
  const prep = holidayPrep(addDays(fromDayKey(day), -7), 9, currentPlace.value, s.zmanim).filter(i => i.due <= day && i.due >= dayKey(addDays(fromDayKey(day), -7)));
  const guests = p.guests.reduce((a, g) => a + g.count, 0);
  const fam = s.family ?? [];
  const who = (id: string) => fam.find(m => m.id === id)?.name;
  const toTask = async (it: MealPlan['todo'][number]) => {
    const t = newTask({ title: it.text, dueDate: day, listId: 'home' }); t.assignee = it.who || undefined;
    await saveTask(t);
    save({ todo: p.todo.map(x => x.id === it.id ? { ...x, taskId: t.id } : x) });
    showToast('נוספה משימה ליום ' + new Date(fromDayKey(day)).toLocaleDateString('he-IL', { weekday: 'long' }), 'ok');
  };
  const planDoc = (): ShareDoc => ({
    title: `תכנון ${cur?.title ?? 'שבת'}`, fileBase: `planner-${day}`,
    subtitle: `${new Date(fromDayKey(day)).toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}${guests ? ` · ${guests} אורחים` : ''}`,
    sections: [
      { heading: 'אורחים', columns: ['שם', 'מספר אנשים'], rows: [...p.guests.map(g => [g.name, String(g.count)]), ...(p.guests.length > 1 ? [['סה״כ', String(guests)]] : [])] },
      { heading: 'תפריט', columns: ['סעודה', 'מנה'], rows: MEALS.flatMap(([k, l]) => p.menu.filter(m => m.meal === k).map(m => [l, m.text])) },
      { heading: 'קניות', columns: ['פריט', 'נקנה'], rows: p.shopping.map(x => [x.text, x.done ? '✓' : '']) },
      { heading: 'מטלות', columns: ['מטלה', 'אחראי', 'בוצע'], rows: p.todo.map(x => [x.text, who(x.who) ?? '', (x.taskId ? tasks.value.find(t => t.id === x.taskId)?.done : x.done) ? '✓' : '']) },
      ...(p.notes.trim() ? [{ heading: 'הערות', rows: [[p.notes]] }] : []),
    ], footer: 'נוצר ביומן יהודי',
  });
  const shareList = () => shareText(`קניות – ${cur?.title ?? ''}`, [`קניות ל${cur?.title ?? 'שבת'}:`, ...p.shopping.filter(x => !x.done).map(x => '• ' + x.text)].join('\n'));
  return (
    <div class="screen">
      <TopBar title="תכנון שבת וחג" actions={<ShareMenu doc={planDoc} />} sub={cur ? `${cur.title} · ${new Date(fromDayKey(day)).toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' })}` : day} backTo={true} />
      <div class="chips" style={{ margin: '6px 0' }}>{occ.slice(0, 6).map(o => <button class="chip" aria-pressed={o.day === day} onClick={() => nav(`/planner?d=${o.day}`, true)}>{o.title}{s.planners?.[o.day] ? ' •' : ''}</button>)}</div>
      {cur && <Card title="מזג אוויר"><WeatherDays place={currentPlace.value} days={dayRange(placeDay(cur.start, currentPlace.value.tz), placeDay(cur.end, currentPlace.value.tz))} /></Card>}

      <Card title={`אורחים (${guests})`}>
        {p.guests.map(g => <div class="row"><span class="grow">{g.name}</span>
          <input class="input" type="number" min={1} max={30} style={{ flex: '0 0 72px', width: 72 }} value={g.count} aria-label={`מספר אנשים ${g.name}`} onInput={e => save({ guests: p.guests.map(x => x.id === g.id ? { ...x, count: Math.max(1, +(e.target as HTMLInputElement).value || 1) } : x) })} />
          <button class="iconbtn" aria-label="הסרה" onClick={() => save({ guests: p.guests.filter(x => x.id !== g.id) }, `"${g.name}" הוסר`)}>✕</button></div>)}
        <div class="row"><input class="input grow" placeholder="שם המשפחה / האורח" value={inp.guest} onInput={e => setInp({ ...inp, guest: (e.target as HTMLInputElement).value })} onKeyDown={e => e.key === 'Enter' && add('guest', v => save({ guests: [...p.guests, { id: uid(), name: v, count: 1 }] }))} />
          <button class="btn small" onClick={() => add('guest', v => save({ guests: [...p.guests, { id: uid(), name: v, count: 1 }] }))}>הוספה</button></div>
      </Card>

      <Card title="תפריט">
        <Seg value={meal} onChange={setMeal} options={MEALS} />
        {p.menu.filter(m => m.meal === meal).map(m => <div class="row"><span class="grow">{m.text}</span>
          <button class="btn ghost small" onClick={() => save({ shopping: [...p.shopping, { id: uid(), text: m.text, done: false }] })}>לקניות</button>
          <button class="iconbtn" aria-label="הסרה" onClick={() => save({ menu: p.menu.filter(x => x.id !== m.id) }, 'המנה הוסרה')}>✕</button></div>)}
        <div class="row"><input class="input grow" placeholder="מנה, למשל: חלות, דג, צ׳ולנט" value={inp.menu} onInput={e => setInp({ ...inp, menu: (e.target as HTMLInputElement).value })} onKeyDown={e => e.key === 'Enter' && add('menu', v => save({ menu: [...p.menu, { id: uid(), meal, text: v }] }))} />
          <button class="btn small" onClick={() => add('menu', v => save({ menu: [...p.menu, { id: uid(), meal, text: v }] }))}>הוספה</button></div>
      </Card>

      <Card title={`קניות (${p.shopping.filter(x => !x.done).length})`} action={p.shopping.length ? <button class="btn ghost small" onClick={shareList}>שיתוף</button> : undefined}>
        {p.shopping.map(x => <label class="row check"><input type="checkbox" checked={x.done} onChange={() => save({ shopping: p.shopping.map(y => y.id === x.id ? { ...y, done: !y.done } : y) })} /><span class={`grow ${x.done ? 'done' : ''}`}>{x.text}</span>
          <button class="iconbtn" aria-label="הסרה" onClick={() => save({ shopping: p.shopping.filter(y => y.id !== x.id) }, 'הפריט הוסר')}>✕</button></label>)}
        <div class="row"><input class="input grow" placeholder="פריט" value={inp.shop} onInput={e => setInp({ ...inp, shop: (e.target as HTMLInputElement).value })} onKeyDown={e => e.key === 'Enter' && add('shop', v => save({ shopping: [...p.shopping, { id: uid(), text: v, done: false }] }))} />
          <button class="btn small" onClick={() => add('shop', v => save({ shopping: [...p.shopping, { id: uid(), text: v, done: false }] }))}>הוספה</button></div>
      </Card>

      <Card title="מטלות הכנה">
        {p.todo.map(x => {
          const linked = x.taskId ? tasks.value.find(t => t.id === x.taskId) : undefined;
          const done = linked ? linked.done : x.done;
          return <div class="row check"><input type="checkbox" checked={done} disabled={!!linked} onChange={() => save({ todo: p.todo.map(y => y.id === x.id ? { ...y, done: !y.done } : y) })} />
            <span class={`grow ${done ? 'done' : ''}`}>{x.text}{x.who ? ` · ${who(x.who) ?? ''}` : ''}</span>
            {!linked && <button class="btn ghost small" onClick={() => toTask(x)}>למשימות</button>}
            <button class="iconbtn" aria-label="הסרה" onClick={() => save({ todo: p.todo.filter(y => y.id !== x.id) }, 'המטלה הוסרה')}>✕</button></div>;
        })}
        <div class="row"><input class="input grow" placeholder="מטלה, למשל: לערוך שולחן" value={inp.todo} onInput={e => setInp({ ...inp, todo: (e.target as HTMLInputElement).value })} onKeyDown={e => e.key === 'Enter' && add('todo', v => save({ todo: [...p.todo, { id: uid(), text: v, who: '', done: false }] }))} />
          <button class="btn small" onClick={() => add('todo', v => save({ todo: [...p.todo, { id: uid(), text: v, who: '', done: false }] }))}>הוספה</button></div>
        {fam.length > 0 && p.todo.length > 0 && <><div class="faint small" style={{ marginTop: 6 }}>מי אחראי על המטלה האחרונה:</div>
          <MemberChips single value={p.todo[p.todo.length - 1].who ? [p.todo[p.todo.length - 1].who] : []} onChange={v => save({ todo: p.todo.map((y, i) => i === p.todo.length - 1 ? { ...y, who: v[0] ?? '' } : y) })} /></>}
      </Card>

      {prep.length > 0 && <Card title="הכנות לחג (מהלוח)">
        {prep.map(i => <div class="row"><span class="grow">{i.title}</span><span class="faint small">{new Date(fromDayKey(i.due)).toLocaleDateString('he-IL', { weekday: 'short' })}</span></div>)}
      </Card>}
      <Card title="הערות"><textarea class="input" aria-label="הערות" value={p.notes} onInput={e => save({ notes: (e.target as HTMLTextAreaElement).value })} /></Card>
    </div>
  );
}

// "When am I free?" – free windows in the coming days, between personal timed events, inside the user's hours.
import { useMemo } from 'preact/hooks';
import { HDate } from '@hebcal/core';
import { settings, saveSettings, events, tasks, specials, categories, currentPlace, now } from '../data/store';
import { agenda } from '../data/agenda';
import { jewishRange } from '../engine/jewish';
import { freeGaps, fmtMin, type Interval } from '../engine/free';
import { dayKey, addDays, fromDayKey, formatHeb } from '../engine/hebrew';
import { TopBar, Card, Field, Toggle, Select, fmtGreg, nav, relDay, Empty } from '../ui/ui';

const minsOf = (d: Date, day: Date) => Math.round((d.getTime() - day.getTime()) / 60000);

export function FreeScreen() {
  const s = settings.value, fs = s.freeSlots, place = currentPlace.value, t = now.value;
  const today = dayKey(t);
  const set = (p: Partial<typeof fs>) => saveSettings({ freeSlots: { ...fs, ...p } });
  const days = useMemo(() => {
    const from = today, to = dayKey(addDays(t, fs.days - 1));
    const ag = agenda({ events: events.value, tasks: tasks.value, specials: specials.value, categories: categories.value, settings: s, place, today }, from, to);
    const jr = jewishRange(fromDayKey(from), fromDayKey(to), place, s.zmanim);
    const out: { day: string; slots: Interval[]; note?: string }[] = [];
    for (let i = 0; i < fs.days; i++) {
      const k = dayKey(addDays(t, i)), d0 = fromDayKey(k); d0.setHours(0, 0, 0, 0);
      const j = jr.get(k);
      if (fs.skipShabbat && (d0.getDay() === 6 || j?.yomTov)) { out.push({ day: k, slots: [], note: d0.getDay() === 6 ? 'שבת' : 'יום טוב' }); continue; }
      const busy: Interval[] = (ag.get(k) ?? []).filter(x => x.kind === 'event' && !x.allDay && x.start).map(x => ({ start: minsOf(x.start!, d0), end: minsOf(x.end ?? new Date(x.start!.getTime() + 3600000), d0) }));
      const candles = fs.skipShabbat ? j?.items.find(x => x.timeKind === 'candles')?.time : undefined;
      const notAfter = candles ? minsOf(candles, d0) - 30 : 24 * 60;
      const notBefore = i === 0 ? Math.ceil((t.getHours() * 60 + t.getMinutes()) / 15) * 15 : 0;
      out.push({ day: k, slots: freeGaps(busy, fs, fs.minMins, notBefore, notAfter), note: candles ? `עד חצי שעה לפני הדלקת נרות` : undefined });
    }
    return out;
  }, [events.value, s, place.id, today, Math.floor(t.getTime() / 900000)]);
  const durLabel = (m: number) => { const h = Math.floor(m / 60), r = m % 60; const hs = h === 1 ? 'שעה' : h === 2 ? 'שעתיים' : `${h} שעות`; return h ? `${hs}${r ? ` ו-${r} דקות` : ''}` : `${m} דקות`; };
  return (
    <div class="screen">
      <TopBar title="מתי אני פנוי?" sub="חלונות פנויים בין האירועים שלך" backTo={true} />
      <Card title="הגדרות חיפוש">
        <div class="row wrap">
          <Field label="משעה"><input class="input" type="time" value={fs.from} onInput={e => set({ from: (e.target as HTMLInputElement).value || '08:00' })} /></Field>
          <Field label="עד שעה"><input class="input" type="time" value={fs.to} onInput={e => set({ to: (e.target as HTMLInputElement).value || '22:00' })} /></Field>
        </div>
        <div class="row wrap">
          <Field label="משך מינימלי"><Select label="משך מינימלי" value={fs.minMins} onChange={v => set({ minMins: +v })} options={[[30, 'חצי שעה'], [60, 'שעה'], [90, 'שעה וחצי'], [120, 'שעתיים'], [180, '3 שעות']]} /></Field>
          <Field label="טווח"><Select label="טווח" value={fs.days} onChange={v => set({ days: +v })} options={[[3, '3 ימים'], [7, 'שבוע'], [14, 'שבועיים']]} /></Field>
        </div>
        <Toggle label="לדלג על שבת וחג" hint="ובערב שבת – עד חצי שעה לפני הדלקת נרות" checked={fs.skipShabbat} onChange={v => set({ skipShabbat: v })} />
      </Card>
      {days.map(d => (
        <Card title={<>{relDay(d.day, today)} · {fmtGreg(fromDayKey(d.day), { weekday: true })} <span class="muted small">{formatHeb(new HDate(fromDayKey(d.day)), false)}</span></>}>
          {d.slots.length ? <div class="chips free-slots">{d.slots.map(sl => (
            <button class="chip" onClick={() => nav(`/event/new?date=${d.day}&time=${fmtMin(sl.start)}`)} aria-label={`פנוי ${fmtMin(sl.start)} עד ${fmtMin(sl.end)} – יצירת אירוע`}>
              <b class="num">{fmtMin(sl.start)}–{fmtMin(sl.end)}</b><span class="muted small">{durLabel(sl.end - sl.start)}</span>
            </button>))}</div>
            : <Empty>{d.note === 'שבת' || d.note === 'יום טוב' ? d.note : 'אין חלון פנוי בטווח השעות'}</Empty>}
          {d.slots.length > 0 && d.note && <div class="faint small" style={{ marginTop: 6 }}>{d.note}</div>}
        </Card>
      ))}
      <p class="faint">נלקחים בחשבון אירועים עם שעה (כולל יומנים מסונכרנים). אירועי "כל היום" ומשימות אינם חוסמים זמן. הקשה על חלון פנוי פותחת אירוע חדש בשעה זו.</p>
    </div>
  );
}

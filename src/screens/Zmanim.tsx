import { ShareMenu } from '../ui/ShareMenu';
import { useEffect, useState } from 'preact/hooks';
import { runZmanimCheck, placeKey } from '../services/zmanimCheck';
import { HDate } from '@hebcal/core';
import { settings, currentPlace, now, saveSettings, placeById } from '../data/store';
import { computeZmanim, METHOD_LABELS, fastTimes, candleMinsFor } from '../engine/zmanim';
import { jewishDay } from '../engine/jewish';
import { dayKey, fromDayKey, addDays, formatHeb, gem } from '../engine/hebrew';
import { StickyHead, TopBar, Card, fmtTime, fmtGreg, useTick, nav, Empty, parseRoute, route } from '../ui/ui';
import { shulTimesFor } from '../engine/shul';
import { omerSefirah, omerDayOf } from '../engine/omer';
import { OmerTextBlock } from '../ui/OmerText';
import { PlacePicker } from '../ui/PlacePicker';
import { Icon } from '../ui/icons';

export function ZmanimScreen() {
  useTick(30000);
  const s = settings.value;
  const place = currentPlace.value;
  const t = now.value;
  const [day, setDay] = useState(parseRoute(route.value).query.date || dayKey(t));
  const [pick, setPick] = useState(false);
  const d = fromDayKey(day);
  const list = computeZmanim(place, d, s.zmanim);
  const isToday = day === dayKey(t);
  const nextIdx = isToday ? list.findIndex(z => z.time && z.time.getTime() > t.getTime()) : -1;
  const jd = jewishDay(d, place, s.zmanim);
  const fast = jd.items.find(i => i.category === 'fast' || i.desc === 'Yom Kippur');
  const fastT = fast ? fastTimes(place, d, s.zmanim, fast.desc === 'Yom Kippur' || /Tish'a B'Av/.test(fast.desc)) : null;
  const isErevPesach = jd.items.some(i => i.desc === 'Erev Pesach');
  const isFriday = d.getDay() === 5 || jd.items.some(i => i.timeKind === 'candles');
  const times = jd.items.filter(i => i.category === 'times');
  const shown = list.filter(z => {
    if (z.key === 'shmaGRA') return !!z.time;
    if (z.key === 'candle') return isFriday;
    if (z.key === 'chametzEat' || z.key === 'chametzBurn') return isErevPesach;
    return true;
  });
  const quick = [['home', s.homePlaceId, 'בית'], ['work', s.workPlaceId, 'עבודה'], ['travel', s.travelPlaceId, 'נסיעה']].filter(x => x[1]).map(x => ({ id: x[1] as string, label: x[2] as string, p: placeById(x[1] as string) })).filter(x => x.p);

  return (
    <div class="screen">
      <StickyHead>
      <TopBar title="זמני היום" sub={`${place.name}${place.il ? '' : ' · חו״ל'}`} actions={<><ShareMenu doc={() => ({ title: `זמני היום – ${place.name}`, fileBase: `zmanim-${day}`, subtitle: `${new Date(d).toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} · ${formatHeb(new HDate(d))}`,
        sections: [{ heading: 'זמנים', columns: ['זמן', 'שעה', 'שיטה'], rows: list.filter(z => z.time).map(z => [z.label, fmtTime(z.time!), z.method ?? '']) }, ...(times.length ? [{ heading: 'שבת וחג', rows: times.map(i => [i.title]) }] : [])], footer: 'נוצר ביומן יהודי' })} label="" />
        <button class="iconbtn" aria-label="הגדרות זמנים" onClick={() => nav('/settings/jewish')}><Icon name="settings" /></button></>} />
        <div class="row between day-nav">
          <button class="iconbtn" aria-label="יום קודם" onClick={() => setDay(dayKey(addDays(d, -1)))}><Icon name="prev" /></button>
          <div class="center grow">
            <div class="bold">{fmtGreg(d, { weekday: true })}</div>
            <div class="muted small">{formatHeb(new HDate(d))}</div>
          </div>
          <button class="iconbtn" aria-label="יום הבא" onClick={() => setDay(dayKey(addDays(d, 1)))}><Icon name="next" /></button>
        </div>
      </StickyHead>
      <div class="card" style={{ marginBottom: 12 }}>
        <div class="row wrap">
          <input class="input" type="date" value={day} onInput={e => { const v = (e.target as HTMLInputElement).value; if (v) setDay(v); }} style={{ maxWidth: 180 }} aria-label="בחירת תאריך" />
          {!isToday && <button class="btn secondary small" onClick={() => setDay(dayKey(t))}>היום</button>}
          <button class="btn secondary small" onClick={() => setPick(true)}><Icon name="location" size={18} /> {place.name}</button>
        </div>
        {quick.length > 0 && <div class="chips" style={{ marginTop: 8 }}>{quick.map(q => <button class="chip" aria-pressed={s.placeId === q.id} onClick={() => saveSettings({ placeId: q.id })}>{q.label}: {q.p!.name}</button>)}</div>}
      </div>

      {(jd.items.some(i => i.category !== 'times' && i.category !== 'omer') || jd.omer || omerDayOf(addDays(d, 1)) > 0) && (
        <Card class="accent" title="היום">
          <div class="chips">{jd.items.filter(i => i.category !== 'times').map(i => <a class="chip" href={`#/holiday/${encodeURIComponent(i.desc)}?date=${day}`}>{i.title}</a>)}</div>
          {jd.omer && <p style={{ margin: '8px 0 0' }}>ספירת העומר: <b>{gem(jd.omer)} בעומר</b> · {omerSefirah(jd.omer)} (נספר בליל {fmtGreg(addDays(d, -1), { year: false })}, אחרי צאת הכוכבים)</p>}
          {omerDayOf(addDays(d, 1)) > 0 && <details style={{ marginTop: 6 }}><summary>נוסח הספירה להלילה ({omerDayOf(addDays(d, 1))} לעומר)</summary><OmerTextBlock n={omerDayOf(addDays(d, 1))} withBracha={true} /></details>}
        </Card>
      )}

      {fastT && (
        <Card class="accent" title={`זמני הצום – ${fast!.title}`}>
          <div class="zman"><span>תחילת הצום ({fastT.startLabel})</span><span class="time num">{fmtTime(fastT.start)}</span></div>
          <div class="zman"><span>סיום הצום ({fastT.endLabel})</span><span class="time num">{fmtTime(fastT.end)}</span></div>
          <div class="faint">צאת הכוכבים לפי {METHOD_LABELS.tzeit[s.zmanim.tzeit]}. יש הנוהגים להחמיר בסיום הצום.</div>
        </Card>
      )}

      {times.length > 0 && (
        <Card class="shabbat" title="שבת וחג">
          {times.map(i => <div class="zman"><span>{i.title}</span><span class="time num">{fmtTime(i.time)}</span></div>)}
          <div class="faint">הדלקת נרות: {candleMinsFor(place, s.zmanim)} דק׳ לפני השקיעה · צאת: {METHOD_LABELS.shabbatEnd[s.zmanim.shabbatEnd]}</div>
        </Card>
      )}

      {s.shulTimes.length > 0 && (() => { const st = shulTimesFor(d, s.shulTimes, place, s.zmanim); return st.length ? (
        <Card title={<><Icon name="shul" /> {s.shulName || 'בית הכנסת'}</>} action={<a href="#/settings/shul">עריכה</a>}>
          {st.map(x => <div class="zman"><span>{x.name}</span><span class="time num">{fmtTime(x.time)}</span></div>)}
        </Card>) : null; })()}
      <div style={{ height: 12 }} />
      <Card class={s.zmanimLarge ? 'zlarge' : ''} title={<><Icon name="sun" /> זמני היום</>} action={<button class="btn ghost small" onClick={() => saveSettings({ zmanimLarge: !s.zmanimLarge })}>{s.zmanimLarge ? 'גופן רגיל' : 'גופן גדול'}</button>}>
        {shown.length ? shown.map((z, i) => (
          <div class={`zman ${isToday && z.time && z.time.getTime() < t.getTime() ? 'past' : ''} ${list.indexOf(z) === nextIdx ? 'next' : ''}`}>
            <span class="l">{z.label}</span>
            <span class="time num">{z.time ? fmtTime(z.time) : <span class="faint" title="לא ניתן לחשב">לא חל</span>}</span>
            <span class="m">{z.time ? z.method : `לא ניתן לחשב זמן זה במיקום ובתאריך הנבחרים (${z.method})`}{z.note ? ` · ${z.note}` : ''}</span>
          </div>
        )) : <Empty>לא ניתן לחשב זמנים</Empty>}
      </Card>
      <div class="banner info" style={{ marginTop: 12 }}>
        <span>
          חישוב: ספריית KosherJava (kosher-zmanim) · {place.name} <span class="ltr">({place.lat.toFixed(4)}, {place.lon.toFixed(4)})</span> · אזור זמן {place.tz} · {s.zmanim.useElevation ? `גובה ${place.elevation} מ׳` : 'גובה פני הים'}.
          {' '}שעות זמניות: {METHOD_LABELS.dayHours[s.zmanim.dayHours]}. הזמנים מוצגים לפי שעון המקום. יש להשאיר מרווח ביטחון של כמה דקות ולא לסמוך על הדקה האחרונה.
        </span>
      </div>
      <CrossCheck />
      <PlacePicker open={pick} onClose={() => setPick(false)} onPick={p => { saveSettings({ placeId: p.id }); setPick(false); }} />
    </div>
  );
}

/** Independent check of today's sunrise/sunset/chatzot against Hebcal – automatic once per new place. */
function CrossCheck() {
  const s = settings.value, place = currentPlace.value;
  const key = placeKey(place);
  const res = s.zmanimChecks?.[key];
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const run = async () => {
    setBusy(true); setErr('');
    const r = await runZmanimCheck(place);
    setBusy(false);
    if (r.maxDiffSec < 0) { setErr(r.error ?? 'הבדיקה נכשלה'); return; } // offline – keep the previous result, retry next time
    await saveSettings({ zmanimChecks: { ...(settings.value.zmanimChecks ?? {}), [key]: { at: r.at, ok: r.ok, maxDiffSec: r.maxDiffSec, error: r.error } } });
  };
  useEffect(() => { if (!res && navigator.onLine) run(); }, [key]);
  return (
    <div class={`banner ${res && !res.ok ? '' : 'info'}`} style={{ marginTop: 8 }}>
      <span class="grow">
        {busy ? 'בודק את הזמנים מול מקור חיצוני…'
          : err && !res ? `${err}. הבדיקה תנוסה שוב כשתהיה רשת.`
          : !res ? 'הזמנים לא אומתו עדיין מול מקור חיצוני.'
          : res.ok ? `✓ אומת מול hebcal.com (זריחה, שקיעה וחצות במיקום זה): פער מרבי ${res.maxDiffSec} שניות.`
          : `⚠ פער של ${Math.round(res.maxDiffSec / 60)} דקות ו-${res.maxDiffSec % 60} שניות מול hebcal.com – כדאי לבדוק את המיקום ואזור הזמן.`}
      </span>
      <button class="btn ghost small" disabled={busy} onClick={run}>בדיקה</button>
    </div>
  );
}

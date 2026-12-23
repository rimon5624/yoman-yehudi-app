// Everyday Jewish tools: meat → dairy timer, mourner's Kaddish tracker.
import { useEffect, useState } from 'preact/hooks';
import { settings, saveSettings, now, currentPlace, newSpecial, saveSpecial, specials, showToast } from '../data/store';
import { TopBar, Card, Field, Seg, Toggle, DualDateInput, fmtTime, fmtGreg, nav, confirmDialog } from '../ui/ui';
import { reschedule } from '../services/notifications';
import { mourning } from '../engine/extras';
import { hebrewBirth } from '../engine/lifecycle';
import { formatHeb, dayKey, addDays, fromDayKey } from '../engine/hebrew';

// ------------------------------------------------------------------ Meat → dairy
export function meatMilkEnd(mm = settings.value.meatMilk): number | null {
  if (!mm?.startedAt) return null;
  return mm.startedAt + (mm.kind === 'meat' ? mm.hours * 60 : mm.dairyMins) * 60000;
}
export const fmtLeft = (ms: number) => { const m = Math.max(0, Math.ceil(ms / 60000)); return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')} שע׳` : `${m} דק׳`; };

export function MeatMilkBanner() {
  const mm = settings.value.meatMilk, end = meatMilkEnd(mm), t = Math.max(now.value.getTime(), Date.now());
  if (!end || end < t - 30 * 60000) return null;
  const done = end <= t;
  return (
    <Card class={`meatmilk ${done ? 'done' : ''}`}>
      <a class="card-link" href="#/meatmilk">
        <b>{done ? (mm.kind === 'meat' ? '✓ אפשר לאכול חלבי' : '✓ אפשר לאכול בשרי') : `${mm.kind === 'meat' ? 'בשרי' : 'חלבי'} – עוד ${fmtLeft(end - t)}`}</b>
        <div class="faint small">{done ? 'מאז ' : 'עד '}{fmtTime(new Date(end))}</div>
      </a>
    </Card>
  );
}

export function MeatMilkScreen() {
  const mm = settings.value.meatMilk, t = Math.max(now.value.getTime(), Date.now()), end = meatMilkEnd(mm);
  const [, tick] = useState(0);
  useEffect(() => { const i = setInterval(() => tick(x => x + 1), 15000); return () => clearInterval(i); }, []);
  const set = async (p: Partial<typeof mm>) => { await saveSettings({ meatMilk: { ...settings.value.meatMilk, ...p } }); reschedule(true); };
  const start = (kind: 'meat' | 'dairy', minsAgo = 0) => {
    if (kind === 'dairy' && !mm.dairyMins) { showToast('אחרי חלבי לפי ההגדרה אין המתנה – רק קינוח הפה ונטילת ידיים', 'ok'); return; }
    set({ kind, startedAt: Date.now() - minsAgo * 60000 });
  };
  const running = end != null && end > t;
  return (
    <div class="screen">
      <TopBar title="בשרי / חלבי" sub="טיימר המתנה" backTo={true} />
      {running ? (
        <Card class="tinted center">
          <div class="muted">{mm.kind === 'meat' ? 'אכלת בשרי' : 'אכלת חלבי'} ב-{fmtTime(new Date(mm.startedAt!))}</div>
          <div class="big-count">{fmtLeft(end! - t)}</div>
          <div>{mm.kind === 'meat' ? 'אפשר לאכול חלבי' : 'אפשר לאכול בשרי'} מ-<b>{fmtTime(new Date(end!))}</b></div>
          <p class="faint small">תתקבל התראה בזמן (אם ההתראות מופעלות).</p>
          <button class="btn secondary" onClick={() => set({ startedAt: null })}>ביטול הטיימר</button>
        </Card>
      ) : (
        <Card>
          {end != null && end <= t && <div class="banner info">✓ {mm.kind === 'meat' ? 'אפשר לאכול חלבי' : 'אפשר לאכול בשרי'} (מ-{fmtTime(new Date(end))})</div>}
          <div class="row wrap" style={{ gap: 8 }}>
            <button class="btn big" onClick={() => start('meat')}>🍖 אכלתי בשרי עכשיו</button>
            <button class="btn secondary big" onClick={() => start('dairy')}>🧀 אכלתי חלבי עכשיו</button>
          </div>
          <div class="row wrap" style={{ gap: 6, marginTop: 8 }}>
            <span class="faint small">שכחת להפעיל? בשרי לפני:</span>
            {[30, 60, 120].map(m => <button class="chip" onClick={() => start('meat', m)}>{m < 60 ? `${m} דק׳` : `${m / 60} שע׳`}</button>)}
          </div>
        </Card>
      )}
      <Card title="המנהג שלי">
        <div class="field"><span class="lbl">המתנה מבשר לחלב</span>
          <Seg value={String(mm.hours)} onChange={v => set({ hours: +v })} options={[['6', '6 שעות'], ['5.5', '5½'], ['5', '5'], ['3', '3'], ['1', 'שעה']]} /></div>
        <p class="faint small">6 שעות – רוב הפוסקים והמנהג הנפוץ; 5½ / 5 – "שש שעות" בחישוב מקל; 3 שעות – מנהג חלק מיוצאי גרמניה; שעה – מנהג הולנד. נהג לפי מנהג משפחתך ורבך.</p>
        <div class="field"><span class="lbl">אחרי חלבי לפני בשרי</span>
          <Seg value={String(mm.dairyMins)} onChange={v => set({ dairyMins: +v })} options={[['0', 'בלי המתנה'], ['30', 'חצי שעה'], ['60', 'שעה'], ['360', '6 שעות (גבינה קשה)']]} /></div>
        <p class="faint small">אחרי חלבי רגיל – קינוח הפה ונטילת ידיים; יש הממתינים חצי שעה או שעה. אחרי גבינה קשה (מיושנת) – רבים ממתינים 6 שעות.</p>
      </Card>
    </div>
  );
}

// ------------------------------------------------------------------ Kaddish tracker
const PRAYERS: [string, string][] = [['s', 'שחרית'], ['m', 'מנחה'], ['a', 'ערבית']];
export function KaddishScreen() {
  const s = settings.value, k = s.kaddish, place = currentPlace.value;
  const [form, setForm] = useState({ name: '', deathDate: dayKey(now.value), afterSunset: false, parent: true });
  if (!k?.active) return (
    <div class="screen">
      <TopBar title="מעקב קדיש" sub="אמירת קדיש בשנת האבל" backTo={true} />
      <Card>
        <p class="faint" style={{ marginTop: 0 }}>מעקב אישי אחרי אמירת קדיש: סימון בכל תפילה, כמה ימים עברו ומתי מסתיימים 11 החודשים. הנתונים נשמרים רק במכשיר.</p>
        <Field label="שם הנפטר/ת"><input class="input" value={form.name} onInput={e => setForm({ ...form, name: (e.target as HTMLInputElement).value })} /></Field>
        <DualDateInput label="תאריך הפטירה" value={form.deathDate} onChange={v => setForm({ ...form, deathDate: v })} />
        <Toggle label="הפטירה הייתה אחרי השקיעה" checked={form.afterSunset} onChange={v => setForm({ ...form, afterSunset: v })} />
        <div class="field"><span class="lbl">קרבה</span><Seg value={form.parent ? 'p' : 'o'} onChange={v => setForm({ ...form, parent: v === 'p' })} options={[['p', 'אב / אם (11 חודשים)'], ['o', 'קרוב אחר (30 יום)']]} /></div>
        <button class="btn block" disabled={!form.name.trim()} onClick={() => saveSettings({ kaddish: { ...form, name: form.name.trim(), active: true, log: {} } })}>התחלת מעקב</button>
      </Card>
    </div>
  );
  const death = hebrewBirth(k.deathDate, k.afterSunset);
  const m = mourning(death, death, k.parent, place, s.zmanim);
  const endHd = k.parent ? m.kaddishEnd! : m.sheloshimEnd;
  const endKey = dayKey(endHd.greg()), today = dayKey(now.value), startKey = dayKey(death.greg());
  const totalDays = Math.round((fromDayKey(endKey).getTime() - fromDayKey(startKey).getTime()) / 864e5) + 1;
  const passed = Math.min(totalDays, Math.max(0, Math.round((fromDayKey(today).getTime() - fromDayKey(startKey).getTime()) / 864e5) + 1));
  const said = Object.values(k.log).reduce((a, l) => a + l.length, 0);
  const toggle = (day: string, p: string) => {
    const cur = k.log[day] ?? [];
    saveSettings({ kaddish: { ...k, log: { ...k.log, [day]: cur.includes(p) ? cur.filter(x => x !== p) : [...cur, p] } } });
  };
  const hasYahrzeit = specials.value.some(x => x.kind === 'yahrzeit' && x.gregDate === k.deathDate);
  const week = Array.from({ length: 7 }, (_, i) => dayKey(addDays(now.value, -6 + i))).filter(d => d >= startKey);
  return (
    <div class="screen">
      <TopBar title="מעקב קדיש" sub={`לעילוי נשמת ${k.name}`} backTo={true} />
      <Card class="tinted">
        <div class="row between"><b>יום {passed} מתוך {totalDays}</b><span class="muted small">{said} פעמים קדיש</span></div>
        <div class="progress"><span style={{ width: `${Math.round(passed / totalDays * 100)}%` }} /></div>
        <div class="faint small">פטירה: {formatHeb(death)} · סיום {k.parent ? '11 החודשים' : 'השלושים'}: <b>{formatHeb(endHd)}</b> ({fmtGreg(endHd.greg())})</div>
        {today > endKey && <div class="banner info">תקופת אמירת הקדיש הסתיימה. יהי זכרו/ה ברוך.</div>}
      </Card>
      <Card title="היום">
        <div class="row wrap" style={{ gap: 8 }}>{PRAYERS.map(([p, l]) => <button class={`chip big ${k.log[today]?.includes(p) ? 'on' : ''}`} aria-pressed={!!k.log[today]?.includes(p)} onClick={() => toggle(today, p)}>{k.log[today]?.includes(p) ? '✓ ' : ''}{l}</button>)}</div>
      </Card>
      <Card title="השבוע">
        <table class="kaddish-week"><tbody>{week.map(d => <tr><td class="small">{new Date(fromDayKey(d)).toLocaleDateString('he-IL', { weekday: 'short', day: 'numeric', month: 'numeric' })}</td>
          {PRAYERS.map(([p, l]) => <td><button class={`chip ${k.log[d]?.includes(p) ? 'on' : ''}`} aria-label={`${l} ${d}`} aria-pressed={!!k.log[d]?.includes(p)} onClick={() => toggle(d, p)}>{l}</button></td>)}</tr>)}</tbody></table>
      </Card>
      <Card>
        {!hasYahrzeit && <button class="btn secondary block" onClick={async () => { const sp = newSpecial('yahrzeit'); sp.name = k.name; sp.gregDate = k.deathDate; sp.afterSunset = k.afterSunset; await saveSpecial(sp); showToast('האזכרה נוספה ליומן', 'ok'); }}>הוספת יום האזכרה ליומן</button>}
        <button class="btn ghost block" onClick={() => nav('/azkara')}>תפילה לאזכרה – אל מלא רחמים, קדיש, תהילים</button>
        <button class="btn ghost block" onClick={async () => { if (await confirmDialog('לסיים את המעקב ולמחוק את הסימונים?')) saveSettings({ kaddish: null }); }}>סיום מעקב</button>
      </Card>
    </div>
  );
}

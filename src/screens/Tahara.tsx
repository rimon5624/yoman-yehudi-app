// Taharat HaMishpacha calculator – separation days (onot perisha), hefsek tahara, clean days and mikveh night.
// Local-only and discreet: nothing is saved unless the user chooses to, and reminders say only "personal reminder".
import { useMemo, useState } from 'preact/hooks';
import { HDate } from '@hebcal/core';
import { settings, saveSettings, currentPlace, now } from '../data/store';
import { TopBar, Toggle, Sheet, fmtTime } from '../ui/ui';
import { Icon } from '../ui/icons';
import { Wheel } from '../ui/Wheel';
import { calcTahara, DEFAULT_TAHARA, type Onah, type TaharaOptions, type TaharaResult } from '../engine/tahara';
import { formatHeb, gem, hebMonthName, hebMonthsOfYear, HEB_WEEKDAYS } from '../engine/hebrew';
import { computeZmanim } from '../engine/zmanim';

interface HPick { d: number; m: number; y: number }
const toHd = (p: HPick) => new HDate(Math.min(p.d, HDate.daysInMonth(p.m, p.y)), p.m, p.y);
const fromHd = (h: HDate): HPick => ({ d: h.getDate(), m: h.getMonth(), y: h.getFullYear() });

function HebWheel({ value, onChange }: { value: HPick; onChange: (p: HPick) => void }) {
  const ys = [value.y - 1, value.y, value.y + 1];
  const mons = hebMonthsOfYear(value.y);
  const days = HDate.daysInMonth(value.m, value.y);
  const fix = (p: HPick): HPick => { const ms = hebMonthsOfYear(p.y); const m = ms.includes(p.m) ? p.m : (p.m === 13 ? 12 : ms[ms.length - 1]); return { ...p, m, d: Math.min(p.d, HDate.daysInMonth(m, p.y)) }; };
  return (
    <div class="wheels">
      <Wheel label="יום" items={Array.from({ length: days }, (_, i) => ({ v: i + 1, l: gem(i + 1) }))} value={value.d} onChange={d => onChange(fix({ ...value, d }))} />
      <Wheel label="חודש" items={mons.map(m => ({ v: m, l: hebMonthName(m, value.y) }))} value={value.m} onChange={m => onChange(fix({ ...value, m }))} />
      <Wheel label="שנה" items={ys.map(y => ({ v: y, l: gem(y % 1000) }))} value={value.y} onChange={y => onChange(fix({ ...value, y }))} />
    </div>
  );
}

const onahLabel = (o: Onah | 'full') => o === 'night' ? 'לילה' : o === 'day' ? 'יום' : 'לילה ויום';

export function TaharaScreen() {
  const s = settings.value, place = currentPlace.value;
  const saved = s.tahara?.remember ? s.tahara.last : undefined;
  const today = new HDate(now.value);
  const [start, setStart] = useState<HPick>(saved ? saved.start : fromHd(today));
  const [onah, setOnah] = useState<Onah>(saved?.onah ?? 'day');
  const [usePrev, setUsePrev] = useState(!!saved?.prev);
  const [prev, setPrev] = useState<HPick>(saved?.prev ?? fromHd(today.add(-28, 'd')));
  const [opts, setOpts] = useState<TaharaOptions>(s.tahara?.opts ?? DEFAULT_TAHARA);
  const [res, setRes] = useState<TaharaResult | null>(null);
  const [info, setInfo] = useState(false);
  const setOpt = (p: Partial<TaharaOptions>) => { const o = { ...opts, ...p }; setOpts(o); saveSettings({ tahara: { ...(settings.value.tahara ?? { remember: false, reminders: false }), opts: o } }); };

  const calc = () => {
    const r = calcTahara(toHd(start), onah, opts, place, s.zmanim, usePrev ? toHd(prev) : undefined);
    setRes(r);
    if (settings.value.tahara?.remember) saveSettings({ tahara: { ...settings.value.tahara, last: { start, onah, prev: usePrev ? prev : undefined, at: Date.now() } } });
    setTimeout(() => document.getElementById('tahara-res')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };
  const line = (hd: HDate) => `${formatHeb(hd, false)} · יום ${HEB_WEEKDAYS[hd.greg().getDay()]}, ${hd.greg().toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' })}`;
  const prevHaflaga = useMemo(() => usePrev ? toHd(start).abs() - toHd(prev).abs() + 1 : 0, [start, prev, usePrev]);

  return (
    <div class="screen tahara">
      <TopBar title="טהרת המשפחה" backTo={true} />
      <div class="t-card t-intro">
        <span class="grow">חישוב ימי הפרישה לפי תחילת הווסת האחרונה.</span>
        <button class="t-info" aria-label="מידע והסבר" onClick={() => setInfo(true)}><Icon name="info" size={22} /></button>
      </div>

      <div class="t-label">מתי התחילה הווסת האחרונה?</div>
      <div class="t-card"><HebWheel value={start} onChange={setStart} /></div>

      <div class="t-label">עונה</div>
      <div class="t-card t-list">
        <button class="t-opt" aria-pressed={onah === 'night'} onClick={() => setOnah('night')}><span class="grow">לילה – בין השקיעה לזריחה</span>{onah === 'night' && <span class="t-check">✓</span>}</button>
        <button class="t-opt" aria-pressed={onah === 'day'} onClick={() => setOnah('day')}><span class="grow">יום – בין הזריחה לשקיעה</span>{onah === 'day' && <span class="t-check">✓</span>}</button>
      </div>

      <div class="t-label">הווסת הקודמת (לחישוב וסת ההפלגה)</div>
      <div class="t-card">
        <Toggle label="ידוע לי מתי התחילה הווסת הקודמת" checked={usePrev} onChange={setUsePrev} />
        {usePrev && <><HebWheel value={prev} onChange={setPrev} />
          <div class="faint center">{prevHaflaga > 1 ? `הפלגה של ${prevHaflaga} ימים (כולל שני ימי ההתחלה)` : 'התאריך הקודם צריך להיות לפני הנוכחי'}</div></>}
      </div>

      <details class="t-card t-more">
        <summary>הגדרות לפי מנהג / הוראת הרב</summary>
        <Toggle label="אור זרוע" hint="פרישה גם בעונה שלפני כל עונת פרישה" checked={opts.orZarua} onChange={v => setOpt({ orZarua: v })} />
        <Toggle label="עונה בינונית מעת לעת" hint="יום 30 – לילה ויום" checked={opts.beinonitFull} onChange={v => setOpt({ beinonitFull: v })} />
        <Toggle label="גם יום 31" hint="יום מלא – מנהג רבים מבני אשכנז" checked={opts.day31} onChange={v => setOpt({ day31: v })} />
        <div class="field"><span class="lbl">הפסק טהרה מוקדם ביותר ביום</span>
          <div class="seg">{([5, 4] as const).map(n => <button aria-pressed={opts.minDays === n} onClick={() => setOpt({ minDays: n })}>{n === 5 ? 'החמישי (רוב האשכנזים)' : 'הרביעי (יש קהילות)'}</button>)}</div>
        </div>
        <hr class="sep" />
        <Toggle label="לשמור את הנתונים במכשיר" hint="נשמר רק בטלפון הזה. כבוי – שום דבר לא נשמר" checked={!!s.tahara?.remember} onChange={v => saveSettings({ tahara: { ...(s.tahara ?? { reminders: false }), opts, remember: v, last: v ? s.tahara?.last : undefined, reminders: v ? !!s.tahara?.reminders : false } })} />
        {s.tahara?.remember && <Toggle label="תזכורות דיסקרטיות" hint='בתחילת כל עונת פרישה – ההתראה אומרת רק "תזכורת אישית"' checked={!!s.tahara?.reminders} onChange={v => saveSettings({ tahara: { ...s.tahara!, reminders: v } })} />}
      </details>

      <button class="t-calc" onClick={calc}>חישוב</button>

      {res && <div id="tahara-res">
        <div class="t-label">עונות פרישה</div>
        <div class="t-card t-list">
          {res.separations.map(x => (
            <div class="t-row">
              <div class="grow"><div class="t">{x.label}</div><div class="s">{line(x.hd)} · עונת {onahLabel(x.onah)}</div>
                {x.from && x.to && <div class="s num">מ-{fmtTime(x.from)} ({x.from.toLocaleDateString('he-IL', { weekday: 'short' })}) עד {fmtTime(x.to)} ({x.to.toLocaleDateString('he-IL', { weekday: 'short' })})</div>}
                {x.note && <div class="s">{x.note}</div>}</div>
            </div>))}
        </div>
        {res.warnings.map(w => <div class="banner" style={{ marginTop: 8 }}>{w}</div>)}
        <div class="t-label">הפסק טהרה ושבעה נקיים (אם הדימום פסק)</div>
        <div class="t-card t-list">
          <div class="t-row"><div class="grow"><div class="t">הפסק טהרה – מוקדם ביותר</div><div class="s">{line(res.hefsek)} · לפני השקיעה ({fmtTime(dayTime(res.hefsek, 'sunset'))})</div></div></div>
          <div class="t-row"><div class="grow"><div class="t">שבעה נקיים</div><div class="s">{line(res.cleanDays[0])} – {line(res.cleanDays[6])}</div></div></div>
          <div class="t-row"><div class="grow"><div class="t">ליל טבילה – מוקדם ביותר</div><div class="s">ליל {line(res.mikveh)} · אחרי צאת הכוכבים ({fmtTime(dayTime(res.mikveh.prev(), 'tzeit'))})</div>
            {res.mikvehNote && <div class="s" style={{ color: 'var(--danger, #b3261e)' }}>{res.mikvehNote}</div>}</div></div>
        </div>
      </div>}
      <p class="faint" style={{ marginTop: 12 }}>כלי עזר לחישוב בלבד ואינו פוסק הלכה. ההלכות מורכבות ויש הבדלי מנהג – בכל שאלה יש לפנות לרב או למדריכת כלות. הזמנים לפי {place.name}.</p>

      <Sheet open={info} onClose={() => setInfo(false)} title="איך מחושב?">
        <ul class="t-help">
          <li><b>וסת החודש</b> – אותו תאריך עברי בחודש הבא, באותה עונה.</li>
          <li><b>עונה בינונית</b> – היום ה-30 (יום תחילת הווסת = יום 1), באותה עונה. אפשר להחמיר ב"מעת לעת" וביום 31.</li>
          <li><b>וסת ההפלגה</b> – מספר הימים בין הווסת הקודמת לנוכחית (כולל שני הימים), נספר שוב מהווסת הנוכחית.</li>
          <li><b>אור זרוע</b> – העונה שלפני כל עונת פרישה (לנוהגים).</li>
          <li><b>עונת לילה</b> – מהשקיעה עד הזריחה; <b>עונת יום</b> – מהזריחה עד השקיעה (לפי המיקום שנבחר).</li>
          <li><b>הפסק טהרה</b> – לא לפני היום החמישי (או הרביעי לפי המנהג), ורק אם הדימום פסק; אחריו שבעה נקיים וטבילה בלילה שאחרי היום השביעי.</li>
        </ul>
        <p class="faint">החישוב אינו מתחשב במצבים מיוחדים (וסת קבועה, הריון והנקה, דילוג, כתמים ועוד). יש להתייעץ עם רב.</p>
      </Sheet>
    </div>
  );

  function dayTime(hd: HDate, key: string) {
    return computeZ(hd, key);
  }
}

function computeZ(hd: HDate, key: string) {
  const s = settings.value;
  return computeZmanim(currentPlace.value, hd.greg(), s.zmanim).find(z => z.key === key)?.time ?? null;
}

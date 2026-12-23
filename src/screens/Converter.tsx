import { useState } from 'preact/hooks';
import { HDate } from '@hebcal/core';
import { settings, currentPlace, now, showToast } from '../data/store';
import { getSunset } from '../engine/zmanim';
import { jewishDay } from '../engine/jewish';
import { dayKey, fromDayKey, formatHeb, hebMonthName, hebMonthsOfYear, daysInHebMonth, gem, HEB_WEEKDAYS, normalizeHebYear, parseGematriya } from '../engine/hebrew';
import { TopBar, Card, Seg, Toggle, fmtGreg, fmtTime } from '../ui/ui';
import { Icon } from '../ui/icons';

export function ConverterScreen() {
  const [dir, setDir] = useState<'g2h' | 'h2g'>('g2h');
  const [g, setG] = useState(dayKey(new Date()));
  const [after, setAfter] = useState(false);
  const init = new HDate();
  const [hy, setHy] = useState(String(init.getFullYear()));
  const [hm, setHm] = useState(init.getMonth());
  const [hdd, setHdd] = useState(init.getDate());
  const s = settings.value, place = currentPlace.value;

  // current halachic date
  const t = now.value;
  const ss = getSunset(place, t, s.zmanim);
  const halachic = ss && t >= ss ? new HDate(t).next() : new HDate(t);

  let result: { title: string; lines: string[] } | null = null;
  let error = '';
  if (dir === 'g2h') {
    if (g) {
      const d = fromDayKey(g);
      const h = after ? new HDate(d).next() : new HDate(d);
      const jd = jewishDay(d, place, s.zmanim);
      const hol = jd.items.filter(i => i.category !== 'times' && i.category !== 'parsha').map(i => i.title);
      result = {
        title: formatHeb(h),
        lines: [
          after ? `ליל יום ${HEB_WEEKDAYS[(d.getDay() + 1) % 7]} (יום ${HEB_WEEKDAYS[d.getDay()]} בערב, אחרי השקיעה)` : `יום ${HEB_WEEKDAYS[d.getDay()]}`,
          `${h.getDate()} ${hebMonthName(h.getMonth(), h.getFullYear())} ${h.getFullYear()}`,
          HDate.isLeapYear(h.getFullYear()) ? 'שנה מעוברת (13 חודשים)' : 'שנה פשוטה (12 חודשים)',
          `אורך השנה: ${HDate.daysInYear(h.getFullYear())} ימים`,
          ...(hol.length ? [`מועדים: ${hol.join(', ')}`] : []),
          ...(jd.parsha ? [`פרשה: ${jd.parsha}`] : []),
        ],
      };
    }
  } else {
    const yRaw = hy.trim();
    let y = /^\d+$/.test(yRaw) ? normalizeHebYear(+yRaw) : normalizeHebYear(parseGematriya(yRaw));
    if (!(y > 3761 && y < 7000)) error = 'שנה עברית לא תקינה (לדוגמה 5787 או תשפ״ז)';
    else {
      const ms = hebMonthsOfYear(y);
      let m = hm;
      let note = '';
      if (!ms.includes(m)) { m = m === 13 ? 12 : m; note = 'בשנה זו אין אדר ב׳ – הוצג אדר'; }
      const dim = daysInHebMonth(m, y);
      let day = hdd;
      if (day > dim) { note = `בחודש ${hebMonthName(m, y)} ${gem(y)} יש ${dim} ימים בלבד`; day = dim; }
      const h = new HDate(day, m, y);
      const d = h.greg();
      result = {
        title: fmtGreg(d, { weekday: true }),
        lines: [
          `${formatHeb(h)} מתחיל בערב ${fmtGreg(new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1), { weekday: true })} בשקיעה`,
          `תאריך לועזי: ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`,
          HDate.isLeapYear(y) ? 'שנה מעוברת' : 'שנה פשוטה',
          ...(note ? [note] : []),
        ],
      };
    }
  }
  const text = result ? `${result.title}\n${result.lines.join('\n')}` : '';
  const copy = async () => { try { await navigator.clipboard.writeText(text); showToast('הועתק', 'ok'); } catch { showToast('ההעתקה נכשלה', 'error'); } };
  const share = async () => {
    if ((navigator as any).share) { try { await (navigator as any).share({ text }); } catch { /* cancelled */ } }
    else copy();
  };
  const y = /^\d+$/.test(hy) ? normalizeHebYear(+hy) : normalizeHebYear(parseGematriya(hy));
  const monthList = y > 3761 && y < 7000 ? hebMonthsOfYear(y) : hebMonthsOfYear(init.getFullYear());

  return (
    <div class="screen">
      <TopBar title="ממיר תאריכים" backTo="/more" />
      <Card class="tinted">
        <div class="muted small">התאריך העברי ההלכתי עכשיו ({place.name})</div>
        <div class="big">{formatHeb(halachic)}</div>
        <div class="faint">{ss && t >= ss ? `אחרי השקיעה (${fmtTime(ss)}) – התאריך העברי כבר התחלף; התאריך האזרחי הוא ${fmtGreg(t)}` : `עד השקיעה (${fmtTime(ss)}) · ${fmtGreg(t)}`}</div>
      </Card>
      <div style={{ height: 12 }} />
      <Seg value={dir} onChange={setDir} options={[['g2h', 'לועזי ← עברי'], ['h2g', 'עברי ← לועזי']]} />
      <div class="card" style={{ marginTop: 10 }}>
        {dir === 'g2h' ? (
          <>
            <label class="field"><span class="lbl">תאריך לועזי</span><input class="input" type="date" value={g} min="0001-01-01" onInput={e => setG((e.target as HTMLInputElement).value)} /></label>
            <Toggle label="אחרי השקיעה" hint="אחרי השקיעה התאריך העברי הוא של היום הבא" checked={after} onChange={setAfter} />
          </>
        ) : (
          <div class="row">
            <label class="field grow"><span class="lbl">יום</span>
              <select class="input" value={hdd} onChange={e => setHdd(+(e.target as HTMLSelectElement).value)}>{Array.from({ length: 30 }, (_, i) => <option value={i + 1}>{gem(i + 1)}</option>)}</select>
            </label>
            <label class="field grow"><span class="lbl">חודש</span>
              <select class="input" value={hm} onChange={e => setHm(+(e.target as HTMLSelectElement).value)}>
                {[7, 8, 9, 10, 11, 12, 13, 1, 2, 3, 4, 5, 6].map(m => <option value={m}>{m === 12 ? (monthList.includes(13) ? 'אדר א׳' : 'אדר') : m === 13 ? 'אדר ב׳' : hebMonthName(m, 5787)}</option>)}
              </select>
            </label>
            <label class="field grow"><span class="lbl">שנה</span>
              <input class="input" value={hy} onInput={e => setHy((e.target as HTMLInputElement).value)} placeholder="5787 / תשפז" />
            </label>
          </div>
        )}
      </div>
      {error && <div class="banner danger" style={{ marginTop: 10 }}>{error}</div>}
      {result && (
        <Card class="accent">
          <div class="big">{result.title}</div>
          {result.lines.map(l => <div>{l}</div>)}
          <div class="row" style={{ marginTop: 10 }}>
            <button class="btn secondary small" onClick={copy}><Icon name="copy" size={18} /> העתקה</button>
            <button class="btn secondary small" onClick={share}><Icon name="share" size={18} /> שיתוף</button>
          </div>
        </Card>
      )}
      <p class="faint">ההמרה מחושבת במכשיר באמצעות ספריית Hebcal ונבדקה מול מימוש עצמאי (KosherJava) לכל התאריכים בשנים 1900–2100. תאריכים לפני 1752 מוצגים בלוח הגרגוריאני הפרולפטי.</p>
    </div>
  );
}

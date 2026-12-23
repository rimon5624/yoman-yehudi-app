// Life-cycle calculators: Bar/Bat Mitzvah (+ parsha), Brit Milah, Pidyon HaBen, Upsherin.
import { useState } from 'preact/hooks';
import { HDate } from '@hebcal/core';
import { settings, currentPlace, saveEvent, newEvent, showToast, now } from '../data/store';
import { TopBar, Card, Seg, Toggle, DualDateInput, fmtGreg, parseRoute, route, nav } from '../ui/ui';
import { Icon } from '../ui/icons';
import { hebrewBirth, barMitzvah, britMilah, pidyonHaBen, upsherin, type SimpleDate } from '../engine/lifecycle';
import { formatHeb, fromDayKey, dayKey, HEB_WEEKDAYS } from '../engine/hebrew';
import { haftaraHe } from '../engine/jewish';
import { shareText } from '../services/share';

type Tab = 'bar' | 'brit' | 'pidyon' | 'upsherin';
const TITLES: Record<Tab, string> = { bar: 'בר / בת מצווה', brit: 'ברית מילה', pidyon: 'פדיון הבן', upsherin: 'חלאקה (אפשערין)' };

export function LifecycleScreen() {
  const s = settings.value, place = currentPlace.value;
  const { query } = parseRoute(route.value);
  const [tab, setTab] = useState<Tab>((query.tab as Tab) || 'bar');
  const [birth, setBirth] = useState(query.date || dayKey(now.value));
  const [afterSunset, setAfterSunset] = useState(false);
  const [girl, setGirl] = useState(false);
  const [il, setIl] = useState(place.il);
  const [name, setName] = useState('');
  const hb = hebrewBirth(birth, afterSunset);

  const when = (hd: HDate, civil: string) => `${formatHeb(hd)} · יום ${HEB_WEEKDAYS[fromDayKey(civil).getDay()]}, ${fmtGreg(fromDayKey(civil))}`;
  const addToCalendar = async (title: string, civil: string) => {
    await saveEvent(newEvent(civil, { title, allDay: true, calendarId: 'local' }));
    showToast(`"${title}" נוסף ליומן`, 'ok', { label: 'פתיחה', fn: () => nav(`/calendar?date=${civil}`) });
  };
  const who = name.trim() ? ` – ${name.trim()}` : '';

  let result = null;
  if (tab === 'bar') {
    const b = barMitzvah(hb, girl, place, s.zmanim, il);
    const label = girl ? 'בת מצווה' : 'בר מצווה';
    const haft = b.haftara ? haftaraHe(b.haftara) : '';
    result = (
      <Card title={`${label}${who}`}>
        <div class="big">{when(b.date, b.civil)}</div>
        <div class="muted small">גיל {b.age} לפי התאריך העברי · המצוות חלות מצאת הכוכבים של הערב שלפני</div>
        {b.movedFrom && <div class="banner info" style={{ marginTop: 8 }}>{b.movedFrom}</div>}
        <hr class="sep" />
        <div class="lbl">השבת הראשונה ({b.shabbatCivil === b.civil ? 'ביום ההולדת עצמו' : 'אחרי יום ההולדת'})</div>
        <div class="big">{b.parsha ?? b.special ?? '—'}</div>
        {b.parsha && b.special && <div class="muted">{b.special}</div>}
        <div class="muted small">{when(b.shabbat, b.shabbatCivil)} · {il ? 'ארץ ישראל' : 'חוץ לארץ'}</div>
        {haft && <div class="small" style={{ marginTop: 4 }}>הפטרה: <span class="ltr">{haft}</span></div>}
        {!girl && <p class="faint small">הנחת תפילין: נוהגים להתחיל כחודש לפני בר המצווה (בחב״ד – כחודשיים). לפי מנהג המשפחה.</p>}
        <div class="row wrap" style={{ marginTop: 8 }}>
          <button class="btn secondary small" onClick={() => addToCalendar(`${label}${who}`, b.civil)}><Icon name="add" size={18} /> ליומן</button>
          <button class="btn secondary small" onClick={() => addToCalendar(`עלייה לתורה – ${b.parsha ?? b.special ?? ''}${who}`, b.shabbatCivil)}><Icon name="add" size={18} /> שבת העלייה ליומן</button>
          <button class="btn ghost small" onClick={() => shareText(label, `${label}${who}\n${when(b.date, b.civil)}\nשבת: ${b.parsha ?? b.special ?? ''} – ${when(b.shabbat, b.shabbatCivil)}`)}><Icon name="share" size={18} /> שיתוף</button>
        </div>
      </Card>
    );
  } else {
    const r: SimpleDate = tab === 'brit' ? britMilah(hb, place, s.zmanim) : tab === 'pidyon' ? pidyonHaBen(hb, place, s.zmanim) : upsherin(hb, place, s.zmanim);
    const title = `${TITLES[tab]}${who}`;
    result = (
      <Card title={title}>
        <div class="big">{when(r.date, r.civil)}</div>
        <div class="muted small">{tab === 'brit' ? 'היום השמיני ללידה (יום הלידה = יום 1)' : tab === 'pidyon' ? 'היום ה-31 ללידה (לאחר 30 יום מלאים)' : 'יום ההולדת השלישי לפי התאריך העברי'}</div>
        {r.notes.map(n => <p class="faint small">{n}</p>)}
        <div class="row wrap">
          <button class="btn secondary small" onClick={() => addToCalendar(title, r.civil)}><Icon name="add" size={18} /> ליומן</button>
          <button class="btn ghost small" onClick={() => shareText(title, `${title}\n${when(r.date, r.civil)}`)}><Icon name="share" size={18} /> שיתוף</button>
        </div>
      </Card>
    );
  }

  return (
    <div class="screen">
      <TopBar title="מחשבון שמחות" sub={TITLES[tab]} backTo={true} />
      <Seg value={tab} onChange={setTab} label="סוג" options={[['bar', 'בר/בת מצווה'], ['brit', 'ברית'], ['pidyon', 'פדיון הבן'], ['upsherin', 'חלאקה']]} />
      <Card>
        <label class="field"><span class="lbl">שם (רשות)</span><input class="input" value={name} onInput={e => setName((e.target as HTMLInputElement).value)} /></label>
        <DualDateInput label="תאריך הלידה" value={birth} onChange={setBirth} agoLabel="גיל היום" kind="birthday" afterSunset={afterSunset} />
        <Toggle label="הלידה הייתה אחרי השקיעה" hint="אחרי השקיעה – כבר היום העברי הבא" checked={afterSunset} onChange={setAfterSunset} />
        <div class="faint">תאריך לידה עברי: <b>{formatHeb(hb)}</b></div>
        {tab === 'bar' && <>
          <div class="field" style={{ marginTop: 8 }}><span class="lbl">בן / בת</span><Seg value={girl ? 'f' : 'm'} onChange={v => setGirl(v === 'f')} options={[['m', 'בר מצווה (13)'], ['f', 'בת מצווה (12)']]} /></div>
          <div class="field"><span class="lbl">מקום הקריאה בתורה</span><Seg value={il ? 'il' : 'd'} onChange={v => setIl(v === 'il')} options={[['il', 'ארץ ישראל'], ['d', 'חוץ לארץ']]} /></div>
        </>}
      </Card>
      {result}
      <p class="faint">החישוב לפי הכללים המקובלים; במקרים מיוחדים (לידה בבין השמשות, אדר בשנה מעוברת, לידה בחו״ל וחגיגה בארץ) כדאי לאמת עם רב.</p>
    </div>
  );
}

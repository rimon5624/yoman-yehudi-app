// Greeting card for a birthday / anniversary (upgrade of the plain share card): choose a wish, add a personal line and
// a colour, preview, then share as an image – with the Hebrew date and the age / years.
import { useMemo, useState } from 'preact/hooks';
import { specials, now } from '../data/store';
import { TopBar, Card, Field, Seg, Empty } from '../ui/ui';
import { renderCard, shareCard, type CardContent } from '../services/shareCard';
import { nextOccurrence, originalHDate } from '../engine/anniversary';
import { formatHeb, fromDayKey, dayKey, HEB_WEEKDAYS } from '../engine/hebrew';

const WISHES = {
  birthday: ['עד מאה ועשרים בבריאות ובשמחה!', 'שנה טובה, מתוקה ומלאה ברכה', 'שתזכה/י לכל המשאלות לטובה', 'יום הולדת שמח!'],
  anniversary: ['שתזכו לאריכות ימים ושנים טובות יחד', 'מזל טוב! עוד הרבה שנים של אהבה ושמחה', 'שתמשיכו לבנות בית נאמן בישראל'],
  other: ['מזל טוב!', 'בשעה טובה ומוצלחת'],
};
const greg = (d: Date) => `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}`;

export function GreetingScreen({ id }: { id: string }) {
  const s = specials.value.find(x => x.id === id);
  const [wish, setWish] = useState(0);
  const [custom, setCustom] = useState('');
  const [personal, setPersonal] = useState('');
  const [theme, setTheme] = useState<CardContent['theme']>(s?.kind === 'anniversary' ? 'gold' : 'purple');
  const today = dayKey(now.value);
  const o = s ? nextOccurrence(s, today) : null;
  const kind = s?.kind === 'birthday' || s?.kind === 'anniversary' ? s.kind : 'other';
  const list = WISHES[kind];
  const content = useMemo<CardContent | null>(() => {
    if (!s || !o) return null;
    const d = fromDayKey(o.date);
    const age = kind === 'birthday' ? `חוגג/ת ${o.years}` : kind === 'anniversary' ? `${o.years} שנות נישואין` : '';
    return {
      kicker: kind === 'birthday' ? 'יום הולדת שמח!' : kind === 'anniversary' ? 'מזל טוב ליום הנישואין!' : 'מזל טוב!',
      title: s.name,
      lines: [age, `${formatHeb(o.hd)} · יום ${HEB_WEEKDAYS[d.getDay()]} ${greg(d)}`, custom.trim() || list[wish % list.length], personal.trim()].filter(Boolean),
      footer: s.basis === 'greg' ? undefined : `${kind === 'birthday' ? 'נולד/ה' : 'התאריך המקורי'}: ${formatHeb(originalHDate(s))}`, theme,
    };
  }, [s, o?.date, wish, custom, personal, theme]);
  const img = useMemo(() => { try { return content ? renderCard(content).toDataURL('image/png') : ''; } catch { return ''; } }, [content]);
  if (!s) return <div class="screen"><TopBar title="כרטיס ברכה" backTo={true} /><Card><Empty>הפריט לא נמצא.</Empty></Card></div>;
  if (s.kind === 'yahrzeit') return <div class="screen"><TopBar title="כרטיס" backTo={true} /><Card><Empty>לאזכרה – שיתוף מתוך מסך האזכרה.</Empty></Card></div>;
  return (
    <div class="screen">
      <TopBar title="כרטיס ברכה" sub={s.name} backTo={true} />
      <Card>
        <Field label="ברכה">
          <div class="chips">{list.map((w, i) => <button class="chip" aria-pressed={!custom && wish === i} onClick={() => { setWish(i); setCustom(''); }}>{w}</button>)}</div>
        </Field>
        <Field label="או ברכה משלך"><input class="input" value={custom} placeholder="כתוב ברכה…" data-wish onInput={e => setCustom((e.target as HTMLInputElement).value)} /></Field>
        <Field label="שורה אישית (רשות)"><input class="input" value={personal} placeholder="באהבה, משפחת…" onInput={e => setPersonal((e.target as HTMLInputElement).value)} /></Field>
        <div class="field"><span class="lbl">צבע</span><Seg value={theme ?? 'purple'} onChange={v => setTheme(v)} options={[['purple', 'סגול'], ['gold', 'זהב'], ['blue', 'כחול'], ['gray', 'אפור']]} /></div>
      </Card>
      {img && <img class="share-preview" src={img} alt="תצוגה מקדימה של הכרטיס" data-card-preview />}
      <button class="btn block" disabled={!content} onClick={() => content && shareCard(content, `greeting-${id}.png`)}>שיתוף הכרטיס</button>
      <p class="faint small">התאריך הקרוב לפי {s.basis === 'greg' ? 'התאריך הלועזי' : 'התאריך העברי'}; הגיל לפי מה שהוזן בתאריך המקורי.</p>
    </div>
  );
}

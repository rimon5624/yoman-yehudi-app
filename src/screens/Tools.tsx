// Small tools: mourning calculator, gematria, Kiddush Levana, hafrashat challah, maaser kesafim.
import { useMemo, useState } from 'preact/hooks';
import { HDate } from '@hebcal/core';
import { settings, saveSettings, currentPlace, now, uid, showToast, newSpecial, saveSpecial } from '../data/store';
import { TopBar, Card, Field, Seg, Toggle, DualDateInput, Empty, fmtGreg, fmtTime, nav, confirmDialog } from '../ui/ui';
import { Icon } from '../ui/icons';
import { mourning, gematria, levana, challah, CHALLAH_SHIUR, CHALLAH_MIN_NO_BRACHA, maaserBalance } from '../engine/extras';
import { hebrewBirth } from '../engine/lifecycle';
import { formatHeb, fromDayKey, dayKey, gem, HEB_WEEKDAYS } from '../engine/hebrew';
import { shareText } from '../services/share';

const line = (hd: HDate) => `${formatHeb(hd)} · יום ${HEB_WEEKDAYS[hd.greg().getDay()]}, ${fmtGreg(hd.greg())}`;
const fmtDT = (d: Date) => `${d.toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' })}, ${fmtTime(d)}`;

// ------------------------------------------------------------------ Mourning
export function MourningScreen() {
  const s = settings.value, place = currentPlace.value;
  const [name, setName] = useState('');
  const [death, setDeath] = useState(dayKey(now.value));
  const [deathAfter, setDeathAfter] = useState(false);
  const [burial, setBurial] = useState(dayKey(now.value));
  const [parent, setParent] = useState(true);
  const d = hebrewBirth(death, deathAfter), b0 = new HDate(fromDayKey(burial));
  const b = b0.abs() < d.abs() ? d : b0;
  const m = mourning(d, b, parent, place, s.zmanim);
  const saveYahrzeit = async () => {
    const sp = newSpecial('yahrzeit'); sp.name = name.trim() || 'נפטר/ה'; sp.gregDate = death; sp.afterSunset = deathAfter;
    await saveSpecial(sp); showToast('האזכרה נשמרה ביומן', 'ok', { label: 'פתיחה', fn: () => nav(`/special/${sp.id}`) });
  };
  const text = [`${name ? name + ' – ' : ''}לוח אבלות`, `פטירה: ${line(d)}`, `קבורה: ${line(b)}`, `סיום השבעה (בבוקר): ${line(m.shivaEnd)}`, `סיום השלושים (בבוקר): ${line(m.sheloshimEnd)}`,
    m.kaddishEnd ? `סיום אמירת קדיש (11 חודשים) – בסביבות: ${line(m.kaddishEnd)}` : '', m.twelveMonthsEnd ? `סיום 12 חודשי אבלות: ${line(m.twelveMonthsEnd)}` : '', `יארצייט ראשון: ${line(m.firstYahrzeit)} (מתחיל בערב שלפני)`].filter(Boolean).join('\n');
  return (
    <div class="screen">
      <TopBar title="מחשבון אבלות" sub="שבעה, שלושים, קדיש ויארצייט" backTo={true} />
      <Card>
        <Field label="שם הנפטר/ת (רשות)"><input class="input" value={name} onInput={e => setName((e.target as HTMLInputElement).value)} /></Field>
        <DualDateInput label="תאריך הפטירה" value={death} onChange={setDeath} />
        <Toggle label="הפטירה הייתה אחרי השקיעה" checked={deathAfter} onChange={setDeathAfter} />
        <DualDateInput label="תאריך הקבורה" value={burial} onChange={setBurial} />
        <div class="field"><span class="lbl">קרבה</span><Seg value={parent ? 'p' : 'o'} onChange={v => setParent(v === 'p')} options={[['p', 'אב / אם'], ['o', 'קרוב אחר (בן/בת, אח/ות, בן/בת זוג)']]} /></div>
      </Card>
      <Card title="התאריכים">
        <div class="list">
          <div class="item"><div class="grow"><div class="t">שבעה</div><div class="s">מהקבורה ({line(b)}) עד הבוקר של {line(m.shivaEnd)}</div>
            {m.shabbatInShiva.length > 0 && <div class="s">שבת בתוך השבעה: {m.shabbatInShiva.map(x => fmtGreg(x.greg())).join(', ')} – נספרת, ללא אבלות בפרהסיא</div>}</div></div>
          <div class="item"><div class="grow"><div class="t">שלושים</div><div class="s">עד הבוקר של {line(m.sheloshimEnd)}</div></div></div>
          {m.kaddishEnd && <div class="item"><div class="grow"><div class="t">אמירת קדיש – 11 חודשים</div><div class="s">בסביבות {line(m.kaddishEnd)} · יש מנהגים שונים מתי בדיוק מפסיקים</div></div></div>}
          {m.twelveMonthsEnd && <div class="item"><div class="grow"><div class="t">12 חודשי אבלות</div><div class="s">עד {line(m.twelveMonthsEnd)} (גם בשנה מעוברת – 12 חודשים)</div></div></div>}
          <div class="item"><div class="grow"><div class="t">יארצייט ראשון</div><div class="s">{line(m.firstYahrzeit)} · מתחיל בערב שלפני</div></div></div>
        </div>
        {m.warnings.map(w => <div class="banner" style={{ marginTop: 8 }}>{w}</div>)}
        <div class="row wrap" style={{ marginTop: 10 }}>
          <button class="btn secondary small" onClick={saveYahrzeit}><Icon name="candle" size={18} /> שמירה כאזכרה ביומן</button>
          <button class="btn ghost small" onClick={() => shareText('לוח אבלות', text)}><Icon name="share" size={18} /> שיתוף</button>
        </div>
      </Card>
      <p class="faint">חישוב בסיסי לפי הנוהג המקובל. חגים, קבורה בחול המועד, שמועה רחוקה ומקרים מיוחדים משנים את הספירה – יש לשאול רב.</p>
    </div>
  );
}

// ------------------------------------------------------------------ Gematria
export function GematriaScreen() {
  const [t, setT] = useState('');
  const g = gematria(t);
  const words = t.trim().split(/\s+/).filter(Boolean);
  return (
    <div class="screen">
      <TopBar title="גימטריה" backTo={true} />
      <Card>
        <Field label="מילה או משפט"><input class="input" value={t} placeholder="לדוגמה: שלום" onInput={e => setT((e.target as HTMLInputElement).value)} autoFocus /></Field>
        {g.letters > 0 ? <div class="grid two" style={{ gap: 6 }}>
          <div class="zman"><span>מספר הכרחי (רגיל)</span><b class="num big">{g.standard}</b></div>
          <div class="zman"><span>מספר גדול (סופיות 500–900)</span><b class="num">{g.gadol}</b></div>
          <div class="zman"><span>מספר קטן</span><b class="num">{g.katan}</b></div>
          <div class="zman"><span>מספר סידורי</span><b class="num">{g.siduri}</b></div>
          <div class="zman"><span>א״ת ב״ש</span><b>{g.atbash}</b></div>
          <div class="zman"><span>אותיות</span><b class="num">{g.letters}</b></div>
        </div> : <Empty>הקלד טקסט בעברית</Empty>}
        {words.length > 1 && <div class="list" style={{ marginTop: 8 }}>{words.map(w => <div class="item"><div class="grow">{w}</div><b class="num">{gematria(w).standard}</b></div>)}</div>}
      </Card>
      <NumberToHeb />
    </div>
  );
}
function NumberToHeb() {
  const [n, setN] = useState(5787);
  return (
    <Card title="מספר לאותיות">
      <div class="row"><input class="input" type="number" min={1} max={9999} value={n} onInput={e => setN(+(e.target as HTMLInputElement).value || 0)} style={{ maxWidth: 140 }} /><b class="big">{n > 0 ? gem(n) : ''}</b></div>
    </Card>
  );
}

// ------------------------------------------------------------------ Kiddush Levana
export const levanaKey = (hd: HDate) => `${hd.getFullYear()}-${hd.getMonth()}`;
export function LevanaScreen() {
  const s = settings.value, L = s.levana, t = now.value;
  const hd = new HDate(t);
  const months = [hd.add(-15, 'd'), hd, hd.add(15, 'd')].filter((x, i, a) => a.findIndex(y => levanaKey(y) === levanaKey(x)) === i);
  const set = (p: Partial<typeof L>) => saveSettings({ levana: { ...L, ...p } });
  return (
    <div class="screen">
      <TopBar title="ברכת הלבנה" backTo={true} />
      {months.map(m => {
        const l = levana(m, L.startDays, L.endRule);
        const k = levanaKey(m), done = !!s.levanaDone?.[k];
        const state = t < l.start ? 'לפני הזמן' : t > l.end ? 'הזמן עבר' : 'אפשר לברך';
        if (t > l.end && !done && m !== hd) return null;
        return (
          <Card title={`חודש ${l.monthName}`} class={state === 'אפשר לברך' ? 'accent' : ''}>
            <div class="zman"><span>המולד</span><span>{l.moladText}</span></div>
            <div class="zman"><span>מתחילים לברך</span><b>{fmtDT(l.start)}</b></div>
            <div class="zman"><span>סוף הזמן</span><b>{fmtDT(l.end)}</b></div>
            <div class="row between" style={{ marginTop: 8 }}>
              <span class={`badge ${state === 'אפשר לברך' ? '' : 'muted'}`}>{done ? '✓ בירכתי' : state}</span>
              {state !== 'לפני הזמן' && <button class="btn small secondary" onClick={() => saveSettings({ levanaDone: { ...(s.levanaDone ?? {}), [k]: !done } })}>{done ? 'ביטול הסימון' : 'בירכתי'}</button>}
            </div>
          </Card>
        );
      })}
      <Card title="הגדרות לפי מנהג">
        <div class="field"><span class="lbl">מתחילים</span><Seg value={String(L.startDays) as '3' | '7'} onChange={v => set({ startDays: +v as 3 | 7 })} options={[['3', '3 ימים אחרי המולד (אשכנז)'], ['7', '7 ימים (ספרד, קבלה)']]} /></div>
        <div class="field"><span class="lbl">סוף הזמן</span><Seg value={L.endRule} onChange={v => set({ endRule: v })} options={[['moldos', 'חצי חודש (בין מולד למולד)'], ['15', 'ט״ו יום מהמולד']]} /></div>
        <Toggle label="תזכורות" hint="במוצאי השבת הראשונה שבזמן, ובלילה האחרון – אלא אם סימנת שבירכת" checked={L.remind} onChange={v => set({ remind: v })} />
      </Card>
      <p class="faint">נוהגים לברך במוצאי שבת, תחת כיפת השמיים כשהלבנה נראית, ולא בליל שבת או יום טוב. בתשרי – אחרי יום כיפור, ובאב – אחרי תשעה באב. זמני המולד לפי חשבון הלוח (שעון ירושלים הממוצע), כמו בכריזה בבית הכנסת; השעות מוצגות בשעון המכשיר.</p>
    </div>
  );
}

// ------------------------------------------------------------------ Challah
export function ChallahScreen() {
  const s = settings.value, c = s.challah;
  const [kg, setKg] = useState(2);
  const r = challah(kg, c.shiur);
  const set = (p: Partial<typeof c>) => saveSettings({ challah: { ...c, ...p } });
  return (
    <div class="screen">
      <TopBar title="הפרשת חלה" backTo={true} />
      <Card>
        <Field label={`כמות הקמח: ${kg.toFixed(2)} ק״ג`}><input type="range" min={0.5} max={5} step={0.05} value={kg} onInput={e => setKg(+(e.target as HTMLInputElement).value)} aria-label="כמות קמח" /></Field>
        <div class="field"><span class="lbl">שיעור לברכה</span><select class="input" value={c.shiur} onChange={e => set({ shiur: (e.target as HTMLSelectElement).value as any })}>{Object.entries(CHALLAH_SHIUR).map(([k, v]) => <option value={k}>{v.label}</option>)}</select></div>
        <div class={`banner ${r === 'bracha' ? 'info' : ''}`} style={{ marginTop: 8 }}>
          {r === 'bracha' ? 'מפרישים חלה בברכה.' : r === 'noBracha' ? 'מפרישים חלה בלי ברכה.' : `פחות מ-${CHALLAH_MIN_NO_BRACHA} ק״ג – אין חיוב הפרשת חלה.`}
        </div>
      </Card>
      {r !== 'none' && <Card title="סדר ההפרשה">
        <ol class="t-help">
          <li>אחרי הלישה, לפני חלוקת הבצק – מפרישים חתיכה קטנה (כזית).</li>
          {r === 'bracha' && <li>מברכים: <b>בָּרוּךְ אַתָּה ה׳ אֱלֹהֵינוּ מֶלֶךְ הָעוֹלָם, אֲשֶׁר קִדְּשָׁנוּ בְּמִצְוֹתָיו וְצִוָּנוּ לְהַפְרִישׁ חַלָּה</b> (יש מוסיפים "מִן הָעִסָּה").</li>}
          <li>אומרים: <b>הֲרֵי זוֹ חַלָּה</b>.</li>
          <li>את החתיכה עוטפים ושורפים (או עוטפים היטב ומשליכים, לפי ההוראה המקובלת).</li>
        </ol>
      </Card>}
      <Card title="תזכורת שבועית">
        <Toggle label="תזכורת להפרשת חלה" checked={c.remind} onChange={v => set({ remind: v })} />
        {c.remind && <div class="row wrap">
          <Seg value={String(c.weekday) as '4' | '5'} onChange={v => set({ weekday: +v })} options={[['4', 'יום חמישי'], ['5', 'יום שישי']]} />
          <input class="input" type="time" value={c.time} onInput={e => set({ time: (e.target as HTMLInputElement).value || '09:00' })} style={{ maxWidth: 130 }} />
        </div>}
      </Card>
      <p class="faint">השיעורים לפי הפוסקים המקובלים; מבצק שנאפה בכמה פעמים, עיסה שאינה של חיטה/שעורה/כוסמין/שיבולת שועל/שיפון, או בצק מתוק ונוזלי – יש הלכות נוספות. לשאלות – רב.</p>
    </div>
  );
}

// ------------------------------------------------------------------ Maaser kesafim
export function MaaserScreen() {
  const s = settings.value, M = s.maaser;
  const [kind, setKind] = useState<'income' | 'donation'>('income');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(dayKey(now.value));
  const [year, setYear] = useState<'all' | 'heb'>('heb');
  const hy = new HDate(now.value).getFullYear();
  const from = year === 'heb' ? dayKey(new HDate(1, 7, hy).greg()) : undefined;
  const bal = useMemo(() => maaserBalance(M.entries, M.rate, from), [M, from]);
  const add = async () => {
    const a = parseFloat(amount.replace(/,/g, ''));
    if (!(a > 0)) { showToast('סכום לא תקין', 'error'); return; }
    await saveSettings({ maaser: { ...M, entries: [{ id: uid(), date, kind, amount: a, note: note.trim() }, ...M.entries] } });
    setAmount(''); setNote('');
  };
  const money = (n: number) => n.toLocaleString('he-IL', { style: 'currency', currency: 'ILS', maximumFractionDigits: 0 });
  const list = M.entries.filter(e => !from || e.date >= from).sort((a, b) => b.date.localeCompare(a.date));
  return (
    <div class="screen">
      <TopBar title="מעשר כספים" sub={year === 'heb' ? `שנת ${gem(hy)}` : 'כל התקופה'} backTo={true} />
      <Card>
        <div class="grid two" style={{ gap: 6 }}>
          <div class="zman"><span>הכנסות</span><b class="num">{money(bal.income)}</b></div>
          <div class="zman"><span>{M.rate === 0.2 ? 'חומש (20%)' : 'מעשר (10%)'}</span><b class="num">{money(bal.owed)}</b></div>
          <div class="zman"><span>נתתי לצדקה</span><b class="num">{money(bal.donated)}</b></div>
          <div class="zman"><span>{bal.remaining >= 0 ? 'נותר לתת' : 'נתתי מעבר'}</span><b class="num big">{money(Math.abs(bal.remaining))}</b></div>
        </div>
        <div class="row wrap" style={{ marginTop: 8 }}>
          <Seg value={year} onChange={setYear} options={[['heb', 'השנה העברית'], ['all', 'הכול']]} />
          <Seg value={M.rate === 0.2 ? '20' : '10'} onChange={v => saveSettings({ maaser: { ...M, rate: v === '20' ? 0.2 : 0.1 } })} options={[['10', 'מעשר 10%'], ['20', 'חומש 20%']]} />
        </div>
      </Card>
      <Card title="רישום">
        <Seg value={kind} onChange={setKind} options={[['income', 'הכנסה'], ['donation', 'תרומה / צדקה']]} />
        <div class="row wrap" style={{ marginTop: 8 }}>
          <input class="input" inputMode="decimal" placeholder="סכום ₪" value={amount} onInput={e => setAmount((e.target as HTMLInputElement).value)} style={{ maxWidth: 140 }} />
          <input class="input" type="date" aria-label="תאריך" value={date} onInput={e => setDate((e.target as HTMLInputElement).value || dayKey(now.value))} style={{ maxWidth: 170 }} />
        </div>
        <input class="input" style={{ marginTop: 8 }} placeholder={kind === 'income' ? 'מקור (משכורת, בונוס…)' : 'למי (רשות)'} value={note} onInput={e => setNote((e.target as HTMLInputElement).value)} onKeyDown={e => e.key === 'Enter' && add()} />
        <button class="btn block" style={{ marginTop: 8 }} onClick={add}>הוספה</button>
      </Card>
      <Card title="היסטוריה">
        {list.length ? <div class="list">{list.map(e => (
          <div class="item"><span class="bar" style={{ background: e.kind === 'income' ? '#2f9e6b' : '#c77a1a' }} />
            <div class="grow"><div class="t">{e.kind === 'income' ? 'הכנסה' : 'צדקה'} · {money(e.amount)}</div><div class="s">{fmtGreg(fromDayKey(e.date))}{e.note ? ` · ${e.note}` : ''}</div></div>
            <button class="iconbtn" aria-label="מחיקה" onClick={async () => { if (await confirmDialog('למחוק את הרישום?', { danger: true, ok: 'מחיקה' })) saveSettings({ maaser: { ...M, entries: M.entries.filter(x => x.id !== e.id) } }); }}><Icon name="delete" size={18} /></button>
          </div>))}</div> : <Empty>אין רישומים</Empty>}
      </Card>
      <p class="faint">הנתונים נשמרים במכשיר בלבד (ונכללים בגיבוי). אופן חישוב המעשר (ברוטו/נטו, הוצאות שמותר לנכות) – לפי הוראת רב.</p>
    </div>
  );
}

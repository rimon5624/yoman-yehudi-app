// Azkara / yahrzeit prayer order for one or more names: Psalms, Psalm 119 by the letters of the name and נשמה,
// El Malei Rachamim and Kaddish Yatom. Saved names (yahrzeits + manually added) on the side, plus a history log.
// Pinch (or the A-/A+ buttons) changes the text size.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { HDate } from '@hebcal/core';
import { settings, saveSettings, saveSettingsUndoable, specials, uid, showToast } from '../data/store';
import type { AzkaraName } from '../data/types';
import { TopBar, Card, Field, Seg, Toggle, Empty, fmtGreg, parseRoute, route, confirmDialog } from '../ui/ui';
import { Icon } from '../ui/icons';
import { AZKARA_PSALMS, elMalei, fullName, firstName, kaddishYatom } from '../engine/azkara';
import { psalm119Section } from '../engine/tanakh';
import { formatHeb, fromDayKey, gem } from '../engine/hebrew';
import { shareText } from '../services/share';
import { GroupSplit } from '../ui/GroupSplit';
import { TextReader } from './Learning';
import { loadMishnahData, mishnayotForName, type MishnahData } from '../engine/groupSplit';

interface Person { key: string; name: string; parent: string; gender: 'm' | 'f'; source: 'yahrzeit' | 'manual' }

const ALEPH_BET = 'אבגדהוזחטיכלמנסעפצקרשת';

export function AzkaraScreen({ id }: { id?: string }) {
  const s = settings.value;
  const { query } = parseRoute(route.value);
  const [text, setText] = useState<Record<number, string[]> | null>(null);
  useEffect(() => { import('../engine/tehillimText').then(m => setText(m.TEHILLIM)); }, []);

  const saved: Person[] = useMemo(() => [
    ...specials.value.filter(x => x.kind === 'yahrzeit' && !x.archived && x.name.trim()).map(x => ({ key: 'sp:' + x.id, name: x.name, parent: x.parentName ?? '', gender: (x.gender === 'f' ? 'f' : 'm') as 'm' | 'f', source: 'yahrzeit' as const })),
    ...(s.azkaraNames ?? []).map(n => ({ key: 'n:' + n.id, name: n.name, parent: n.parent, gender: n.gender, source: 'manual' as const })),
  ], [specials.value, s.azkaraNames]);

  const [sel, setSel] = useState<string[]>(() => id ? ['sp:' + id] : []);
  const chosen = sel.map(k => saved.find(p => p.key === k)).filter((p): p is Person => !!p);
  const [adding, setAdding] = useState(!id && saved.length === 0);
  const [nName, setNName] = useState(''), [nParent, setNParent] = useState(''), [nGender, setNGender] = useState<'m' | 'f'>('m'), [keep, setKeep] = useState(true);
  const [temp, setTemp] = useState<Person[]>([]); // added for this time only (not saved)
  const people = [...chosen, ...temp];
  const [all119, setAll119] = useState(false);
  const [openPsalms, setOpenPsalms] = useState(false);
  const [mData, setMData] = useState<MishnahData | null>(null);
  useEffect(() => { loadMishnahData().then(setMData); }, []);
  const [mShift, setMShift] = useState<Record<string, number[]>>({});
  const [reading, setReading] = useState<{ ref: string; title: string; url: string } | null>(null);

  const add = async () => {
    const name = nName.trim(); if (!name) return;
    if (keep) {
      const n: AzkaraName = { id: uid(), name, parent: nParent.trim(), gender: nGender };
      await saveSettings({ azkaraNames: [...(settings.value.azkaraNames ?? []), n] });
      setSel(x => [...x, 'n:' + n.id]);
    } else setTemp(t => [...t, { key: 'tmp:' + Date.now(), name, parent: nParent.trim(), gender: nGender, source: 'manual' }]);
    setNName(''); setNParent(''); setAdding(false);
  };
  const toggle = (k: string) => setSel(x => x.includes(k) ? x.filter(y => y !== k) : [...x, k]);
  const removeSaved = async (p: Person) => {
    if (p.source !== 'manual') return;
    await saveSettingsUndoable({ azkaraNames: (settings.value.azkaraNames ?? []).filter(n => 'n:' + n.id !== p.key) }, `"${p.name}" הוסר מהשמות השמורים`);
    setSel(x => x.filter(y => y !== p.key));
  };
  const logSaid = async () => {
    if (!people.length) return;
    const names = people.map(p => fullName(p.name, p.parent, p.gender));
    await saveSettings({ azkaraHistory: [{ at: Date.now(), names }, ...(settings.value.azkaraHistory ?? [])].slice(0, 200) });
    showToast('נשמר בהיסטוריה', 'ok');
  };

  // ---- text size: pinch on the text, or the buttons
  const [scale, setScale] = useState(s.readerScale || 1.15);
  const scaleRef = useRef(scale); scaleRef.current = scale;
  const readerRef = useRef<HTMLDivElement>(null);
  const setAndSave = (v: number) => { const c = Math.max(0.8, Math.min(2.6, Math.round(v * 100) / 100)); setScale(c); saveSettings({ readerScale: c }); };
  useEffect(() => {
    const el = readerRef.current; if (!el) return;
    let d0 = 0, s0 = 1;
    const dist = (e: TouchEvent) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    const ts = (e: TouchEvent) => { if (e.touches.length === 2) { d0 = dist(e); s0 = scaleRef.current; } };
    const tm = (e: TouchEvent) => { if (e.touches.length === 2 && d0) { e.preventDefault(); setScale(Math.max(0.8, Math.min(2.6, s0 * dist(e) / d0))); } };
    const te = (e: TouchEvent) => { if (d0 && e.touches.length < 2) { d0 = 0; setAndSave(scaleRef.current); } };
    el.addEventListener('touchstart', ts, { passive: true });
    el.addEventListener('touchmove', tm, { passive: false });
    el.addEventListener('touchend', te);
    return () => { el.removeEventListener('touchstart', ts); el.removeEventListener('touchmove', tm); el.removeEventListener('touchend', te); };
  }, [text, people.length > 0]);

  const dateLine = query.date ? `${fmtGreg(fromDayKey(query.date), { weekday: true })} · ${formatHeb(new HDate(fromDayKey(query.date)))} (האזכרה מתחילה בערב שלפני)` : '';
  const names = people.map(p => ({ ...p, full: fullName(p.name, p.parent, p.gender) }));
  const letterParts = all119 ? [...ALEPH_BET].map(l => ({ title: `אות ${l}`, letter: l }))
    : [...names.flatMap(p => [...firstName(p.name).replace(/[֑-ׇ]/g, '')].filter(ch => /[א-ת]/.test(ch)).map(l => ({ title: `אות ${l} – ${firstName(p.name)}`, letter: l }))),
      ...(names.length ? [...'נשמה'].map(l => ({ title: `אות ${l} – נשמה`, letter: l })) : [])];

  const share = () => {
    const lines = [`תפילה ולימוד לעילוי נשמת ${names.map(n => n.full).join(', ')}`, dateLine, '', `תהילים: ${AZKARA_PSALMS.map(gem).join(', ')}`,
      'פרק קי״ט לפי האותיות: ' + letterParts.map(p => `${p.letter} (${gem(psalm119Section(p.letter)!.from)}–${gem(psalm119Section(p.letter)!.to)})`).join(', '),
      '', ...names.map(n => elMalei(n.full, n.gender))].filter((l, i, a) => l || a[i - 1]);
    shareText('לעילוי נשמת ' + names.map(n => n.name).join(', '), lines.join('\n'));
  };

  const history = (s.azkaraHistory ?? []).slice(0, 30);
  const side = (
    <div class="azkara-side">
      <Card title="שמות שמורים" action={<button class="btn ghost small" onClick={() => setAdding(a => !a)}><Icon name="add" size={18} /> שם</button>}>
        {saved.length ? <div class="chips">{saved.map(p => (
          <span class="chip-wrap">
            <button class="chip" aria-pressed={sel.includes(p.key)} onClick={() => toggle(p.key)}>{sel.includes(p.key) ? '✓ ' : ''}{fullName(p.name, p.parent, p.gender)}{p.source === 'yahrzeit' ? ' 🕯' : ''}</button>
            {p.source === 'manual' && <button class="chip-x" aria-label={`הסרת ${p.name}`} onClick={() => removeSaved(p)}>×</button>}
          </span>))}</div>
          : <Empty>אין עדיין שמות שמורים</Empty>}
        <div class="faint small" style={{ marginTop: 6 }}>🕯 = מתוך האזכרות ביומן. אפשר לבחור כמה שמות יחד.</div>
        {adding && <div style={{ marginTop: 10 }}>
          <Field label="שם הנפטר/ת"><input class="input" value={nName} placeholder="לדוגמה: יוסף" onInput={e => setNName((e.target as HTMLInputElement).value)} /></Field>
          <Field label="שם האב / האם"><input class="input" value={nParent} placeholder="לדוגמה: אברהם" onInput={e => setNParent((e.target as HTMLInputElement).value)} /></Field>
          <div class="field"><span class="lbl">לשון</span><Seg value={nGender} onChange={setNGender} options={[['m', 'זכר'], ['f', 'נקבה']]} /></div>
          <Toggle label="לשמור ברשימת השמות" checked={keep} onChange={setKeep} />
          <button class="btn block" disabled={!nName.trim()} onClick={add}>הוספה לתפילה</button>
        </div>}
      </Card>
      <GroupSplit forWhom={names.length ? 'לעילוי נשמת ' + names.map(n => n.full).join(', ') : ''} />
      <details class="card" open={false}>
        <summary><b>היסטוריה</b> <span class="muted small">({(s.azkaraHistory ?? []).length})</span></summary>
        {history.length ? <div class="list">{history.map(h => (
          <div class="item"><div class="grow"><div class="t">{h.names.join(', ')}</div><div class="s">{new Date(h.at).toLocaleString('he-IL', { dateStyle: 'medium', timeStyle: 'short' })} · {formatHeb(new HDate(new Date(h.at)), false)}</div></div></div>
        ))}</div> : <Empty>עוד לא נשמרו אמירות</Empty>}
      </details>
    </div>
  );

  return (
    <div class="screen">
      <TopBar title="תפילה לאזכרה" sub={names.length ? names.map(n => n.name).join(', ') : 'בחר או הוסף שם'} backTo={true} actions={<>
        <button class="iconbtn" aria-label="הקטנת הכתב" onClick={() => setAndSave(scale - 0.1)}>א-</button>
        <button class="iconbtn" aria-label="הגדלת הכתב" onClick={() => setAndSave(scale + 0.1)}>א+</button>
        {names.length > 0 && <button class="iconbtn" aria-label="שיתוף" onClick={share}><Icon name="share" /></button>}
      </>} />
      <div class="azkara-layout">
        {side}
        <div class="azkara-main">
          {!names.length ? <Card><Empty>בחר שם מהרשימה או הוסף שם חדש – והתפילה תוצג עם השם.</Empty></Card> : !text ? <Card><Empty>טוען…</Empty></Card> : (
            <div ref={readerRef} class="reader" style={{ '--rs': scale } as any}>
              <div class="reader-head">
                <div class="reader-title">לעילוי נשמת {names.map(n => n.full).join(' · ')}</div>
                {dateLine && <div class="muted small">{dateLine}</div>}
                <div class="faint small">צביטה על הטקסט מגדילה ומקטינה את הכתב</div>
              </div>

              <h3>תהילים</h3>
              <Toggle label="פתיחת כל פרקי התהילים" checked={openPsalms} onChange={setOpenPsalms} />
              {AZKARA_PSALMS.map(c => (
                <details class="psalm" open={openPsalms} key={c + String(openPsalms)}>
                  <summary>פרק {gem(c)}</summary>
                  <p class="verses">{text[c].map((v, i) => <span><sup>{gem(i + 1)}</sup> {v} </span>)}</p>
                </details>
              ))}

              <h3>פרק קי״ט – לפי אותיות {all119 ? 'האלף-בית' : 'השם ו"נשמה"'}</h3>
              <Toggle label="הצגת כל פרק קי״ט" checked={all119} onChange={setAll119} />
              {letterParts.map(p => {
                const sec = psalm119Section(p.letter)!;
                return (
                  <div class="letter-part">
                    <div class="letter-head"><b class="heb-letter">{sec.letter}</b><span>{p.title}</span></div>
                    <p class="verses">{text[119].slice(sec.from - 1, sec.to).map((v, i) => <span><sup>{gem(sec.from + i)}</sup> {v} </span>)}</p>
                  </div>
                );
              })}

              <h3>משניות לפי אותיות השם ו"נשמה"</h3>
              {!mData ? <p class="faint">טוען…</p> : names.map(n => {
                const fn = firstName(n.name), list = mishnayotForName(fn, mData, mShift[n.key] ?? []);
                return <div class="list card" data-mishnah-letters>{names.length > 1 && <div class="faint small">{fn}</div>}{list.map((m, i) => (
                  <div class="item" style={{ minHeight: 0 }}>
                    <b class="heb-letter">{m.letter}</b>
                    <div class="grow"><div class="t">{m.he}</div><div class="s">{m.part === 'name' ? `משם ${fn}` : 'נשמה'} · {m.words} מילים</div></div>
                    {m.ref && <button class="btn ghost small" onClick={() => setReading({ ref: m.ref, title: `משנה ${m.he}`, url: `https://www.sefaria.org/${encodeURIComponent(m.ref.replace(/ /g, '_'))}?lang=he` })}>קריאה</button>}
                    {m.alternatives > 1 && <button class="btn ghost small" aria-label={`משנה אחרת לאות ${m.letter}`} onClick={() => setMShift(x => { const a = [...(x[n.key] ?? [])]; a[i] = (a[i] ?? 0) + 1; return { ...x, [n.key]: a }; })}>אחרת</button>}
                  </div>))}</div>;
              })}
              <p class="faint small">משנה שמתחילה בכל אות (לפי סדר הש״ס, מועדפות משניות קצרות). מקור: Sefaria – {mData ? Object.keys(mData.versions).join(', ') : ''}.</p>

              <h3>אֵל מָלֵא רַחֲמִים</h3>
              {names.map(n => <p class="prayer">{elMalei(n.full, n.gender)}</p>)}
              {names.some(n => n.source === 'yahrzeit' && !n.parent) && <p class="faint small">אפשר להוסיף את שם האב/האם בעריכת האזכרה, והוא ייכנס לתפילה.</p>}
              <p class="faint small">נוסח אשכנז. בעדות המזרח נאמרת "השכבה" בנוסח אחר – יש לומר מתוך הסידור.</p>

              <h3>קַדִּישׁ יָתוֹם</h3>
              <p class="faint small">נאמר במניין (עשרה). בסוגריים – תשובות הציבור.</p>
              {kaddishYatom(s.nusach).map(l => <p class="prayer kaddish">{l.split(/(\([^)]*\))/).map(part => part.startsWith('(') ? <span class="resp">{part}</span> : part)}</p>)}

              <button class="btn block" style={{ marginTop: 16 }} onClick={logSaid}>✓ נאמר – שמירה בהיסטוריה</button>
              <p class="faint small" style={{ marginTop: 10 }}>טקסט התהילים: כתב יד לנינגרד (נחלת הכלל) דרך Open Scriptures Hebrew Bible, ללא טעמים. יש הבדלי נוסח ומנהג בין הקהילות.</p>
            </div>
          )}
        </div>
      </div>
      <TextReader open={!!reading} r={reading} onClose={() => setReading(null)} />
    </div>
  );
}


// "Prayers & blessings today": what to add in the Amidah, Hallel, Birkat HaMazon and Me'ein Shalosh – from the Hebrew
// date (after sunset → the next Hebrew day), Israel/diaspora and nusach – plus the texts (Sefaria) with today's
// additions highlighted and the ones not said today dimmed.
import { useEffect, useState } from 'preact/hooks';
import { HDate } from '@hebcal/core';
import { settings, currentPlace, now } from '../data/store';
import { TopBar, Card, Sheet, Empty, fmtGreg, fmtTime } from '../ui/ui';
import { Icon } from '../ui/icons';
import { dayInserts, type Insert } from '../engine/inserts';
import { computeZmanim } from '../engine/zmanim';
import { formatHeb } from '../engine/hebrew';
import { fetchSefaria, type TextResult } from '../services/texts';
import { PRAYER_TEXTS, classifyParagraphs, type PrayerText } from '../engine/prayerTexts';

function InsertList({ items }: { items: Insert[] }) {
  if (!items.length) return <div class="faint">אין תוספות היום.</div>;
  return <div class="list">{items.map(i => (
    <div class="item" style={{ minHeight: 0 }}><div class="grow">
      <div class="s">{i.where}</div><div class="t">{i.what}</div>{i.note && <div class="faint small">{i.note}</div>}
    </div></div>))}</div>;
}

export function PrayersScreen() {
  const s = settings.value, place = currentPlace.value;
  const t = now.value;
  const sunset = computeZmanim(place, t, s.zmanim).find(z => z.key === 'sunset')?.time ?? null;
  const after = !!(sunset && t.getTime() >= sunset.getTime());
  const [offset, setOffset] = useState(0);
  const base = new HDate(t);
  const hd = new HDate(base.abs() + (after ? 1 : 0) + offset);
  const r = dayInserts(hd, { il: place.il, nusach: s.nusach, walled: place.id === 'jerusalem' });
  const [open, setOpen] = useState<PrayerText | null>(null);
  const civil = hd.greg();
  return (
    <div class="screen">
      <TopBar title="תפילות וברכות" sub={`${formatHeb(hd)} · ${r.summary}`} backTo={true} actions={<>
        <button class="iconbtn" aria-label="יום קודם" onClick={() => setOffset(o => o - 1)}><Icon name="prev" /></button>
        <button class="iconbtn" aria-label="יום הבא" onClick={() => setOffset(o => o + 1)}><Icon name="next" /></button>
      </>} />
      <div class={`banner ${offset ? '' : 'info'}`} data-prayer-day>
        {offset === 0
          ? <span>{after ? <>אחרי השקיעה ({fmtTime(sunset)}) – התאריך העברי כבר <b>{formatHeb(hd, false)}</b></> : <>היום: <b>{formatHeb(hd, false)}</b>, {fmtGreg(civil, { weekday: true, year: false })}</>}. {place.il ? 'ארץ ישראל' : 'חוץ לארץ'} · נוסח {s.nusach === 'ashkenaz' ? 'אשכנז' : s.nusach === 'sephard' ? 'ספרד' : 'עדות המזרח'}</span>
          : <span>מוצג: <b>{formatHeb(hd, false)}</b>, {fmtGreg(civil, { weekday: true })} · <button class="linklike" onClick={() => setOffset(0)}>חזרה להיום</button></span>}
      </div>
      <Card title="תפילת העמידה"><InsertList items={r.amidah} /></Card>
      <Card title="הלל"><div data-hallel>{r.hallel ?? 'אין הלל'}</div></Card>
      <Card title="ברכת המזון"><InsertList items={r.birkat} /></Card>
      <Card title="ברכה מעין שלוש (על המחיה / הגפן / העץ)"><InsertList items={r.meein} /></Card>
      <div class="section-title">נוסח התפילות</div>
      <div class="list card">{PRAYER_TEXTS.map(p => (
        <button class="item" style={{ textAlign: 'start' }} onClick={() => setOpen(p)}>
          <div class="grow"><div class="t">{p.title}</div><div class="s">{p.sub}</div></div><Icon name="next" />
        </button>))}</div>
      <p class="faint small">התוספות מחושבות לפי התאריך העברי, המקום והנוסח שבהגדרות. במנהגים יש הבדלים בין קהילות – בדוק בסידור או שאל רב.</p>
      <PrayerReader text={open} nusach={s.nusach} marks={r} onClose={() => setOpen(null)} />
    </div>
  );
}

/** Highlights paragraphs of today's additions and dims those not said today (matched on text without nikud). */
function PrayerReader({ text, nusach, marks, onClose }: { text: PrayerText | null; nusach: 'ashkenaz' | 'sephard' | 'edot'; marks: ReturnType<typeof dayInserts>; onClose: () => void }) {
  const [res, setRes] = useState<TextResult | null>(null);
  const [err, setErr] = useState('');
  const [size, setSize] = useState(settings.value.readerScale ?? 1.15);
  const ref = text?.refs[nusach] ?? text?.refs.ashkenaz;
  useEffect(() => { if (!ref) return; setRes(null); setErr(''); fetchSefaria(ref).then(setRes).catch(e => setErr(String(e?.message ?? e))); }, [ref]);
  const cls = res && text ? classifyParagraphs(text, res.paragraphs, marks.status) : [];
  return (
    <Sheet open={!!text} onClose={onClose} title={text?.title ?? ''} class="reader-sheet">
      <div class="row" style={{ gap: 6, marginBottom: 6 }}>
        <button class="btn ghost small" onClick={() => setSize(x => Math.max(0.9, x - 0.1))} aria-label="הקטנת כתב">א-</button>
        <button class="btn ghost small" onClick={() => setSize(x => Math.min(2, x + 0.1))} aria-label="הגדלת כתב">א+</button>
        <span class="faint small grow">מסומן: מה שאומרים היום · מעומעם: מה שלא אומרים היום</span>
      </div>
      {!res && !err && <Empty>טוען את הנוסח…</Empty>}
      {err && <div class="banner">לא ניתן לטעון את הנוסח ({err}). <a href={`https://www.sefaria.org/${encodeURIComponent(ref ?? '')}`} target="_blank" rel="noopener">פתיחה בספריא</a></div>}
      {res && <div class="text-reader prayer" style={{ fontSize: `${size}rem` }}>
        {res.paragraphs.map((p, i) => { const c = cls[i]; return <p class={c ? `p-${c}` : ''} data-mark={c || undefined}>{c === 'on' && <span class="tag">היום</span>}{p}</p>; })}
        <p class="faint small">מקור: Sefaria – {res.heRef} · {res.version}{res.license ? ` (${res.license})` : ''}</p>
      </div>}
    </Sheet>
  );
}

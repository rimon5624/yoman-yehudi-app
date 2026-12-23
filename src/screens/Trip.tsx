import { ShareMenu } from '../ui/ShareMenu';
import type { ShareDoc } from '../services/exportDoc';
// Trip planner: destination Shabbat / holiday times, flight vs. Shabbat warnings, Tefillat HaDerech.
import { useState } from 'preact/hooks';
import { settings, saveSettings, saveSettingsUndoable, currentPlace, uid, now } from '../data/store';
import { WeatherDays } from '../ui/Weather';
import { dayRange } from '../engine/holyCheck';
import { TopBar, Card, Field, Toggle, DualDateInput, Empty, fmtGreg, confirmDialog } from '../ui/ui';
import { PlacePicker } from '../ui/PlacePicker';
import { tripInfo, TEFILLAT_HADERECH, type Trip } from '../engine/trip';
import { reschedule } from '../services/notifications';
import { dayKey, addDays, fromDayKey, formatHeb } from '../engine/hebrew';
import { HDate } from '@hebcal/core';

const fmtAt = (d: Date, tz: string) => new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz }).format(d);

function tripDoc(t: Trip, homeName: string, homeTz: string, info: ReturnType<typeof tripInfo>): ShareDoc {
  const dt = (v: string) => v ? v.replace('T', ' ') : '';
  return {
    title: `נסיעה ל${t.place.name}`, fileBase: `trip-${t.from}`,
    subtitle: `${fmtGreg(fromDayKey(t.from))} – ${fmtGreg(fromDayKey(t.to))}`,
    sections: [
      { heading: 'טיסות ונסיעות', columns: ['', 'מועד (שעון מקומי)'], rows: [['יציאה', dt(t.departAt) && `${dt(t.departAt)} (${homeName})`], ['הגעה', dt(t.arriveAt) && `${dt(t.arriveAt)} (${t.place.name})`], ['חזרה', dt(t.returnAt) && `${dt(t.returnAt)} (${t.place.name})`]].filter(r => r[1]) },
      { heading: `שבתות וחגים ב${t.place.name} (שעון מקומי)`, columns: ['תאריך', 'תאריך עברי', 'מה', 'שעה'], rows: info.days.flatMap(d => d.items.map(i => [new Date(fromDayKey(d.day)).toLocaleDateString('he-IL', { weekday: 'short', day: 'numeric', month: 'numeric' }), formatHeb(new HDate(fromDayKey(d.day))), i.title, i.time ? fmtAt(i.time, t.place.tz) : ''])) },
      { heading: 'לתשומת לב', rows: info.warnings.map(w => [w.replace(/^⚠\s*/, '')]) },
    ], footer: 'נוצר ביומן יהודי',
  };
}

export function TripScreen() {
  const s = settings.value, home = currentPlace.value;
  const [edit, setEdit] = useState<Trip | null>(null);
  const [pick, setPick] = useState(false);
  const [show, setShow] = useState(false);
  const saveTrips = async (trips: Trip[]) => { await saveSettings({ trips }); reschedule(true); };
  const blank = (): Trip => ({ id: uid(), name: '', place: home, from: dayKey(addDays(now.value, 7)), to: dayKey(addDays(now.value, 14)), departAt: '', arriveAt: '', returnAt: '', remind: true });
  const trips = [...(s.trips ?? [])].sort((a, b) => a.from.localeCompare(b.from));
  if (edit) {
    const t = edit, info = tripInfo(t, home, s.zmanim);
    const set = (p: Partial<Trip>) => setEdit({ ...t, ...p });
    return (
      <div class="screen">
        <TopBar title={t.name || 'טיול חדש'} sub="תכנון נסיעה" backTo={true} actions={<button class="btn small" onClick={async () => { await saveTrips([...trips.filter(x => x.id !== t.id), { ...t, name: t.name || t.place.name }]); setEdit(null); }}>שמירה</button>} />
        <Card>
          <Field label="יעד"><button class="input" style={{ textAlign: 'start' }} onClick={() => setPick(true)}>{t.place.id === home.id ? 'בחירת יעד…' : t.place.name}</button></Field>
          <Field label="שם (רשות)"><input class="input" value={t.name} placeholder={t.place.name} onInput={e => set({ name: (e.target as HTMLInputElement).value })} /></Field>
          <DualDateInput label="מתאריך" value={t.from} onChange={v => set({ from: v, to: t.to < v ? v : t.to })} />
          <DualDateInput label="עד תאריך" value={t.to} onChange={v => set({ to: v })} />
          <Field label={`יציאה (שעון ${home.name})`}><input class="input" type="datetime-local" value={t.departAt} onInput={e => set({ departAt: (e.target as HTMLInputElement).value })} /></Field>
          <Field label={`הגעה (שעון ${t.place.name})`}><input class="input" type="datetime-local" value={t.arriveAt} onInput={e => set({ arriveAt: (e.target as HTMLInputElement).value })} /></Field>
          <Field label={`חזרה – יציאה מהיעד (שעון ${t.place.name})`}><input class="input" type="datetime-local" value={t.returnAt} onInput={e => set({ returnAt: (e.target as HTMLInputElement).value })} /></Field>
          <Toggle label="תזכורות" hint="תפילת הדרך בזמן היציאה והחזרה, והדלקת נרות לפי שעון היעד" checked={t.remind} onChange={v => set({ remind: v })} />
        </Card>
        <div class="row" style={{ justifyContent: 'flex-end', margin: '4px 0' }}><ShareMenu doc={() => tripDoc(t, home.name, home.tz, info)} label="שיתוף פרטי הנסיעה" /></div>
        {info.warnings.map(w => <div class={`banner ${w.startsWith('⚠') ? '' : 'info'}`}>{w}</div>)}
        <div class="section-title">שבתות וחגים ב{t.place.name} (שעון מקומי)</div>
        {info.days.length ? <div class="list card">{info.days.map(d => (
          <div class="item"><div class="grow"><div class="t">{new Date(fromDayKey(d.day)).toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' })} · {formatHeb(new HDate(fromDayKey(d.day)))}</div>
            <div class="s">{d.items.map(i => i.time ? `${i.title} ${fmtAt(i.time, t.place.tz)}` : i.title).join(' · ')}</div></div></div>))}</div>
          : <Card><Empty>אין שבת או חג בתאריכי הנסיעה.</Empty></Card>}
        {t.place.id !== home.id && <><div class="section-title">מזג אוויר ב{t.place.name}</div>
          <Card><WeatherDays place={t.place} days={dayRange(t.from, t.to)} /></Card></>}
        <PlacePicker open={pick} onClose={() => setPick(false)} onPick={p => { set({ place: p }); setPick(false); }} title="יעד הנסיעה" />
      </div>
    );
  }
  return (
    <div class="screen">
      <TopBar title="נסיעות וטיסות" sub="זמני שבת ביעד, תפילת הדרך" backTo={true} actions={<button class="btn small" onClick={() => setEdit(blank())}>נסיעה חדשה</button>} />
      {trips.length === 0 && <Card><Empty actions={[{ label: '+ נסיעה חדשה', onClick: () => setEdit(blank()) }]}>עוד לא הוגדרה נסיעה. "נסיעה חדשה" – בחר יעד ותאריכים, ותקבל את זמני השבת והחגים ביעד ובדיקת הטיסה מול השבת.</Empty></Card>}
      <div class="list">{trips.map(t => (
        <div class="item card">
          <button class="grow linkbtn" style={{ textAlign: 'start' }} onClick={() => setEdit(t)}><div class="t">{t.name || t.place.name}</div><div class="s">{fmtGreg(fromDayKey(t.from))} – {fmtGreg(fromDayKey(t.to))}{tripInfo(t, home, s.zmanim).warnings.some(w => w.startsWith('⚠')) ? ' · ⚠ יש התנגשות עם שבת' : ''}</div></button>
          <button class="btn ghost small" onClick={() => saveSettings({ placeId: t.place.id === 'gps' ? 'gps' : t.place.id, travelPlaceId: t.place.id, customPlaces: s.customPlaces.some(p => p.id === t.place.id) || t.place.id.indexOf(':') < 0 ? s.customPlaces : [...s.customPlaces, t.place] })}>זמנים לפי היעד</button>
          <button class="iconbtn" aria-label="מחיקה" onClick={async () => { await saveSettingsUndoable({ trips: trips.filter(x => x.id !== t.id) }, 'הנסיעה נמחקה'); reschedule(true); }}>✕</button>
        </div>))}</div>
      <Card title="תפילת הדרך">
        <button class="btn secondary small" onClick={() => setShow(!show)}>{show ? 'הסתרה' : 'הצגת הנוסח'}</button>
        {show && <p class="prayer-text">{TEFILLAT_HADERECH}</p>}
        <p class="faint small">אומרים אחרי היציאה מהעיר (ממרחק של כ-70 אמה מהבתים האחרונים), בנסיעה של פרסה (כ-4 ק״מ) לפחות; פעם אחת בכל יום של הנסיעה. בטיסה – אחרי ההמראה. מומלץ לומר מתוך סידור; נוסחים משתנים מעט בין העדות.</p>
      </Card>
    </div>
  );
}

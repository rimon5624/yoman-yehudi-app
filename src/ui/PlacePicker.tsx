import { useState } from 'preact/hooks';
import { settings, saveSettings, allPlaces, showToast, uid, placeById } from '../data/store';
import { CITIES, type Place } from '../engine/cities';
import { matches } from '../engine/search';
import { Sheet, Field, Toggle } from './ui';
import { Icon } from './icons';
import { getLocation, LOC_MESSAGES } from '../services/location';
import { locStatus } from '../services/location';

const deviceTz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const ALL_TZ: string[] = (Intl as any).supportedValuesOf ? (Intl as any).supportedValuesOf('timeZone') : ['Asia/Jerusalem', 'Europe/London', 'America/New_York'];

/** The 'gps' place for a fix: nearest listed city for the name, elevation and candle-lighting custom. */
export function placeFromFix(lat: number, lon: number, altitude?: number | null): Place {
  const tz = deviceTz();
  let best = CITIES[0], bd = Infinity;
  for (const c of CITIES) { const d = (c.lat - lat) ** 2 + ((c.lon - lon) * Math.cos(lat * Math.PI / 180)) ** 2; if (d < bd) { bd = d; best = c; } }
  const km = Math.sqrt(bd) * 111;
  const il = tz === 'Asia/Jerusalem' || tz === 'Asia/Hebron' || tz === 'Asia/Gaza' || (lat > 29.4 && lat < 33.4 && lon > 34.2 && lon < 35.95);
  return {
    id: 'gps', name: km < 15 ? `המיקום שלי (ליד ${best.name})` : 'המיקום שלי', en: 'My location', lat, lon,
    elevation: altitude && altitude > 0 ? Math.round(altitude) : (km < 15 ? best.elevation : 0),
    tz, il, candleMins: km < 15 ? best.candleMins : (il ? 20 : 18),
  };
}

/**
 * Locates the device and stores it as the 'gps' place. `explicit` = the user pressed the button: errors are shown.
 * On automatic updates (app start) failures are silent and the last known location stays in use.
 */
export async function locateMe(explicit = true): Promise<Place | null> {
  const r = await getLocation(explicit ? 60000 : 10 * 60000);
  locStatus.value = r.ok ? { ok: true, at: Date.now() } : { ok: false, error: r.error, at: Date.now() };
  if (!r.ok) { if (explicit) showToast(LOC_MESSAGES[r.error], 'error'); return null; }
  const p = placeFromFix(r.fix.lat, r.fix.lon, r.fix.altitude);
  const prev = settings.value.lastGps;
  // avoid needless rewrites (and recalculations) when the position barely changed
  if (!prev || Math.abs(prev.lat - p.lat) > 0.002 || Math.abs(prev.lon - p.lon) > 0.002 || prev.name !== p.name) await saveSettings({ lastGps: p });
  return settings.value.lastGps ?? p;
}

export function PlacePicker({ open, onClose, onPick, title = 'בחירת מיקום' }: { open: boolean; onClose: () => void; onPick: (p: Place) => void; title?: string }) {
  const [q, setQ] = useState('');
  const [custom, setCustom] = useState(false);
  const s = settings.value;
  const favs = s.favoritePlaceIds.map(placeById).filter(Boolean) as Place[];
  const list = q ? allPlaces().filter(p => matches(`${p.name} ${p.en}`, q)).slice(0, 40) : allPlaces().slice(0, 80);
  const toggleFav = (id: string) => saveSettings({ favoritePlaceIds: s.favoritePlaceIds.includes(id) ? s.favoritePlaceIds.filter(x => x !== id) : [...s.favoritePlaceIds, id] });
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <button class="btn secondary block" onClick={async () => { const p = await locateMe(); if (p) onPick(p); }}><Icon name="gps" size={20} /> המיקום הנוכחי שלי (GPS)</button>
      <p class="faint">המיקום מתבקש רק בלחיצה זו, אינו נשלח לשום שרת ומשמש לחישוב הזמנים בלבד.</p>
      <input class="input" placeholder="חיפוש עיר (עברית או אנגלית)" value={q} onInput={e => setQ((e.target as HTMLInputElement).value)} style={{ marginBottom: 8 }} />
      {!q && favs.length > 0 && <><div class="section-title">מועדפים</div>
        <div class="list">{favs.map(p => <PlaceRow p={p} fav onPick={onPick} toggleFav={toggleFav} />)}</div></>}
      <div class="section-title">{q ? 'תוצאות' : 'ערים'}</div>
      <div class="list" style={{ maxHeight: '40vh', overflow: 'auto' }}>
        {list.map(p => <PlaceRow p={p} fav={s.favoritePlaceIds.includes(p.id)} onPick={onPick} toggleFav={toggleFav} />)}
        {!list.length && <div class="empty">לא נמצאה עיר. אפשר להוסיף מיקום לפי קואורדינטות.</div>}
      </div>
      <button class="btn ghost block" onClick={() => setCustom(true)}>הוספת מיקום ידני (קו רוחב/אורך)</button>
      <CustomPlace open={custom} onClose={() => setCustom(false)} onSaved={p => { setCustom(false); onPick(p); }} />
    </Sheet>
  );
}

function PlaceRow({ p, fav, onPick, toggleFav }: { p: Place; fav: boolean; onPick: (p: Place) => void; toggleFav: (id: string) => void }) {
  return (
    <div class="item">
      <button class="grow" style={{ background: 'none', border: 0, textAlign: 'start', cursor: 'pointer', padding: 0 }} onClick={() => onPick(p)}>
        <div class="t">{p.name}</div><div class="s">{p.il ? 'ארץ ישראל' : 'חו״ל'} · <span class="ltr">{p.lat.toFixed(3)}, {p.lon.toFixed(3)}</span> · {p.tz}</div>
      </button>
      <button class="iconbtn" aria-label={fav ? 'הסר ממועדפים' : 'הוסף למועדפים'} aria-pressed={fav} onClick={() => toggleFav(p.id)} style={{ color: fav ? 'var(--accent)' : 'var(--text-3)' }}><Icon name="star" size={20} /></button>
    </div>
  );
}

function CustomPlace({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: (p: Place) => void }) {
  const [name, setName] = useState('');
  const [lat, setLat] = useState('');
  const [lon, setLon] = useState('');
  const [elev, setElev] = useState('0');
  const [tz, setTz] = useState(deviceTz());
  const [il, setIl] = useState(deviceTz() === 'Asia/Jerusalem');
  const save = async () => {
    const la = parseFloat(lat), lo = parseFloat(lon);
    if (!name.trim() || !(la >= -90 && la <= 90) || !(lo >= -180 && lo <= 180)) { showToast('יש להזין שם וקואורדינטות תקינות', 'error'); return; }
    const p: Place = { id: 'custom:' + uid(), name: name.trim(), en: name.trim(), lat: la, lon: lo, elevation: parseFloat(elev) || 0, tz, il, candleMins: il ? 20 : 18 };
    await saveSettings({ customPlaces: [...settings.value.customPlaces, p], favoritePlaceIds: [...settings.value.favoritePlaceIds, p.id] });
    onSaved(p);
  };
  return (
    <Sheet open={open} onClose={onClose} title="מיקום ידני">
      <Field label="שם"><input class="input" value={name} onInput={e => setName((e.target as HTMLInputElement).value)} /></Field>
      <div class="row">
        <Field label="קו רוחב (צפון +)"><input class="input ltr" inputMode="decimal" value={lat} placeholder="31.7690" onInput={e => setLat((e.target as HTMLInputElement).value)} /></Field>
        <Field label="קו אורך (מזרח +)"><input class="input ltr" inputMode="decimal" value={lon} placeholder="35.2163" onInput={e => setLon((e.target as HTMLInputElement).value)} /></Field>
      </div>
      <Field label="גובה (מטרים)"><input class="input ltr" inputMode="decimal" value={elev} onInput={e => setElev((e.target as HTMLInputElement).value)} /></Field>
      <Field label="אזור זמן"><select class="input ltr" value={tz} onChange={e => setTz((e.target as HTMLSelectElement).value)}>{ALL_TZ.map(z => <option value={z}>{z}</option>)}</select></Field>
      <Toggle label="מנהגי ארץ ישראל (ללא יום טוב שני)" checked={il} onChange={setIl} />
      <div class="row" style={{ justifyContent: 'flex-end' }}><button class="btn ghost" onClick={onClose}>ביטול</button><button class="btn" onClick={save}>שמירה</button></div>
    </Sheet>
  );
}

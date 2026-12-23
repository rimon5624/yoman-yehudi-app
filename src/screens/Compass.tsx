import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { settings, saveSettings, currentPlace, showToast } from '../data/store';
import { TARGETS, prayerDirection, angleDiff, norm360, directionWords } from '../engine/qibla';
import { TopBar, Card, Seg, Sheet } from '../ui/ui';
import { PlacePicker } from '../ui/PlacePicker';
import { Icon } from '../ui/icons';
import type { Place } from '../engine/cities';

type SensorState = 'waiting' | 'ok' | 'none' | 'denied' | 'unstable';

/** Reads the device heading (degrees clockwise from MAGNETIC north) from the orientation sensors. */
function useHeading(active: boolean) {
  const [heading, setHeading] = useState<number | null>(null);
  const [state, setState] = useState<SensorState>('waiting');
  const smooth = useRef<{ x: number; y: number } | null>(null);
  const samples = useRef<number[]>([]);
  useEffect(() => {
    if (!active) return;
    let got = false;
    const onEv = (e: any) => {
      let h: number | null = null;
      if (typeof e.webkitCompassHeading === 'number') h = e.webkitCompassHeading; // iOS: already clockwise from magnetic north
      else if (e.absolute === true || e.type === 'deviceorientationabsolute') {
        if (typeof e.alpha === 'number') h = 360 - e.alpha; // Android: alpha is counter-clockwise from magnetic north
      }
      if (h == null || Number.isNaN(h)) return;
      const angle = (screen.orientation?.angle ?? (window as any).orientation ?? 0) as number;
      h = norm360(h + angle);
      got = true;
      // circular low-pass filter
      const rad = (h * Math.PI) / 180;
      const s = smooth.current;
      const k = 0.18;
      smooth.current = s ? { x: s.x * (1 - k) + Math.cos(rad) * k, y: s.y * (1 - k) + Math.sin(rad) * k } : { x: Math.cos(rad), y: Math.sin(rad) };
      const v = norm360((Math.atan2(smooth.current.y, smooth.current.x) * 180) / Math.PI);
      samples.current.push(h); if (samples.current.length > 30) samples.current.shift();
      // instability: large spread of raw readings while the filtered value is used
      const spread = Math.max(...samples.current.map(x => Math.abs(angleDiff(x, v))));
      setState(samples.current.length > 15 && spread > 25 ? 'unstable' : 'ok');
      setHeading(v);
    };
    const start = async () => {
      const DOE: any = (window as any).DeviceOrientationEvent;
      if (!DOE) { setState('none'); return; }
      if (typeof DOE.requestPermission === 'function') {
        try { const r = await DOE.requestPermission(); if (r !== 'granted') { setState('denied'); return; } } catch { setState('denied'); return; }
      }
      if ('ondeviceorientationabsolute' in window) window.addEventListener('deviceorientationabsolute' as any, onEv);
      else (window as any).addEventListener('deviceorientation', onEv);
    };
    start();
    const t = setTimeout(() => { if (!got) setState('none'); }, 3000);
    return () => {
      clearTimeout(t);
      window.removeEventListener('deviceorientationabsolute' as any, onEv);
      window.removeEventListener('deviceorientation', onEv);
    };
  }, [active]);
  return { heading, state };
}

async function buzz() {
  try {
    const { Capacitor } = await import('@capacitor/core');
    if (Capacitor.isNativePlatform()) { const { Haptics, ImpactStyle } = await import('@capacitor/haptics'); await Haptics.impact({ style: ImpactStyle.Medium }); return; }
  } catch { /* ignore */ }
  navigator.vibrate?.(60);
}

export function CompassScreen() {
  const s = settings.value;
  const [place, setPlace] = useState<Place>(currentPlace.value);
  const [view, setView] = useState<'compass' | 'map'>('compass');
  const [full, setFull] = useState(false);
  const [pick, setPick] = useState(false);
  const [help, setHelp] = useState(false);
  const [sensorOn, setSensorOn] = useState(true);
  const target = TARGETS.find(t => t.id === s.compassTarget) ?? TARGETS[0];
  const dir = useMemo(() => prayerDirection(place.lat, place.lon, target), [place.lat, place.lon, target.id]);
  const { heading, state } = useHeading(sensorOn && view === 'compass');
  // device heading in TRUE degrees (magnetic + declination)
  const trueHeading = heading == null ? null : norm360(heading + (dir.declination ?? 0));
  const rel = trueHeading == null ? null : angleDiff(dir.trueAzimuth, trueHeading); // where to turn: + = clockwise
  const aligned = rel != null && Math.abs(rel) < 4 && state === 'ok';
  const wasAligned = useRef(false);
  useEffect(() => {
    if (aligned && !wasAligned.current) buzz();
    wasAligned.current = aligned;
  }, [aligned]);

  const body = (
    <>
      <Seg value={s.compassTarget} onChange={v => saveSettings({ compassTarget: v })} label="יעד" options={[['jerusalem', 'ירושלים'], ['mikdash', 'הר הבית']]} />
      <div class="az-big" style={{ marginTop: 10 }} aria-live="polite">{dir.insideTarget ? '—' : `${Math.round(dir.trueAzimuth)}°`}</div>
      <div class="center muted">{dir.insideTarget ? 'אתה נמצא במקום היעד' : `${dir.words} · ${dir.distanceKm < 10 ? dir.distanceKm.toFixed(2) : Math.round(dir.distanceKm).toLocaleString('he-IL')} ק״מ ל${target.name}`}</div>
      {view === 'compass' ? (
        <div class={`compass-wrap ${aligned ? 'aligned' : ''}`}>
          <CompassDial heading={trueHeading} target={dir.trueAzimuth} full={full} aligned={aligned} />
          <div class="center" style={{ minHeight: 48 }}>
            {state === 'ok' && rel != null && (aligned ? <b style={{ color: 'var(--ok)' }}>✓ אתה מכוון ל{target.name}</b> : <span>סובב {Math.abs(Math.round(rel))}° {rel > 0 ? 'ימינה (עם כיוון השעון)' : 'שמאלה (נגד כיוון השעון)'}</span>)}
            {state === 'waiting' && <span class="muted">ממתין לחיישן המצפן…</span>}
            {state === 'none' && <span class="muted">לא התקבלו נתוני מצפן מהמכשיר. השתמש בזווית המספרית או בתצוגת המפה.</span>}
            {state === 'denied' && <span class="muted">הגישה לחיישני התנועה נדחתה.</span>}
            {state === 'unstable' && <span style={{ color: 'var(--danger)' }}>קריאת המצפן אינה יציבה – יש לכייל (תנועת ∞) ולהתרחק ממתכות.</span>}
          </div>
        </div>
      ) : <WorldMap place={place} target={target} azimuth={dir.trueAzimuth} />}
    </>
  );

  if (full) return (
    <div class="fullscreen" role="dialog" aria-label="מצפן במסך מלא">
      <button class="iconbtn" style={{ position: 'absolute', top: 16, insetInlineEnd: 16 }} aria-label="סגירת מסך מלא" onClick={() => setFull(false)}><Icon name="close" /></button>
      <div style={{ width: '100%', maxWidth: 520 }}>{body}</div>
    </div>
  );

  return (
    <div class="screen">
      <TopBar title="מצפן לתפילה" sub={place.name} backTo="/more" actions={<>
        <button class="iconbtn" aria-label="מסך מלא" onClick={() => setFull(true)}><Icon name="fullscreen" /></button>
        <button class="iconbtn" aria-label="הוראות וכיול" onClick={() => setHelp(true)}><Icon name="info" /></button>
      </>} />
      <div class="row between" style={{ marginBottom: 10 }}>
        <Seg value={view} onChange={setView} label="תצוגה" options={[['compass', 'מצפן'], ['map', 'מפה']]} />
        <button class="btn secondary small" onClick={() => setPick(true)}><Icon name="location" size={18} /> מיקום</button>
      </div>
      {body}
      <Card title="פרטי החישוב">
        <div class="zman"><span>זווית ביחס לצפון האמיתי</span><span class="time num">{dir.trueAzimuth.toFixed(1)}°</span></div>
        <div class="zman"><span>זווית ביחס לצפון המגנטי</span><span class="time num">{dir.magneticAzimuth == null ? '—' : dir.magneticAzimuth.toFixed(1) + '°'}</span></div>
        <div class="zman"><span>סטייה מגנטית במקום</span><span class="time num">{dir.declination == null ? 'לא זמין' : `${Math.abs(dir.declination).toFixed(1)}° ${dir.declination >= 0 ? 'מזרחה' : 'מערבה'}`}</span></div>
        <div class="zman"><span>מרחק בקו אווירי</span><span class="time num">{dir.distanceKm.toFixed(1)} ק״מ</span></div>
        {heading != null && <div class="zman"><span>כיוון המכשיר (צפון אמיתי)</span><span class="time num">{Math.round(trueHeading!)}° {directionWords(trueHeading!)}</span></div>}
        <p class="faint">מיקום: {place.name} <span class="ltr">({place.lat.toFixed(4)}, {place.lon.toFixed(4)})</span>. אזימוט ראשוני של הקו הגאודזי הקצר ביותר על אליפסואיד WGS-84 (נוסחת וינסנטי){dir.method === 'sphere' ? ' – חושב על כדור (נקודה קרובה לאנטיפוד)' : ''}. סטייה מגנטית לפי המודל המגנטי העולמי WMM-2025. היעד: {target.source}</p>
        <div class="banner">הכיוון הגאוגרפי הוא אמצעי עזר בלבד ואינו תחליף לפסיקה הלכתית. במקומות רחוקים (למשל צפון אמריקה) יש דעות שונות אם לפנות לפי הקו הקצר על פני הכדור או לפי כיוון המפה – במקרה ספק יש להתייעץ עם רב.</div>
        <label class="toggle"><span>שימוש בחיישן המצפן</span><input type="checkbox" role="switch" checked={sensorOn} onChange={e => setSensorOn((e.target as HTMLInputElement).checked)} /></label>
      </Card>
      <PlacePicker open={pick} onClose={() => setPick(false)} onPick={p => { setPlace(p); setPick(false); }} title="מיקום לחישוב הכיוון" />
      <Sheet open={help} onClose={() => setHelp(false)} title="כיול ושימוש נכון">
        <ol>
          <li>החזק את הטלפון אופקי (מקביל לרצפה), במרכז הגוף.</li>
          <li>לכיול: הנע את המכשיר בתנועת "8" (∞) באוויר כמה פעמים, תוך סיבוב בכל הצירים.</li>
          <li>התרחק ממתכות, מגנטים, רמקולים, מחשבים ומכוניות – הם מטים את המצפן.</li>
          <li>הסר כיסוי מגנטי (נרתיק עם מגנט) אם יש.</li>
          <li>סובב את גופך עד שהחץ הזהוב מצביע קדימה ומופיע סימון ירוק ורטט.</li>
          <li>אם החיישן אינו זמין או לא יציב – השתמש בזווית המספרית מול מצפן אמיתי, או בתצוגת המפה.</li>
        </ol>
        <button class="btn block" onClick={() => setHelp(false)}>הבנתי</button>
      </Sheet>
    </div>
  );
}

function CompassDial({ heading, target, aligned }: { heading: number | null; target: number; full: boolean; aligned: boolean }) {
  // The rose rotates so that the current device heading is at the top; with no sensor, north is up.
  const rot = heading == null ? 0 : -heading;
  const ticks = Array.from({ length: 72 }, (_, i) => i * 5);
  const letters: [number, string][] = [[0, 'צ'], [90, 'מז'], [180, 'ד'], [270, 'מע']];
  return (
    <div class="compass" role="img" aria-label={`מצפן. כיוון התפילה ${Math.round(target)} מעלות מהצפון${heading != null ? `, המכשיר מכוון ל-${Math.round(heading)} מעלות` : ''}`}>
      <svg viewBox="-110 -110 220 220">
        <circle r="104" fill="var(--surface)" stroke="var(--border)" stroke-width="2" />
        <circle class="ring" r="98" fill="none" stroke={aligned ? 'var(--ok)' : 'var(--surface-3)'} stroke-width="4" />
        <g transform={`rotate(${rot})`} style={{ transition: 'transform .15s linear' }}>
          {ticks.map(a => <line x1="0" y1={a % 30 === 0 ? -96 : -96} x2="0" y2={a % 30 === 0 ? -84 : -90} stroke="var(--text-3)" stroke-width={a % 30 === 0 ? 2 : 1} transform={`rotate(${a})`} />)}
          {letters.map(([a, l]) => (
            <text x={Math.sin(a * Math.PI / 180) * 72} y={-Math.cos(a * Math.PI / 180) * 72 + 5} text-anchor="middle" font-size="14" font-weight="700" fill={a === 0 ? '#c62828' : 'var(--text-2)'}>{l}</text>
          ))}
          <polygon points="0,-82 6,-64 -6,-64" fill="#c62828" />
          {/* target needle */}
          <g transform={`rotate(${target})`}>
            <line x1="0" y1="0" x2="0" y2="-78" stroke="#b8862b" stroke-width="6" stroke-linecap="round" />
            <polygon points="0,-96 11,-74 -11,-74" fill="#b8862b" />
            <circle cy="-60" r="7" fill="#b8862b" />
          </g>
        </g>
        {/* fixed device-forward marker */}
        <polygon points="0,-108 7,-98 -7,-98" fill="var(--text)" />
        <circle r="6" fill="var(--text)" />
      </svg>
    </div>
  );
}

let landCache: any = null;
function WorldMap({ place, target, azimuth }: { place: Place; target: { lat: number; lon: number; name: string }; azimuth: number }) {
  const [land, setLand] = useState<any>(landCache);
  useEffect(() => {
    if (landCache) return;
    Promise.all([import('world-atlas/land-50m.json'), import('topojson-client')]).then(([topo, tc]: any) => {
      landCache = tc.feature(topo.default ?? topo, (topo.default ?? topo).objects.land);
      setLand(landCache);
    }).catch(() => showToast('טעינת המפה נכשלה', 'error'));
  }, []);
  const R = Math.PI / 180;
  const φ0 = place.lat * R, λ0 = place.lon * R;
  // angular distance to target and view radius
  const dTarget = Math.acos(Math.min(1, Math.max(-1, Math.sin(φ0) * Math.sin(target.lat * R) + Math.cos(φ0) * Math.cos(target.lat * R) * Math.cos(target.lon * R - λ0))));
  const radius = Math.min(Math.PI * 0.98, Math.max(dTarget * 1.5, 0.004));
  const S = 100 / radius;
  // azimuthal equidistant projection centered on the user: straight lines from the centre are great circles
  const proj = (lon: number, lat: number): [number, number] | null => {
    const φ = lat * R, λ = lon * R;
    const c = Math.acos(Math.min(1, Math.max(-1, Math.sin(φ0) * Math.sin(φ) + Math.cos(φ0) * Math.cos(φ) * Math.cos(λ - λ0))));
    if (c > radius) return null;
    const az = Math.atan2(Math.sin(λ - λ0) * Math.cos(φ), Math.cos(φ0) * Math.sin(φ) - Math.sin(φ0) * Math.cos(φ) * Math.cos(λ - λ0));
    return [c * Math.sin(az) * S, -c * Math.cos(az) * S];
  };
  const paths = useMemo(() => {
    if (!land) return '';
    let d = '';
    const ring = (coords: number[][]) => {
      let pen = false;
      for (const [lon, lat] of coords) {
        const p = proj(lon, lat);
        if (!p) { pen = false; continue; }
        d += (pen ? 'L' : 'M') + p[0].toFixed(2) + ',' + p[1].toFixed(2);
        pen = true;
      }
    };
    for (const f of land.features ?? [land]) {
      const g = f.geometry;
      const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
      for (const poly of polys) for (const r of poly) ring(r);
    }
    return d;
  }, [land, place.lat, place.lon, radius]);
  const tp = proj(target.lon, target.lat);
  return (
    <div class="compass-wrap">
      <div class="compass" role="img" aria-label={`מפה: הכיוון מ${place.name} ל${target.name}`}>
        <svg viewBox="-110 -110 220 220">
          <defs><clipPath id="clipc"><circle r="100" /></clipPath></defs>
          <circle r="100" fill="var(--primary-soft)" />
          <g clip-path="url(#clipc)">
            <path d={paths} fill="none" stroke="var(--text-2)" stroke-width="0.7" />
            {tp && <line x1="0" y1="0" x2={tp[0]} y2={tp[1]} stroke="#b8862b" stroke-width="2.5" stroke-dasharray="5 3" />}
            {!tp && <line x1="0" y1="0" x2={Math.sin(azimuth * R) * 100} y2={-Math.cos(azimuth * R) * 100} stroke="#b8862b" stroke-width="2.5" />}
          </g>
          <circle r="100" fill="none" stroke="var(--border)" stroke-width="2" />
          <text x="0" y="-102" text-anchor="middle" font-size="9" fill="#c62828" font-weight="700">צ</text>
          <circle r="4" fill="var(--primary)" stroke="#fff" stroke-width="1.5" />
          {tp && <><circle cx={tp[0]} cy={tp[1]} r="4.5" fill="#b8862b" stroke="#fff" stroke-width="1.5" /><text x={tp[0]} y={tp[1] - 7} text-anchor="middle" font-size="8" font-weight="700" fill="var(--text)">{target.name}</text></>}
        </svg>
      </div>
      <p class="faint center">הטלה אזימוטלית שוות-מרחק סביב מיקומך: הקו המקווקו הוא הדרך הקצרה ביותר על פני כדור הארץ, והזווית שלו מהצפון (למעלה) היא כיוון התפילה. קווי חוף: Natural Earth.</p>
    </div>
  );
}

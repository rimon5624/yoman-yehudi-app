import { ShareMenu } from '../ui/ShareMenu';
// Jewish places around a point: synagogues, mikvaot, vessel mikvaot, Chabad houses, kosher food.
// Sources (selectable and combinable): on-device OpenStreetMap + Overture datasets (instant, offline), live OSM,
// Google Places and Foursquare (with the user's own keys). Results from several sources are merged.
// The search point: my location, a place/address/country from the search box, a long-press on the map, or
// "search this area" after moving the map.
import { applyMarks, findMark, metres, setMark, rememberSearch } from '../services/placeMarks';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useKept, keep, readKept } from '../ui/kept';
import { currentPlace, settings, saveSettings, showToast } from '../data/store';
import { TopBar, Seg, Card, Empty, Sheet, Toggle, chooseDialog, confirmDialog } from '../ui/ui';
import { Icon } from '../ui/icons';
import { fetchPlaces, placesError, geocode, navLinks, distanceKm, cacheGet, cachePut, FRESH_MS, KINDS, DEFAULT_RADIUS, KIND_LABEL, SOURCE_LABEL, type PlaceKind, type PoI, type GeoResult, type PlaceSource } from '../services/places';
import { getLocation, peekLastFix } from '../services/location';
import { refreshPlaces } from '../services/placesRefresh';
import { loadDataset, nearFrom, inBox, mergePlaces, type LoadedSet } from '../services/placesData';
import { googleSearch, foursquareSearch, externalSearches, inIsrael } from '../services/placeSources';
import { shareText } from '../services/share';
// (path import: the package's "exports" field hides dist/)
import rtlUrl from '../../node_modules/@mapbox/mapbox-gl-rtl-text/dist/mapbox-gl-rtl-text.js?url';
import { RASTER, OFM_STYLE, OFM_ATTR, localizeStyle, MAP_STYLE_LABEL, MAP_LANG_LABEL, type MapStyle, type MapLang } from '../services/mapStyles';

const RADII: Record<PlaceKind, number[]> = { synagogue: [1, 3, 10, 25, 50], mikveh: [5, 15, 40, 100], kelim: [3, 10, 25, 60, 150], chabad: [10, 50, 150, 400], kosher: [2, 5, 15, 40, 100] };
/** Abroad, Jewish places are sparser – start wider. */
const START_RADIUS_ABROAD: Record<PlaceKind, number> = { synagogue: 10, mikveh: 40, kelim: 60, chabad: 50, kosher: 15 };
const MIN_RESULTS = 5;   // automatic radius grows until at least this many
const KIND_COLOR: Record<PlaceKind, string> = { synagogue: '#1f4e8c', mikveh: '#0e9aa7', kelim: '#5b7fa6', chabad: '#c77a1a', kosher: '#2f9e6b' };

type LatLon = { lat: number; lon: number };
type Center = LatLon & { label: string; type: 'me' | 'pin' | 'place' | 'view'; box?: [number, number, number, number]; country?: boolean };
type SrcState = { state: 'loading' | 'ok' | 'err'; count?: number; msg?: string };
type Online = 'live' | 'google' | 'fsq';

/** Kosher place categories → simple groups for the filter chips. */
export function catGroup(cat?: string): 'food' | 'shop' | 'other' {
  const c = (cat ?? '').toLowerCase();
  if (/^shop:|grocery|supermarket|market|butcher|bakery|deli|store|shop|wine/.test(c)) return 'shop';
  if (/restaurant|cafe|coffee|fast_food|food|pizza|grill|burger|sushi|bistro|diner|eatery|meal|caterer|ice_cream|bar\b|pub/.test(c)) return 'food';
  return 'other';
}
const short = (name: string) => name.split(',')[0].trim();
const fmtKm = (r: number) => r < 1 ? `${Math.round(r * 1000)} מ׳` : `${+r.toFixed(r < 10 ? 1 : 0)} ק״מ`;

function initialMe(): LatLon & { src: 'gps' | 'last' | 'city' } | null {
  const f = peekLastFix(); if (f) return { lat: f.lat, lon: f.lon, src: 'gps' };
  const g = settings.value.lastGps; if (g) return { lat: g.lat, lon: g.lon, src: 'last' };
  return null;
}

const onlineCache = new Map<string, PoI[]>();   // this session (Google's terms do not allow keeping its data)

const REPORT_TEXT: Record<string, string> = { closed: 'permanently closed / המקום נסגר', kosher: 'not kosher or certification changed / הכשרות אינה נכונה', moved: 'wrong location or address / המיקום או הכתובת שגויים', details: 'some details are wrong / יש פרטים שגויים' };
export const osmNoteUrl = (p: { lat: number; lon: number }) => `https://www.openstreetmap.org/note/new#map=19/${p.lat.toFixed(6)}/${p.lon.toFixed(6)}`;

export function PlacesScreen({ kind: initial }: { kind?: string }) {
  const K = `places/${initial ?? ''}/`;                                 // each entrance (synagogues, kosher…) keeps its own state
  const [kind, setKind] = useKept<PlaceKind>(K + 'kind', (KINDS.includes(initial as PlaceKind) ? initial : 'synagogue') as PlaceKind);
  const [me, setMe] = useState(initialMe);
  const [pick, setPick] = useKept<Center | null>(K + 'pick', null);              // null = around my location
  const [radii, setRadii] = useKept<Partial<Record<PlaceKind, number>>>(K + 'radii', {}); // missing = automatic
  const [whole, setWhole] = useKept(K + 'whole', true);                            // whole country (when a country is picked)
  const [q, setQ] = useKept(K + 'q', '');
  const [geo, setGeo] = useState<GeoResult[] | null>(null);
  const [geoBusy, setGeoBusy] = useState(false);
  const [sets, setSets] = useState<Partial<Record<'osm' | 'overture', LoadedSet | null>>>({});
  const [online, setOnline] = useState<Partial<Record<Online, PoI[]>>>({});
  const [status, setStatus] = useState<Partial<Record<Online, SrcState>>>({});
  const [filter, setFilter] = useKept(K + 'filter', '');
  const [sel, setSel] = useKept<string | null>(K + 'sel', null);
  const [srcOpen, setSrcOpen] = useState(false);
  const [err, setErr] = useState('');
  const reqId = useRef(0);
  const [recentre, setRecentre] = useKept(K + 'recentre', 0);                         // "my location" pressed
  const P = settings.value.places;

  // my location: quick start from the last fix, refine in the background
  useEffect(() => {
    let alive = true;
    const quick = setTimeout(() => { if (alive) setMe(m => m ?? { lat: currentPlace.value.lat, lon: currentPlace.value.lon, src: 'city' }); }, 2500);
    getLocation(10 * 60000).then(r => {
      clearTimeout(quick); if (!alive) return;
      if (!r.ok) { setMe(m => m ?? { lat: currentPlace.value.lat, lon: currentPlace.value.lon, src: 'city' }); return; }
      setMe(m => (!m || m.src === 'city' || distanceKm(m, r.fix) > 1) ? { lat: r.fix.lat, lon: r.fix.lon, src: 'gps' } : { ...m, src: 'gps' });
    });
    return () => { alive = false; clearTimeout(quick); };
  }, []);
  // on-device datasets
  useEffect(() => { for (const s of ['osm', 'overture'] as const) loadDataset(s).then(d => setSets(x => ({ ...x, [s]: d }))); }, []);
  // a week-old dataset is refreshed when the screen is opened; the places already in the phone are shown meanwhile
  const ready = sets.osm !== undefined && sets.overture !== undefined;
  const refresh = async (force = false) => {
    const names = (['osm', 'overture'] as const).filter(s => P[s]); if (!names.length) return;
    const r = await refreshPlaces(names, force);
    if (r.state === 'updated') { setSets(x => ({ ...x, ...r.sets })); showToast('מאגר המקומות עודכן', 'ok'); }
    else if (force) showToast(r.state === 'failed' ? 'לא הצלחתי לעדכן את המאגר. בדוק את החיבור לרשת' : 'מאגר המקומות מעודכן', r.state === 'failed' ? 'error' : 'ok');
  };
  useEffect(() => { if (ready) refresh(); }, [ready, P.osm, P.overture]);

  const center: Center | null = pick ?? (me ? { lat: me.lat, lon: me.lon, label: me.src === 'gps' ? 'המיקום שלי' : me.src === 'last' ? 'המיקום האחרון שלי' : currentPlace.value.name, type: 'me' } : null);
  const useBox = !!(center?.country && center.box && whole);
  const abroad = center ? !inIsrael(center) : false;

  // ---- offline results (instant) with the automatic radius
  const offline = useMemo(() => {
    if (!center) return null;
    const ds = (['osm', 'overture'] as const).filter(s => P[s] && sets[s]).map(s => sets[s]!);
    const run = (r: number) => mergePlaces(ds.map(d => useBox ? inBox(d.all, kind, center.box!, center) : nearFrom(d.all, kind, center, r)), center);
    if (useBox) return { list: run(0), r: 0, auto: false };
    const fixed = radii[kind];
    if (fixed != null) return { list: run(fixed), r: fixed, auto: false };
    const steps = RADII[kind].filter(r => r >= (abroad ? START_RADIUS_ABROAD[kind] : DEFAULT_RADIUS[kind]));
    let list: PoI[] = [], r = steps[0];
    for (r of steps) { list = run(r); if (list.length >= MIN_RESULTS) break; }
    if (list.length && list.length < MIN_RESULTS) {
      // fewer than wanted even at the largest radius: use the smallest radius that still holds everything found
      const far = Math.max(...list.map(p => p.dist ?? 0));
      r = steps.find(x => x >= far) ?? r; list = run(r);
    }
    return { list, r, auto: r !== steps[0] };
  }, [center?.lat, center?.lon, center?.box, useBox, kind, radii[kind], sets.osm, sets.overture, P.osm, P.overture]);
  const radius = offline?.r ?? radii[kind] ?? DEFAULT_RADIUS[kind];

  // ---- online sources (when switched on)
  const enabledOnline: Online[] = [P.live && 'live', P.google && P.googleKey && 'google', P.fsq && P.fsqKey && 'fsq'].filter(Boolean) as Online[];
  useEffect(() => {
    if (!center) return;
    const id = ++reqId.current;
    setOnline({}); setStatus({}); setErr('');
    // another search closes the chosen place; opening the screen again does not
    const where = [kind, pick ? `${pick.lat},${pick.lon}` : 'me', useBox, radii[kind] ?? 'auto'].join('|');
    if (readKept(K + 'where') !== where) setSel(null);
    keep(K + 'where', where);
    const box = useBox ? center.box : undefined;
    for (const s of enabledOnline) {
      const key = `${s}|${kind}|${center.lat.toFixed(3)},${center.lon.toFixed(3)}|${box ? 'box' : radius}`;
      const hit = onlineCache.get(key) ?? (s === 'live' ? (() => { const c = cacheGet(key); return c && Date.now() - c.at < FRESH_MS ? c.list : null; })() : null);
      if (hit) { setOnline(o => ({ ...o, [s]: hit })); setStatus(x => ({ ...x, [s]: { state: 'ok', count: hit.length } })); continue; }
      setStatus(x => ({ ...x, [s]: { state: 'loading' } }));
      const job = s === 'live' ? fetchPlaces(kind, box && center.country ? { around: { lat: center.lat, lon: center.lon, r: 400000 } } : { around: { lat: center.lat, lon: center.lon, r: radius * 1000 } }, center)
        : s === 'google' ? googleSearch(P.googleKey, kind, center, radius, { box, areaName: center.label })
        : foursquareSearch(P.fsqKey, kind, center, radius, { box });
      job.then(list => {
        onlineCache.set(key, list); if (s === 'live') cachePut(key, list);
        if (id !== reqId.current) return;
        setOnline(o => ({ ...o, [s]: list })); setStatus(x => ({ ...x, [s]: { state: 'ok', count: list.length } }));
      }).catch(e => { if (id === reqId.current) setStatus(x => ({ ...x, [s]: { state: 'err', msg: s === 'live' ? placesError(e) : String(e?.message ?? e) } })); });
    }
  }, [center?.lat, center?.lon, useBox, kind, radius, enabledOnline.join()]);

  const all = useMemo(() => center && offline ? mergePlaces([offline.list, ...enabledOnline.map(s => online[s] ?? [])], center) : null, [offline, online, center?.lat, center?.lon]);
  // filter chips: kosher → food / shops; others → denomination (nusach) when known
  const chips = useMemo(() => {
    if (!all) return [] as [string, string][];
    if (kind === 'kosher') {
      const g = new Set(all.map(p => catGroup(p.cat)));
      return g.size > 1 ? ([['', 'הכל'], ...(g.has('food') ? [['food', 'מסעדות ובתי קפה']] : []), ...(g.has('shop') ? [['shop', 'חנויות ומכולות']] : [])] as [string, string][]) : [];
    }
    const d = new Map<string, number>();
    for (const p of all) if (p.denomination) d.set(p.denomination, (d.get(p.denomination) ?? 0) + 1);
    const top = [...d.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([v]) => [v, v] as [string, string]);
    return top.length ? [['', 'הכל'], ...top] as [string, string][] : [];
  }, [all, kind]);
  const firstKind = useRef(kind);
  useEffect(() => { if (firstKind.current !== kind) { firstKind.current = kind; setFilter(''); } }, [kind]);
  const [hideSuspect, setHideSuspect] = useKept(K + 'suspect', false);
  const [showHidden, setShowHidden] = useKept(K + 'hidden', false);
  const [onlyFav, setOnlyFav] = useKept(K + 'fav', false);
  const marks = settings.value.placeMarks ?? [];
  const marked = useMemo(() => all ? applyMarks(all, marks) : null, [all, marks]);
  const suspects = marked?.shown.filter(p => p.suspect).length ?? 0;
  const favs = marks.filter(m => m.fav && m.kind === kind);
  // favourites of this kind: the ones in range come from the data; the rest from the saved mark (name + position)
  // (memoised: a new array would redraw the pins and close the open one on every render)
  const list = useMemo<PoI[] | null>(() => onlyFav
    ? favs.map(m => all?.find(p => findMark(p, [m])) ?? { id: m.id, kind: m.kind as PlaceKind, name: m.name, lat: m.lat, lon: m.lon, address: m.address, dist: center ? metres(center, m) / 1000 : undefined })
      .map(p => ({ ...p, fav: true })).sort((a, b) => (a.dist ?? 0) - (b.dist ?? 0))
    : marked ? [...marked.shown, ...(showHidden ? marked.hidden.map(p => ({ ...p, hiddenByUser: true })) : [])]
      .filter(p => (!filter || (kind === 'kosher' ? catGroup(p.cat) === filter : p.denomination === filter)) && !(hideSuspect && p.suspect)) : null,
  [all, marked, marks, kind, onlyFav, showHidden, filter, hideSuspect, center?.lat, center?.lon]);

  // the chosen place comes first in the list, right under the map (the pins keep using the unchanged list)
  const chosen = list?.find(p => p.id === sel);
  const ordered = chosen ? [chosen, ...list!.filter(p => p !== chosen)] : list;
  useEffect(() => {
    if (!sel) return;
    // show the map and the chosen card together, unless both are already in view
    const map = document.querySelector('.places-map-wrap')?.getBoundingClientRect(), card = document.getElementById('poi-' + sel.replace(/[/:]/g, '-'))?.getBoundingClientRect();
    if (!map || !card) return;
    const head = document.querySelector('.topbar')?.getBoundingClientRect(), top = head && head.top < 4 ? head.height : 0;
    if (map.top >= top && card.top + 60 <= window.innerHeight - 70) return;
    window.scrollTo({ top: window.scrollY + map.top - top - 4, behavior: 'smooth' });
  }, [sel]);

  // ---- search box
  const choose = (g: GeoResult) => {
    setPick({ lat: g.lat, lon: g.lon, label: short(g.name), type: 'place', box: g.box, country: g.country });
    rememberSearch({ label: short(g.name), lat: g.lat, lon: g.lon, box: g.box, country: g.country });
    setWhole(true); setGeo(null); setErr('');
  };
  const search = async () => {
    const t = q.trim(); if (!t) return;
    setGeoBusy(true); setErr(''); setGeo(null);
    try {
      const r = await geocode(t);
      if (!r.length) setErr('לא נמצא מקום בשם הזה. נסה שם עיר, כתובת או מדינה.');
      else if (r.length === 1 || (r[0].importance ?? 0) - (r[1].importance ?? 0) > 0.15) { choose(r[0]); setAlt(r.slice(1)); }
      else setGeo(r);
    } catch (e: any) { setErr(`החיפוש נכשל (${e?.message ?? e}). בדוק חיבור לרשת.`); }
    setGeoBusy(false);
  };
  const [alt, setAlt] = useState<GeoResult[]>([]);
  const backToMe = () => { setRecentre(n => n + 1); setPick(null); setQ(''); setGeo(null); setAlt([]); getLocation(60000).then(r => r.ok && setMe({ lat: r.fix.lat, lon: r.fix.lon, src: 'gps' })); };
  const setRadius = (v: string) => {
    if (v === 'all') { setWhole(true); return; }
    setWhole(false);
    setRadii(x => { const y = { ...x }; if (v === 'auto') delete y[kind]; else y[kind] = +v; return y; });
  };

  const noData = sets.osm === null && sets.overture === null && !enabledOnline.length;
  const loadingSets = (P.osm && sets.osm === undefined) || (P.overture && sets.overture === undefined);
  const anyLoading = Object.values(status).some(s => s?.state === 'loading');
  const radiusOpts = RADII[kind].includes(radius) || !radius ? RADII[kind] : [...RADII[kind], radius].sort((a, b) => a - b);
  const srcCount = (['osm', 'overture'] as const).filter(s => P[s]).length + enabledOnline.length;

  return (
    <div class="screen">
      <TopBar title="מקומות יהודיים" sub={KIND_LABEL[kind]} backTo={true} />
      <Seg value={kind} onChange={setKind} label="סוג" options={[['synagogue', 'בתי כנסת'], ['mikveh', 'מקוואות'], ['kelim', 'טבילת כלים'], ['chabad', 'חב״ד'], ['kosher', 'כשר']]} />

      <div class="row places-search">
        <input class="input grow" value={q} placeholder="חיפוש עיר, כתובת או מדינה" enterKeyHint="search"
          onInput={e => setQ((e.target as HTMLInputElement).value)} onKeyDown={e => e.key === 'Enter' && search()} />
        <button class="btn" onClick={search} disabled={geoBusy || !q.trim()} aria-label="חיפוש">{geoBusy ? '…' : <Icon name="search" size={18} />}</button>
      </div>
      {!q && !geo && !pick && (settings.value.placeSearches ?? []).length > 0 && <div class="chips places-recent" data-recent>{settings.value.placeSearches.map(r => (
        <button class="chip" onClick={() => { setPick({ lat: r.lat, lon: r.lon, label: r.label, type: 'place', box: r.box, country: r.country }); setWhole(!!r.box); }}>🕘 {r.label}</button>))}</div>}
      {geo && <div class="list places-geo">{geo.map(g => (
        <button class="item" onClick={() => choose(g)}><div class="grow"><div class="t">{g.name}</div><div class="s">{g.country ? 'כל המדינה / האזור' : 'סביב המקום הזה'}</div></div></button>))}</div>}

      {center && <div class="row between places-at">
        <span class="small">ליד: <b>{center.label}</b>
          {alt.length > 0 && pick?.type === 'place' && <button class="linkbtn small" onClick={() => { setGeo(alt); setAlt([]); }}> · התכוונת למקום אחר?</button>}</span>
        {pick && <button class="btn ghost small" onClick={backToMe}><Icon name="location" size={16} /> המיקום שלי</button>}
      </div>}

      <div class="row wrap places-ctl">
        <select class="input" style={{ width: 'auto' }} aria-label="רדיוס" value={useBox ? 'all' : radii[kind] == null ? 'auto' : radius} onChange={e => setRadius((e.target as HTMLSelectElement).value)}>
          {center?.country && center.box && <option value="all">כל המדינה / האזור</option>}
          <option value="auto">{`אוטומטי${!useBox && radii[kind] == null ? ` (${fmtKm(radius)})` : ''}`}</option>
          {radiusOpts.map(r => <option value={r}>עד {fmtKm(r)}</option>)}
        </select>
        <button class="btn secondary small" onClick={() => setSrcOpen(true)}>מקורות ({srcCount})</button>
        {list && list.length > 0 && center && <ShareMenu doc={() => ({
          title: `${KIND_LABEL[kind]} ליד ${center.label}`, fileBase: `${kind}-near`,
          subtitle: `${list.length} מקומות${useBox ? '' : ` עד ${fmtKm(radius)}`}`,
          sections: [{ heading: KIND_LABEL[kind], columns: ['שם', 'מרחק', 'כתובת', 'טלפון', 'ניווט', 'הערה'],
            rows: list.map(p => [p.name, p.dist != null ? fmtKm(p.dist) : '', p.address ?? '', p.phone ?? '', navLinks(p).google, p.suspect ? 'חשוד – יש לבדוק' : p.why ?? '']) }],
          footer: 'מקורות: OpenStreetMap, Overture' + (enabledOnline.includes('google') ? ', Google' : '') + (enabledOnline.includes('fsq') ? ', Foursquare' : '') + ' · נוצר ביומן יהודי',
        })} />}
      </div>
      {(chips.length > 0 || suspects > 0 || favs.length > 0 || (marked?.hidden.length ?? 0) > 0) && <div class="chips places-chips">{chips.map(([v, l]) => <button class={`chip ${filter === v ? 'on' : ''}`} aria-pressed={filter === v} onClick={() => setFilter(v)}>{l}</button>)}
        {suspects > 0 && <button class="chip warn-chip" aria-pressed={hideSuspect} onClick={() => setHideSuspect(h => !h)}>{hideSuspect ? `הצג גם חשודים (${suspects})` : `הסתר חשודים (${suspects})`}</button>}
        {favs.length > 0 && <button class="chip" aria-pressed={onlyFav} data-fav-chip onClick={() => setOnlyFav(f => !f)}>★ מועדפים ({favs.length})</button>}
        {(marked?.hidden.length ?? 0) > 0 && <button class="chip" aria-pressed={showHidden} onClick={() => setShowHidden(h => !h)}>{showHidden ? 'הסתר שוב' : `הוסתרו על ידך (${marked!.hidden.length})`}</button>}</div>}

      {center && <PlacesMap center={center} me={me?.src === 'gps' ? me : null} list={list ?? []} kind={kind} sel={sel} fit={center.type !== 'view'} results={all}
        searchKey={[kind, pick ? `${pick.lat},${pick.lon}` : 'me', useBox, radii[kind] ?? 'auto', recentre].join('|')} showAll={onlyFav} keptAs={K + 'map'}
        onSel={setSel}
        onPin={(p, label) => { setPick({ ...p, label, type: 'pin' }); setGeo(null); setAlt([]); }}
        onArea={(p, r) => { setPick({ ...p, label: 'האזור שבמפה', type: 'view' }); setRadii(x => ({ ...x, [kind]: r })); setWhole(false); setGeo(null); setAlt([]); }}
        onMe={backToMe} />}
      <div class="faint small places-hint">לחיצה ארוכה על המפה – חיפוש סביב הנקודה · הזזת המפה – "חפש באזור הזה"</div>

      <div class="faint small places-status">
        {loadingSets ? 'טוען מאגר…' : <>
          {(['osm', 'overture'] as const).filter(s => P[s] && sets[s]).map(s => `${SOURCE_LABEL[s]} (במכשיר)`).join(' · ')}
          {enabledOnline.map(s => { const st = status[s]; return <span class={st?.state === 'err' ? 'danger-text' : ''}> · {SOURCE_LABEL[s]}: {st?.state === 'loading' ? 'מחפש…' : st?.state === 'err' ? 'שגיאה' : st?.count ?? ''}</span>; })}
        </>}
        {offline?.auto && !useBox && <> · <b>הרדיוס הורחב אוטומטית ל-{fmtKm(radius)}</b></>}
      </div>
      {enabledOnline.map(s => status[s]?.state === 'err' && <div class="banner">{status[s]!.msg}</div>)}
      {err && <div class="banner">{err}</div>}
      {noData && <div class="banner">אין מאגר במכשיר בגרסה הזו ואין מקור מקוון פעיל – הפעל מקור ב"מקורות".</div>}

      {list && <>
        <div class="section-title">{list.length === 1 ? 'תוצאה אחת' : list.length ? `${list.length} תוצאות` : 'לא נמצאו תוצאות'}{anyLoading ? ' · ממשיך לחפש…' : ''}</div>
        {list.length === 0 && <Card><Empty>לא נמצאו {KIND_LABEL[kind]} {useBox ? 'באזור הזה' : `עד ${fmtKm(radius)}`}. נסה רדיוס גדול יותר, מקורות נוספים, או החיפושים החיצוניים למטה.</Empty></Card>}
        <div class="grid">{ordered!.map(p => <PlaceCard key={p.id} p={p} sel={sel === p.id} onSel={() => setSel(p.id)} />)}</div>
      </>}

      {center && <Card title="חיפוש במקומות נוספים">
        <div class="list">{externalSearches(kind, center).map(d => <a class="item" href={d.url} target="_blank" rel="noopener"><div class="grow"><div class="t">{d.label}</div></div><Icon name="next" size={18} /></a>)}</div>
        <p class="faint small">אפשר להוסיף מקום חסר בעצמך ב-openstreetmap.org. נתונים: © OpenStreetMap contributors (ODbL) · Overture Maps Foundation (CDLA-Permissive-2.0){enabledOnline.includes('google') ? ' · Google' : ''}{enabledOnline.includes('fsq') ? ' · Foursquare' : ''}. מפה: OpenStreetMap / Esri.</p>
      </Card>}

      <SourcesSheet open={srcOpen} onClose={() => setSrcOpen(false)} sets={sets} onRefresh={() => refresh(true)} />
    </div>
  );
}

function SourcesSheet({ open, onClose, sets, onRefresh }: { onRefresh: () => Promise<void>; open: boolean; onClose: () => void; sets: Partial<Record<'osm' | 'overture', LoadedSet | null>> }) {
  const [busy, setBusy] = useState(false);
  const P = settings.value.places;
  const set = (patch: Partial<typeof P>) => saveSettings({ places: { ...settings.value.places, ...patch } });
  const date = (s?: LoadedSet | null) => s ? ` · עודכן ${new Date(s.generated).toLocaleDateString('he-IL')}` : s === null ? ' · לא קיים בגרסה זו' : '';
  return (
    <Sheet open={open} onClose={onClose} title="מאיפה לחפש">
      <p class="faint small" style={{ marginTop: 0 }}>אפשר לבחור מקור אחד או לשלב כמה – אותו מקום שמופיע בכמה מקורות יוצג פעם אחת.</p>
      <Toggle label="OpenStreetMap – במכשיר" hint={`מיידי, בלי רשת${date(sets.osm)}`} checked={P.osm} onChange={v => set({ osm: v })} />
      <Toggle label="Overture Maps – במכשיר" hint={`כיסוי רחב של עסקים ומסעדות (Meta, Microsoft ועוד). מיידי, בלי רשת${date(sets.overture)}`} checked={P.overture} onChange={v => set({ overture: v })} />
      <p class="faint small">המאגרים שבמכשיר מתרעננים לבד בכניסה למסך המקומות, לכל היותר פעם בשבוע (עד כ-1.5MB, ורק אם השתנו).</p>
      <button class="btn secondary small" disabled={busy} data-refresh-places onClick={async () => { setBusy(true); try { await onRefresh(); } finally { setBusy(false); } }}>{busy ? 'מעדכן…' : 'עדכון המאגר עכשיו'}</button>
      <Toggle label="OpenStreetMap – שרת חי" hint="הנתונים העדכניים ביותר, אבל השרתים הציבוריים לרוב עמוסים ואיטיים" checked={P.live} onChange={v => set({ live: v })} />
      <Toggle label="Google" hint={P.googleKey ? 'הכיסוי הטוב ביותר. דורש רשת; לפי מכסת החשבון שלך' : 'דורש מפתח API (למטה)'} checked={P.google && !!P.googleKey} onChange={v => set({ google: v })} />
      <label class="field"><span class="lbl">מפתח Google Places API</span>
        <input class="input" type="password" autocomplete="off" dir="ltr" value={P.googleKey} placeholder="AIza…" onChange={e => { const k = (e.target as HTMLInputElement).value.trim(); set({ googleKey: k, google: !!k }); }} /></label>
      <p class="faint small">מפתח מ-<a href="https://console.cloud.google.com/apis/library/places.googleapis.com" target="_blank" rel="noopener">Google Cloud Console</a>: להפעיל "Places API (New)", ליצור מפתח ולהגביל אותו ל-Places API. יש מכסה חינמית חודשית; מעבר לה החיוב על חשבונך.</p>
      <Toggle label="Foursquare" hint={P.fsqKey ? 'דורש רשת; לפי מכסת החשבון שלך' : 'דורש מפתח API (למטה)'} checked={P.fsq && !!P.fsqKey} onChange={v => set({ fsq: v })} />
      <label class="field"><span class="lbl">מפתח Foursquare (Service API Key)</span>
        <input class="input" type="password" autocomplete="off" dir="ltr" value={P.fsqKey} onChange={e => { const k = (e.target as HTMLInputElement).value.trim(); set({ fsqKey: k, fsq: !!k }); }} /></label>
      <p class="faint small">מפתח מ-<a href="https://foursquare.com/developers/" target="_blank" rel="noopener">Foursquare for Developers</a>. המפתחות נשמרים רק במכשיר הזה.</p>
      <p class="faint small">"כשר" במקורות האלה = המקום מוגדר או קורא לעצמו כשר; זו אינה תעודת כשרות – כדאי לבדוק מול גוף הכשרות.</p>
    </Sheet>
  );
}

/** A note for the volunteers of OpenStreetMap. The user reads it and sends it on their site; the app sends nothing itself. */
async function reportPlace(p: PoI) {
  const why = await chooseDialog(`מה לא נכון ב"${p.name}"?`, [{ id: 'closed', label: 'המקום נסגר' }, { id: 'kosher', label: 'לא כשר, או שהכשרות השתנתה' }, { id: 'moved', label: 'המיקום או הכתובת שגויים' }, { id: 'details', label: 'פרט אחר שגוי (שם, טלפון, שעות)' }]);
  if (!why) return;
  const text = `${p.name}${p.address ? ` (${p.address})` : ''}: ${REPORT_TEXT[why]}`;
  let copied = false; try { await navigator.clipboard.writeText(text); copied = true; } catch { /* shown in the question instead */ }
  const ok = await confirmDialog('פתיחת הערה ב-OpenStreetMap', { detail: `${copied ? 'הטקסט הועתק' : 'זה הטקסט להעתקה'}: "${text}". בדף שייפתח מדביקים אותו, מוסיפים מה שידוע לך ושולחים. ההערה גלויה לכולם, ומתנדבים מתקנים לפיה את המפה.${why === 'closed' ? ' אפשר גם ללחוץ "הסתר" כדי להוריד את המקום מהרשימה שלך.' : ''}`, ok: 'פתיחת הדף' });
  if (ok) window.open(osmNoteUrl(p), '_blank', 'noopener');
}

function PlaceCard({ p, sel, onSel }: { p: PoI & { fav?: boolean; verified?: boolean; hiddenByUser?: boolean }; sel: boolean; onSel: () => void }) {
  const l = navLinks(p);
  const stop = (fn: () => void) => (e: Event) => { e.stopPropagation(); fn(); };
  return (
    <div class={`card poi ${sel ? 'sel' : ''} ${p.suspect ? 'suspect' : ''} ${p.hiddenByUser ? 'muted' : ''}`} id={'poi-' + p.id.replace(/[/:]/g, '-')} onClick={e => { if (!(e.target as Element).closest('a, button')) onSel(); }} data-poi={p.name}>
      <div class="row between"><span class="row" style={{ gap: 6 }}><button class="iconbtn star" aria-pressed={!!p.fav} aria-label={p.fav ? `הסרה מהמועדפים: ${p.name}` : `הוספה למועדפים: ${p.name}`} onClick={stop(() => setMark(p, { fav: !p.fav }))}>{p.fav ? '★' : '☆'}</button><b>{p.name}</b></span>{p.dist != null && <span class="muted small num">{p.dist < 1 ? `${Math.round(p.dist * 1000)} מ׳` : `${p.dist.toFixed(p.dist < 10 ? 1 : 0)} ק״מ`}</span>}</div>
      {p.address && <div class="muted small">{p.address}</div>}
      {p.suspect && <div class="poi-suspect">⚠️ <b>חשוד – יש לבדוק.</b> {p.why}
        <div class="row wrap" style={{ marginTop: 6, gap: 6 }}><button class="btn secondary small" onClick={stop(() => setMark(p, { mark: 'verified' }))}>בדקתי – זה נכון</button><button class="btn ghost small" onClick={stop(() => setMark(p, { mark: 'hidden' }))}>לא רלוונטי – להסתיר</button></div></div>}
      {p.verified && <div class="small" data-verified>✓ בדקת ואישרת את המקום <button class="linklike small" onClick={stop(() => setMark(p, { mark: undefined }))}>ביטול</button></div>}
      {p.hiddenByUser && <div class="small">הוסתר על ידך <button class="linklike small" onClick={stop(() => setMark(p, { mark: undefined }))}>החזרה לרשימה</button></div>}
      {!p.suspect && p.why && p.kind === 'kosher' && <div class="faint small">✓ {p.why}</div>}
      <div class="row wrap poi-src">{p.kosherOnly && <span class="tag ok">כשר בלבד</span>}{(p.src ?? []).map(s => <span class="tag">{SOURCE_LABEL[s as PlaceSource]}</span>)}</div>
      {(p.denomination || p.cuisine || p.opening) && <div class="faint small">{[p.denomination && `נוסח/זרם: ${p.denomination}`, p.cuisine && `מטבח: ${p.cuisine}`, p.opening && `שעות: ${p.opening}`].filter(Boolean).join(' · ')}</div>}
      <div class="row wrap poi-actions">
        <a class="btn small" href={l.waze} target="_blank" rel="noopener">Waze</a>
        <a class="btn secondary small" href={l.google} target="_blank" rel="noopener">Google מפות</a>
        {p.phone && <a class="btn secondary small" href={`tel:${p.phone.split(/[;,]/)[0].trim()}`}><Icon name="phone" size={16} /> חיוג</a>}
        {p.website && <a class="btn secondary small" href={p.website} target="_blank" rel="noopener">אתר</a>}
        {p.email && <a class="btn ghost small" href={`mailto:${p.email}`}>מייל</a>}
        {p.link && <a class="btn ghost small" href={p.link} target="_blank" rel="noopener">{p.link.includes('foursquare') ? 'Foursquare' : 'בגוגל'}</a>}
        {!p.suspect && !p.hiddenByUser && <button class="btn ghost small" aria-label={`הסתרת ${p.name}`} onClick={stop(() => setMark(p, { mark: 'hidden' }))}>הסתר</button>}
        <button class="btn ghost small" aria-label={`דיווח על ${p.name}`} data-report onClick={stop(() => reportPlace(p))}>דיווח</button>
        <button class="btn ghost small" onClick={e => { e.stopPropagation(); shareText(p.name, [p.name, p.address, p.phone, p.website, l.google].filter(Boolean).join('\n')); }}><Icon name="share" size={16} /></button>
      </div>
    </div>
  );
}

/** Map tile providers that need no API key (kept for the plain OSM look; tests import it). */
export const TILE_PROVIDERS = RASTER.osm;
/** Raster layer with fallback: if a provider fails before any tile loaded, the next one is used. */
function addRaster(L: any, map: any, list: { url: string; maxZoom: number; attribution: string }[], i = 0, group?: any): any {
  const g = group ?? L.layerGroup().addTo(map);
  const p = list[i]; if (!p) return g;
  let loaded = 0, failed = 0;
  const layer = L.tileLayer(p.url, { maxZoom: p.maxZoom, attribution: p.attribution, referrerPolicy: 'strict-origin-when-cross-origin', crossOrigin: false });
  layer.on('tileload', () => { loaded++; });
  layer.on('tileerror', () => { failed++; if (!loaded && failed >= 3) { g.removeLayer(layer); addRaster(L, map, list, i + 1, g); } });
  g.addLayer(layer);
  return g;
}
let styleCache: any = null;
let rtlSet = false;
/** Vector layer (MapLibre) with labels in the chosen language; null if WebGL / the style is unavailable. */
async function addVector(L: any, map: any, lang: MapLang, labelsOnly: boolean, alive: () => boolean): Promise<any | null> {
  try {
    const [{ default: maplibregl }] = await Promise.all([import('maplibre-gl'), import('maplibre-gl/dist/maplibre-gl.css')]);
    (window as any).maplibregl = maplibregl;
    // Hebrew / Arabic labels need the RTL shaping plugin (otherwise letters come out reversed); bundled with the app
    if (!rtlSet) { rtlSet = true; try { await maplibregl.setRTLTextPlugin(new URL(rtlUrl, location.href).href, false); } catch (e) { console.warn('rtl plugin', e); } }
    await import('@maplibre/maplibre-gl-leaflet');
    const c = document.createElement('canvas');
    if (!(c.getContext('webgl2') || c.getContext('webgl'))) return null;
    styleCache ??= await fetch(OFM_STYLE).then(r => { if (!r.ok) throw new Error('style ' + r.status); return r.json(); });
    const layer = (L as any).maplibreGL({ style: localizeStyle(styleCache, lang, labelsOnly), attribution: OFM_ATTR, interactive: false });
    layer.getAttribution = () => OFM_ATTR;
    if (!alive()) return null;   // the map was closed / the look changed while loading
    layer.addTo(map);
    return layer;
  } catch (e) { console.warn('vector map unavailable', e); return null; }
}

/** Leaflet map (loaded on demand): long-press to search around a point, "search this area" after moving. */
function PlacesMap({ center, me, list, results, searchKey, showAll, kind, sel, fit, onSel, onPin, onArea, onMe, keptAs }: {
  center: Center; me: LatLon | null; list: PoI[]; kind: PlaceKind; sel: string | null; fit: boolean;
  /** all results before filters; searchKey changes only when the user starts another search; showAll: favourites only */
  results: PoI[] | null; searchKey: string; showAll: boolean;
  /** where the zoom and position are kept while another screen is open */
  keptAs: string;
  onSel: (id: string) => void; onPin: (p: LatLon, label: string) => void; onArea: (p: LatLon, rKm: number) => void; onMe: () => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const st = useRef<{ L?: any; map?: any; layer?: any; markers: Map<string, any>; programmatic?: boolean; touched?: boolean; key?: string; reopen?: string | null }>({ markers: new Map() });
  const props = useRef({ center, me, list, kind, sel, searchKey, onSel, fit, onPin, onArea }); props.current = { center, me, list, kind, sel, searchKey, onSel, fit, onPin, onArea };
  const [moved, setMoved] = useState(false);
  const [layersOpen, setLayersOpen] = useState(false);
  const base = useRef<any[]>([]);
  const baseSeq = useRef(0);
  /** Switch the background map (and label language). Markers stay on top. */
  const setBase = async (style: MapStyle, lang: MapLang) => {
    const { L, map } = st.current; if (!L || !map) return;
    const seq = ++baseSeq.current;
    base.current.forEach(l => map.removeLayer(l)); base.current = [];
    const add = (l: any) => { if (seq !== baseSeq.current) { map.removeLayer(l); return; } base.current.push(l); };
    if (style === 'osm') return add(addRaster(L, map, RASTER.osm));
    if (style === 'topo') return add(addRaster(L, map, RASTER.topo));
    if (style === 'satellite' || style === 'hybrid') add(addRaster(L, map, RASTER.satellite));
    if (style === 'streets' || style === 'hybrid') {
      const v = await addVector(L, map, lang, style === 'hybrid', () => st.current.map === map && seq === baseSeq.current);
      if (st.current.map !== map) return;
      if (v) add(v); else if (style === 'streets') add(addRaster(L, map, RASTER.osm)); // no WebGL / offline style → plain OSM
    }
    st.current.layer?.bringToFront?.();
  };
  const choose = (patch: Partial<{ mapStyle: MapStyle; mapLang: MapLang }>) => {
    saveSettings({ places: { ...settings.value.places, ...patch } });
    const p = { ...settings.value.places, ...patch };
    setBase(p.mapStyle, p.mapLang);
  };
  useEffect(() => {
    let dead = false;
    (async () => {
      const L = (await import('leaflet')).default;
      await import('leaflet/dist/leaflet.css');
      if (dead || !el.current || st.current.map) return;
      const map = L.map(el.current, { zoomControl: true, attributionControl: true }).setView([center.lat, center.lon], 13);
      (el.current as any).leafletMap = map;           // (read by the UI tests)
      st.current = { L, map, layer: L.layerGroup().addTo(map), markers: new Map() };
      setBase(settings.value.places.mapStyle, settings.value.places.mapLang);
      // user moved / zoomed the map (not our own fitBounds) → offer "search this area"
      // back from another screen, same search: the zoom, the position and the open place are as they were
      const was = readKept<{ key: string; lat: number; lon: number; zoom: number; touched: boolean }>(keptAs);
      if (was && was.key === props.current.searchKey && was.touched) {
        map.setView([was.lat, was.lon], was.zoom, { animate: false });
        st.current.key = was.key; st.current.touched = true; st.current.reopen = props.current.sel;
      }
      map.on('moveend', () => { const c = map.getCenter(); if (st.current.key) keep(keptAs, { key: st.current.key, lat: c.lat, lon: c.lng, zoom: map.getZoom(), touched: !!st.current.touched }); });
      map.on('movestart', () => { if (!st.current.programmatic) { st.current.touched = true; setMoved(true); } });
      map.on('autopanstart', () => ours(400));       // the map makes room for the opened place – not a move by the user
      // long press (touch) / right click (mouse) → search around that point
      const pin = (ll: any) => props.current.onPin({ lat: ll.lat, lon: ll.lng }, 'נקודה במפה');
      map.on('contextmenu', (e: any) => pin(e.latlng));
      let t: any = null, start: { x: number; y: number } | null = null, fired = 0;
      const box = el.current;
      box.addEventListener('pointerdown', (e: PointerEvent) => {
        if (e.pointerType === 'mouse' || !e.isPrimary) return;
        start = { x: e.clientX, y: e.clientY }; clearTimeout(t);
        t = setTimeout(() => { if (!start || Date.now() - fired < 800) return; fired = Date.now(); navigator.vibrate?.(20); pin(map.mouseEventToLatLng(e as any)); start = null; }, 550);
      });
      const cancel = (e: PointerEvent) => { if (!start) return; if (e.type === 'pointermove' && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 10) return; clearTimeout(t); start = null; };
      box.addEventListener('pointermove', cancel); box.addEventListener('pointerup', cancel); box.addEventListener('pointercancel', cancel);
      draw(); frame();
    })();
    return () => { dead = true; st.current.map?.remove(); st.current = { markers: new Map() }; };
  }, []);
  /** Map movements in the next moments are the app's own. */
  const ours = (ms: number) => { st.current.programmatic = true; clearTimeout(oursT.current); oursT.current = window.setTimeout(() => { st.current.programmatic = false; }, ms); };
  const oursT = useRef(0);
  /** Pins only – never moves the map. */
  const draw = () => {
    const { L, map, layer } = st.current; if (!L || !map) return;
    const { center, me, list, kind, onSel, sel } = props.current;
    const wasOpen = sel && (st.current.markers.get(sel)?.isPopupOpen?.() || st.current.reopen === sel);
    layer.clearLayers(); st.current.markers.clear();
    if (me) { L.circleMarker([me.lat, me.lon], { radius: 8, color: '#fff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }).addTo(layer).bindTooltip('אתה כאן'); }
    if (center.type === 'pin' || center.type === 'place') L.circleMarker([center.lat, center.lon], { radius: 9, color: '#fff', weight: 3, fillColor: '#dc2626', fillOpacity: 1 }).addTo(layer).bindTooltip(center.label);
    for (const p of list) {
      const icon = L.divIcon({ className: 'poi-pin', html: `<span style="background:${p.suspect ? '#e8a33d' : KIND_COLOR[kind]}"></span>`, iconSize: [22, 22], iconAnchor: [11, 22] });
      const m = L.marker([p.lat, p.lon], { icon, title: p.name }).addTo(layer);
      m.bindPopup(`${p.suspect ? '<b style="color:#b45309">⚠️ חשוד – יש לבדוק</b><br>' : ''}<b>${p.name.replace(/</g, '&lt;')}</b>${p.address ? `<br>${p.address.replace(/</g, '&lt;')}` : ''}<br><a href="${navLinks(p).waze}" target="_blank" rel="noopener">ניווט ב-Waze</a>`);
      m.on('click', () => { st.current.touched = true; onSel(p.id); });
      st.current.markers.set(p.id, m);
    }
    if (wasOpen && st.current.markers.has(sel!)) { ours(400); st.current.reopen = null; st.current.markers.get(sel!)?.openPopup(); }
  };
  /** Shows all results. Only for a new search, or while its results are still arriving and the user has not touched the
   *  map or a place yet – otherwise the zoom and position are the user's and stay as they are. */
  const frame = (force = false) => {
    const { L, map } = st.current; if (!L || !map) return;
    const { center, list, fit, searchKey } = props.current;
    if (st.current.key !== searchKey) { st.current.key = searchKey; st.current.touched = false; }
    if (!force && (!fit || st.current.touched)) return;
    const pts: [number, number][] = [[center.lat, center.lon], ...list.map(p => [p.lat, p.lon] as [number, number])];
    ours(50);
    if (pts.length > 1) map.fitBounds(L.latLngBounds(pts.slice(0, 40)).pad(0.15), { maxZoom: 15, animate: false });
    else map.setView([center.lat, center.lon], 13, { animate: false });
    setMoved(false);
  };
  useEffect(draw, [list, me?.lat, me?.lon, center.lat, center.lon]);
  useEffect(() => frame(), [searchKey, results, fit, center.lat, center.lon]);
  // favourites may be far away: show them when none is in sight
  useEffect(() => {
    const { map } = st.current; if (!map || !showAll || !props.current.list.length) return;
    if (!props.current.list.some(p => map.getBounds().contains([p.lat, p.lon]))) frame(true);
  }, [showAll]);
  useEffect(() => { if (!sel || !st.current.map) return; st.current.touched = true; const c = st.current.map.getCenter(); if (st.current.key) keep(keptAs, { key: st.current.key, lat: c.lat, lon: c.lng, zoom: st.current.map.getZoom(), touched: true }); ours(400); st.current.markers.get(sel)?.openPopup(); }, [sel]);
  const searchHere = () => {
    const { map } = st.current; if (!map) return;
    const c = map.getCenter(), b = map.getBounds();
    const r = Math.max(0.3, Math.min(distanceKm({ lat: c.lat, lon: c.lng }, { lat: b.getNorth(), lon: c.lng }), distanceKm({ lat: c.lat, lon: c.lng }, { lat: c.lat, lon: b.getEast() })));
    setMoved(false);
    props.current.onArea({ lat: c.lat, lon: c.lng }, Math.round(r * 10) / 10);
  };
  return (
    <div class="places-map-wrap">
      <div class="places-map" ref={el} dir="ltr" aria-label="מפה" onClick={e => e.stopPropagation()} />
      {moved && <button class="btn small map-here" onClick={searchHere}><Icon name="search" size={16} /> חפש באזור הזה</button>}
      <button class="iconbtn map-me" aria-label="המיקום שלי" onClick={onMe}><Icon name="location" size={20} /></button>
      <button class="iconbtn map-layers-btn" aria-label="סוג מפה" onClick={() => setLayersOpen(o => !o)}><Icon name="layers" size={20} /></button>
      {layersOpen && <div class="map-layers" onClick={e => e.stopPropagation()}>
        <div class="faint small">סוג מפה</div>
        {(Object.keys(MAP_STYLE_LABEL) as MapStyle[]).map(s => <label class="row"><input type="radio" name="mapstyle" checked={settings.value.places.mapStyle === s} onChange={() => choose({ mapStyle: s })} /> {MAP_STYLE_LABEL[s]}</label>)}
        {(settings.value.places.mapStyle === 'streets' || settings.value.places.mapStyle === 'hybrid') && <>
          <div class="faint small" style={{ marginTop: 6 }}>שפת השמות</div>
          <select class="input" value={settings.value.places.mapLang} aria-label="שפת המפה" onChange={e => choose({ mapLang: (e.target as HTMLSelectElement).value as MapLang })}>
            {(Object.keys(MAP_LANG_LABEL) as MapLang[]).map(l => <option value={l}>{MAP_LANG_LABEL[l]}</option>)}</select></>}
        <button class="btn small" style={{ marginTop: 6 }} onClick={() => setLayersOpen(false)}>סגירה</button>
      </div>}
    </div>
  );
}

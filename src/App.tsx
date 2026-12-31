import { LockGate } from './ui/LockGate';
import { WhatsNewAuto } from './ui/WhatsNew';
import { WHATS_NEW } from './data/whatsNew';
import { isLocked, unlockedUntil, relock } from './services/lock';
import { useEffect, useState } from 'preact/hooks';
import { effect } from '@preact/signals';
import { ready, settings, saveSettings, toast, now, dataVersion, currentPlace, showToast, events, tasks, specials, trash } from './data/store';
import { route, parseRoute, ConfirmHost, PromptHost, ChoiceHost, Sheet, Seg, nav, closeTopOverlay } from './ui/ui';
import { Icon } from './ui/icons';
import { Home } from './screens/Home';
import { CalendarScreen } from './screens/Calendar';
import { EventEditor } from './screens/EventEditor';
import { TasksScreen, TaskEditor } from './screens/Tasks';
import { ZmanimScreen } from './screens/Zmanim';
import { MoreScreen, DayDetail } from './screens/More';
import { SpecialList, SpecialEditor } from './screens/Special';
import { HolidaysScreen, HolidayDetail } from './screens/Holidays';
import { PlacePicker, locateMe } from './ui/PlacePicker';
import { lazyScreen, preloadScreens } from './ui/lazy';
// rarely-first screens are code-split (loaded on first use, preloaded when idle)
const ImportBirthdaysScreen = lazyScreen<any>(() => import('./screens/ImportBirthdays'), 'ImportBirthdaysScreen');
const ShabbatShareScreen = lazyScreen<any>(() => import('./screens/ShabbatShare'), 'ShabbatShareScreen');
const PlannerScreen = lazyScreen<any>(() => import('./screens/Planner'), 'PlannerScreen');
const PrayersScreen = lazyScreen<any>(() => import('./screens/Prayers'), 'PrayersScreen');
const GreetingScreen = lazyScreen<any>(() => import('./screens/Greeting'), 'GreetingScreen');
const TripScreen = lazyScreen<any>(() => import('./screens/Trip'), 'TripScreen');
const FixDaysScreen = lazyScreen<any>(() => import('./screens/FixDays'), 'FixDaysScreen');
const FreeScreen = lazyScreen<any>(() => import('./screens/Free'), 'FreeScreen');
const AzkaraScreen = lazyScreen<any>(() => import('./screens/Azkara'), 'AzkaraScreen');
const LifecycleScreen = lazyScreen<any>(() => import('./screens/Lifecycle'), 'LifecycleScreen');
const TaharaScreen = lazyScreen<any>(() => import('./screens/Tahara'), 'TaharaScreen');
const KashrutScreen = lazyScreen<any>(() => import('./screens/Kashrut'), 'KashrutScreen');
const PlacesScreen = lazyScreen<any>(() => import('./screens/Places'), 'PlacesScreen');
const ConverterScreen = lazyScreen<any>(() => import('./screens/Converter'), 'ConverterScreen');
const LearningScreen = lazyScreen<any>(() => import('./screens/Learning'), 'LearningScreen');
const CompassScreen = lazyScreen<any>(() => import('./screens/Compass'), 'CompassScreen');
const SearchScreen = lazyScreen<any>(() => import('./screens/Search'), 'SearchScreen');
const SettingsScreen = lazyScreen<any>(() => import('./screens/Settings'), 'SettingsScreen');
const PersonScreen = lazyScreen<any>(() => import('./screens/Person'), 'PersonScreen');
const MeatMilkScreen = lazyScreen<any>(() => import('./screens/Daily'), 'MeatMilkScreen');
const KaddishScreen = lazyScreen<any>(() => import('./screens/Daily'), 'KaddishScreen');
const MourningScreen = lazyScreen<any>(() => import('./screens/Tools'), 'MourningScreen');
const GematriaScreen = lazyScreen<any>(() => import('./screens/Tools'), 'GematriaScreen');
const LevanaScreen = lazyScreen<any>(() => import('./screens/Tools'), 'LevanaScreen');
const ChallahScreen = lazyScreen<any>(() => import('./screens/Tools'), 'ChallahScreen');
const MaaserScreen = lazyScreen<any>(() => import('./screens/Tools'), 'MaaserScreen');
const TrashScreen = lazyScreen<any>(() => import('./screens/Family'), 'TrashScreen');
import { reschedule, requestNotificationPermission } from './services/notifications';
import { syncNow, retryFailed } from './services/sync';
import { isNative } from './services/platform';
import { publishWidget, WidgetBridge } from './services/widget';
import { holidayTheme } from './ui/holidayTheme';
import { ShabbatScreen, shabbatModeActive } from './screens/ShabbatMode';
import { QuickAddScreen } from './screens/QuickAdd';

/** Deep links (widgets, app shortcuts) and "open with" .ics files. */
async function handleIncomingUrl(url: string) {
  if (!url) return;
  if (/^com\.rimon\.yomanyehudi:/i.test(url)) {
    const path = '/' + url.replace(/^com\.rimon\.yomanyehudi:\/*/i, '');
    nav(path === '/' ? '/' : path);
    return;
  }
  if (/^(content|file):/i.test(url)) {
    try {
      const { Filesystem, Encoding } = await import('@capacitor/filesystem');
      const r = await Filesystem.readFile({ path: url, encoding: Encoding.UTF8 });
      const text = typeof r.data === 'string' ? r.data : await (r.data as Blob).text();
      const { importIcsText } = await import('./services/files');
      await importIcsText(text);
      nav('/calendar');
    } catch (e: any) { showToast('לא ניתן לקרוא את הקובץ: ' + (e?.message ?? e), 'error'); }
  }
}

/** Tasks ticked on the home-screen widget are completed here (the widget cannot write to the app database). */
async function applyWidgetActions() {
  if (!isNative()) return;
  const r = await WidgetBridge.consumeWidgetActions();
  if (!r?.done?.length) return;
  const { tasks: T } = await import('./data/store');
  const { completeTask } = await import('./screens/Tasks');
  for (const id of r.done) { const t = T.value.find(x => x.id === id); if (t && !t.done) await completeTask(t); }
}

const NAV = [['/', 'home', 'בית'], ['/calendar', 'calendar', 'לוח'], ['/tasks', 'tasks', 'משימות'], ['/zmanim', 'sun', 'זמנים'], ['/more', 'more', 'עוד']] as const;

// ---- global effects ---------------------------------------------------------------------------
/** Side navigation (landscape phone, wide screen): the header stays at the top there, also in one-hand mode – at the
 *  bottom it would lie across the side rail. Same conditions as the rail in styles.css. */
const sideRail = matchMedia('(min-width: 900px), (orientation: landscape) and (max-height: 520px) and (min-width: 520px)');
sideRail.addEventListener('change', () => { document.documentElement.dataset.onehand = settings.value.oneHand && !sideRail.matches ? '1' : ''; });

effect(() => {
  const s = settings.value;
  const root = document.documentElement;
  const dark = s.theme === 'dark' || (s.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  root.dataset.theme = dark ? 'dark' : 'light';
  root.dataset.density = s.density;
  root.dataset.onehand = s.oneHand && !sideRail.matches ? '1' : '';
  root.dataset.holiday = s.holidayThemes ? holidayTheme(now.value) : '';
  root.style.setProperty('--fs', `${16 * s.textScale}px`);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#121315' : '#f6f4ef');
  // the clock and navigation icons follow the app's own theme (it may differ from the phone's), so they stay readable
  const lightIcons = dark || shabbatModeActive();
  const bg = shabbatModeActive() ? '#14101f' : dark ? '#121315' : '#f6f4ef';
  if (isNative()) import('@capacitor/core').then(({ SystemBars, SystemBarsStyle }) => SystemBars.setStyle({ style: lightIcons ? SystemBarsStyle.Dark : SystemBarsStyle.Light }))
    .then(() => WidgetBridge.setBarsColor({ color: bg })).catch(() => { });
});
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => { settings.value = { ...settings.value }; });
setInterval(() => { now.value = new Date(); }, 30000);

let planTimer: number | undefined;
effect(() => {
  dataVersion.value; // dependency
  if (!ready.value) return;
  clearTimeout(planTimer);
  planTimer = window.setTimeout(() => { reschedule().catch(e => console.warn('reschedule', e)); publishWidget().catch(() => { }); import('./services/autoFiles').then(m => m.scheduleFamilyExport()).catch(() => { }); }, 800);
});

let startApplied = false;

export function App() {
  useEffect(() => {
    if (!ready.value) return;
    const s = settings.value;
    // open on the chosen start screen (only on a plain launch – deep links and widget taps keep their own route)
    if (!startApplied) { startApplied = true; if (s.startTab && s.startTab !== '/' && (route.value === '/' || route.value === '')) nav(s.startTab, true); }
    // automatic GPS update: silent on failure – the last known location stays in use (status shown on the home screen)
    if (s.autoGps) locateMe(false).then(p => { if (p && settings.value.placeId !== 'gps') saveSettings({ placeId: 'gps' }); });
    const onResume = () => {
      now.value = new Date();
      reschedule(true).catch(() => { });
      applyWidgetActions().catch(() => { });
      import('./services/subscriptions').then(m => m.refreshAllSubscriptions()).catch(() => { });
      import('./services/autoFiles').then(m => m.autoBackupIfDue()).catch(() => { });
      import('./services/placeTasks').then(m => m.checkPlaceTasks()).catch(() => { });
      preloadScreens();
      // attached files no event (or trashed event) refers to any more
      import('./services/attachments').then(m => m.cleanupFiles([...events.value, ...tasks.value, ...specials.value], trash.value)).catch(() => { });
      const st = settings.value;
      if ((st.google.connected && st.google.autoSync && !isNative()) || (st.device.enabled && isNative())) syncNow().catch(() => { });
    };
    retryFailed().catch(() => { }).then(onResume);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') onResume(); });
    window.addEventListener('online', () => syncNow().catch(() => { }));
    if (isNative()) import('@capacitor/app').then(({ App: CapApp }) => {
      CapApp.addListener('appStateChange', st => { if (st.isActive) onResume(); });
      CapApp.addListener('appUrlOpen', ({ url }) => handleIncomingUrl(url));
      CapApp.addListener('pause', () => relock());
      // once a day: is there a newer APK in the public releases repository?
      try {
        const last = +(localStorage.getItem('updateCheckedAt') ?? 0);
        if (Date.now() - last > 864e5) import('./services/update').then(async m => {
          const r = await m.checkForUpdate();
          if (r.state !== 'error') localStorage.setItem('updateCheckedAt', String(Date.now()));
          if (r.state === 'new' && r.url) showToast(`גרסה חדשה ${r.latest} זמינה`, 'info', { label: 'הורדה', fn: () => window.open(r.url, '_blank') });
        }).catch(() => { });
      } catch { /* storage unavailable */ }
      CapApp.getLaunchUrl().then(r => { if (r?.url) handleIncomingUrl(r.url); }).catch(() => { });
      CapApp.addListener('backButton', ({ canGoBack }) => { if (closeTopOverlay()) return; if (route.value !== '/' && canGoBack) history.back(); else if (route.value !== '/') nav('/', true); else CapApp.minimizeApp(); });
    });
    // handle notification clicks delivered through the service worker (web)
    navigator.serviceWorker?.addEventListener('message', (e: MessageEvent) => { if (e.data?.route) nav(e.data.route); });
  }, [ready.value]);

  if (!ready.value) return <div class="screen" style={{ display: 'grid', placeItems: 'center', minHeight: '100vh' }}><div class="muted">טוען…</div></div>;
  if (shabbatModeActive()) return <><ShabbatScreen /><ConfirmHost /></>;
  const r = route.value;
  const { parts } = parseRoute(r);
  const top = '/' + (parts[0] ?? '');
  let screen;
  switch (parts[0]) {
    case undefined: screen = <Home />; break;
    case 'calendar': screen = <CalendarScreen key={r} />; break;
    case 'day': screen = <DayDetail key={parts[1]} day={parts[1]} />; break;
    case 'event': screen = <EventEditor key={r} id={parts[1] ?? 'new'} />; break;
    case 'tasks': screen = <TasksScreen />; break;
    case 'task': screen = <TaskEditor key={r} id={parts[1] ?? 'new'} />; break;
    case 'zmanim': screen = <ZmanimScreen />; break;
    case 'more': screen = <MoreScreen />; break;
    case 'special': screen = parts[1] ? <SpecialEditor key={r} id={parts[1]} /> : <SpecialList />; break;
    case 'holidays': screen = <HolidaysScreen />; break;
    case 'holiday': screen = <HolidayDetail key={r} desc={decodeURIComponent(parts[1] ?? '')} />; break;
    case 'converter': screen = <ConverterScreen />; break;
    case 'learning': screen = <LearningScreen />; break;
    case 'compass': screen = <CompassScreen />; break;
    case 'search': screen = <SearchScreen />; break;
    case 'quick': screen = <QuickAddScreen key={r} />; break;
    case 'fix-days': screen = <FixDaysScreen />; break;
    case 'free': screen = <FreeScreen />; break;
    case 'azkara': screen = <AzkaraScreen key={r} id={parts[1]} />; break;
    case 'lifecycle': screen = <LifecycleScreen key={r} />; break;
    case 'tahara': screen = <TaharaScreen />; break;
    case 'kashrut': screen = <KashrutScreen />; break;
    case 'places': screen = <PlacesScreen key={r} kind={parts[1]} />; break;
    case 'mourning': screen = <MourningScreen />; break;
    case 'gematria': screen = <GematriaScreen />; break;
    case 'levana': screen = <LevanaScreen />; break;
    case 'challah': screen = <ChallahScreen />; break;
    case 'maaser': screen = <MaaserScreen />; break;
    case 'meatmilk': screen = <MeatMilkScreen />; break;
    case 'kaddish': screen = <KaddishScreen />; break;
    case 'trip': screen = <TripScreen />; break;
    case 'trash': screen = <TrashScreen />; break;
    case 'planner': screen = <PlannerScreen key={r} />; break;
    case 'prayers': screen = <PrayersScreen />; break;
    case 'greeting': screen = <GreetingScreen id={parts[1] ?? ''} />; break;
    case 'shabbat-share': screen = <ShabbatShareScreen />; break;
    case 'import-birthdays': screen = <ImportBirthdaysScreen />; break;
    case 'person': screen = <PersonScreen key={r} name={decodeURIComponent(parts[1] ?? '')} />; break;
    case 'settings': screen = <SettingsScreen key={r} section={parts[1]} />; break;
    default: screen = <Home />;
  }
  // private areas: shown only after the phone (or the app PIN) confirms the user; reading unlockedUntil re-renders on unlock
  if (parts[0] && unlockedUntil.value >= 0 && isLocked(parts[0])) screen = <LockGate area={parts[0]} />;

  const activeTab = NAV.find(([p]) => p === top)?.[0] ?? (['event', 'day'].includes(parts[0] ?? '') ? '/calendar' : parts[0] === 'task' ? '/tasks' : '/more');
  const t = toast.value;
  return (
    <>
      <a href="#main" class="sr-only">דלג לתוכן</a>
      <main id="main">{screen}</main>
      <nav class="bottomnav" aria-label="ניווט ראשי">
        {NAV.map(([p, ic, l]) => (
          <a href={'#' + p} aria-current={activeTab === p ? 'page' : undefined}><span class="ic"><Icon name={ic} /></span>{l}</a>
        ))}
      </nav>
      {t && <div class={`toast ${t.kind}`} role="status" aria-live="polite" onClick={e => { if (!(e.target as HTMLElement).closest("button")) toast.value = null; }}><span class="grow">{t.msg}</span>{t.action && <button onClick={() => { t.action!.fn(); toast.value = null; }}>{t.action.label}</button>}</div>}
      <ConfirmHost />
      <PromptHost />
      <ChoiceHost />
      {!settings.value.onboarded && <Onboarding />}
      {route.value === '/' && <WhatsNewAuto />}
    </>
  );
}

function Onboarding() {
  const [pick, setPick] = useState(false);
  const s = settings.value;
  const place = currentPlace.value;
  const finish = async () => { await saveSettings({ onboarded: true, seenWhatsNew: WHATS_NEW.id }); };
  return (
    <Sheet open onClose={finish} title="ברוכים הבאים ליומן יהודי">
      <p class="muted" style={{ marginTop: 0 }}>כמה הגדרות קצרות כדי שהזמנים והחגים יחושבו נכון. אפשר לשנות הכול אחר כך בהגדרות.</p>
      <div class="field"><span class="lbl">מיקום לחישוב זמני היום</span>
        <div class="row"><b class="grow">{place.name} <span class="faint">({place.il ? 'ארץ ישראל' : 'חו״ל'})</span></b><button class="btn secondary small" onClick={() => setPick(true)}>שינוי</button></div>
      </div>
      <div class="field"><span class="lbl">נוסח</span><Seg value={s.nusach} onChange={v => saveSettings({ nusach: v })} options={[['ashkenaz', 'אשכנז'], ['sephard', 'ספרד'], ['edot', 'עדות המזרח']]} /></div>
      <div class="field"><span class="lbl">ערכת צבעים</span><Seg value={s.theme} onChange={v => saveSettings({ theme: v })} options={[['auto', 'אוטומטי'], ['light', 'בהיר'], ['dark', 'כהה']]} /></div>
      <button class="btn secondary block" style={{ marginBottom: 8 }} onClick={async () => {
        const ok = await requestNotificationPermission();
        await saveSettings({ notifications: { ...settings.value.notifications, enabled: ok } });
        showToast(ok ? 'התראות הופעלו' : 'ההתראות לא הופעלו – אפשר להפעיל בהגדרות', ok ? 'ok' : 'info');
      }}><Icon name="bell" size={18} /> הפעלת התראות (שבת, אירועים, ימי הולדת)</button>
      <button class="btn block" onClick={finish}>התחלה</button>
      <PlacePicker open={pick} onClose={() => setPick(false)} onPick={p => { saveSettings({ placeId: p.id }); setPick(false); }} />
    </Sheet>
  );
}

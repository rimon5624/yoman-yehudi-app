import { FamilyCard } from './Family';
import { useEffect, useState } from 'preact/hooks';
import { settings, saveSettings, saveSettingsUndoable, currentPlace, categories, saveCategory, deleteCategory, uid, events, syncQueue, showToast, placeById, trash } from '../data/store';
import { METHOD_LABELS, DEFAULT_ZMANIM_SETTINGS } from '../engine/zmanim';
import { WhatsNew } from '../ui/WhatsNew';
import { TopBar, Card, Field, Toggle, Seg, Select, Sheet, nav, confirmDialog, promptDialog, COLORS, fmtNumeric, Empty } from '../ui/ui';
import { PlacePicker } from '../ui/PlacePicker';
import { Icon } from '../ui/icons';
import { googleSignIn, googleDisconnect, googleAvailableHere, deviceConnect, deviceDisconnect, syncNow, googleTokenValid } from '../services/sync';
import { exportBackup, importBackup, mergeBackup, exportCalendarICS, importCalendarICS, saveTextFile } from '../services/files';
import { backupNow, chooseBackupTarget, type BackupTarget, KEEP_BACKUPS, familyIcsText } from '../services/autoFiles';
import { requestNotificationPermission, notificationPermission, reschedule, testNotification, exactAlarmStatus, openExactAlarmSettings, resetNotifications, scheduledList } from '../services/notifications';
import { isNative } from '../services/platform';
import { getLocation, locationPermission, locStatus, LOC_MESSAGES } from '../services/location';
import * as DB from '../data/db';
import { calendarOptions } from './EventEditor';
import { PrivacyPolicy, Licenses } from './About';
import { SHUL_ZMANIM, shulTimesFor } from '../engine/shul';
import type { ShulTime, EventTemplate } from '../data/types';
import { HEB_WEEKDAYS_SHORT } from '../engine/hebrew';
import { speak } from '../services/speech';

const SECTIONS = [
  ['general', 'כללי', 'שפה, תצוגה, נגישות'], ['jewish', 'הגדרות יהודיות', 'מיקום, שיטות זמנים, מנהגים'], ['calendars', 'יומנים וסנכרון', 'Google, יומני המכשיר, ייבוא וייצוא'],
  ['notifications', 'התראות', 'סוגים, סיכום בוקר, עומר, שעות שקטות'], ['shul', 'בית הכנסת', 'זמני תפילות קבועים או יחסיים לזמנים'], ['templates', 'תבניות אירועים', 'אירועים מוכנים להוספה מהירה'], ['display', 'תצוגה ונגישות', 'מצב שבת, יד אחת, ערכות חג, הקראה'], ['data', 'נתונים ופרטיות', 'גיבוי, שחזור, מחיקה, הרשאות'], ['categories', 'קטגוריות', 'צבעים וקטגוריות לאירועים'], ['about', 'אודות', 'רישיונות, מדיניות פרטיות, מגבלות'],
];

export function SettingsScreen({ section }: { section?: string }) {
  if (!section) return (
    <div class="screen">
      <TopBar title="הגדרות" backTo="/more" />
      <div class="card"><div class="list">{SECTIONS.map(([id, t, sub]) => (
        <a class="item" href={`#/settings/${id}`}><div class="grow"><div class="t">{t}</div><div class="s">{sub}</div></div><Icon name="next" /></a>
      ))}</div></div>
    </div>
  );
  const title = SECTIONS.find(s => s[0] === section)?.[1] ?? 'הגדרות';
  return (
    <div class="screen">
      <TopBar title={title} backTo="/settings" />
      {section === 'general' && <General />}
      {section === 'jewish' && <Jewish />}
      {section === 'calendars' && <Calendars />}
      {section === 'notifications' && <Notifications />}
      {section === 'data' && <Data />}
      {section === 'categories' && <Categories />}
      {section === 'shul' && <Shul />}
      {section === 'templates' && <Templates />}
      {section === 'display' && <Display />}
      {section === 'about' && <About />}
    </div>
  );
}

function General() {
  const s = settings.value;
  return (
    <div class="grid">
      <FamilyCard />
      <Card title="מראה">
        <div class="field"><span class="lbl">ערכת צבעים</span><Seg value={s.theme} onChange={v => saveSettings({ theme: v })} options={[['auto', 'אוטומטי'], ['light', 'בהיר'], ['dark', 'כהה']]} /></div>
        <div class="field"><span class="lbl">צפיפות</span><Seg value={s.density} onChange={v => saveSettings({ density: v })} options={[['comfortable', 'מרווחת'], ['compact', 'צפופה']]} /></div>
        <Field label={`גודל טקסט: ${Math.round(s.textScale * 100)}%`}>
          <input type="range" min={0.85} max={1.6} step={0.05} value={s.textScale} onInput={e => saveSettings({ textScale: +(e.target as HTMLInputElement).value })} aria-label="גודל טקסט" />
        </Field>
        <Toggle label='הצגת "טהרת המשפחה" במסך "עוד"' checked={s.showTahara !== false} onChange={v => saveSettings({ showTahara: v })} />
        <div class="field"><span class="lbl">מסך פתיחה</span><Seg value={s.startTab} onChange={v => saveSettings({ startTab: v })} options={[['/', 'בית'], ['/calendar', 'לוח'], ['/tasks', 'משימות'], ['/zmanim', 'זמנים']]} /></div>
        <Toggle label="סידור מסך הבית לפי שעה ביום" hint="בבוקר זמנים ומשימות, אחה״צ אירועים, במוצאי שבת סיכום השבוע הבא" checked={s.homeByTime} onChange={v => saveSettings({ homeByTime: v })} />
        <Toggle label="הקפאת סרגל עליון" hint="הכותרת והבקרים (תצוגה, חודשים, תאריך, סינון) נשארים קבועים בראש המסך בזמן גלילה" checked={s.stickyHeader} onChange={v => saveSettings({ stickyHeader: v })} />
        <div class="field"><span class="lbl">גלילת תצוגת חודש</span><Seg value={s.monthScroll} onChange={v => saveSettings({ monthScroll: v })} options={[['vertical', 'רציפה למטה'], ['paged', 'חודש בכל עמוד (החלקה לצדדים)']]} /></div>
        <Toggle label="פס חודשים מעל הלוח" hint="שורת קיצורים לחודשים/שבועות סמוכים" checked={s.periodStrip} onChange={v => saveSettings({ periodStrip: v })} />
        <Toggle label="תצוגת לוח קומפקטית" hint="כתב קטן יותר בימים – יותר אירועים נכנסים, וכותרות ופרשות השבוע מוצגות במלואן (עד שתי שורות)" checked={s.calendarCompact !== false} onChange={v => saveSettings({ calendarCompact: v })} />
        <div class="field"><span class="lbl">תוכן ימים בתצוגת חודש</span><Seg value={s.monthCells} onChange={v => saveSettings({ monthCells: v })} options={[['titles', 'כותרות בצבעים'], ['dots', 'נקודות']]} /></div>
        <p class="faint">האפליקציה מכבדת גם את הגדלת הגופן של מערכת Android ואת קוראי המסך (TalkBack).</p>
      </Card>
      <Card title="תאריכים">
        <div class="field"><span class="lbl">תאריך עיקרי</span><Seg value={s.dateDisplay} onChange={v => saveSettings({ dateDisplay: v })} options={[['hebFirst', 'עברי'], ['gregFirst', 'לועזי']]} /></div>
        <p class="faint" style={{ marginTop: 0 }}>קובע איזה חודש נפתח בלוח ובווידג׳ט. בתוך הלוח התאריך המודגש בכל יום הוא תמיד לפי סוג החודש שמוצג.</p>
        <div class="field"><span class="lbl">פורמט תאריך לועזי</span><Seg value={s.dateFormat} onChange={v => saveSettings({ dateFormat: v })} options={[['dmy', 'יום/חודש/שנה'], ['mdy', 'חודש/יום/שנה']]} /></div>
        <div class="field"><span class="lbl">תחילת השבוע</span><Seg value={String(s.weekStart) as any} onChange={(v: string) => saveSettings({ weekStart: +v as 0 | 1 })} options={[['0', 'יום ראשון'], ['1', 'יום שני']]} /></div>
        <div class="field"><span class="lbl">אזור זמן להצגת זמני היום</span><Seg value={s.timeZoneMode} onChange={v => saveSettings({ timeZoneMode: v })} options={[['place', 'לפי המיקום הנבחר'], ['device', 'לפי המכשיר']]} /></div>
        <p class="faint">אזור הזמן של המכשיר: {Intl.DateTimeFormat().resolvedOptions().timeZone}. אירועים אישיים נשמרים לפי שעון המכשיר.</p>
      </Card>
      <Card title="שפה"><p class="muted" style={{ margin: 0 }}>עברית (ממשק מלא מימין לשמאל). תמיכה בשפות נוספות מתוכננת לגרסה עתידית.</p></Card>
    </div>
  );
}

function Jewish() {
  const s = settings.value, z = s.zmanim, place = currentPlace.value;
  const [pick, setPick] = useState<null | 'main' | 'home' | 'work' | 'travel'>(null);
  const setZ = (p: Partial<typeof z>) => saveSettings({ zmanim: { ...z, ...p } });
  const lbl = (id: string) => (id ? placeById(id)?.name ?? '—' : 'לא הוגדר');
  return (
    <div class="grid">
      <Card title="מיקום">
        <div class="item" style={{ border: 0 }}><div class="grow"><div class="t">{place.name}</div><div class="s">{place.il ? 'ארץ ישראל' : 'חו״ל'} · {place.tz}</div></div><button class="btn secondary small" onClick={() => setPick('main')}>שינוי</button></div>
        {(['home', 'work', 'travel'] as const).map(k => (
          <div class="item"><div class="grow"><div class="s">{{ home: 'בית', work: 'עבודה', travel: 'נסיעה' }[k]}</div><div class="t">{lbl(s[`${k}PlaceId`])}</div></div><button class="btn ghost small" onClick={() => setPick(k)}>בחירה</button></div>
        ))}
        <Toggle label="עדכון מיקום אוטומטי (GPS) בפתיחת האפליקציה" hint="אם האיתור נכשל – ממשיכים עם המיקום האחרון, בלי הודעות קופצות" checked={s.autoGps} onChange={v => saveSettings({ autoGps: v })} />
        <LocationCheck />
      </Card>
      <Card title="ארץ ישראל / חו״ל">
        <p class="faint" style={{ marginTop: 0 }}>נקבע לפי המיקום הנבחר ({place.il ? 'ארץ ישראל – יום טוב אחד' : 'חו״ל – יום טוב שני של גלויות'}). למיקום ידני ניתן לשנות בעת יצירתו.</p>
        <div class="field"><span class="lbl">נוסח / מנהג (להפטרות)</span><Seg value={s.nusach} onChange={v => saveSettings({ nusach: v })} options={[['ashkenaz', 'אשכנז'], ['sephard', 'ספרד'], ['edot', 'עדות המזרח']]} /></div>
        <Toggle label="הצגת פרשת השבוע" checked={s.showParsha} onChange={v => saveSettings({ showParsha: v })} />
        <Toggle label="הצגת הפטרה" checked={s.showHaftara} onChange={v => saveSettings({ showHaftara: v })} />
        <Toggle label="הצגת ימים לאומיים (יום העצמאות, יום הזיכרון ועוד)" checked={s.showModernHolidays} onChange={v => saveSettings({ showModernHolidays: v })} />
      </Card>
      <Card title="שיטות חישוב זמני היום">
        <Field label="שעות זמניות (סוף זמן ק״ש ותפילה, מנחה, פלג)"><Select value={z.dayHours} options={Object.entries(METHOD_LABELS.dayHours) as any} onChange={(v: any) => setZ({ dayHours: v })} /></Field>
        <Field label="עלות השחר"><Select value={z.alos} options={Object.entries(METHOD_LABELS.alos) as any} onChange={(v: any) => setZ({ alos: v })} /></Field>
        <Field label="זמן טלית ותפילין (משיכיר)"><Select value={z.misheyakir} options={Object.entries(METHOD_LABELS.misheyakir) as any} onChange={(v: any) => setZ({ misheyakir: v })} /></Field>
        <Field label="צאת הכוכבים"><Select value={z.tzeit} options={Object.entries(METHOD_LABELS.tzeit) as any} onChange={(v: any) => setZ({ tzeit: v })} /></Field>
        <Toggle label="זריחה ושקיעה לפי גובה המקום" hint="ברירת המחדל: גובה פני הים (כמקובל ברוב הלוחות)" checked={z.useElevation} onChange={v => setZ({ useElevation: v })} />
      </Card>
      <Card title="שבת וחג">
        <Field label="הדלקת נרות – דקות לפני השקיעה" hint={`ברירת מחדל למקום: ${place.candleMins ?? 20} (ירושלים 40, חיפה 30, רוב הערים 20, חו״ל 18)`}>
          <div class="row">
            <input class="input" type="number" min={0} max={90} value={z.candleMins ?? ''} placeholder={String(place.candleMins ?? 20)} onInput={e => { const v = (e.target as HTMLInputElement).value; setZ({ candleMins: v === '' ? null : Math.max(0, Math.min(90, +v)) }); }} />
            {z.candleMins != null && <button class="btn ghost small" onClick={() => setZ({ candleMins: null })}>לפי המקום</button>}
          </div>
        </Field>
        <Field label="צאת שבת וחג"><Select value={z.shabbatEnd} options={Object.entries(METHOD_LABELS.shabbatEnd) as any} onChange={(v: any) => setZ({ shabbatEnd: v })} /></Field>
      </Card>
      <Card title="אזכרות">
        <Field label="ברירת מחדל: נפטר באדר בשנה פשוטה – בשנה מעוברת" hint="אשכנזים נוהגים לרוב באדר א׳ (רמ״א); ספרדים באדר ב׳ (מחבר). ניתן לשנות לכל אזכרה.">
          <Select value={s.defaultYahrzeitAdarRule} options={[['adar1', 'אדר א׳'], ['adar2', 'אדר ב׳'], ['both', 'שניהם']]} onChange={v => saveSettings({ defaultYahrzeitAdarRule: v })} />
        </Field>
      </Card>
      <button class="btn ghost" onClick={async () => { if (await confirmDialog('לאפס את שיטות החישוב לברירת המחדל?')) saveSettings({ zmanim: { ...DEFAULT_ZMANIM_SETTINGS } }); }}>איפוס שיטות לברירת מחדל</button>
      <PlacePicker open={!!pick} onClose={() => setPick(null)} onPick={p => {
        const patch: any = pick === 'main' ? { placeId: p.id } : { [`${pick}PlaceId`]: p.id };
        if (!s.favoritePlaceIds.includes(p.id)) patch.favoritePlaceIds = [...s.favoritePlaceIds, p.id];
        saveSettings(patch); setPick(null);
      }} />
    </div>
  );
}

/** One calendar of the account, shared by a couple: Google (or Outlook) carries it between the phones. */
function SharedCalendarCard() {
  const s = settings.value, opts = calendarOptions().filter(o => o[0] !== 'local');
  return (
    <Card title="יומן משותף לזוג" id="shared-calendar">
      <p class="faint" style={{ marginTop: 0 }}>שני הטלפונים רואים ומעדכנים את אותם אירועים דרך יומן Google משותף. חינם, ובלי שרת שלנו.</p>
      {opts.length > 0 ? <>
        <Field label="היומן המשותף"><Select value={s.sharedCalendarId} options={[['', 'ללא'], ...opts]} onChange={v => saveSettings({ sharedCalendarId: v })} /></Field>
        {s.sharedCalendarId && <p class="faint">בטופס האירוע יש עכשיו מתג "ביומן המשותף", ואירועים משותפים מסומנים ב-👥.</p>}
      </> : <div class="banner">קודם מחברים את יומני {isNative() ? 'המכשיר' : 'Google'} (בהמשך המסך), ואז בוחרים כאן את היומן המשותף.</div>}
      <details><summary>איך יוצרים יומן משותף?</summary>
        <ol class="small">
          <li>במחשב נכנסים ל-<bdi>calendar.google.com</bdi>, ולוחצים + ליד "יומנים אחרים" ← "יצירת יומן חדש".</li>
          <li>בהגדרות היומן החדש, תחת "שיתוף עם אנשים", מוסיפים את כתובת ה-Gmail של בן או בת הזוג, עם הרשאה לביצוע שינויים באירועים.</li>
          <li>בן או בת הזוג מאשרים את ההזמנה שהגיעה במייל.</li>
          <li>בשני הטלפונים: באפליקציית Google Calendar מוודאים שהסנכרון של היומן החדש פעיל, וכאן לוחצים "רענון רשימת יומנים", מסמנים אותו ובוחרים אותו למעלה.</li>
        </ol>
        <p class="faint small">קבצים מצורפים, קטגוריה ובני משפחה נשארים רק בטלפון שבו נוספו. העדכון מגיע לטלפון השני כשיומן Google מסתנכרן, בדרך כלל תוך דקות.</p>
      </details>
    </Card>
  );
}

function Calendars() {
  const s = settings.value;
  const [cid, setCid] = useState(s.google.clientId);
  const [busy, setBusy] = useState(false);
  const g = googleAvailableHere();
  const pendingG = syncQueue.value.filter(q => q.target === 'google').length;
  const pendingD = syncQueue.value.filter(q => q.target === 'device').length;
  const run = async (fn: () => Promise<any>) => { setBusy(true); try { await fn(); } finally { setBusy(false); } };
  const dupWarning = s.google.connected && s.device.enabled && s.device.calendars.some(c => c.selected && c.account === s.google.email);
  return (
    <div class="grid">
      <div class="banner info">אירוע שנשמר ב"יומן האפליקציה" נשמר רק במכשיר זה (וכלול בגיבוי). אירוע ששויך ליומן Google או ליומן המכשיר נשמר גם שם ויופיע בכל מקום שבו היומן ההוא מסונכרן.</div>
      <Card title="יומן ברירת מחדל לאירועים חדשים">
        <Select value={s.defaultCalendarId} options={calendarOptions()} onChange={v => saveSettings({ defaultCalendarId: v })} />
      </Card>
      <SharedCalendarCard />
      <Card title="אירועים שגלשו ליום נוסף">
        <p class="faint" style={{ marginTop: 0 }}>רשימת האירועים שנמשכים יותר מיום, לקיצור של אלה שגלשו בטעות – גם ביומן המסונכרן.</p>
        <button class="btn secondary small" onClick={() => nav('/fix-days')}>בדיקה ותיקון</button>
      </Card>
      {isNative() ? (
        <Card title="יומני המכשיר (Android)">
          <p class="faint" style={{ marginTop: 0 }}>כולל יומני Google ו-Outlook שמחוברים לחשבונות בטלפון. דורש הרשאת יומן.</p>
          {s.device.enabled ? (
            <>
              <div class="list">{s.device.calendars.map(c => (
                <Toggle label={<>{c.title} {!c.writable && <span class="badge">קריאה בלבד</span>} <span class="badge primary">{accountLabel(c)}</span></>} hint={c.account} checked={c.selected}
                  onChange={v => saveSettings({ device: { ...s.device, calendars: s.device.calendars.map(x => x.id === c.id ? { ...x, selected: v } : x) } })} />
              ))}</div>
              <div class="faint">סנכרון אחרון: {s.device.lastSync ? new Date(s.device.lastSync).toLocaleString('he-IL') : 'טרם'}{pendingD ? ` · ${pendingD} שינויים ממתינים` : ''}</div>
              {s.device.lastError && <div class="banner danger">{s.device.lastError}</div>}
              <div class="row wrap" style={{ marginTop: 8 }}>
                <button class="btn small" disabled={busy} onClick={() => run(() => syncNow({ interactive: true }))}><Icon name="sync" size={18} /> סנכרון עכשיו</button>
                <button class="btn secondary small" disabled={busy} onClick={() => run(deviceConnect)}>רענון רשימת יומנים</button>
                <button class="btn danger small" onClick={async () => { const r = await confirmDialog('לנתק את יומני המכשיר?', { detail: 'האירועים יישארו ביומני המכשיר עצמם. העותקים באפליקציה יוסרו.', ok: 'ניתוק', danger: true }); if (r) deviceDisconnect(true); }}>ניתוק</button>
              </div>
            </>
          ) : <button class="btn" disabled={busy} onClick={() => run(async () => { if (await deviceConnect()) await syncNow({ interactive: true }); })}>חיבור ליומני המכשיר</button>}
        </Card>
      ) : null}
      <Card title="Google Calendar">
        {!g.ok && !s.google.connected && <div class="banner">{g.reason}</div>}
        {!isNative() && (
          <Field label="OAuth Client ID" hint={<>נוצר ב-Google Cloud Console. ראה <a href="#/settings/about">מדריך ההגדרה</a> בקובץ GOOGLE_SETUP.md.</>}>
            <div class="row"><input class="input ltr grow" value={cid} placeholder="xxxx.apps.googleusercontent.com" onInput={e => setCid((e.target as HTMLInputElement).value.trim())} />
              <button class="btn secondary small" onClick={() => saveSettings({ google: { ...s.google, clientId: cid } })}>שמירה</button></div>
          </Field>
        )}
        {s.google.connected ? (
          <>
            <div class="row between"><span>מחובר: <b class="ltr">{s.google.email}</b></span>{!googleTokenValid() && <span class="badge accent">נדרשת התחברות מחדש לסנכרון</span>}</div>
            <div class="section-title">יומנים להצגה ולסנכרון</div>
            {s.google.calendars.map(c => (
              <Toggle label={<><span class="dot" style={{ background: c.color }} /> {c.summary} {c.accessRole === 'reader' && <span class="badge">קריאה בלבד</span>}</>} checked={c.selected}
                onChange={v => saveSettings({ google: { ...s.google, calendars: s.google.calendars.map(x => x.id === c.id ? { ...x, selected: v } : x) } })} />
            ))}
            <Toggle label="סנכרון אוטומטי בפתיחה ובחזרה לאפליקציה" checked={s.google.autoSync} onChange={v => saveSettings({ google: { ...s.google, autoSync: v } })} />
            <div class="faint">סנכרון אחרון: {s.google.lastSync ? new Date(s.google.lastSync).toLocaleString('he-IL') : 'טרם'}{pendingG ? ` · ${pendingG} שינויים ממתינים` : ''}</div>
            {s.google.lastError && <div class="banner danger">{s.google.lastError}</div>}
            <div class="row wrap" style={{ marginTop: 8 }}>
              <button class="btn small" disabled={busy} onClick={() => run(() => syncNow({ interactive: true }))}><Icon name="sync" size={18} /> סנכרון עכשיו</button>
              {!googleTokenValid() && <button class="btn secondary small" disabled={busy} onClick={() => run(() => googleSignIn(true))}>התחברות מחדש</button>}
              <button class="btn danger small" onClick={async () => { const r = await confirmDialog('לנתק את Google?', { detail: 'האירועים יישארו ביומן Google. העותקים המקומיים יוסרו מהאפליקציה והגישה תבוטל.', ok: 'ניתוק', danger: true }); if (r) googleDisconnect(true); }}>ניתוק</button>
            </div>
          </>
        ) : g.ok && <button class="btn" disabled={busy} onClick={() => run(async () => { if (await googleSignIn(true)) await syncNow({ interactive: true }); })}>התחברות עם Google</button>}
        <p class="faint">הרשאות מבוקשות: קריאת רשימת היומנים, וקריאה/כתיבה של אירועים בלבד. אין שמירה של סיסמה; אסימון הגישה נשמר בזיכרון בלבד ונמחק בסגירת האפליקציה.</p>
        {dupWarning && <div class="banner">יומן Google שלך מחובר גם דרך המכשיר וגם ישירות – האירועים עלולים להופיע פעמיים. מומלץ לבטל אחד מהם.</div>}
      </Card>
      <Subscriptions />
      <Card title="ייבוא וייצוא (קובץ iCalendar)">
        <p class="faint" style={{ marginTop: 0 }}>תואם Google Calendar, Outlook ו-Apple. אירועים שחוזרים לפי תאריך עברי מיוצאים כמופעים נפרדים ל-10 שנים.</p>
        <div class="row wrap">
          <button class="btn secondary small" onClick={exportCalendarICS}><Icon name="download" size={18} /> ייצוא ‎.ics</button>
          <button class="btn secondary small" onClick={importCalendarICS}><Icon name="upload" size={18} /> ייבוא ‎.ics</button>
        </div>
        <p class="faint">טיפ: באנדרואיד אפשר גם ללחוץ על קובץ ‎.ics או על הזמנה לפגישה במייל ולבחור "יומן יהודי" – האירועים ייובאו ישירות.</p>
      </Card>
    </div>
  );
}

function Notifications() {
  const s = settings.value, n = s.notifications;
  const [perm, setPerm] = useState<string>('…');
  const [exact, setExact] = useState<string>('');
  useEffect(() => { notificationPermission().then(setPerm); exactAlarmStatus().then(setExact); }, []);
  const set = (p: Partial<typeof n>) => saveSettings({ notifications: { ...n, ...p } });
  const zOptions: [string, string][] = [['shma', 'סוף זמן קריאת שמע'], ['tfila', 'סוף זמן תפילה'], ['minchaKetana', 'מנחה קטנה'], ['plag', 'פלג המנחה'], ['sunset', 'שקיעה'], ['tzeit', 'צאת הכוכבים']];
  return (
    <div class="grid">
      <div class="banner">
        <span>{isNative() ? 'התראות מתוזמנות במערכת Android ונשמרות גם לאחר סגירת האפליקציה והפעלה מחדש של הטלפון. דיוק השעה תלוי בגרסת Android, בהרשאת "התראות ותזכורות" ובמצב חיסכון בסוללה – Android עשוי לעכב התראות בכמה דקות.'
          : 'בגרסת הדפדפן התראות נשלחות רק כשהאפליקציה פתוחה (מגבלה של דפדפנים). להתראות אמינות התקן את אפליקציית ה-APK.'}</span>
      </div>
      <Card title="הפעלה">
        <Toggle label="הפעלת התראות" checked={n.enabled} onChange={async v => {
          if (v) { const ok = await requestNotificationPermission(); setPerm(await notificationPermission()); if (!ok) { showToast('לא ניתנה הרשאה להתראות', 'error'); return; } }
          await set({ enabled: v }); reschedule(true);
        }} />
        <div class="faint">הרשאת מערכת: {perm === 'granted' ? 'ניתנה' : perm === 'denied' ? 'נחסמה – יש לאפשר בהגדרות המכשיר' : perm === 'unsupported' ? 'לא נתמך בדפדפן זה' : 'טרם התבקשה'}</div>
        {isNative() && exact && exact !== 'granted' && <div class="row" style={{ marginTop: 6 }}><span class="faint grow">התראות מדויקות ("התראות ותזכורות"): לא מאושר</span><button class="btn secondary small" onClick={openExactAlarmSettings}>אישור</button></div>}
        <button class="btn secondary small" style={{ marginTop: 8 }} disabled={!n.enabled} onClick={testNotification}>שליחת התראת בדיקה</button>
      </Card>
      <Card title="סוגי התראות">
        <Toggle label="אירועים" checked={n.events} onChange={v => set({ events: v })} />
        <Toggle label="משימות (כולל באיחור)" checked={n.tasks} onChange={v => set({ tasks: v })} />
        <Toggle label="ימי הולדת, נישואין ואזכרות" checked={n.special} onChange={v => set({ special: v })} />
        <Toggle label="צומות" checked={n.fasts} onChange={v => set({ fasts: v })} />
        <Toggle label="שבת וחג" checked={n.shabbat} onChange={v => set({ shabbat: v })} />
        {n.shabbat && <div class="row">
          <Field label="תזכורת לפני כניסת שבת (דקות)"><input class="input" type="number" min={0} max={600} value={n.shabbatMinsBefore} onInput={e => set({ shabbatMinsBefore: +(e.target as HTMLInputElement).value || 0 })} /></Field>
          <Field label="לפני הדלקת נרות (דקות)"><input class="input" type="number" min={0} max={120} value={n.candlesMinsBefore} onInput={e => set({ candlesMinsBefore: +(e.target as HTMLInputElement).value || 0 })} /></Field>
        </div>}
        <Toggle label="סיכום בוקר יומי" hint="התראה אחת עם האירועים, המשימות, החגים והזמנים של היום" checked={n.morningSummary} onChange={v => set({ morningSummary: v })} />
        {n.morningSummary && <Field label="שעת סיכום הבוקר"><input class="input" type="time" value={n.morningTime} onInput={e => set({ morningTime: (e.target as HTMLInputElement).value })} /></Field>}
        {n.morningSummary && <Toggle label="הקראת הסיכום בקול כשפותחים את ההתראה" checked={n.morningSpeak} onChange={v => set({ morningSpeak: v })} />}
        <Toggle label="סיכום של יום שישי" hint="התראה אחת: זמני השבת, המשימות הפתוחות והאירועים של השבוע הבא. אם שישי הוא חג – ביום שלפניו" checked={n.weekSummary !== false} onChange={v => set({ weekSummary: v })} />
        {n.weekSummary !== false && <Field label="שעת סיכום השבוע"><input class="input" type="time" value={n.weekSummaryTime || '10:00'} onInput={e => set({ weekSummaryTime: (e.target as HTMLInputElement).value })} /></Field>}
        <Toggle label="ערב שבת וחג – רשימת הכנות בצהריים" hint="עם הפריטים שעוד לא סומנו ברשימה האישית (עריכה בכרטיס 'ערב שבת' בבית)" checked={n.erevShabbat} onChange={v => set({ erevShabbat: v })} />
        <Toggle label="ספירת העומר בצאת הכוכבים" hint="ותזכורת בבוקר אם לא סומן שספרת" checked={n.omer} onChange={v => set({ omer: v })} />
        <Toggle label="הכנות לחג (בדיקת חמץ, עירוב תבשילין, נר נשמה…)" checked={n.erevChag} onChange={v => set({ erevChag: v })} />
        <Toggle label="'הגיע הזמן לצאת' לפי זמן נסיעה באירוע" checked={n.leaveBy} onChange={v => set({ leaveBy: v })} />
        <Toggle label="תזכורת יומית ללימוד" checked={n.learning} onChange={v => set({ learning: v })} />
        {n.learning && <Field label="שעת התזכורת"><input class="input" type="time" value={n.learningTime} onInput={e => set({ learningTime: (e.target as HTMLInputElement).value })} /></Field>}
      </Card>
      <Card title="תזכורות נוספות (מרוכז)">
        <p class="faint" style={{ marginTop: 0 }}>כל התזכורות שאפשר להגדיר גם במסכים אחרים – כאן במקום אחד.</p>
        <Toggle label="ברכת הלבנה" hint="מוצאי השבת הראשונה שבזמן והלילה האחרון (פרטים במסך ברכת הלבנה)" checked={!!s.levana?.remind} onChange={v => saveSettings({ levana: { ...s.levana, remind: v } })} />
        <Toggle label="הפרשת חלה – תזכורת שבועית" checked={!!s.challah?.remind} onChange={v => saveSettings({ challah: { ...s.challah, remind: v } })} />
        {s.challah?.remind && <div class="row wrap">
          <Seg value={String(s.challah.weekday) as '4' | '5'} onChange={v => saveSettings({ challah: { ...s.challah, weekday: +v } })} options={[['4', 'יום חמישי'], ['5', 'יום שישי']]} />
          <input class="input" type="time" value={s.challah.time} onInput={e => saveSettings({ challah: { ...s.challah, time: (e.target as HTMLInputElement).value || '09:00' } })} style={{ maxWidth: 130 }} />
        </div>}
        <Toggle label="שינויים בתפילה לפי עונות השנה" hint="משיב הרוח, ותן טל ומטר, יעלה ויבוא, על הניסים, עשרת ימי תשובה, ברכת האילנות – לפי ארץ ישראל/חו״ל והנוסח" checked={n.seasonal !== false} onChange={v => set({ seasonal: v })} />
        <Toggle label="יזכור" hint="יום לפני (יום כיפור, שמיני עצרת, פסח, שבועות) עם שמות הנפטרים מרשימת האזכרות" checked={!!n.yizkor} onChange={v => set({ yizkor: v })} />
        <Toggle label="זמני בית הכנסת" hint={s.shulTimes?.length ? `לפני כל תפילה שהוגדרה (${s.shulTimes.length})` : 'יש להגדיר קודם זמני תפילה בהגדרות ← מנהגים'} checked={!!n.shul?.on} onChange={v => set({ shul: { mins: n.shul?.mins ?? 15, on: v } })} />
        {n.shul?.on && <Field label="כמה זמן לפני"><select class="input" value={n.shul.mins} onChange={e => set({ shul: { ...n.shul, mins: +(e.target as HTMLSelectElement).value } })}>{[5, 10, 15, 20, 30, 45].map(m => <option value={m}>{m} דקות</option>)}</select></Field>}
        <Toggle label="התראה קבועה במסך הנעילה" hint="שקטה: התאריך העברי, הזמן הקרוב והאירוע הבא; מתעדכנת בכל זמן" checked={!!n.status} onChange={v => set({ status: v })} />
        <Toggle label="משימות לפי מקום" hint="כשמגיעים למקום שהוגדר במשימה (בזמן שהאפליקציה פתוחה)" checked={n.placeTasks !== false} onChange={v => set({ placeTasks: v })} />
        <Toggle label="תזכורת גיבוי" hint="אם לא בוצע גיבוי 30 יום" checked={n.backupReminder !== false} onChange={v => set({ backupReminder: v })} />
        {s.tahara?.remember && <Toggle label="תזכורות אישיות (טהרת המשפחה)" checked={!!s.tahara.reminders} onChange={v => saveSettings({ tahara: { ...s.tahara!, reminders: v } })} />}
      </Card>
      <Card title="תזכורות תפילה">
        <Toggle label="קריאת שמע" hint="תזכורת לפני סוף זמן קריאת שמע, אלא אם סימנת שקראת" checked={n.prayer.shma} onChange={v => set({ prayer: { ...n.prayer, shma: v } })} />
        <Toggle label="תפילת שחרית" hint="תזכורת לפני סוף זמן תפילה, אלא אם סימנת שהתפללת" checked={n.prayer.tfila} onChange={v => set({ prayer: { ...n.prayer, tfila: v } })} />
        {(n.prayer.shma || n.prayer.tfila) && <Field label="כמה זמן לפני"><select class="input" value={n.prayer.minsBefore} onChange={e => set({ prayer: { ...n.prayer, minsBefore: +(e.target as HTMLSelectElement).value } })}>{[15, 30, 45, 60, 90].map(m => <option value={m}>{m} דקות</option>)}</select></Field>}
        <p class="faint">אפשר לסמן "בוצע" ישירות מההתראה או בכרטיס הזמנים במסך הבית – והתזכורת לא תחזור באותו יום.</p>
      </Card>
      <Card title="תזכורות לפני סוף זמן">
        {zOptions.map(([k, l]) => {
          const cur = n.zmanReminders.find(z => z.key === k);
          return (
            <div class="row">
              <Toggle label={l} checked={!!cur} onChange={v => set({ zmanReminders: v ? [...n.zmanReminders, { key: k, minsBefore: 15 }] : n.zmanReminders.filter(z => z.key !== k) })} />
              {cur && <select class="input" style={{ width: 110 }} value={cur.minsBefore} onChange={e => set({ zmanReminders: n.zmanReminders.map(z => z.key === k ? { ...z, minsBefore: +(e.target as HTMLSelectElement).value } : z) })} aria-label={`דקות לפני ${l}`}>
                {[5, 10, 15, 20, 30, 45, 60].map(m => <option value={m}>{m} דק׳ לפני</option>)}
              </select>}
            </div>
          );
        })}
      </Card>
      <ScheduledCard />
      <Card title="שעות שקטות וצליל">
        <div class="row">
          <Field label="משעה"><input class="input" type="time" value={n.quietStart} onInput={e => set({ quietStart: (e.target as HTMLInputElement).value })} /></Field>
          <Field label="עד שעה"><input class="input" type="time" value={n.quietEnd} onInput={e => set({ quietEnd: (e.target as HTMLInputElement).value })} /></Field>
        </div>
        <p class="faint">בשעות השקטות ההתראות מגיעות בערוץ שקט (ללא צליל). התראות שבת וצום אינן מושתקות.</p>
        <Toggle label="רטט" checked={n.vibrate} onChange={v => set({ vibrate: v })} />
        <p class="faint">{isNative() ? 'צליל ועוצמה לכל סוג התראה ניתנים לשינוי בהגדרות Android ← אפליקציות ← יומן יהודי ← התראות (ערוצים נפרדים לכל סוג).' : ''}</p>
      </Card>
    </div>
  );
}

function Data() {
  const [last, setLast] = useState<number | undefined>();
  const [perm, setPerm] = useState<Record<string, string>>({});
  useEffect(() => {
    DB.getKV<number>('lastBackup').then(setLast);
    (async () => {
      const out: Record<string, string> = {};
      out['מיקום'] = await locationPermission();
      out['התראות'] = await notificationPermission();
      out['יומן'] = settings.value.device.enabled ? 'granted' : 'לא נדרש';
      out['Google'] = settings.value.google.connected ? 'מחובר' : 'לא מחובר';
      setPerm(out);
    })();
  }, []);
  const label = (v: string) => ({ granted: 'ניתנה', denied: 'נחסמה', prompt: 'טרם התבקשה', unsupported: 'לא נתמך' } as any)[v] ?? v;
  return (
    <div class="grid">
      <PrivacyCard />
      <Card title="סל מחזור"><a class="item" href="#/trash"><div class="grow"><div class="t">פריטים שנמחקו ({trash.value.length})</div><div class="s">אירועים, משימות וימים מיוחדים – שחזור עד 30 יום</div></div></a></Card>
      <Card title="גיבוי ושחזור">
        <p class="faint" style={{ marginTop: 0 }}>"יצירת גיבוי" פותח את חלון השיתוף – אפשר לשמור ישירות ל-Google Drive. במכשיר אחר: "מיזוג מגיבוי" מוסיף ומעדכן לפי הגרסה החדשה יותר בלי למחוק את מה שכבר יש, ופריטים שנמחקו כאן לא חוזרים. "שחזור" מחליף הכול.</p>
        <p class="faint" style={{ marginTop: 0 }}>הגיבוי כולל את כל האירועים, המשימות, הימים המיוחדים, הלימוד וההגדרות. הוא אינו כולל סיסמאות, מפתחות או אסימוני גישה. שמור אותו במקום בטוח – הוא מכיל מידע אישי.</p>
        <div class="faint">גיבוי אחרון: {last ? new Date(last).toLocaleString('he-IL') : 'טרם בוצע'}</div>
        <div class="row wrap" style={{ marginTop: 8 }}>
          <button class="btn small" onClick={async () => { await exportBackup(); setLast(Date.now()); }}><Icon name="download" size={18} /> יצירת גיבוי</button>
          <button class="btn secondary small" onClick={async () => { if (await confirmDialog('שחזור מגיבוי יחליף את כל הנתונים הנוכחיים. להמשיך?', { danger: true, ok: 'שחזור' })) importBackup(); }}><Icon name="upload" size={18} /> שחזור מגיבוי</button>
          <button class="btn secondary small" onClick={() => mergeBackup()}><Icon name="sync" size={18} /> מיזוג מגיבוי (מכשיר אחר)</button>
        </div>
      </Card>
      <AutoFilesCard />
      <Card title="הרשאות">
        {Object.entries(perm).map(([k, v]) => <div class="zman"><span>{k}</span><span>{label(v)}</span></div>)}
        <p class="faint">ניתן לבטל הרשאות בכל עת בהגדרות המכשיר. האפליקציה ממשיכה לפעול גם בלי הרשאות (בחירת עיר ידנית, ללא התראות).</p>
      </Card>
      <Card title="מחיקת נתונים">
        <p class="faint" style={{ marginTop: 0 }}>מחיקה מלאה של כל הנתונים המקומיים וניתוק השירותים. אירועים שכבר נשמרו ביומן Google או ביומן המכשיר לא יימחקו משם.</p>
        <button class="btn danger" onClick={async () => {
          if (!(await confirmDialog('למחוק את כל הנתונים?', { detail: 'הפעולה אינה הפיכה. מומלץ ליצור גיבוי קודם.', danger: true, ok: 'מחיקת הכול' }))) return;
          if (!(await confirmDialog('אישור אחרון: למחוק הכול?', { danger: true, ok: 'כן, למחוק' }))) return;
          await googleDisconnect(false).catch(() => { });
          await DB.clearAll();
          location.reload();
        }}><Icon name="delete" size={18} /> מחיקת כל הנתונים</button>
      </Card>
      <a class="btn secondary" href="#/settings/about">מדיניות פרטיות</a>
    </div>
  );
}

function Categories() {
  const [name, setName] = useState('');
  return (
    <div class="card">
      <div class="list">{categories.value.map(c => (
        <div class="item">
          <input type="color" value={c.color} onInput={e => saveCategory({ ...c, color: (e.target as HTMLInputElement).value })} aria-label="צבע" style={{ width: 40, height: 36, border: 0, background: 'none' }} />
          <input class="input grow" value={c.name} onChange={e => saveCategory({ ...c, name: (e.target as HTMLInputElement).value })} aria-label="שם קטגוריה" />
          {c.id !== 'general' && <button class="iconbtn" aria-label="מחיקה" onClick={async () => {
            const n = events.value.filter(e => e.categoryId === c.id).length;
            if (await confirmDialog(`למחוק את "${c.name}"?`, { detail: n ? `${n} אירועים יעברו לקטגוריה "כללי".` : undefined, danger: true, ok: 'מחיקה' })) {
              const { saveEvent } = await import('../data/store');
              for (const e of events.value.filter(e => e.categoryId === c.id)) await saveEvent({ ...e, categoryId: 'general' }, { skipSync: true });
              deleteCategory(c.id);
            }
          }}><Icon name="delete" size={18} /></button>}
        </div>
      ))}</div>
      <div class="row" style={{ marginTop: 8 }}>
        <input class="input grow" placeholder="קטגוריה חדשה" value={name} onInput={e => setName((e.target as HTMLInputElement).value)} />
        <button class="btn" onClick={() => { if (name.trim()) { saveCategory({ id: uid(), name: name.trim(), color: COLORS[categories.value.length % COLORS.length] }); setName(''); } }}>הוספה</button>
      </div>
    </div>
  );
}

function About() {
  const [sheet, setSheet] = useState<'privacy' | 'licenses' | null>(null);
  return (
    <div class="grid">
      <Card title="יומן יהודי">
        <p style={{ marginTop: 0 }}>גרסה {__APP_VERSION__} · נבנה {__BUILD_DATE__}</p>
        <WhatsNewButton />
        <UpdateCheck />
        <p class="faint">לוח שנה עברי ולועזי, יומן, משימות, זמני הלכה, מועדים, לימוד יומי ומצפן לתפילה. כל החישובים מתבצעים במכשיר ופועלים ללא אינטרנט.</p>
        <div class="row wrap">
          <button class="btn secondary small" onClick={() => setSheet('privacy')}>מדיניות פרטיות</button>
          <button class="btn secondary small" onClick={() => setSheet('licenses')}>ספריות ורישיונות</button>
        </div>
      </Card>
      <Card title="מגבלות ידועות">
        <ul class="small" style={{ margin: 0, paddingInlineStart: 18 }}>
          <li>זמני ההלכה הם חישוב אסטרונומי לפי שיטה מוגדרת; לוחות מקומיים עשויים להשתמש בהנחות אחרות (גובה, אופק). יש להשאיר מרווח ביטחון.</li>
          <li>באזורים קוטביים חלק מהזמנים אינם קיימים בעונות מסוימות – הם מוצגים כ"לא חל".</li>
          <li>אירועים שחוזרים לפי תאריך עברי אינם נתמכים ביומן Google או ביומן המכשיר (שם אין חזרה עברית); הם נשמרים ביומן האפליקציה ומיוצאים כמופעים נפרדים.</li>
          <li>בגרסת הדפדפן התראות פועלות רק כשהאפליקציה פתוחה; ב-APK הן מתוזמנות במערכת.</li>
          <li>התחברות ישירה ל-Google זמינה בגרסת הדפדפן; ב-APK הסנכרון עם Google עובר דרך יומני המכשיר.</li>
          <li>שיתוף רשימות בין בני משפחה יחייב שרת ויתווסף בעתיד.</li>
          <li>כיוון המצפן תלוי באיכות החיישנים של המכשיר ובהפרעות מגנטיות.</li>
        </ul>
      </Card>
      <Sheet open={sheet === 'privacy'} onClose={() => setSheet(null)} title="מדיניות פרטיות"><PrivacyPolicy /></Sheet>
      <Sheet open={sheet === 'licenses'} onClose={() => setSheet(null)} title="ספריות ורישיונות"><Licenses /></Sheet>
    </div>
  );
}

declare const __APP_VERSION__: string;
declare const __BUILD_DATE__: string;


function Shul() {
  const s = settings.value;
  const list = s.shulTimes;
  const upd = (l: ShulTime[]) => saveSettings({ shulTimes: l });
  const preview = shulTimesFor(new Date(), list, currentPlace.value, s.zmanim);
  const add = (p: Partial<ShulTime>) => upd([...list, { id: uid(), name: 'שחרית', days: [0, 1, 2, 3, 4, 5], mode: 'fixed', time: '06:30', zman: 'sunset', offset: -15, roundTo: 5, ...p }]);
  return (
    <div class="grid">
      <Card title="בית הכנסת">
        <Field label="שם (רשות)"><input class="input" value={s.shulName} placeholder="לדוגמה: בית כנסת אוהל משה" onInput={e => saveSettings({ shulName: (e.target as HTMLInputElement).value })} /></Field>
        <p class="faint">הזמנים מוצגים במסך הבית, בזמני היום, בסרגל "הזמן הבא" ובמצב שבת. זמן יחסי מחושב כל יום מחדש לפי זמני ההלכה במיקום שלך.</p>
      </Card>
      {list.map(t => {
        const set = (p: Partial<ShulTime>) => upd(list.map(x => x.id === t.id ? { ...x, ...p } : x));
        return (
          <Card title={t.name || 'תפילה'} action={<button class="iconbtn" aria-label="מחיקה" onClick={() => saveSettingsUndoable({ shulTimes: list.filter(x => x.id !== t.id) }, 'התפילה הוסרה')}><Icon name="delete" size={18} /></button>}>
            <Field label="שם"><input class="input" value={t.name} onInput={e => set({ name: (e.target as HTMLInputElement).value })} /></Field>
            <div class="field"><span class="lbl">ימים</span><div class="chips">{HEB_WEEKDAYS_SHORT.map((l, i) => <button class="chip" aria-pressed={t.days.includes(i)} onClick={() => set({ days: t.days.includes(i) ? t.days.filter(d => d !== i) : [...t.days, i].sort() })}>{l}</button>)}</div></div>
            <div class="field"><span class="lbl">סוג זמן</span><Seg value={t.mode} onChange={v => set({ mode: v })} options={[['fixed', 'שעה קבועה'], ['relative', 'יחסית לזמן הלכתי']]} /></div>
            {t.mode === 'fixed' ? <Field label="שעה"><input class="input" type="time" value={t.time} onInput={e => set({ time: (e.target as HTMLInputElement).value })} /></Field> : (
              <div class="row wrap">
                <Field label="דקות"><input class="input" type="number" min={0} max={180} value={Math.abs(t.offset)} onInput={e => set({ offset: Math.sign(t.offset || -1) * Math.abs(+(e.target as HTMLInputElement).value || 0) })} style={{ width: 90 }} /></Field>
                <Field label="לפני / אחרי"><Select value={t.offset < 0 ? 'before' : 'after'} options={[['before', 'לפני'], ['after', 'אחרי']]} onChange={v => set({ offset: (v === 'before' ? -1 : 1) * Math.abs(t.offset) })} /></Field>
                <Field label="הזמן"><Select value={t.zman} options={SHUL_ZMANIM} onChange={v => set({ zman: v })} /></Field>
                <Field label="עיגול כלפי מטה"><Select value={t.roundTo} options={[[0, 'ללא'], [5, '5 דק׳'], [10, '10 דק׳'], [15, '15 דק׳']]} onChange={v => set({ roundTo: v })} /></Field>
              </div>
            )}
          </Card>
        );
      })}
      <div class="row wrap">
        <button class="btn secondary small" onClick={() => add({ name: 'שחרית', mode: 'fixed', time: '06:30', days: [0, 1, 2, 3, 4, 5] })}>+ שחרית</button>
        <button class="btn secondary small" onClick={() => add({ name: 'מנחה וערבית', mode: 'relative', zman: 'sunset', offset: -15, roundTo: 5, days: [0, 1, 2, 3, 4] })}>+ מנחה (לפני השקיעה)</button>
        <button class="btn secondary small" onClick={() => add({ name: 'קבלת שבת', mode: 'relative', zman: 'candle', offset: 10, roundTo: 5, days: [5] })}>+ קבלת שבת</button>
        <button class="btn secondary small" onClick={() => add({ name: 'שחרית של שבת', mode: 'fixed', time: '08:00', days: [6] })}>+ שחרית שבת</button>
      </div>
      {preview.length > 0 && <Card title="היום">{preview.map(x => <div class="zman"><span>{x.name}</span><span class="time num">{new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: currentPlace.value.tz }).format(x.time)}</span></div>)}</Card>}
    </div>
  );
}

function Templates() {
  const s = settings.value;
  const list = s.templates;
  const upd = (l: EventTemplate[]) => saveSettings({ templates: l });
  return (
    <div class="grid">
      <WeekTemplatesCard />
      <p class="faint">תבניות מופיעות במסך ההוספה המהירה. בחירת תבנית ממלאת כותרת, שעה, משך, קטגוריה, התראות וזמן נסיעה.</p>
      {list.map(t => {
        const set = (p: Partial<EventTemplate>) => upd(list.map(x => x.id === t.id ? { ...x, ...p } : x));
        return (
          <Card title={t.name} action={<button class="iconbtn" aria-label="מחיקה" onClick={() => saveSettingsUndoable({ templates: list.filter(x => x.id !== t.id) }, 'התבנית נמחקה')}><Icon name="delete" size={18} /></button>}>
            <div class="row wrap">
              <Field label="שם התבנית"><input class="input" value={t.name} onInput={e => set({ name: (e.target as HTMLInputElement).value })} /></Field>
              <Field label="כותרת האירוע"><input class="input" value={t.title} onInput={e => set({ title: (e.target as HTMLInputElement).value })} /></Field>
            </div>
            <div class="row wrap">
              <Field label="שעת ברירת מחדל"><input class="input" type="time" value={t.startTime} onInput={e => set({ startTime: (e.target as HTMLInputElement).value })} /></Field>
              <Field label="משך (דקות)"><input class="input" type="number" min={5} max={1440} value={t.durationMins} onInput={e => set({ durationMins: +(e.target as HTMLInputElement).value || 60 })} /></Field>
              <Field label="נסיעה (דקות)"><input class="input" type="number" min={0} max={240} value={t.travelMins} onInput={e => set({ travelMins: +(e.target as HTMLInputElement).value || 0 })} /></Field>
            </div>
            <Field label="קטגוריה"><Select value={t.categoryId} options={categories.value.map(c => [c.id, c.name] as [string, string])} onChange={v => set({ categoryId: v })} /></Field>
            <Toggle label="יום שלם" checked={t.allDay} onChange={v => set({ allDay: v })} />
          </Card>
        );
      })}
      <button class="btn secondary" onClick={() => upd([...list, { id: uid(), name: 'תבנית חדשה', title: '', durationMins: 60, allDay: false, alerts: [15], categoryId: 'general', startTime: '09:00', travelMins: 0 }])}><Icon name="add" size={18} /> תבנית חדשה</button>
    </div>
  );
}

function Display() {
  const s = settings.value;
  return (
    <div class="grid">
      <Card title="מצב שבת">
        <div class="field"><Seg value={s.shabbatMode} onChange={v => saveSettings({ shabbatMode: v })} options={[['off', 'כבוי'], ['auto', 'אוטומטי'], ['manual', 'ידני']]} /></div>
        <p class="faint">{s.shabbatMode === 'auto' ? 'מהדלקת הנרות ועד צאת השבת/החג יוצג מסך שבת שקט (פרשה, זמנים, זמני בית הכנסת) ולא יישלחו תזכורות רגילות.' : s.shabbatMode === 'manual' ? 'הפעלה וכיבוי ידניים.' : 'מסך שבת אינו מוצג.'}</p>
        {s.shabbatMode === 'manual' && <Toggle label="מצב שבת פעיל עכשיו" checked={s.shabbatModeManualOn} onChange={v => saveSettings({ shabbatModeManualOn: v })} />}
      </Card>
      <Card title="נוחות">
        <Toggle label="תחזית מזג אוויר" hint="בכרטיס השבת, בתכנון שבת וחג ובנסיעות. מקור: Open-Meteo – חינם, ללא הרשמה (נדרשת רשת)" checked={s.weather} onChange={v => saveSettings({ weather: v })} />
        <Toggle label="מצב יד אחת" hint="כפתורי הפעולה עוברים לתחתית המסך, קרוב לאגודל" checked={s.oneHand} onChange={v => saveSettings({ oneHand: v })} />
        <Toggle label="ערכת צבעים לפי החג" hint="גוון שמתחלף אוטומטית בחגים (חנוכה, פורים, פסח, יום העצמאות…)" checked={s.holidayThemes} onChange={v => saveSettings({ holidayThemes: v })} />
        <Toggle label="זמני היום בגופן גדול" hint="למבוגרים או לתצוגה בבית הכנסת" checked={s.zmanimLarge} onChange={v => saveSettings({ zmanimLarge: v })} />
      </Card>
      <Card title="הקראה קולית">
        <Field label={`מהירות הקראה: ${s.ttsRate.toFixed(1)}`}><input type="range" min={0.6} max={1.5} step={0.1} value={s.ttsRate} onInput={e => saveSettings({ ttsRate: +(e.target as HTMLInputElement).value })} /></Field>
        <button class="btn secondary small" onClick={() => speak('שלום, זו בדיקת הקראה של יומן יהודי.', s.ttsRate)}><Icon name="volume" size={18} /> בדיקה</button>
        <p class="faint">באנדרואיד נדרש מנוע דיבור עם עברית (בדרך כלל "שירותי דיבור של Google"). כפתור ההקראה נמצא בראש מסך הבית ובפרטי היום.</p>
      </Card>
    </div>
  );
}


function accountLabel(c: { isGoogle: boolean; account: string; accountType?: string }): string {
  const t = c.accountType ?? '';
  if (/google/i.test(t) || (!t && c.isGoogle)) return 'Google';
  if (/microsoft\.office\.outlook/i.test(t)) return 'Outlook';
  if (/exchange|eas/i.test(t)) return 'Exchange';
  if (/samsung/i.test(t)) return 'Samsung';
  if (/LOCAL|local/i.test(t)) return 'מקומי בטלפון';
  if (/@(outlook|hotmail|live)\./i.test(c.account)) return 'Outlook';
  return t ? t.split('.').slice(-2).join('.') : 'חשבון';
}

function Subscriptions() {
  const s = settings.value;
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Card title="יומנים מקושרים (קישור ICS – קריאה בלבד)">
      <p class="faint" style={{ marginTop: 0 }}>מתאים ליומן Outlook שפורסם, "כתובת סודית" של יומן Google, יומן בית ספר, ישיבה או קהילה. האירועים מתעדכנים בכל פתיחה (לכל היותר פעם בחצי שעה) ובלחיצה על רענון.</p>
      {s.subscriptions.map(sub => (
        <div class="item" style={{ alignItems: 'flex-start' }}>
          <span class="dot" style={{ background: sub.color, marginTop: 8 }} />
          <div class="grow">
            <div class="t">{sub.name} {!sub.enabled && <span class="badge">מושבת</span>}</div>
            <div class="s ltr ellipsis" style={{ maxWidth: '60vw' }}>{sub.url}</div>
            <div class="s">{sub.lastFetch ? `עודכן ${new Date(sub.lastFetch).toLocaleString('he-IL')} · ${sub.count} אירועים` : 'טרם עודכן'}</div>
            {sub.lastError && <div class="s" style={{ color: 'var(--danger)' }}>{sub.lastError}</div>}
          </div>
          <div class="col">
            <button class="btn ghost small" disabled={busy} onClick={async () => { setBusy(true); const m = await import('../services/subscriptions'); await m.refreshSubscription(sub.id, true); setBusy(false); }}>רענון</button>
            <button class="btn ghost small" onClick={async () => { const m = await import('../services/subscriptions'); m.setSubscriptionEnabled(sub.id, !sub.enabled); }}>{sub.enabled ? 'השבתה' : 'הפעלה'}</button>
            <button class="btn ghost small" onClick={async () => { if (await confirmDialog(`להסיר את "${sub.name}"?`, { danger: true, ok: 'הסרה' })) { const m = await import('../services/subscriptions'); m.removeSubscription(sub.id); } }}>הסרה</button>
          </div>
        </div>
      ))}
      <div class="row wrap" style={{ marginTop: 8 }}>
        <input class="input" style={{ maxWidth: 160 }} placeholder="שם" value={name} onInput={e => setName((e.target as HTMLInputElement).value)} />
        <input class="input ltr grow" type="url" placeholder="https://… .ics  /  webcal://…" value={url} onInput={e => setUrl((e.target as HTMLInputElement).value)} />
        <button class="btn small" disabled={busy || !url.trim()} onClick={async () => {
          setBusy(true);
          const m = await import('../services/subscriptions');
          const ok = await m.addSubscription(name, url, COLORS[(s.subscriptions.length + 4) % COLORS.length]);
          setBusy(false);
          if (ok) { setUrl(''); setName(''); }
        }}>הוספה</button>
      </div>
    </Card>
  );
}

function AutoFilesCard() {
  const s = settings.value, f = s.familyExport;
  const [busy, setBusy] = useState(false);
  const native = isNative();
  const [pass, setPass] = useState<string | null | undefined>(undefined);
  const [target, setTarget] = useState<BackupTarget | null>(null);
  const load = async () => { setPass((await DB.getKV<string>('backupPass')) ?? null); setTarget((await DB.getKV<BackupTarget>('backupTarget')) ?? null); };
  useEffect(() => { load(); }, []);
  const runBackup = async () => {
    setBusy(true);
    const r = await backupNow().catch(() => null);
    setBusy(false); await load();
    if (!r?.where) showToast('הגיבוי נכשל', 'error');
    else if (r.outside === 'error') showToast('הגיבוי נשמר בטלפון, אבל העותק החיצוני נכשל', 'error');
    else showToast(`הגיבוי נשמר ב-${r.where}${r.outside === 'ok' ? ' ובעותק החיצוני' : ''}`, 'ok');
  };
  const setPassword = async () => {
    const a = await promptDialog('סיסמה לגיבוי', { detail: 'לפחות 8 תווים. רשום אותה במקום בטוח: בלי הסיסמה אי אפשר לשחזר בטלפון אחר. גיבויים קודמים שלא הוצפנו יימחקו מתיקיית הגיבויים.', label: 'סיסמה חדשה', password: true, ok: 'המשך' });
    if (a == null) return;
    if (a.length < 8) { showToast('הסיסמה קצרה מדי – לפחות 8 תווים', 'error'); return; }
    const b = await promptDialog('אימות הסיסמה', { label: 'הקלד שוב', password: true, ok: 'שמירה' });
    if (b == null) return;
    if (a !== b) { showToast('הסיסמאות לא זהות. לא נשמר שינוי.', 'error'); return; }
    await DB.setKV('backupPass', a); await load();
    if (native) await runBackup(); else showToast('הגיבויים הבאים יהיו מוצפנים', 'ok');
  };
  const pickTarget = async () => { const t = await chooseBackupTarget().catch(e => { showToast(`הבחירה נכשלה: ${e?.message ?? e}`, 'error'); return null; }); if (t) { setTarget(t); await runBackup(); } };
  return (
    <>
      <Card title="הגנה על הגיבוי">
        {pass === undefined ? null : pass ? <>
          <div>🔒 <b>הגיבויים מוצפנים.</b></div>
          <p class="faint">הסיסמה נדרשת כשמשחזרים בטלפון אחר. היא שמורה רק בטלפון הזה, ובלעדיה אי אפשר לפתוח את הגיבוי – גם לא אנחנו.</p>
          <div class="row wrap"><button class="btn secondary small" onClick={async () => { await confirmDialog('סיסמת הגיבוי', { detail: pass, ok: 'סגירה', cancel: 'חזרה' }); }}>הצגת הסיסמה</button>
            <button class="btn ghost small" onClick={setPassword}>שינוי סיסמה</button></div>
        </> : <>
          <div class="banner">⚠️ הגיבוי לא מוצפן: מי שיפתח את הקובץ יוכל לקרוא את האירועים, טהרה, אבלות ומעשרות.</div>
          <button class="btn small" onClick={setPassword}>קביעת סיסמה והצפנה</button>
        </>}
        <p class="faint">מפתחות Google ו-Foursquare לא נכללים בגיבוי. אחרי שחזור בטלפון חדש יש להזין אותם שוב.</p>
      </Card>
      <Card title="גיבוי אוטומטי">
        <Toggle label="גיבוי שבועי אוטומטי" hint={`נשמרים ${KEEP_BACKUPS} הגיבויים האחרונים בתיקייה Documents/YomanYehudi (או בזיכרון האפליקציה אם המערכת לא מאפשרת)`} checked={s.autoBackup} onChange={v => saveSettings({ autoBackup: v })} />
        {native && <div class="field" data-backup-target><span class="lbl">עותק נוסף מחוץ לטלפון</span>
          {target ? <>
            <div>{target.error ? '⚠️' : '☁️'} <b>{target.name}</b> <span class="faint">{target.error ? `העדכון האחרון נכשל – בחר את המקום מחדש (${target.error})` : target.at ? `עודכן ${new Date(target.at).toLocaleString('he-IL')}` : 'יתעדכן בגיבוי הבא'}</span></div>
            <div class="row wrap"><button class="btn ghost small" onClick={pickTarget}>החלפת מקום</button><button class="btn ghost small" onClick={async () => { await DB.setKV('backupTarget', null); setTarget(null); }}>הפסקה</button></div>
          </> : <>
            <p class="faint" style={{ marginTop: 0 }}>בחר פעם אחת מקום, למשל Google Drive, והקובץ יתעדכן שם בכל גיבוי. כך הנתונים נשארים גם אם הטלפון אבד.{!pass && ' נדרשת קודם סיסמה.'}</p>
            <button class="btn secondary small" disabled={!pass} onClick={pickTarget}>בחירת מקום</button>
          </>}
        </div>}
        <div class="faint">גיבוי אחרון: {s.lastBackupAt ? `${new Date(s.lastBackupAt).toLocaleString('he-IL')} · ${s.lastBackupWhere}` : 'טרם בוצע'}</div>
        {!native && <div class="faint">בגרסת הדפדפן אין גיבוי אוטומטי לקובץ – השתמש ב"יצירת גיבוי" למעלה.</div>}
        {native && <button class="btn secondary small" style={{ marginTop: 8 }} disabled={busy} onClick={runBackup}>{busy ? 'מגבה…' : 'גיבוי עכשיו'}</button>}
        <p class="faint">אם לא בוצע גיבוי חודש תתקבל תזכורת.</p>
      </Card>
      <Card title="יומן משפחתי (ייצוא קבוע)">
        <p class="faint" style={{ marginTop: 0 }}>האפליקציה שומרת קובץ ‎.ics מעודכן עם האירועים מהקטגוריות שתבחר, כדי לשתף עם בני המשפחה. זה קובץ לייבוא – לא סנכרון חי: כל שינוי מעדכן את הקובץ, ובני המשפחה מייבאים אותו מחדש (או שתשלח להם שוב).</p>
        <Toggle label="עדכון אוטומטי של הקובץ" checked={f.enabled} onChange={v => saveSettings({ familyExport: { ...f, enabled: v } })} />
        <Field label="שם הקובץ"><input class="input" value={f.name} onInput={e => saveSettings({ familyExport: { ...f, name: (e.target as HTMLInputElement).value.replace(/[\\/:*?"<>|]/g, '') } })} /></Field>
        <div class="lbl">קטגוריות לשיתוף</div>
        <div class="chips">{categories.value.map(c => <button class="chip" aria-pressed={f.categoryIds.includes(c.id)} onClick={() => saveSettings({ familyExport: { ...f, categoryIds: f.categoryIds.includes(c.id) ? f.categoryIds.filter(x => x !== c.id) : [...f.categoryIds, c.id] } })}><span class="dot" style={{ background: c.color }} />{c.name}</button>)}</div>
        <div class="faint" style={{ marginTop: 6 }}>{f.lastWritten ? `עודכן לאחרונה ${new Date(f.lastWritten).toLocaleString('he-IL')} · ${f.where}` : 'הקובץ עוד לא נכתב'}</div>
        <button class="btn secondary small" style={{ marginTop: 8 }} disabled={!f.categoryIds.length} onClick={() => saveTextFile(`${f.name || 'family'}.ics`, 'text/calendar', familyIcsText())}><Icon name="share" size={18} /> שליחת הקובץ עכשיו</button>
      </Card>
    </>
  );
}

function WeekTemplatesCard() {
  const s = settings.value;
  return (
    <Card title="תבניות שבוע">
      <p class="faint" style={{ marginTop: 0 }}>שבוע טיפוסי (חוגים, הסעות, שיעורים) שאפשר להחיל על כל שבוע. שמירה והחלה – בתצוגת "שבוע" בלוח.</p>
      {s.weekTemplates.length ? <div class="list">{s.weekTemplates.map(w => (
        <div class="item"><div class="grow"><div class="t">{w.name}</div><div class="s">{w.items.length} אירועים</div></div>
          <button class="iconbtn" aria-label={`מחיקת ${w.name}`} onClick={async () => { if (await confirmDialog(`למחוק את התבנית "${w.name}"?`, { danger: true, ok: 'מחיקה' })) saveSettings({ weekTemplates: s.weekTemplates.filter(x => x.id !== w.id) }); }}><Icon name="delete" size={18} /></button></div>
      ))}</div> : <Empty>אין תבניות שבוע עדיין</Empty>}
    </Card>
  );
}

/** Diagnostics: what is actually scheduled, and a full reset. */
function ScheduledCard() {
  const [list, setList] = useState<{ at: Date; title: string; body: string }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const load = async () => setList(await scheduledList());
  return (
    <Card title="התראות מתוזמנות">
      <p class="faint" style={{ marginTop: 0 }}>רשימת ההתראות שממתינות במכשיר כרגע – כדי לוודא שמגיע רק מה שבחרת.</p>
      <div class="row wrap">
        <button class="btn secondary small" onClick={load}>הצגת הרשימה</button>
        <button class="btn ghost small" disabled={busy} onClick={async () => { setBusy(true); const n = await resetNotifications(); setBusy(false); showToast(`בוטלו ${n} התראות ממתינות ונקבעו מחדש לפי ההגדרות`, 'ok'); load(); }}>ניקוי ותזמון מחדש</button>
      </div>
      {list && (list.length ? <div class="list" style={{ marginTop: 8 }}>{list.slice(0, 60).map(x => (
        <div class="item"><div class="grow"><div class="t">{x.title}</div><div class="s">{x.at.toLocaleString('he-IL', { weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })} · {x.body.slice(0, 80)}</div></div></div>
      ))}{list.length > 60 && <div class="faint">ועוד {list.length - 60}…</div>}</div> : <div class="faint" style={{ marginTop: 8 }}>אין התראות ממתינות.</div>)}
    </Card>
  );
}

/** Location diagnostics: permission, last result, and a test fix with accuracy. */
function LocationCheck() {
  const [res, setRes] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const st = locStatus.value;
  const test = async () => {
    setBusy(true); setRes('');
    const perm = await locationPermission();
    const r = await getLocation(0);
    setBusy(false);
    setRes(r.ok ? `✓ התקבל מיקום (דיוק כ-${Math.round(r.fix.accuracy ?? 0)} מ׳) · הרשאה: ${perm === 'granted' ? 'ניתנה' : perm}` : `✗ ${LOC_MESSAGES[r.error]}`);
  };
  return (
    <div style={{ marginTop: 6 }}>
      <div class="row wrap"><button class="btn ghost small" disabled={busy} onClick={test}>{busy ? 'מאתר…' : 'בדיקת מיקום'}</button>
        {st && !st.ok && <span class="faint small">העדכון האחרון לא הצליח – משתמשים במיקום האחרון הידוע</span>}</div>
      {res && <div class="small" style={{ marginTop: 4 }}>{res}</div>}
    </div>
  );
}

function PrivacyCard() {
  const p = settings.value.privacy;
  const [method, setMethod] = useState<'device' | 'pin' | null>(null);
  const [pin, setPin] = useState('');
  useEffect(() => { import('../services/lock').then(m => m.lockMethod()).then(setMethod); }, []);
  const set = (x: Partial<typeof p>) => saveSettings({ privacy: { ...p, ...x } });
  return (
    <Card title="נעילת אזורים פרטיים">
      <Toggle label="נעילה" hint={method === 'device' ? 'פתיחה בטביעת אצבע / זיהוי פנים או בנעילת המסך של הטלפון' : 'פתיחה בקוד של האפליקציה (בטלפון בלי נעילת מסך, או בדפדפן)'}
        checked={p.lock} onChange={async v => {
          const m = await import('../services/lock');
          if (v && method === 'pin' && !p.pinHash) { showToast('קודם הגדר קוד (4 ספרות לפחות)', 'error'); return; }
          // turning the lock off (or changing it) needs the same confirmation as opening a locked area
          if (!v && m.isLocked(p.areas[0] ?? 'tahara')) {
            const ok = method === 'device' ? (await m.unlockWithDevice('כיבוי הנעילה')).ok : await m.unlockWithPin(pin);
            if (!ok) { if (method === 'pin') showToast('להפסקת הנעילה הקלד את הקוד הנוכחי בשדה הקוד', 'error'); return; }
          }
          set({ lock: v });
        }} />
      <div class="field"><span class="lbl">מה לנעול</span><div class="chips">{LOCK_AREAS_UI.map(([k, l]) => (
        <button class="chip" aria-pressed={p.areas.includes(k)} onClick={() => set({ areas: p.areas.includes(k) ? p.areas.filter(x => x !== k) : [...p.areas, k] })}>{l}</button>))}</div></div>
      <Field label="נשאר פתוח (דקות)"><Select value={p.minutes} options={[[1, 'דקה'], [5, '5 דקות'], [15, '15 דקות'], [60, 'שעה']]} onChange={v => set({ minutes: +v })} /></Field>
      {method === 'pin' && <Field label={p.pinHash ? 'שינוי קוד' : 'קוד לאפליקציה'} hint="נשמר רק כגיבוב (SHA-256), לא הקוד עצמו. אם שכחת – כבה את הנעילה והגדר קוד חדש.">
        <div class="row"><input class="input grow" type="password" inputMode="numeric" autoComplete="new-password" value={pin} data-new-pin onInput={e => setPin((e.target as HTMLInputElement).value)} />
          <button class="btn small" disabled={pin.length < 4} onClick={async () => { const m = await import('../services/lock'); if (p.lock && p.pinHash && m.isLocked(p.areas[0] ?? 'tahara')) { showToast('האזורים נעולים – פתח אחד מהם קודם, ואז שנה קוד', 'error'); return; } set({ pinHash: await m.sha256(pin) }); setPin(''); showToast('הקוד נשמר', 'ok'); }}>שמירה</button></div>
      </Field>}
      <p class="faint small">הנעילה מסתירה את המסכים באפליקציה. האזור ננעל שוב כשהאפליקציה עוברת לרקע.</p>
    </Card>
  );
}
const LOCK_AREAS_UI: [string, string][] = [['tahara', 'טהרת המשפחה'], ['maaser', 'מעשר כספים'], ['mourning', 'מחשבון אבלות'], ['kaddish', 'מעקב קדיש']];

function WhatsNewButton() {
  const [open, setOpen] = useState(false);
  return <><button class="btn secondary small" onClick={() => setOpen(true)}>מה חדש בגרסה</button><WhatsNew open={open} onClose={() => setOpen(false)} /></>;
}

function UpdateCheck() {
  const [r, setR] = useState<import('../services/update').UpdateInfo | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div style={{ marginTop: 8 }} data-update>
      <button class="btn secondary small" disabled={busy} onClick={async () => { setBusy(true); const m = await import('../services/update'); setR(await m.checkForUpdate()); setBusy(false); }}>{busy ? 'בודק…' : 'בדיקת עדכונים'}</button>
      {r?.state === 'new' && <p>יש גרסה חדשה: <b>{r.latest}</b>. {r.url && <a class="btn small" href={r.url} target="_blank" rel="noopener">הורדה והתקנה</a>}</p>}
      {r?.state === 'current' && <p class="faint">יש לך את הגרסה האחרונה ({r.latest}).</p>}
      {r?.state === 'not-set-up' && <p class="faint">עדיין לא פורסמה גרסה להורדה.</p>}
      {r?.state === 'error' && <p class="danger-text">הבדיקה נכשלה: {r.error}</p>}
    </div>
  );
}

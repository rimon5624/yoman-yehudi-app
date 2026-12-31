import type { Recurrence } from '../engine/recurrence';
import type { SpecialKind, DateBasis } from '../engine/anniversary';
import type { AdarRule } from '../engine/recurrence';
import type { ZmanimSettings } from '../engine/zmanim';
import type { Place } from '../engine/cities';

export interface Override {
  deleted?: boolean;
  title?: string;
  startTime?: string;
  endTime?: string;
  notes?: string;
  location?: string;
}

export interface ExternalRef {
  google?: { calendarId: string; eventId: string; etag?: string; updated?: string };
  device?: { calendarId: string; eventId: string };
  ics?: { subId: string; uid: string };
}

export interface CalEvent {
  id: string;
  title: string;
  notes: string;
  allDay: boolean;
  date: string;            // YYYY-MM-DD (first occurrence)
  startTime: string;       // HH:mm ('' for all-day)
  endDate: string;         // YYYY-MM-DD
  endTime: string;
  location: string;
  color: string;
  categoryId: string;
  calendarId: string;      // 'local' | 'google:<id>' | 'device:<id>'
  alerts: number[];        // minutes before start
  isPrivate: boolean;
  attendees: string[];
  url: string;
  recurrence: Recurrence;
  exdates: string[];
  overrides: Record<string, Override>;
  ext?: ExternalRef;
  readOnly?: boolean;      // imported from an external calendar without write access
  travelMins?: number;     // manual travel time → 'leave now' reminder
  /** Start time follows a zman every day (e.g. 15 min before sunset); startTime/endTime keep the first occurrence */
  zman?: EventZman;
  /** Family members this event belongs to (ids from settings.family) */
  members?: string[];
  /** Files attached on this device (invitation, schedule…); the contents live in the `files` store */
  attachments?: Attachment[];
  createdAt: number;
  updatedAt: number;
}

export interface Attachment { id: string; name: string; type: string; size: number }

export interface MealPlan {
  guests: { id: string; name: string; count: number }[];
  menu: { id: string; meal: string; text: string }[];
  shopping: { id: string; text: string; done: boolean }[];
  todo: { id: string; text: string; who: string; done: boolean; taskId?: string }[];
  notes: string;
}

export interface EventZman { key: string; offset: number; roundTo: number }

export interface Reminders { kever: boolean; limud: boolean; kaddish: boolean; seuda: boolean }

export interface SpecialDate {
  id: string;
  kind: SpecialKind;
  name: string;            // person / couple / title
  gregDate: string;
  afterSunset: boolean;
  basis: DateBasis;
  adarRule?: AdarRule;
  gender?: 'm' | 'f' | '';
  parentName?: string;     // yahrzeit: father's/mother's name for El Malei Rachamim
  relation: string;
  minhag: string;
  phone: string;
  email: string;
  notes: string;
  attachments?: Attachment[];
  alertDaysBefore: number[]; // e.g. [7,1,0]
  reminders?: Reminders;     // yahrzeit extras
  archived: boolean;
  disabled: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface SubTask { id: string; title: string; done: boolean }

export interface Task {
  id: string;
  title: string;
  notes: string;
  dueDate: string;         // '' = no date
  dueTime: string;
  priority: 0 | 1 | 2 | 3; // low, normal, high, urgent
  listId: string;
  done: boolean;
  doneAt: number | null;
  subtasks: SubTask[];
  recurrence: Recurrence;
  alerts: number[];        // minutes before due
  repeatAlertMins: number; // 0 = off; nag again every N minutes while overdue
  eventId: string;
  recurrenceAnchor?: string;
  /** Family member responsible (id from settings.family) */
  assignee?: string;
  /** Remind when arriving near a saved place (checked while the app is open or resumed). */
  attachments?: Attachment[];
  placeId?: string;
  placeNotified?: string; // date (YYYY-MM-DD) of the last arrival reminder
  archived: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface AzkaraName { id: string; name: string; parent: string; gender: 'm' | 'f' }
export interface WeekTemplateItem { weekday: number; title: string; allDay: boolean; startTime: string; endTime: string; categoryId: string; location: string; alerts: number[] }
export interface WeekTemplate { id: string; name: string; items: WeekTemplateItem[]; createdAt: number }
export interface SavedPlace { id: string; name: string; lat: number; lng: number; radius: number }

export interface TaskList { id: string; name: string; color: string }
export interface Category { id: string; name: string; color: string }

export interface LearningLog { id: string; program: string; date: string; done: boolean; at: number }
export interface Bookmark { id: string; title: string; url: string; createdAt: number }

export interface SyncOp {
  id: string;
  target: 'google' | 'device';
  op: 'create' | 'update' | 'delete';
  eventId: string;
  payload?: any;
  attempts: number;
  /** given up after several attempts; kept, shown on the event and tried again when the app starts or on request */
  failed?: boolean;
  lastError?: string;
  createdAt: number;
}

export type HomeWidgetId = 'levana' | 'erevShabbat' | 'weekAhead' | 'smartbar' | 'dates' | 'parsha' | 'zmanim' | 'shabbat' | 'events' | 'tasks' | 'special' | 'learning' | 'shortcuts' | 'holidays' | 'omer' | 'prep' | 'shul';
export interface HomeWidget { id: HomeWidgetId; visible: boolean; size: 'small' | 'large' }

export interface NotificationSettings {
  enabled: boolean;
  events: boolean;
  tasks: boolean;
  special: boolean;
  shabbat: boolean;
  shabbatMinsBefore: number;
  candlesMinsBefore: number;
  fasts: boolean;
  learning: boolean;
  learningTime: string;          // HH:mm
  zmanReminders: { key: string; minsBefore: number }[];
  morningSummary: boolean;
  morningTime: string;
  /** Friday: Shabbat times, open tasks and next week, in one notification */
  weekSummary?: boolean;
  weekSummaryTime?: string;           // HH:mm
  omer: boolean;                 // nightly Sefirat HaOmer reminder at tzeit
  erevChag: boolean;             // holiday preparation reminders
  leaveBy: boolean;              // 'time to leave' alerts for events with travel time
  /** Reminders before the latest time for Shema / Shacharit; can be marked done (also from the notification). */
  prayer: { shma: boolean; tfila: boolean; minsBefore: number };
  /** Friday / Erev Yom Tov midday reminder with the open items of the personal checklist. */
  erevShabbat: boolean;
  /** Read the day summary aloud when the morning-summary notification is opened. */
  morningSpeak: boolean;
  /** Reminder when no backup was made for 30 days. */
  backupReminder: boolean;
  /** Arrival reminders for tasks with a place. */
  placeTasks: boolean;
  /** Seasonal prayer changes (משיב הרוח, טל ומטר, יעלה ויבוא, על הניסים…), ברכת האילנות */
  seasonal: boolean;
  /** The day before Yizkor (Ashkenazi custom) – with the names of the deceased from the yahrzeit list */
  yizkor: boolean;
  /** Reminders before the synagogue times entered in the Jewish settings */
  shul: { on: boolean; mins: number };
  /** Persistent, silent status notification: Hebrew date, next zman, next event */
  status: boolean;
  quietStart: string;            // '' = off
  quietEnd: string;
  sound: boolean;
  vibrate: boolean;
}

export interface EventTemplate { id: string; name: string; title: string; durationMins: number; allDay: boolean; alerts: number[]; categoryId: string; startTime: string; travelMins: number }

/** A recurring synagogue prayer time: fixed clock time, or relative to a zman (e.g. Mincha 15 min before sunset). */
export interface ShulTime {
  id: string;
  name: string;              // e.g. "שחרית", "מנחה וערבית"
  days: number[];            // 0..6 (6 = Shabbat)
  mode: 'fixed' | 'relative';
  time: string;              // HH:mm when fixed
  zman: string;              // zman key when relative (sunset, tzeit, sunrise, plag, candle…)
  offset: number;            // minutes (+ after / - before) when relative
  roundTo: number;           // round down to N minutes (0 = none), common for relative times
}

export interface IcsSubscription { id: string; name: string; url: string; color: string; enabled: boolean; lastFetch: number; lastError: string; count: number }

export interface LearningGoal {
  id: string; masechet: string; fromDaf: number; toDaf: number; startDate: string; targetDate: string; done: number[]; createdAt: number;
  /** 'custom' = a Tanakh book or any free goal counted in units (chapters, pages…) numbered 1..toDaf. Default: a Talmud tractate. */
  kind?: 'masechet' | 'custom';
  name?: string;      // shown title, e.g. "משלי"
  unit?: string;      // e.g. "פרק"
  book?: string;      // Sefaria book name for links (Tanakh)
}

export interface Settings {
  theme: 'light' | 'dark' | 'auto';
  textScale: number;             // 0.85 .. 1.6
  density: 'compact' | 'comfortable';
  weekStart: 0 | 1;
  dateDisplay: 'hebFirst' | 'gregFirst';
  dateFormat: 'dmy' | 'mdy';
  timeZoneMode: 'device' | 'place';
  placeId: string;               // selected place (city id or 'custom:<n>' or 'gps')
  customPlaces: Place[];
  favoritePlaceIds: string[];
  homePlaceId: string;
  workPlaceId: string;
  travelPlaceId: string;
  autoGps: boolean;
  lastGps?: Place;
  /** Meat → dairy waiting timer */
  meatMilk: { hours: number; dairyMins: number; startedAt: number | null; kind: 'meat' | 'dairy' };
  /** Mourner's Kaddish tracker */
  kaddish: { active: boolean; name: string; deathDate: string; afterSunset: boolean; parent: boolean; log: Record<string, string[]> } | null;
  /** Show only this family member's events / tasks in the calendar ('' = everyone) */
  memberFilter: string;
  /** Family members (to tag events and tasks) */
  family: { id: string; name: string; color: string }[];
  /** Shabbat / holiday planners by the day candles are lit (YYYY-MM-DD) */
  planners: Record<string, MealPlan>;
  /** Planned trips (destination Shabbat times, travel prayer reminders) */
  trips: import('../engine/trip').Trip[];
  /** Jewish places screen: which sources to search and the user's own API keys (stored only on the device) */
  /** the user's notes on places (favourite / checked / hidden) and recent place searches */
  placeMarks: import('../services/placeMarks').PlaceMark[];
  placeSearches: import('../services/placeMarks').RecentSearch[];
  places: { osm: boolean; overture: boolean; live: boolean; google: boolean; fsq: boolean; googleKey: string; fsqKey: string; mapStyle: 'streets' | 'osm' | 'satellite' | 'hybrid' | 'topo'; mapLang: 'he' | 'en' | 'local' };
  /** Kosher product check: what suits the user, and whether to ask Open Food Facts what a barcode is */
  kashrut: { chalavYisrael: boolean; pesach: boolean; noKitniyot: boolean; identify: boolean; /** certifiers the user relies on (ids, or "src:<list>") */ mine: string[]; /** keep a history of checks */ history: boolean };
  zmanim: ZmanimSettings;
  nusach: 'ashkenaz' | 'sephard' | 'edot';
  showParsha: boolean;
  showHaftara: boolean;
  showModernHolidays: boolean;
  defaultYahrzeitAdarRule: AdarRule;
  layers: Record<string, boolean>;
  home: HomeWidget[];
  notifications: NotificationSettings;
  defaultCalendarId: string;
  google: { clientId: string; connected: boolean; email: string; calendars: { id: string; summary: string; selected: boolean; accessRole: string; color?: string }[]; lastSync: number; lastError: string; autoSync: boolean };
  device: { enabled: boolean; calendars: { id: string; title: string; selected: boolean; account: string; writable: boolean; isGoogle: boolean; accountType?: string }[]; lastSync: number; lastError: string };
  learningPrograms: string[];
  learningProvider: 'sefaria' | 'youtube' | 'kolhalashon';
  tehillimMode: 'monthly' | 'weekly';
  calendarView: 'month' | 'week' | 'day' | 'agenda' | 'year' | '3day';
  onboarded: boolean;
  compassTarget: 'jerusalem' | 'mikdash';
  templates: EventTemplate[];
  shulName: string;
  shulTimes: ShulTime[];
  shabbatMode: 'off' | 'auto' | 'manual';
  shabbatModeManualOn: boolean;
  oneHand: boolean;
  /** daily forecast from Open-Meteo on the Shabbat card, planner and trips */
  weather: boolean;
  /** Keep each screen's header + main controls pinned while scrolling. */
  stickyHeader: boolean;
  /** Month cells: event titles in their colors, or just dots. */
  monthCells: 'titles' | 'dots';
  /** Compact month cells: smaller type, titles wrap to two lines (full parsha names). */
  calendarCompact: boolean;
  /** Month view: one continuous vertically-scrolling list of weeks, or one month per page (swipe sideways). */
  monthScroll: 'vertical' | 'paged';
  /** Show the strip of nearby months/weeks above the grid. */
  periodStrip: boolean;
  /** Free-time finder window. */
  /** Personal Erev Shabbat checklist and which items were ticked on which date. */
  /** Reorder the home screen by time of day (morning / afternoon / evening / Motzei Shabbat). */
  homeByTime: boolean;
  /** Screen shown when the app opens. */
  startTab: '/' | '/calendar' | '/tasks' | '/zmanim';
  /** Text size of the azkara / prayer reader (pinch to change). */
  readerScale: number;
  /** Names saved for the azkara prayer (in addition to yahrzeits) and the log of when it was said. */
  azkaraNames: AzkaraName[];
  /** Taharat HaMishpacha calculator – local only; `last` kept only when `remember` is on. */
  tahara?: { remember: boolean; reminders: boolean; opts?: { orZarua: boolean; day31: boolean; beinonitFull: boolean; minDays: 4 | 5 }; last?: { start: { d: number; m: number; y: number }; onah: 'day' | 'night'; prev?: { d: number; m: number; y: number }; at: number } };
  /** Show the Taharat HaMishpacha tile in the More screen. */
  showTahara: boolean;
  /** how often each tool in "More" was opened (for the "frequently used" row) */
  toolUse: Record<string, number>;
  /** id of the last "what's new" the user saw */
  seenWhatsNew: string;
  /** lock private areas behind fingerprint / screen lock (app) or an app PIN (web / no screen lock) */
  privacy: { lock: boolean; areas: string[]; pinHash: string; minutes: number };
  /** Kiddush Levana: window rules, reminders, and months already said ("5787-8"). */
  levana: { startDays: 3 | 7; endRule: 'moldos' | '15'; remind: boolean };
  levanaDone: Record<string, boolean>;
  /** Hafrashat challah: shiur and an optional weekly reminder. */
  challah: { shiur: 'naeh' | 'ovadia' | 'chazonish'; remind: boolean; weekday: number; time: string };
  /** Maaser kesafim ledger (local only). */
  maaser: { rate: number; entries: { id: string; date: string; kind: 'income' | 'donation'; amount: number; note: string }[] };
  azkaraHistory: { at: number; names: string[] }[];
  /** Weekly automatic backup (Documents/YomanYehudi when allowed, otherwise the app's private storage). */
  autoBackup: boolean;
  /** home shows "now" and the first cards; the rest open with a button */
  homeShort: boolean;
  homeNowMoved?: boolean;
  /** the "more options" part of the event form was left open */
  eventMore: boolean;
  /** calendar shared with a partner through the calendar account ('device:12', 'google:id'); '' = none */
  sharedCalendarId: string;
  /** the place before a switch offered while travelling, and the suggestion the user closed */
  travelFrom?: string;
  travelDismissed?: string;
  lastBackupAt: number;
  lastBackupWhere: string;
  /** Keep an .ics file of chosen categories up to date in Documents/YomanYehudi for sharing with the family. */
  familyExport: { enabled: boolean; categoryIds: string[]; name: string; lastWritten: number; where: string };
  /** Saved typical weeks (relative weekday + times). */
  weekTemplates: WeekTemplate[];
  /** Places for location-based task reminders. */
  savedPlaces: SavedPlace[];
  /** Results of the one-time cross-check of zmanim against Hebcal, per place (lat,lon). */
  zmanimChecks: Record<string, { at: number; ok: boolean; maxDiffSec: number; error?: string }>;
  shabbatChecklist: { id: string; text: string }[];
  checklistDone: Record<string, string[]>;
  /** Prayers marked as done per date ('shma' | 'tfila'). */
  prayerDone: Record<string, string[]>;
  freeSlots: { from: string; to: string; minMins: number; days: number; skipShabbat: boolean };
  holidayThemes: boolean;
  zmanimLarge: boolean;
  dayHourHeight: number;
  learningGoals: LearningGoal[];
  dafTrackingStart: string;
  ttsRate: number;
  subscriptions: IcsSubscription[];
}

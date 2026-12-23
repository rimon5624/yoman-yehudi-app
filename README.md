# Yoman Yehudi (יומן יהודי)

A Hebrew/RTL Jewish calendar app for Android (and as an installable PWA): Hebrew + Gregorian calendar, personal diary,
tasks, halachic times (zmanim), Shabbat/holidays/fasts, birthdays/anniversaries/yahrzeits, daily learning (Daf Yomi etc.),
Hebrew↔Gregorian converter, Google/device calendar sync and a prayer-direction compass.

All calculations run on the device and work offline. There is no server.

**v1.1 additions:** Hebrew free-text quick add (+ voice), event templates, duplicate, long-press day menu; year, 3-day and
time-grid day views with drag-to-move/resize and pinch zoom; heat map, multi-day bars and a Shabbat row in the month grid;
smart "next zman" bar; swipe-to-complete/postpone; Shabbat mode; morning summary, leave-by, Omer (with missed-count
handling) and holiday-prep notifications; person card; shareable image cards; synagogue schedule (fixed or relative to
zmanim); four home-screen widgets and launcher shortcuts; one-hand mode, holiday themes, large zmanim, read-aloud;
Daf Yomi progress, catch-up plan and personal tractate goals; read-only ICS URL subscriptions and "open with" for .ics.

## Documentation

| File | Language | Contents |
|---|---|---|
| [INSTALL.he.md](INSTALL.he.md) | Hebrew | Installing the APK on a phone, updating, first-run setup |
| [docs/GOOGLE_SETUP.he.md](docs/GOOGLE_SETUP.he.md) | Hebrew | Google Calendar: device-calendar route (APK) and OAuth client setup (web) |
| [docs/ZMANIM.he.md](docs/ZMANIM.he.md) | Hebrew | Zmanim methods, Shabbat settings, yahrzeit/birthday rules, compass method |
| [docs/PRIVACY.he.md](docs/PRIVACY.he.md) | Hebrew | Privacy policy (matches actual app behaviour) |
| [docs/LIMITATIONS.he.md](docs/LIMITATIONS.he.md) | Hebrew | Known limitations |
| [docs/LICENSES.md](docs/LICENSES.md) | English | Third-party libraries and licenses |
| [docs/TESTING.md](docs/TESTING.md) | English | Test strategy, validation methodology, results |
| [docs/RELEASING.md](docs/RELEASING.md) | English | Versioning, signing, CI, future releases |

## Architecture

```
src/
  engine/        Pure, UI-free domain logic (unit-tested)
    hebrew.ts      Hebrew date primitives, formatting, gematria
    zmanim.ts      Daily zmanim via kosher-zmanim (KosherJava port); every zman tied to a named opinion
    jewish.ts      Holidays/fasts/Rosh Chodesh/parsha/haftara/candle & havdalah (Hebcal), IL vs diaspora
    recurrence.ts  Gregorian + Hebrew recurrence (Adar/leap-year and missing-day rules, explicit & displayed)
    anniversary.ts Birthdays/anniversaries/yahrzeits (Reingold-Dershowitz rules + selectable Adar custom)
    qibla.ts       Prayer direction: Vincenty on WGS-84, WMM-2025 magnetic declination
    learning.ts    Daily learning schedules (@hebcal/learning) + Sefaria links
    search.ts      Hebrew normalization (finals, nikud, geresh)
    cities.ts      Built-in city list (Hebrew names, coordinates, time zones, candle-lighting customs)
  data/          Persistence + state
    db.ts          IndexedDB (idb); one transaction per change; additive schema migrations
    store.ts       Preact signals store; CRUD; sync queue; defaults
    agenda.ts      Merges layers (events, tasks, special dates, Jewish calendar) into dated instances
  services/      Platform integrations
    notifyPlan.ts  Pure notification planner (what/when)
    notifications.ts Delivery: Capacitor LocalNotifications (Android) / Notification API (web)
    sync.ts        Google Calendar REST (web) + Android CalendarContract (APK); external ids, persistent op queue
    ics.ts files.ts  iCalendar import/export, JSON backup/restore
    widget.ts      Publishes 8-day summary for the native home-screen widget
  ui/ screens/   Preact + CSS (RTL-first, light/dark, text scaling, compact/comfortable density)
android/         Capacitor 8 project (+ native AppWidget and WidgetBridge plugin in Java)
tests/           Vitest unit tests
scripts/         ui-smoke.mjs (headless Chrome end-to-end), make_icons.py, postbuild.mjs
```

**Why a web-technology core inside Capacitor rather than Kotlin/Compose?** The build environment used to create this
project had no access to Google Maven / the Android SDK, so a Kotlin build could not be compiled or tested there.
The chosen stack let every calculation and every screen be executed and tested end-to-end before delivery; the APK is
built by GitHub Actions on a standard Android toolchain. Native capabilities (exact alarms, boot persistence, device
calendars, haptics, share sheet, home-screen widget) are provided through Capacitor plugins and native Java code.

## Build

Requirements: Node 22, JDK 21, Android SDK (API 36) – or just push to GitHub and let CI build.

```bash
npm ci
npm test                      # unit tests
npm run build                 # type-check + production web build into dist/
npx cap sync android          # copy web build + plugins into android/
cd android && ./gradlew assembleDebug        # → app/build/outputs/apk/debug/app-debug.apk
```

Web/PWA: `npm run dev` for development; `dist/` can be hosted on any static HTTPS host.

End-to-end UI check (needs Chrome): `npx vite preview --port 4173 & node scripts/ui-smoke.mjs out/`

## Continuous integration

`.github/workflows/android.yml` on every push to `main`: install → unit tests (two time zones) → web build →
`cap sync` → Gradle `assembleDebug assembleRelease lintDebug` → uploads APKs as an artifact and as a GitHub Release.
Release signing uses repository secrets (see docs/RELEASING.md); without them the release APK is unsigned and the
debug APK (signed with a fixed, non-secret debug key so updates install in place) is the one to install.

## Maintenance notes

- Library versions are pinned in `package-lock.json`; update with `npm outdated` / `npm update`, then run tests + smoke test.
- The magnetic model (WMM-2025) is valid until end of 2029 – update `geomagnetism` when WMM-2030 is published.
- DB schema changes: bump `DB_VERSION` in `src/data/db.ts` and add an `if (oldVersion < N)` block – never drop stores.
- Settings objects are deep-merged with defaults on load, so new settings fields need only a default in `store.ts`.

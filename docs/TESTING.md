# Testing and validation

## 1. Automated unit tests (`npm test`, 68 tests in 4 files, run in CI in two time zones: Asia/Jerusalem and America/New_York)

| Area | Method | Result |
|---|---|---|
| Hebrew↔Gregorian conversion | 8 known anchor dates (RH, YK, Pesach, Purim in leap/ordinary year, Chanukah, 5 Iyar 5708, 9 Av) both directions | pass |
| Conversion cross-validation | Every 7th day 1900–2100 (10,436 dates) compared against an **independent implementation** (KosherJava `JewishDate` port) | 0 mismatches |
| Leap years | 5700–5900 vs. Metonic rule (3,6,8,11,14,17,19) | pass |
| Recurrence – Hebrew | 14 Iyar stays 14 Iyar for 10 years; plain-Adar anchor in leap year (Adar I / II / both); Adar II anchor in ordinary year; 30 Cheshvan before/after/skip | pass |
| Recurrence – Gregorian | 31st monthly skip/last-day; first Tuesday; weekly multi-day with COUNT and UNTIL; daily interval far future; Feb 29 | pass |
| Birthdays/yahrzeits | Reingold-Dershowitz reference examples (30 Adar I 5774 → 1 Nisan / 30 Shevat 5780); after-sunset; plain Adar yahrzeit with each custom; first yahrzeit; Gregorian age | pass |
| Zmanim – astronomy | Sunrise/sunset vs. an **independently written** solar model, 8 cities × 5 dates (both hemispheres, solstices/equinox) | max diff < 1.5 min |
| Zmanim – cross-library | kosher-zmanim vs. Hebcal NOAA sunset | < 30 s |
| Zmanim – consistency | GRA fractions (3/4/9.5/10.75 h), chatzot midpoint, alos<misheyakir<sunrise, RT = sunset+72, MGA-72 formula | pass |
| Candle lighting customs | Jerusalem 40 / Haifa 30 / Tel Aviv 20 | pass |
| DST | Israeli change 25 Oct 2026 shown in correct civil time | pass |
| Non-existent zmanim | Polar night (Tromsø), London June alos → null (no fake value) | pass |
| Holidays | Shavuot 1 day IL / 2 days diaspora; all public fasts of 5787; 52 Fridays with candle lighting; parsha+haftara; next-Shabbat logic | pass |
| Prayer direction | Vincenty reference case (Flinders Peak→Buninyong, az 306°52′05.37″, 54,972.271 m) to 1e-4°/1 cm; ellipsoid vs sphere < 0.3° for all world cities; quadrant sanity for Israel/Europe/N. America/Australia | pass |
| Magnetic declination | WMM-2025 sign/magnitude at Jerusalem (~5°E) and New York (~12.5°W) | pass |
| Hebrew search | finals, nikud, gershayim, spacing | pass |
| Quick add (Hebrew NL) | 13 phrasings: weekdays, HH:mm, durations, Gregorian/Hebrew dates (incl. Adar II in leap year), recurrence, kinds, @location | pass |
| Omer | counting text per nusach (1, 8, 14, 33, 49); day numbers vs 16 Nisan / Lag BaOmer / Erev Shavuot; missed-day detection | pass |
| Holiday prep | Erev Pesach on Shabbat 5785 → bdika Thursday night 10 Apr 2025; eruv tavshilin for Shavuot on Friday 2026; yizkor IL vs diaspora | pass |
| Shul times | wall-clock in Asia/Jerusalem and America/New_York; relative-to-sunset rounding; day filters | pass |
| Daf Yomi | 14th cycle start 5 Jan 2020 (Berachot 2), Siyum HaShas 7 Jun 2027 (Niddah 73); progress; missed dafim; goal plan | pass |
| Device calendar | regression: connecting must not hang on a Capacitor-style plugin proxy (thenable trap) | pass |

## 2. End-to-end UI test (`scripts/ui-smoke.mjs`, headless Chrome, 400×860 phone + 1100×800 tablet, light + dark)
Onboarding; home; create one-off event; create Hebrew-yearly event and verify it appears in 2030; month/week/day/agenda
and Hebrew-month views; quick-add + complete task; task editor; yahrzeit (plain Adar) + birthday; zmanim; change method
(MGA) and verify; place search (New York); holidays list + detail; converter both ways; learning mark-done; compass +
azimuthal map; search by Hebrew date, misspelled final letter, person name; every settings page; dark mode; tablet layout;
reload persistence; swipe navigation (RTL) incl. vertical-drag guard; month strip; infinite agenda; quick add; year view
(Gregorian + Hebrew); 3-day time grid; drag an event one hour in the day view (and no accidental open); long-press day
menu; person card; shul/templates/display settings; learning goal; home smart bar; manual Shabbat mode; one-hand mode;
ICS subscription error path. **Result: all 40 steps pass, zero console errors.**

## 3. Android build verification (CI)
Gradle `assembleDebug assembleRelease lintDebug` on GitHub Actions (JDK 21, compileSdk 36): **build succeeds; Android lint 0 errors** (remaining warnings are cosmetic: duplicate legacy icons, unused template resources, API-31-only widget attributes). The produced APK was inspected: package `com.rimon.yomanyehudi`, minSdk 24 / targetSdk 36, all 7 plugins registered, `YomanWidgetProvider` receiver and `WidgetBridgePlugin` present, permissions as documented, v2 signature.

## 4. Manual checklist on a physical Android device (to do on first install)
- [ ] Install debug APK; app opens; RTL layout; Hebrew fonts.
- [ ] Location permission prompt via "המיקום הנוכחי שלי"; deny → manual city still works.
- [ ] Enable notifications → system prompt → "Alarms & reminders" prompt on Android 12+.
- [ ] Settings → Notifications → "שליחת התראת בדיקה" arrives after 5 s; tap opens the app.
- [ ] Event with 1-minute-before alert fires with the app closed; "נודניק 10 דק׳" works.
- [ ] Reboot phone → a pending reminder still fires.
- [ ] Add home-screen widget; resize small/large; changes in app appear in widget.
- [ ] Connect device calendars; Google calendars listed; create event into a Google calendar → appears in Google Calendar app.
- [ ] Compass: needle stabilises, vibrates when aligned; full-screen; calibration message near a magnet.
- [ ] Backup → share sheet → save; Restore from file.
- [ ] Dark mode follows system; large system font.

## Layout audit (`scripts/ui-views.mjs`)

Runs every screen and every calendar view (year, month, week, 3-day, day, list) at four viewports — phone portrait 393×852,
small phone 360×740, **phone landscape 852×393** and tablet 1024×768 — with a fixed clock (30 Apr 2027 evening, Omer day 9)
and seeded long-title events. It fails if the page scrolls horizontally, if the month grid is wider than the screen,
or if any element is drawn outside the viewport. Screenshots are written to the output folder for visual review.

    npx vite preview --port 4173 &
    node scripts/ui-views.mjs views-out

Omer liturgy (bracha, count in both nusachim, sefirah of the day, Harachaman, Lamnatzeach, Ana Bekoach with the week's line and
day's word) is covered by unit tests in `tests/quickAdd.test.ts`.

## Day peek (`scripts/ui-daypeek.mjs`)

Taps a day in month view and checks the quick-view sheet opens with that day's items, adds an event from its quick-add field,
moves to the next day, closes it with a swipe down, opens it in landscape, and checks that moving an event's start time
moves its end time by the same amount.

## Pinned header and month cell titles (`scripts/ui-sticky.mjs`)

Seeds several events, opens the month view and checks that coloured event titles are visible inside the day cells,
then scrolls and checks that the header block (title bar, view selector, month navigation, month strip, weekday row) stays pinned at the top.
Also scrolls Zmanim and Tasks, and takes a landscape screenshot (on short landscape screens only the title bar is pinned).

## Month view fit and continuous scroll (`scripts/ui-month.mjs`)

Checks the compact calendar header (one row: arrows, month title → jump to date, today, Hebrew/Gregorian chip, layers, search;
then the view selector and weekday row) is at most 150 px tall; that in the default continuous mode the selected month starts
right under the header and its last day is above the bottom bar (whole month on one screen); that the title follows scrolling,
the arrows scroll to the next month, and earlier months load at the top without the view jumping; that landscape has no
horizontal overflow; and that paged mode (Settings → General) also fits the month on one screen. The month strip is off by default.

## v1.2 features (`tests/features.test.ts`, `scripts/ui-features.mjs`)

Unit tests: free-time gaps (overlaps, minimum length, "now" and candle-lighting cut-offs), home order by time of day,
Tanakh data (39 books, 929 chapters), Psalm 119 sections by letter (incl. final letters and nikud), custom learning plan,
moving events, week-template save/apply (Sunday- and Monday-start weeks), haversine distance and location reminders,
prayer reminders (skipped once marked done), Erev Shabbat checklist reminder (only open items), morning read-aloud flag,
and the Hebcal comparison (tolerance, partial answers). Run in Asia/Jerusalem and America/New_York.

UI (headless Chrome, fixed clock): X button on sheets, dragging an event to another day, long-press range → multi-day event,
current-week highlight, pinch month → week, week template save + apply, free-time finder, Proverbs goal, yahrzeit
learning section, task place reminder, zmanim cross-check line, new settings, prayer chips, month-widget image,
Erev Shabbat card on Friday 13:30 and the week-ahead card on Motzei Shabbat.

### Azkara order and display options
Unit: verse counts of the bundled Psalms, the Psalm 119 acrostic (every verse of each 8-verse section starts with its letter),
known verses, no cantillation left, El Malei Rachamim gender forms with the name, full/first name handling, letters of
"שרה" + נשמה, Kaddish nusach difference. UI: azkara from a saved yahrzeit (name in El Malei, 7 letter sections, "show all"
= 22, pinch enlarges the text, history entry), adding a name manually (saved to the side list), the yahrzeit row in the
calendar links to the azkara order, the emphasised date follows the month type shown, and the start-screen setting.

## v1.3 – places, life-cycle, tahara (`tests/lifecycle.test.ts`, `tests/places.test.ts`, `scripts/ui-places.mjs`)
Unit: Hebrew birth after sunset; bar mitzvah date and parsha (1 Nisan 5774 → Tazria 5787); bat mitzvah at 12 with the
Adar rule (Adar of an ordinary year → Adar II); 30 Cheshvan; Israel vs diaspora (7 Sivan 5787: Naso vs 2nd day Shavuot);
brit on day 8 (incl. after-sunset birth and Shabbat note); pidyon haben postponed from Shabbat; upsherin with omer note.
Tahara: veset hachodesh, onah beinonit, haflaga (both start days counted), merge of coinciding onot, or zarua, day 31,
full-day beinonit, hefsek day 5/4, seven clean days, mikveh night, missing 30th day, mikveh night on Shabbat.
Places: Overpass queries (radius / area), parsing of nodes and ways, dedupe, distance sort, Chabad filter, Nominatim
country → area id, navigation links.
UI (Overpass, Nominatim and map tiles mocked with request interception; geolocation set to Jerusalem): More tiles,
synagogues near me with map pins and Waze/call buttons, mikvaot and kosher tabs, Chabad by country (Thailand) with
website link and Chabad.org directory link, bar/bat mitzvah, pidyon and brit dates, tahara wheels and results, and that
nothing is stored without consent.

## Tools (`tests/extras.test.ts`, `scripts/ui-tools.mjs`) and map tiles
Unit: Hebrew month arithmetic (leap year, clamping), mourning dates and warnings (festival in shiva, late burial), gematria
(standard / gadol / katan / ordinal / atbash), Kiddush Levana (molad Cheshvan 5787 = Sunday 9:43 JLM mean time = 07:22 UTC,
3/7 days, half month = 14d 18h 22m 1⅔s), challah thresholds, maaser balance; planner: levana reminder on Motzei Shabbat
and last night, none once said; weekly challah reminder. UI: tool tiles, levana home card hidden after "said", levana
screen, mourning (incl. saving as yahrzeit), gematria, challah, maaser. Places UI now simulates a blocked OSM tile server
and checks the automatic fallback to Esri tiles.

## Notification switches (`tests/features.test.ts` → "every notification type obeys its own switch")
A matrix test turns on every notification type with data that triggers each one (event with travel time, task, birthday,
Shabbat, zman reminder, learning, morning summary, Omer, Pesach preparation, Shema and Shacharit, Erev Shabbat checklist,
backup, Kiddush Levana, challah), then turns each switch off in turn and checks that exactly that type disappears and
nothing else changes; the master switch removes everything; defaults schedule no prayer or zman reminders.
Rescheduling is serialised so two overlapping runs cannot leave notifications from an outdated plan behind.

## Location (`tests/location.test.ts`)
Native path (mocked @capacitor/geolocation): quick cached fix → high-accuracy fallback, denied permission (no request),
location services off (no retry), approximate-only permission accepted, caching and one shared request for concurrent
callers; web path with the same fallback; GPS fix near a city → "my location (near …)" with that city's candle-lighting
minutes. UI: automatic GPS failure on launch shows no error pop-up; the "location check" button reports the reason.

## v1.4.23 – faster place searches (`tests/places.test.ts`, `scripts/ui-places.mjs`)
Unit: every selector starts with an indexed tag (no regex-only scans), one combined query for all tabs with per-kind radius,
splitting the combined answer by kind and radius, hedged requests (slow server overtaken after 3.5 s; HTTP error and
Overpass "runtime error" remarks move on at once), device cache keyed by ~1 km cell + kind + radius.
UI: near-me needs exactly one Overpass request; switching tabs makes no new request; a second visit shows the list from
the cache instantly with "נשמר לפני 2 שע׳" and no refetch while fresh; kelim results do not leak into other tabs.

## v1.4.24 – real-server check, on-device dataset
- `tests/overpassSyntax.test.ts`: strict parser for the Overpass QL subset the app sends; every query (each kind, near
  and area, combined) must parse. Catches the bug found on 29.10.2026: `חב"ד` inside a quoted string made every
  combined query a parse error on the real server (mocks did not notice). Strings are now escaped with `qs()`.
- `.github/workflows/live-check.yml` + `tests-live/overpass.live.ts`: the real queries against the real public
  servers (status, time, counts per kind), results published as a workflow annotation. First run: overpass-api.de
  502 "at capacity", mirrors timed out at 60 s, a simple synagogue query took 33 s → live search can't be made fast
  from the client side; hence the dataset.
- `tests/placesData.test.ts`: pack/unpack, real-distance radius, country bounding box incl. the antimeridian.
- `scripts/ui-places.mjs`: with the dataset served, every tab and a country search show results with zero Overpass
  requests; "רענון מהשרת" makes a live request and labels the list.

## v1.5 – places: sources, pin, search; special dates on both calendars
- `scripts/ui-places.mjs` (every outside service mocked): both on-device datasets merged (one card, two source badges),
  nusach chips, automatic radius (grows until 5 results, then the smallest radius holding them), kosher food/shop
  chips and "כשר בלבד" badge, fixed radius, country search chosen automatically with "כל המדינה", a second search
  shows its choices at once (bug), radius control after a place search (bug), back to my location, long press on the
  map, "חפש באזור הזה" after dragging, live OSM + Google + Foursquare merged with badges and correct request headers
  (X-Goog-Api-Key/FieldMask + circle bias; Bearer + X-Places-Api-Version 2025-06-17), rejected key message.
- `tests/anniversary.test.ts`: basis "both" – both dates each year, labelled, same day once, yahrzeit not in the year
  of death. `scripts/ui-smoke.mjs`: the "שניהם" option in the editor.
- Overture extraction (`scripts/places-data/overture.py`) runs in CI only (S3 not reachable here); first run:
  release 2026-10-21.0, 20,420 candidates, top categories jewish_place_of_worship 8476, kosher_restaurant 1488,
  kosher_grocery_store 105.

## v1.5.x – suspect hits, map looks
- `tests/placeSources.test.ts`: Foursquare/Google hits confirmed by category/type or name, otherwise suspect;
  "kosher-style" suspect; a suspect hit confirmed by another source is not suspect; on-device reasons.
- `tests/placesData.test.ts`: merge keeps two different places 30 m apart separate; same place in Hebrew/English merges.
- `tests/mapStyles.test.ts`: labels Hebrew → English → local; house numbers untouched; labels-only style for satellite.
- `scripts/ui-places.mjs`: vector map drawn (WebGL canvas) by default; layer menu: local-names raster (with blocked
  OSM → Esri fallback), satellite, satellite + names, terrain; language choice only where relevant; markers survive
  switching; suspect card highlighted with reason, "הסתר חשודים" chip. `ui-views` caught a race (vector layer added
  after the map closed) – fixed.
- `tests-live/overpass.live.ts`: OpenFreeMap style/TileJSON (checks name:he), Esri imagery and OpenTopoMap tiles.

## v1.5 – Jewish & general calendar upgrades (`scripts/ui-v2.mjs` + unit tests)
- `tests/zmanEvents.test.ts`: daily event 15 min before sunset – start follows sunset (Nov vs Dec differ), duration
  kept, rounding, a moved occurrence keeps its time, reminders use the zman time.
- `tests/quickAdd.test.ts`: "רבע שעה לפני השקיעה", "20 דקות אחרי צאת הכוכבים", "בשקיעה", holidays, Rosh Chodesh
  (named month, first day after a 30-day month) – expected dates computed with @hebcal/core.
- `tests/seasonal.test.ts`: Israel / NY, Ashkenaz / Sephard; 4/5 December rule; Chol HaMoed counts; Yizkor days.
- `tests/newReminders.test.ts`: all off → nothing; shul times; meat→dairy; seasonal gated.
- `tests/trip.test.ts`, `tests/merge.test.ts`, `tests/texts.test.ts`, contact-date parsing in `tests/placesData.test.ts`.
- `scripts/ui-v2.mjs`: every new screen end to end (Sefaria mocked). `ui-views` now covers the new routes.
- `tests-live/services.live.ts` (CI): real Sefaria v3 texts and OSRM route formats.
- Native code (status notification receiver, contacts birthdays) is compiled in CI; it cannot run in this environment –
  verify on the phone.

## v1.5.x – sharing (`src/services/exportDoc.ts`, `src/ui/ShareMenu.tsx`)
One share menu (WhatsApp, PDF, Excel, Word, other) on: Shabbat/holiday planner, trip, places list, zmanim, holidays,
tasks, Shabbat times. `scripts/ui-v2.mjs` downloads the planner as xlsx/docx/pdf and checks them: xlsx – 4 sheets named
in Hebrew, rightToLeft="1", Hebrew strings; docx – bidi paragraphs, rtl runs, bidiVisual tables; pdf – rendered with
pdftoppm (Hebrew shaped correctly). WhatsApp opens wa.me with the formatted text. `tests/exportDoc.test.ts` – text form.

## v1.5.x – dates without the year (`src/engine/datePick.ts`)
Hebrew date picker: year as a Hebrew year, a Gregorian year, or "years passed" (birthdays, anniversaries, yahrzeits,
lifecycle calculator); Gregorian day + month + years passed; editable "age today" field on special dates.
- `tests/datePick.test.ts`: 15 Shevat 1974 = 7 Feb 1974; Tevet days that fall twice / never in one civil year
  (10 Tevet 1990 → 7 Jan and 27 Dec); Adar II / day-30 adaptation flagged; years-passed round-trips through `ageOn`
  for ages 0–100 on a spread of dates; 29 Feb; after-sunset storage. Expected values computed with @hebcal/core.
- `scripts/ui-datepick.mjs`: each mode end to end on the birthday editor (fixed clock 13 Nov 2026 = 3 Kislev 5787).

## v1.6 – upgrade package (`scripts/ui-upgrades.mjs`, `scripts/ui-a11y.mjs` + unit tests)
- **CI:** `.github/workflows/ui-tests.yml` runs the unit tests (2 time zones) and every `scripts/ui-*.mjs` on each push;
  a summary annotation lists each script with its time; screenshots are uploaded as an artifact.
- `tests/holyCheck.test.ts`: Shabbat / Yom Tov conflicts (inside, runs into, within the hour, all-day), RH+Shabbat window,
  diaspora second day, Chol HaMoed not flagged – in Jerusalem, New York and Auckland device time zones.
- `tests/weather.test.ts` + live (`tests-live/services.live.ts`): Open-Meteo format, place time zone, units.
- `tests/inserts.test.ts`: day classification cross-checked against @hebcal/core flags for every day of 5786–5788 (Israel
  and diaspora); rain season (Israel 7 Cheshvan, abroad 4/5 Dec), Aseret Yemei Teshuva, Aneinu/Nachem, Purim in a walled city.
- `tests/prayerTexts.test.ts`: highlighting on the REAL Sefaria Birkat HaMazon paragraphs of all three nusachim
  (fixtures captured live by `tests-live/discover.live.ts`); "if you forgot" sections never highlighted.
- `tests/groupSplit.test.ts`: Mishnah dataset (63 tractates, 524 chapters, 4187 mishnayot, no empty chapter), Psalms
  2527 verses (119 = 176); balanced contiguous division; zero-weight edge case; name letters incl. final letters.
- `tests/placeMarks.test.ts`, `tests/more.test.ts`, `tests/update.test.ts`.
- `scripts/ui-upgrades.mjs`: every new screen end to end (Sefaria and Open-Meteo mocked), PDF calendar checked with
  pdf-lib (3 pages, A4 landscape), privacy lock (code never stored in clear), undo, what's new, empty states.
- `scripts/ui-a11y.mjs`: axe-core WCAG 2.1 A/AA on 26 screens in light and dark theme – no serious/critical issue.
- Native (Quick Settings tile, BiometricPrompt lock) is compiled in CI; it cannot run here – verify on the phone.
- Start-up: main bundle 720 KB → 292 KB (screens code-split, preloaded when idle); JS parsed before the first screen
  1184 KB → 956 KB (the rest is the Hebrew calendar library and the learning engine the home screen uses).

## Event attachments (`scripts/ui-attachments.mjs`, `tests/attachments.test.ts`)
IndexedDB upgraded to v2 (`files` store, base64 rows so backups/merges carry them). End to end in Chrome: attach a real PDF
and PNG, thumbnail, save, 📎 in the agenda, open (PDF bytes and type checked), reload, remove one, backup JSON contains the
file, start-up clean-up removes an orphan and keeps referenced files. Native "open with the phone's viewer"
(`WidgetBridge.openFile`, FileProvider) is compiled in CI only – verify on the phone.

## Event length, repeating events, device calendar
- `tests/eventEdit.test.ts` – length kept when the start or zman changes, 00:00 end, one / following / all edits, what is
  written to external calendars; `tests/deviceRoundTrip.test.ts` – save and sync over and over, and an edit during a write.
- `scripts/ui-events.mjs` – the same through the screens, the unsaved-changes question, the clean-up screen, and a typed
  field staying in view when half of a small screen is taken.
- `scripts/ui-insets.mjs` – every screen and sheet in five sizes (large text, 320 px, landscape, tablet) with simulated
  system bars. CI runs one size; run it by hand for all.

## Real Android (`.github/workflows/emulator.yml`, `scripts/emu/emu.mjs`)
On demand: "Run workflow" or `[emulator]` in a commit message. A full run is about 90 runner minutes.
- Android 17 (web view 145, page behind the bars) and Android 14 (web view 113, page between the bars).
- Taps every text field with the real keyboard open; checks both scroll ends against the real clock and navigation bars;
  writes to the real calendar store, for a synced-type and a phone-only calendar.
- Stock Android – not Samsung One UI. No real Google account: the server side of the sync is simulated.
- Report and screenshots: pre-release `emulator-results`.

## Places map keeps its view (`scripts/ui-places.mjs`)
Pins are redrawn without moving the map. The map is re-framed only for a new search, or while results still arrive and the
user has not touched it. Checked by real taps for two kinds of places: same zoom and position after tapping a pin, a star,
typing and opening the sources; the chosen place is first in the list; "my location" still moves the map.

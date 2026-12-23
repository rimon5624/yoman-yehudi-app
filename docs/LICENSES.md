# Third-party libraries and licenses

Versions are pinned in `package-lock.json`. Runtime dependencies (bundled into the app):

| Library | Version | License | Purpose |
|---|---|---|---|
| @hebcal/core | 6.14.6 | GPL-2.0-or-later | Hebrew calendar, holidays, parsha, candle-lighting/havdalah |
| @hebcal/hdate | 0.23.1 | GPL-2.0-or-later | Hebrew dates, birthday/yahrzeit rules |
| @hebcal/learning | 6.13.0 | BSD-2-Clause | Daily learning schedules |
| @hebcal/leyning | 10.1.0 | BSD-2-Clause | Haftarot |
| kosher-zmanim | 0.9.0 | LGPL-3.0 | Zmanim (TypeScript port of KosherJava) |
| luxon (via kosher-zmanim) | 1.28.1 | MIT | Time zones for zmanim |
| big.js (via kosher-zmanim) | 6.x | MIT | Decimal math |
| geomagnetism | 0.2.0 | Apache-2.0 | World Magnetic Model (WMM-2025 coefficients, NOAA/NGA – public domain) |
| world-atlas | 2.0.2 | ISC | Natural Earth 1:50m land (public domain data) for the compass map |
| topojson-client | 3.1.0 | ISC | TopoJSON decoding |
| preact | 11.0.2 | MIT | UI |
| @preact/signals | 2.11.3 | MIT | State |
| idb | 8.0.4 | ISC | IndexedDB wrapper |
| @capacitor/core, app, filesystem, haptics, local-notifications, preferences, share | 8.x | MIT | Android shell and native APIs |
| @capacitor/android | 8.5.3 | MIT | Android runtime |
| @ebarooni/capacitor-calendar | 8.10.0 | MIT | Android CalendarContract access |
| AndroidX libraries (via Capacitor) | see android/variables.gradle | Apache-2.0 | Android support |
| Material Icons (SVG paths) | – | Apache-2.0 | Icons |

- leaflet 1.9.4 – BSD-2-Clause (map in "Jewish places").
- Map data and places: © OpenStreetMap contributors, Open Database License (ODbL) – fetched at runtime from the Overpass
  API and Nominatim (not bundled); attribution is shown on the map and in the screen.
- Map tiles: OpenStreetMap standard tiles (tile.openstreetmap.org, © OpenStreetMap contributors, subject to the OSM tile
  usage policy) with automatic fallback to Esri World Street Map tiles (© Esri) – loaded at runtime with attribution;
  no API key. (CARTO tiles were dropped because they require an API key for apps.)

Build/test only (not shipped): vite, @preact/preset-vite, typescript, vitest, puppeteer-core, @capacitor/cli – MIT / Apache-2.0.

## Licensing consequence
Because the app bundles GPL-2.0-or-later code (Hebcal), the app as distributed must be offered under a GPL-compatible
license with source available to recipients. This project is therefore licensed **GPL-2.0-or-later** (see package.json).
kosher-zmanim (LGPL-3.0) is compatible when combined with GPL-3.0-or-later; distributing under "GPL-2.0-or-later"
allows recipients to use GPL-3.0, satisfying LGPL-3.0.

## Content
- Learning texts are generally **not** copied into the app; links go to Sefaria (texts under various open licenses, as stated per text on Sefaria).
- Exception – the azkara order (src/engine/tehillimText.ts) bundles Psalms 16, 17, 33, 72, 91, 104, 119 and 130 from the
  Westminster Leningrad Codex (public domain), taken from the Open Scriptures Hebrew Bible:
  "Original work of the Open Scriptures Hebrew Bible available at https://github.com/openscriptures/morphhb" (CC BY 4.0).
  Changes: cantillation and meteg removed, ketiv/qere given in the qere form, morphology markup removed.
- El Malei Rachamim, Kaddish and the Omer liturgy are traditional public-domain liturgy, typed for this project.
- Holiday explanations in the app were written for this project.

## Places dataset (`public/places-data.json`)
Extracted from OpenStreetMap, © OpenStreetMap contributors, available under the Open Database License (ODbL 1.0,
https://opendatacommons.org/licenses/odbl/). The extracted dataset is itself made available under the ODbL; the app
shows the attribution on the places screen.

## Overture Maps places (`public/places-overture.json`)
Extracted from the Overture Maps Foundation places theme (release noted in the file), licensed CDLA-Permissive-2.0
(https://cdla.dev/permissive-2-0/); upstream sources include Meta and Microsoft. Attribution: "© Overture Maps Foundation".

## Google Places / Foursquare (optional, user's own API key)
Queried live only when the user enters a key. Google results are kept in memory for the session only and shown with
Google attribution; Foursquare results with Foursquare attribution. No data from these services is bundled.

## Map tiles
OpenFreeMap (https://openfreemap.org, OpenMapTiles schema, © OpenStreetMap contributors); Esri World Street Map and
World Imagery (© Esri, Maxar, Earthstar Geographics); OpenTopoMap (CC-BY-SA). Rendering: MapLibre GL JS (BSD-3-Clause),
@maplibre/maplibre-gl-leaflet (ISC), Leaflet (BSD-2-Clause). Attribution is shown on the map.

## Export libraries
pdf-lib (MIT), docx (MIT), write-excel-file (MIT) – loaded only when sharing. Sefaria texts keep their own licenses
(e.g. William Davidson Talmud CC-BY-NC, Torat Emet public domain); the source and license are shown under each text.

## Weather – Open-Meteo
Daily forecasts from https://open-meteo.com (free API for non-commercial use, no key; data CC BY 4.0, based on national
weather services). Attribution "תחזית: Open-Meteo.com (CC BY 4.0)" is shown under every forecast. Fair-use limits:
< 10,000 calls/day; the app caches each place for 3 hours.

## Prayer texts and Mishnah data (Sefaria)
Birkat HaMazon, Me'ein Shalosh, Asher Yatzar and the bedtime Shema are loaded from Sefaria when opened:
Siddur Ashkenaz / Sefard – "The Metsudah siddur, 1981" (CC-BY); Siddur Edot HaMizrach – "Shaliehsaboo Edition" (CC0);
Me'ein Shalosh (Ashkenaz) – Daat Siddur (public domain); Sefard – Torat Emet 357 (public domain). Source and license are
shown under each text. public/mishnah-data.json (chapter sizes and the first letter of each mishnah – no text) is built
from Torat Emet 357 (public domain); Psalms verse counts from "Miqra according to the Masorah" (CC-BY-SA).

## Test-only tools
axe-core (MPL-2.0) – accessibility checks in the UI test suite; not part of the app.

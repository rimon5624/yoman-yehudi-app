# Releasing and future versions

## Versioning
CI sets `versionCode = run number + 75` and `versionName = <major.minor>.<versionCode>` (see `android/app/build.gradle`).
Every successful build of `main` is published as the latest release; other branches do not publish.
Bump `version` in `package.json` for the in-app "About" version.

## Signing
- **Debug APK**: signed with `android/app/debug.keystore` (standard public `android` passwords, intentionally committed so
  that every CI debug build installs as an update over the previous one). Not for public distribution.
- **Release APK**: signed only when these repository secrets exist (GitHub → Settings → Secrets and variables → Actions):
  `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.
  Create a keystore once (keep it forever – losing it means users can't update):
  ```bash
  keytool -genkeypair -v -keystore yoman-release.jks -alias yoman -keyalg RSA -keysize 4096 -validity 10000
  base64 -w0 yoman-release.jks   # → value of ANDROID_KEYSTORE_BASE64
  ```
  Never commit the release keystore (`*.jks` is git-ignored).

## Making a change
1. `npm ci`, edit code, `npm test`, `npm run build`, `npx vite preview & node scripts/ui-smoke.mjs out/`.
2. If native config/plugins changed: `npx cap sync android`.
3. Commit + push to `main` → CI builds APKs and publishes a prerelease.

## Updating dependencies
`npm outdated` → `npm update` (or edit versions) → run unit + UI tests → push. For Capacitor major upgrades follow
the official migration guide and re-run `npx cap sync android`. Update `geomagnetism` when WMM-2030 is released
(valid model ends 31 Dec 2029).

## Database migrations
Bump `DB_VERSION` in `src/data/db.ts`; add an `if (oldVersion < N)` block in `upgrade()`; transform rows in place.
Never delete object stores. Settings are deep-merged with defaults on load.

## Publishing to Google Play (optional, future)
Build an AAB (`./gradlew bundleRelease`) signed with the release key, create a Play Console app, fill in the data-safety
form according to docs/PRIVACY.he.md (no data collected/shared), and justify the SCHEDULE_EXACT_ALARM permission
(calendar/reminder app – permitted use case).

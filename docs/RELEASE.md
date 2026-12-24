# Peach Music — Android release build

This guide is for a host machine with **Flutter** (3.24 or newer), **Dart** and the **Android SDK**.
This VM has no Flutter or Android SDK, so the steps below were not run here.
The Android host project, icon and splash files are already in `app/` and `app/android/`.

## 1. Check the code

```bash
cd app
flutter pub get
flutter analyze
flutter test
```

The unit and widget tests cover the theme, router, auth, models, repositories, search
debounce, recording key vectors (shared with the worker), playback controller, library
rules, downloads and home sections.

## 2. Icon and splash (optional regeneration)

The repository already contains the generated assets:

- `app/assets/icon/icon.png` — 1024×1024 peach mark on `#101014`
- `app/assets/icon/icon_foreground.png` — adaptive foreground
- `app/assets/icon/splash_logo.png` — splash mark
- `app/android/app/src/main/res/mipmap-*/ic_launcher*.png`
- `app/android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml`
- `app/android/app/src/main/res/drawable-nodpi/splash_logo.png`

To regenerate with the Flutter tools after changing the mark:

```bash
cd app
dart run flutter_launcher_icons
dart run flutter_native_splash:create
```

Both tools are configured in `app/pubspec.yaml`.

## 3. Release keystore

Create the keystore once and keep it outside the repository:

```bash
keytool -genkeypair -v \
  -keystore ~/keys/peach-release.jks \
  -keyalg RSA -keysize 2048 -validity 10000 \
  -alias peach-release
```

Copy `app/android/key.properties.example` to `app/android/key.properties` and fill in
the real values:

```properties
storePassword=<keystore password>
keyPassword=<key password>
keyAlias=peach-release
storeFile=/absolute/path/to/peach-release.jks
```

`app/android/key.properties`, `*.jks` and `*.keystore` are git-ignored. Never commit them.
Never put Supabase keys, R2 keys, the service role key or the Audius API key in this
repository or in the APK.

## 4. Build the APK

The app reads only two build-time values (`SUPABASE_URL`, `SUPABASE_ANON_KEY`), passed
with `--dart-define`. Optional: `--dart-define=ACQUISITION_PROVIDER=audius` turns on the
"Find this track" flow for missing songs.

```bash
cd app
flutter build apk --release \
  --dart-define=SUPABASE_URL=https://<project-ref>.supabase.co \
  --dart-define=SUPABASE_ANON_KEY=<anon-key>
```

The APK lands at:

```
app/build/app/outputs/flutter-apk/app-release.apk
```

Install it on a device or emulator:

```bash
adb install -r app/build/app/outputs/flutter-apk/app-release.apk
```

## 5. Signing behaviour

`app/android/app/build.gradle` reads `app/android/key.properties` when it exists and
uses that keystore for the release build. Without the file, a release build falls back
to the debug signing config so the build still works for local tests. A Play Store
upload needs the real release keystore.

## 6. Permissions

`app/android/app/src/main/AndroidManifest.xml` declares:

- `INTERNET`
- `WAKE_LOCK`
- `FOREGROUND_SERVICE`
- `FOREGROUND_SERVICE_MEDIA_PLAYBACK`
- `POST_NOTIFICATIONS`

No storage permission is needed: downloads live in the app-private documents folder.

## 7. Before release

- Apply migrations 000001–000006 to the Supabase project.
- Deploy the `playback-url` and `request-acquisition` Edge Functions.
- Set the worker secrets (`SUPABASE_SERVICE_ROLE_KEY`, `R2_*`, `AUDIUS_API_KEY`) on the
  worker host, not in the app.
- Run the manual R2 check in `docs/SETUP.md` section 7.
- Run the demo in `docs/MVP_DEMO.md`.

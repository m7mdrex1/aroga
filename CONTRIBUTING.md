# Contributing to Aroga

Open an issue for a reproducible bug or a proposed feature. Include the Aroga version, platform, and steps to reproduce. Use sample data and remove notes, backups, and credentials from attachments. For security issues, follow [SECURITY.md](SECURITY.md).

Work from a branch and open a focused pull request. Keep the Windows and Android UI in the shared `app/www` directory, preserve the backup format, and describe which checks you ran.

## Prerequisites

- Both platforms: Node.js 26 and npm.
- Android: JDK 21, Android SDK platform 36, and Platform Tools. Set `JAVA_HOME` and `ANDROID_HOME`.
- Windows: Rust stable with the MSVC toolchain, Visual Studio C++ Build Tools with a Windows SDK, and WebView2 Runtime.

## Build locally

From the repository root, prepare the Worker bundled in the app:

```sh
node tools/prepare-inbox.mjs
```

For Android, run:

```powershell
cd app
npm ci
npm run apk
```

The debug APK is at `app/android/app/build/outputs/apk/debug/app-debug.apk`. On Linux and macOS, use `npm run sync` from `app`, then run `bash gradlew assembleDebug` from `app/android`.

For Windows, run:

```powershell
cd desktop
npm ci
npm run tauri -- build -- --locked
```

The NSIS installer is under `desktop/src-tauri/target/release/bundle/nsis/`. These development builds use local signing or unsigned packaging. Official installers and update manifests use maintainer signing keys and are published through the [release workflow](tools/README.md#publishing-app-updates). Use a separate test device or Android emulator for debug APKs to avoid a signing mismatch with an official installation.

## Test

From the repository root:

```sh
node --test updates/test/settings.test.mjs
npm --prefix cloud ci
npm --prefix cloud test
```

For visual changes, use `npx --yes http-server app/www -p 5173 -c-1` for a browser preview. Use the native builds for notifications, file dialogs, and OS integrations. See the [installed-app checklist](tools/MANUAL-TESTS.ar.md).

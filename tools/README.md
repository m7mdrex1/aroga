# Aroga tools

Double-click any `.bat` file.

| Tool | What it does |
|---|---|
| `check-phone.bat` | Checks that your phone is connected and ready |
| `install-on-phone.bat` | Installs the current APK from `releases/` and opens it (keeps your notes) |
| `wifi-connect.bat` | Connects to your phone over Wi-Fi instead of a cable |
| `build-apk.bat` | Builds a new APK into `releases\v<version>\` |
| `build-desktop.bat` | Builds the Windows x64 installer from the shared web files into the current release folder |
| `backup-from-phone.bat` | Copies your Aroga backups from the phone to `backups\` |
| `phone-logs.bat` | Shows live error messages from the app on the phone |
| `preview-on-pc.bat` | Opens the app in your PC browser for quick testing |
| `archive-current.bat` | Saves the web app and handoff to a dated folder in `archive/snapshots/` |

The phone tools use `%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe`, installed through the Android SDK.

## Windows build

Install the Rust stable MSVC toolchain, Visual Studio C++ Build Tools with the Windows SDK, Node/npm and the WebView2 Runtime. Run `tools\build-desktop.bat` from any directory. The NSIS installer uses the current user's account. Test native notifications on the installed app.

The build scripts package the Inbox Worker directly from `cloud/src/index.js`. The Inbox wizard starts on Windows and prompts the user to pair a phone after setup. To enable Cloudflare browser sign-in, set the registered public client ID in `AROGA_CLOUDFLARE_CLIENT_ID` before building. See [the Inbox deployment guide](../cloud/README.md) and [the installed-app checklist](MANUAL-TESTS.ar.md).

From v1.10.10, select **Inbox → Connect your phone** on Windows, then **Inbox → Scan QR code** on Android. After scanning, Aroga connects automatically and restores the shared workspace if Page sync has synced on Windows. Keep the QR private. The pairing code works once and expires after five minutes. Android uses the on-device Google Code Scanner from Google Play services.

From v1.9.7, tap an Inbox item to preview an image or PDF, open it in another app, or save a copy. Android also offers **Save to Gallery** for pictures. These changes work with the existing Inbox Worker.

From v1.10.0, **Settings → Page sync** shares an encrypted workspace over the connected Inbox Worker. Existing deployments need the one-time Worker code update shown in Settings to use page sync and live Inbox arrival. See [Page sync and live Inbox](../cloud/README.md#page-sync-and-live-inbox).

## Publishing app updates

The public release repository is `m7mdrex1/aroga-releases`. The stable feed is its latest release's `latest.json`. Keep that repository for public release files. App users do not need GitHub accounts.

1. Update the version on both platforms and increment Android's build number.
2. Run `tools\build-desktop.bat` with the existing Tauri signing key available. The script uses `%LOCALAPPDATA%\ArogaSigning\windows-updater.key` on the release PC, or the key set in `TAURI_SIGNING_PRIVATE_KEY`. An encrypted key also requires `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. The private key must match the public key in the installed Windows app.
3. Run `tools\build-apk.bat <version> release` with the original Android signing key available in the release user's Android keystore. This builds a non-debuggable APK with the signing identity of earlier Aroga installations.
4. Run `pwsh -File tools/publish-release.ps1 -Version <version> -NotesFile <notes.md>` to validate both packages and generate `latest.json`. For every new version, run the command with `-Publish` after verification. The script uploads the installers and manifest to a draft and then makes the release public.
5. Verify that GitHub lists the new version as the latest public release and serves both installers and `latest.json`.

Back up the two private signing keys securely. The release repository receives the installers and update metadata only. Older apps need a one-time in-place install of an updater-enabled release. Later updates are available under **Settings → App updates → Check for updates** and Android asks the user to confirm installation.

## First-time phone setup (one time only)
1. On the phone: **Settings → About phone** → tap **Build number** 7 times (developer mode turns on).
2. **Settings → System → Developer options** → turn on **USB debugging**.
3. Connect the phone with a USB cable, unlock it, and tap **Allow** on the "Allow USB debugging?" popup (tick "Always allow").
4. Run `check-phone.bat`; it should say `device`.

**No cable?** You can also send the APK from `releases\` to the phone (Telegram, Drive, WhatsApp to yourself), open it, and allow "Install unknown apps".

## Usual workflow
1. Read `HANDOFF.md` and change the code in `app\www`. Run `archive-current.bat` before a large change.
2. `preview-on-pc.bat` to check it.
3. Run `build-apk.bat <version>` to build the APK.
4. Run `install-on-phone.bat` to put it on the phone.
5. After verifying the new APK, move the previous version folder to `archive/releases/`.

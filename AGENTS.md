# AGENTS.md — Aroga

Aroga is a local-first organizer for Android and Windows.
Plain HTML/CSS/JS inside Capacitor 8 and Tauri 2.

## First steps in every session
1. Read `HANDOFF.md` fully before changing anything. It has the architecture, feature list, helper names and changelog.
2. Read `tools/README.md` for the build/install scripts.
3. Read `LEGAL-CHECK.md` before touching branding, colors, names or placeholder text.

## Where the code is
- The app is in `app/www/`: `index.html` (layout), `style.css` (all styling, theme tokens at the top), `app.js` (all logic, one file, sections marked with `// ----------`), `emoji.json`.
- `app/android/` contains the Capacitor project and native Aroga code. `app/www/` is the source for the generated Android web assets.
- `branding/` contains the source SVGs. `app/assets/` contains the Android launcher and splash inputs.
- `releases/` contains local installers. Older builds and snapshots can be kept in the Git-ignored archive.
- Do not add a framework or a bundler.

## Rules
- Never use `page.blocks.indexOf(b)` directly. Blocks can nest (toggle has `children`). Use the helpers `walk`, `allBlocks(page)`, `listOf(page, block)`, `parentOf`, `addAfter`, `removeBlock`.
- Render any page icon with `ico(page)`.
- Moving pages must go through `movePage` so the parent's page-link blocks stay in sync.
- Logo and palette are the owner's chosen identity: black rounded square (#191919), white "A", blue (#2383E2) check mark, black dark theme, blue accent. Do not change them without asking the owner.
- No purple anywhere. Score colors: red < orange < blue < green.
- Do not mention Notion or use its logo anywhere in the app (see LEGAL-CHECK.md).
- Respect reduced-motion for any animation.
- Before big changes, run `tools\archive-current.bat` to save a dated snapshot in `archive\snapshots\`.
- Data lives on the phone in IndexedDB (DB `aroga`, key `state`). Do not break the data format; import must validate before replacing saved data.

## Preview and build (Windows)
- Preview on PC: `tools\preview-on-pc.bat`, or run `npx -y http-server app/www -p 5173 -c-1` and open http://localhost:5173
- Build APK: `tools\build-apk.bat <version>` → `releases\v<version>\Aroga-v<version>.apk`
- Install on phone: `tools\install-on-phone.bat` (USB debugging on, or `tools\wifi-connect.bat` first)
- See [CONTRIBUTING.md](CONTRIBUTING.md) for build prerequisites and tests.

## Every release
- Whenever a change produces a new Aroga version, publish that version to the public GitHub Releases channel at `m7mdrex1/aroga-releases` as part of the same task. The owner has authorized routine release publishing. Follow [the release workflow](tools/README.md#publishing-app-updates) and verify that the latest public release serves `latest.json` and both signed installers. Report any verification or publishing blocker.
- Bump the version text in Settings (`Aroga vX.Y.Z` in `app.js`).
- Bump `versionCode` (must go up so the phone accepts the update) and `versionName` in `app/android/app/build.gradle`.
- Add an entry to the Changelog in `HANDOFF.md` and update the "Current version" line.
- After verifying the new APK, move the previous version folder from `releases/` to `archive/releases/`.
- Updating with a newer APK keeps user data (same debug signing key on this PC). Uninstalling deletes data.

## Communication
- The owner is an Arabic speaker; reply in Arabic unless asked otherwise.

## Publication
- Source code lives at `m7mdrex1/aroga`. The signed update channel stays at `m7mdrex1/aroga-releases`. Keep secrets, workspaces and local build artifacts out of the public repository.

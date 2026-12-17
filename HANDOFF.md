# Aroga — Handoff

Architecture, behavior and release history for Aroga contributors.

## What it is
**Aroga** is a personal organizer for **Android and Windows**.
Current version: **v1.10.10** (2026-12-18), Android build **40**.

v1.6.0 adds per-row options while editing, daily task history under To-do Today, and /movie poster lookup with personal ratings.

Daily entries now use the full block editor and migrate existing checklists when opened.

Daily tasks support pinning with an inclusive end date and per-day completion history.

Open tasks in past daily lists move to the current device date when the app opens or the date rolls over. The task keeps its block ID, reminder, assignment and original list date (`dailyOrigin`). Completed tasks and daily pins keep their own history. The sidebar's slider button controls which shortcuts appear. College holds a weekly class schedule and dated assignments and exams. Its data is included in undo, version history and exported backups.

## Folder layout
```
aroga/
├── HANDOFF.md        ← this file
├── tools\            ← double-click scripts: build, install on phone, backups, logs (see tools\README.md)
├── branding\         ← source SVGs for the logo and its foreground
├── app\              ← shared frontend and Capacitor Android project
│   ├── www\          ← the actual app (edit these)
│   │   ├── index.html   layout (sidebar, topbar, popups)
│   │   ├── style.css    all styling, light/dark theme tokens at the top
│   │   ├── app.js       all logic (one file, sections marked with // ---------- )
│   │   ├── platform.js  shared adapter for Android, Windows and browser preview
│   │   ├── inbox.js     shared Inbox UI, polling and resumable upload queue
│   │   ├── inbox-setup.js   Cloudflare sign-in and setup for the shared Inbox
│   │   ├── workspace-sync.js   Encrypted workspace sync, offline edits and conflict recovery
│   │   ├── vendor/     Project Nayuki QR Code generator (MIT) and Mozilla PDF.js (Apache-2.0)
│   │   ├── emoji.json   1,906 emoji with names (built from npm emojibase-data)
│   │   └── icon.png     web and sidebar icon
│   ├── assets\       ← PNG inputs for the Android launcher and splash screen
│   ├── android\      ← Capacitor project, including Aroga's native Java code
│   ├── capacitor.config.json   appId com.aroga.app, appName Aroga
│   └── package.json
├── desktop\          ← Tauri 2 and Rust. Packages app\www directly
├── cloud\            ← Wrangler configuration, private R2 Inbox Worker and tests
├── archive\          ← previous releases, source snapshots and retired files
└── releases\v1.10.10\  ← Android APK and signed Windows setup executable
```

Local snapshots and installers are ignored by Git. Public installers are available on the [releases channel](https://github.com/m7mdrex1/aroga-releases/releases).

## Tech stack
- Plain HTML/CSS/JS inside **Capacitor 8** on Android and **Tauri 2 / WebView2** on Windows. Both consume `app/www`.
- Notes live in **IndexedDB** on each device (key `state` in DB `aroga`). Optional page sync keeps encrypted snapshots in the connected Inbox Worker's SQLite Durable Object. Existing JSON backups remain compatible and exclude both keys. Sidebar shortcuts are stored locally per device.
- Inbox transfers use a separate Worker, Durable Object and private R2 bucket. The transfer queue has a separate local store. The Inbox token is entered in Settings and stored with Android Keystore or Windows DPAPI. It is excluded from notes backups.
- Plugins: `@capacitor/local-notifications` (reminders), `@capacitor/app` (back button), `@capacitor/filesystem` (backup export).
- Build prerequisites and development commands are in [CONTRIBUTING.md](CONTRIBUTING.md).

## Features (v1.0.0)
- **Pages inside pages** (folders) in a sidebar tree; favorites; breadcrumbs; move page; duplicate; trash with restore.
- **Blocks**: text, H1–H3, to-do, bullet, numbered, toggle, quote, callout, divider, image, link, sub-page.
- **Slash commands** (`/`): all blocks + `/image`, `/link`, `/page`, `/remind`, `/today` (insert date).
- **Markdown shortcuts**: `# ` `## ` `### ` `[] ` `- ` `1. ` `> ` `---` `! ` (callout).
- **Reminders**: on to-dos, with quick picks and repeat daily/weekly → Android notifications; tapping one opens the page.
- **Today view**: overdue / today / upcoming / undated tasks / done.
- Search (Ctrl+K on PC), page icons (emoji), cover images, paste a URL → link block, paste an image → image block.
- Block menu (⋮): reminder, turn into, move up/down, duplicate, delete. Drag ⋮⋮ to reorder on PC.
- Light/dark/system theme; export backup to Documents / import backup (Settings).
- **Custom page icons** (`pickPageIcon` in app.js): tabs Emoji (categorized) / App logos (28 popular apps + search any website; logo fetched from Google favicon service and cached as data URL via CapacitorHttp) / Upload (center-cropped 256px square) / Remove. Stored as `page.iconImg`; render any page icon with `ico(page)`.
- **Assign to**: block menu (⋮ or long-press a block) → Assign to… → browse pages like folders (tap › to open, tap a name to assign, "Assign to <folder>" for the folder itself, breadcrumb + search) or create a page. Stored as `block.assign = pageId`. Orange chip `➜ <page>` on the block (tap to open); target page shows an orange "📌 Assigned here" box (tick tasks there too); sidebar shows an orange count badge.
- **Data model (v1.2)**: blocks can nest: a `toggle` has `children` (blocks). Use the helpers `walk`, `allBlocks(page)`, `listOf(page, block)`, `parentOf`, `addAfter`, `removeBlock`. Never use `page.blocks.indexOf(b)` directly.
- **Toggles**: any blocks and / commands inside. Enter at the end of a toggle title types inside; Enter or Backspace on an empty line inside moves it out.
- **Drag & drop** (`holdToDrag`, `attachBlockDrag`, `attachTreeDrag`): hold a block (~0.4 s) or drag its ⋮ to move it. Drop between blocks, into a toggle, or onto a page link (moves it into that page). Sidebar pages: drop on a page to put it inside, or above/below to reorder.
- **Moving pages** (`movePage`) keeps the parent's page-link blocks in sync; `renderPage` also adds missing links for sub-pages. Deleting a page-link block moves the page to trash.
- **Reminder picker** (`reminderSheet`): day/hour/minute wheels with a live "Reminds you in 5 hours" line, quick buttons and Once/Daily/Weekly.
- **Archive** (`page.archive` = [{at, path, block}]): checking a to-do asks "Move it to the archive?" (per page: ask / always / never, in ⋯). The archive groups by the heading/toggle path and can restore a task to its place. Opened from the 🗄 chip under the title or from ⋯.
- **Undo/redo** (`Hist`): ↶ ↷ in the top bar, Ctrl+Z / Ctrl+Y. Up to 80 snapshots; typing is grouped. Delete toasts have an Undo button.
- **Automatic backups**: snapshot `bk:<time>` in IndexedDB when the app goes to the background, or after 4 quiet minutes, at most every 1 hour (Settings can change it to 15m/30m/3h). Keeps 24 recent backups plus one per day for 30 days. Images are stored once (`img:<hash>`). Settings → Backups & data → Version history restores all pages; ⋯ → Page history restores one page. A daily JSON copy goes to the phone's Documents/Aroga/auto (last 7 days), which survives uninstalling.
- **Icon picker**: Emoji (search plus categories and recents), App logos, 📋 Paste (paste a copied image or image link), Upload.
- **College blocks (v1.3)**: `/grades` (also /degree, /marks, /درجات) adds a course card (`gradesCard`): course name, letter grade, a ring with % so far, earned/possible points, a stacked bar of the grade split, one row per exam (tap to enter a mark), and a 🎯 line: "To get A you need X of the remaining Y points". Data: `b.course`, `b.items[{name, score, max}]`, `b.target`. Presets: Quiz 10/Mid 30/Quiz 10/Final 50, etc. Letter scale A+ 95, A 90, B+ 85, B 80, C+ 75, C 70, D+ 65, D 60. `/score` adds a small inline rating pill right after the text (`b.rating = {v, max}`, `ratingPill`, `ratingSheet`), e.g. "Today's mood ● 9/10"; it works on any text block (⋮ → Add score). The course card is now simple and editable inline (`gradesCard`): type names, marks and max directly; × removes a row; ⋯ toggles %, letter and the target line, and sets the color, grade scale and template. `/scorecard` adds the old big result card (`scoreCard`) with a ring %, "9 out of 10", a color band and a letter. Data: `b.scoreTitle`, `b.score`, `b.max`. Slash search supports Arabic letters.
- Android back button closes popups → goes back → minimizes.
- Windows keeps reminders running while in the system tray. The Rust scheduler handles repeat dates and catches up after the process resumes. Windows system notification settings and sound volume apply. Settings include close to tray, launch with Windows and a local WAV alarm.
- Inbox sends files, folders, photos and text. It resumes interrupted multipart uploads, supports Android sharing and Windows file drops, and polls every 5–10 seconds while visible. A 9 GB cap reserves space for in-progress transfers. Items expire after 30 days by default. The in-app setup provisions the Worker and private R2 bucket. Windows shows a private QR code with a five-minute, single-use pairing code. Scanning it connects Android automatically and restores the shared workspace if Page sync is active and has synced on Windows. Manual pairing is also available. Google Play services may download the scanner module on first use.
- Tap an Inbox item to view images and PDFs up to 32 MiB or to see the actions for other files. Android supports Save to Gallery through MediaStore on Android 10 or newer, with the system file picker on earlier versions. PDF.js 6.5.438 and its preview resources are bundled locally.
- **Settings → Page sync** shares pages, nested blocks, To-do Today and College between devices. Start from the device with the intended workspace, then use its sync key to join on the other device. Local edits survive offline and sync when the connection returns. Independent edits merge with a shared revision. When edits overlap, Aroga keeps a recovery copy in Version history. The top bar shows sync state and the last save time. Device settings and custom alarm files remain local.
- A current Inbox Worker sends WebSocket signals when files arrive or pages change. Only events travel through the socket. The existing authenticated HTTP API transfers the data. Existing deployments can update the Worker code from Inbox settings using a temporary Cloudflare token. The Inbox list also has a manual Refresh action and polls while visible if the socket is unavailable.
- Settings → App updates → Check for updates checks the public GitHub release channel on demand. Windows uses Tauri's signed updater. Android validates the version, SHA-256 and installed signing identity before opening Android's installer. Both platforms wait for the user to select Install update.
- Settings opens a directory of pages for appearance, Inbox, backups, reminders, app updates, and help. Windows also has a page for startup and tray preferences.

## How to work on it
- Helper scripts are in `tools\` (see `tools\README.md`). Phone tools use ADB from the Android SDK's `platform-tools` directory.
- **Preview on PC**: `tools\preview-on-pc.bat` → http://localhost:5173 (reminders don't fire in browser except while the tab is open).
- **Build a new APK**: `tools\build-apk.bat 1.0.2` → `releases\v1.0.2\Aroga-v1.0.2.apk`.
- **Build Windows installer**: `tools\build-desktop.bat` → `releases\v1.10.10\Aroga-Setup-v1.10.10.exe`. Requires Rust MSVC, C++ Build Tools, Windows SDK, Node and WebView2.
- **Publish app updates**: follow [the release workflow](tools/README.md#publishing-app-updates). Install v1.9.3 in place once on older installations to get the in-app updater.
- **Inbox deployment and tests**: see [cloud/README.md](cloud/README.md). See [the manual checklist](tools/MANUAL-TESTS.ar.md) for the installed apps.
- **Install on phone**: `tools\install-on-phone.bat` (USB debugging on, or `tools\wifi-connect.bat` first).
- **Before big changes**: `tools\archive-current.bat` saves a dated snapshot in `archive\snapshots\`.
- **Change the icon**: edit `branding\logo.svg` / `logo-foreground.svg`, export PNGs into `app\assets\` (icon-only, icon-foreground, icon-background, splash), then in `app\` run `npx capacitor-assets generate --android`.
- Bump the version text in Settings (`Aroga v1.0.1` in `app.js`) and in `app/android/app/build.gradle` (`versionCode`/`versionName`) for each release — versionCode must go up so the phone accepts the update.

## Installing on the phone
Copy the APK to the phone (USB, Google Drive, Telegram…), open it, allow "Install unknown apps". Updating with a newer APK keeps your data (same debug signing key on this PC). Uninstalling deletes the data — export a backup first.

## Known limits / ideas for next versions
- The public sideloaded APK is a non-debuggable release build signed with the original local Android key so existing installations can update in place. A Play Store edition needs a separate store update workflow.
- Page sync accepts up to 24 MiB after compression and encryption and 128 MiB before compression. Larger workspaces stay on the device and can still be exported manually. Inbox has its own file limits and retention.
- No databases/tables/kanban views like Notion yet — good next feature.
- No rich text (bold/colors) inside a line; no indentation except toggles.

## Logo & palette
Black rounded square (#191919), white "A", blue (#2383E2) check mark — the owner's chosen identity, **don't change it without asking**. Black dark theme, blue accent. The UI color codes are slightly different from Notion's exact values (they look the same). See LEGAL-CHECK.md.

## Changelog
- **v1.10.10 (2026-12-18)** - Scan one QR code to reconnect Inbox and restore synced pages.
- **v1.10.9** - Open Inbox photo previews immediately from cached thumbnails and reuse recent downloads.
- **v1.10.8** - Show thumbnails of photos directly in the Inbox list.
- **v1.10.7 (2026-12-17)** - Improve Inbox selection and save multiple files to one Windows folder.
- **v1.10.6 (2026-12-17)** - Queue files as each becomes available and drag selected Inbox downloads into Windows folders.
- **v1.10.5 (2026-12-17)** - Upload Inbox batches concurrently and retry interrupted files independently.
- **v1.10.4 (2026-12-12)** - Detect writing direction automatically in page titles, notes, and tasks so mixed Arabic and English text reads in order.
- **v1.10.3 (2026-12-12)** - Keep multiline pasted text inside its editor block.
- **v1.10.2 (2026-12-11)** - Organize Inbox with a Send menu, search, filters, and date groups.
- **v1.10.1 (2026-12-11)** - Clear the shared Inbox after confirmation and refresh arrivals faster.
- **v1.10.0 (2026-12-11)** — Add encrypted page sync with offline edits, recovery copies, and a status indicator. Inbox now supports immediate arrival events and manual refresh.
- **v1.9.8 (2026-12-11)** — Show the Settings directory as a single vertical list on Windows and Android.
- **v1.9.7 (2026-12-11)** — Fix Android Inbox upload offsets and add tap-to-preview for images and PDFs, with Android Gallery saving and an app chooser.
- **v1.9.6 (2026-12-11)** — Add a Windows Inbox pairing QR code and an Android camera scanner that fills in the pairing code automatically.
- **v1.9.5 (2026-12-11)** — Rebuild Settings as a directory of focused pages with an explicit return path. Move Inbox connection and download preferences into its own page.
- **v1.9.4 (2026-12-11)** — Move the update check near the top of Settings and show Install update only when a release is available.
- **v1.9.3 (2026-12-11)** — Add signed in-app updates for Windows and Android and a release workflow on GitHub.
- **v1.9.2 (2026-12-11)** — Guide Inbox setup on Windows and hand off to a phone pairing flow after the desktop connection is verified.
- **v1.9.1 (2026-12-11)** — Add in-app Cloudflare provisioning and one-time Inbox device pairing. Browser sign-in requires a registered Cloudflare OAuth client ID at build time.
- **v1.9.0 (2026-12-10)** — Add the Windows installer, shared platform adapter, local sidebar preferences and private Inbox transfers for both platforms.
- **v1.8.0 (2026-12-10)** — Carry unfinished daily tasks forward with their original date, add customizable sidebar shortcuts and the College planner, and reorganize search, reminders, block commands and option menus.
- **v1.7.0 (2026-11-28)** - Short interruptible navigation, sheet and row transitions, faster sidebar counts, reduced-motion support, and fixes for rapid toggle, image picker, reminder and backup interactions.
- **v1.5.0** — Hide deleted page links, expandable task groups, theme-aware startup.
- **v1.4.3** — Shared page text editor for continuous Backspace and selection across visible blocks.
- **v1.4.2** — Full page-content history and validation of course marks, ratings and exam scores.
- **v1.4.1** — Android keyboard image insertion and clipboard paste, independent subpage copies, trash navigation and course templates.
- **v1.4.0 (2026-11-26)** — fixed checkbox positioning. TaskAlerts schedules active tasks by block ID and date. Notification taps open and highlight nested tasks. `/alarm` uses the Android alarm tone and alarm volume, with Stop alarm and a 10-minute timeout. Export uses the Android document picker. Import validates before replacing saved data.
- **v1.3.3 (2026-11-01)** — toggles and sidebar folders expand/collapse by height (`slideOpen`/`slideClose`), so content below glides; page blocks cascade in on navigation. Keyboard fix: Enter/Backspace split and merge lines in place (`lineIn`/`lineOut`) instead of re-rendering; other keyboard re-renders first focus a hidden `#kbKeep` (`holdKeyboard`) so the phone keyboard stays open; `focusBlock` focuses synchronously and scrolls only when needed (`keepInView`).
- **v1.3.2 (2026-11-01)** — no purple anywhere (score colors: red < orange < blue < green); motion pass: press feedback on all buttons, page slide-in (`playEnter`), sheets spring up / slide down (`closeSheet` delays hide; menu→submenu swaps), toast and viewer fade out, toggle open and checkbox pop animations. Respects reduced-motion. CSS section "v1.3.2 Motion".
- **v1.3.1 (2026-11-01)** — restored the original black theme and logo (the v1.2.1 purple change was reverted at the owner's request); simpler, editable course card; /score is now a small inline rating; the big card moved to /scorecard.
- **v1.3.0 (2026-11-01)** — College: /grades course card with "what do I need" target, /score percentage card, Arabic slash search.
- **v1.2.1 (2026-10-31)** — brand check: own color palette and logo colors, removed every Notion mention and the Notion logo preset, reworded placeholders, added About/licenses. See LEGAL-CHECK.md.
- **v1.2.0 (2026-10-26)** — wheel reminder picker with countdown; nested blocks in toggles; checked-task archive; hold-to-drag for blocks and pages; page move fix; full emoji search; paste-image icons; undo/redo; automatic backups with version and page history.
- **v1.1.1 (2026-10-26)** — Assign-to picker browses pages as folders; can assign to a parent folder.
- **v1.1.0 (2026-10-26)** — custom icons (emoji / app logos / upload), Assign-to with orange chips, assigned box and sidebar badges; long-press block menu.
- **v1.0.1 (2026-10-26)** — Aroga logo as app icon, splash and sidebar logo; added tools\ folder.
- **v1.0.0 (2026-10-26)** — first release.

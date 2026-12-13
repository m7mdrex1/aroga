# Aroga — Brand & Copy Check (before Play Store)

Checked: 2026-10-31 · App version: v1.2.1 · Not legal advice.

## Result
Aroga contains **no Notion code, name, logo, icons, illustrations or text**. Its features (pages in pages, `/` commands, toggles, to-dos) are common ideas that many apps share (Obsidian, Anytype, AppFlowy, Craft), and ideas can't be owned. After the fixes below, nothing in the app points to Notion.

## Update v1.3.1
At the owner's request the original black theme and logo are back. The UI color codes are nudged slightly so they are not Notion's exact palette. Colors on their own are low risk; the name, logo and wording are what matter, and those stay Aroga's own.

## What was found and fixed (v1.2.1)
| # | Finding | Risk | Fix |
|---|---|---|---|
| 1 | Colors were **exactly Notion's palette** (text #37352f, sidebar #f7f7f5, blue #2383e2, dark #191919, orange #d9730d) | Medium: together with a similar layout this can look like copying Notion's "look and feel" | New Aroga palette: slate neutrals + **violet #6c5ce7** accent, own dark theme, own orange |
| 2 | Logo used Notion's black and blue | Low–medium | New logo: violet gradient, white A, yellow check mark |
| 3 | Code comment and package.json said "Notion-style organizer" | Low (ships inside the APK) | Reworded to "organizer for notes, pages and tasks" |
| 4 | Notion's logo was one of the built-in "App logos" | Low–medium (a competitor's trademark in your UI) | Replaced with Google Docs. Users can still add any logo themselves |
| 5 | Placeholder "Type "/" for commands" and "Turn into" matched Notion's wording | Low | Now "Write something, or / for commands" and "Change type…" |
| 6 | No credits for the open-source parts | Low (license requirement) | Settings → About lists Capacitor (MIT) and Emojibase (MIT) and explains the logos |

## Fine as is
- Generic UI words: Page, To-do, Heading, Toggle, Callout, Quote, Divider, Trash, Favorites.
- Sidebar + page layout, emoji page icons, breadcrumbs: standard across note apps.
- System fonts (Roboto on Android). No Notion fonts or illustrations.
- App name "Aroga", app id `com.aroga.app`.

## Rules for the Play Store listing
1. Never use "Notion" in the app name, description, keywords or screenshots. Don't write "Notion clone" or "Notion alternative".
2. Don't show ChatGPT, Claude or other brand logos in store screenshots. Use your own page icons and emoji.
3. Describe it as your own product, e.g. *"Aroga — notes, pages and tasks with reminders, all on your phone."*
4. Before publishing, search the Play Store and a trademark database (e.g. WIPO Global Brand Database) for "Aroga" to make sure no one else uses the name for a similar app.

## Still to do for Play Store (not legal risks)
- Signed release build (.aab) with your own upload key.
- Privacy policy page (data stays on the device).
- Data safety form: no data collected or shared.
- Exact-alarm permission declaration (reminder app).
- App logos use Google's unofficial favicon service. Consider an official icon provider for a public release.

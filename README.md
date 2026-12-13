# Aroga

A local-first organizer for **Android and Windows**. Keep notes, plan your day, and manage coursework in one workspace.

[Download for Windows or Android](https://github.com/m7mdrex1/aroga-releases/releases/latest) · [Report a bug](https://github.com/m7mdrex1/aroga/issues/new) · [Contribute](CONTRIBUTING.md)

## What you can do

- Organize notes and checklists in nested pages, with search, reminders, and undo.
- Carry unfinished daily tasks forward and track your class schedule, assignments, and exams.
- Export a JSON backup and import it on either platform.
- Optionally connect your own Cloudflare deployment to transfer files through Inbox and sync encrypted pages across devices.

## Install

| Platform | Download |
| --- | --- |
| Windows x64 | Open the `Aroga-Setup-*.exe` installer from the official releases page. |
| Android 7 or newer | Open the signed `Aroga-*.apk` from the official releases page. Android may ask you to allow installation from your browser or file manager. |

Installed copies can check for updates under **Settings → App updates**. Back up your workspace from **Settings → Backups & data** before switching between an official installation and a development build.

## Source

| Directory | Contents |
| --- | --- |
| [app/www](app/www) | Shared HTML, CSS, JavaScript and assets |
| [app/android](app/android) | Capacitor Android project and Java integrations |
| [desktop](desktop) | Tauri 2, Rust and WebView2 desktop project |
| [cloud](cloud) | Optional Inbox Worker, Durable Object, R2 configuration and tests |
| [tools](tools) | Build, packaging and release tools |

See [build and test instructions](CONTRIBUTING.md), [architecture and changelog](HANDOFF.md), and [Inbox setup](cloud/README.md).

## Data and licensing

Notes are saved locally and work offline. Inbox uses a private R2 bucket in the Cloudflare account you connect. Workspace sync encrypts the workspace on the device before sending it to the Worker. Treat Inbox files, local backups and pairing credentials as private.

Aroga source is licensed under the [MIT License](LICENSE). Bundled third-party material retains its [upstream licenses](THIRD-PARTY-NOTICES.md).

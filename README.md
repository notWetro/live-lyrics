# Live Lyrics

If you want to support the further development you can [buy me a coffee](https://buymeacoffee.com/wetro)

Offline desktop presentation software for churches and live music: song library, service schedules and separate audience/stage/livestream outputs on multiple displays. Built with React + TypeScript + Vite and packaged as a native app with **Tauri 2** (Windows, macOS, optional Linux). All data is stored locally (SQLite in the desktop app, IndexedDB in the browser preview).

## Install (end users)

Download the installer from the repository's **Releases** page:

- **Windows:** `.msi` or `-setup.exe` — if SmartScreen warns "Unknown publisher", click *More info → Run anyway*.
- **macOS:** `.dmg` (universal, Apple Silicon + Intel) — drag to Applications. Unsigned builds: right-click → *Open*, or run `xattr -cr "/Applications/Live Lyrics.app"`.
- **Linux:** `.deb` or `.AppImage`.

## Prerequisites (developers)

- [Bun](https://bun.sh) (or Node.js 20+ with npm)
- [Rust](https://rustup.rs) stable — only needed for the desktop app
- Platform tools for Tauri:
  - **Windows:** Microsoft C++ Build Tools (MSVC) and the WebView2 runtime (preinstalled on Windows 10/11)
  - **macOS:** Xcode Command Line Tools (`xcode-select --install`)
  - **Linux:** `libwebkit2gtk-4.1-dev build-essential libssl-dev libayatana-appindicator3-dev librsvg2-dev`

## Setup

```sh
git clone <this-repository-url>
cd <repository-folder>
bun install
```

## Run

| Command | What it does |
| --- | --- |
| `bun run desktop:dev` | Native desktop app with hot reload (real SQLite, monitors, output windows) |
| `bun run dev` | Browser preview at http://localhost:8080 (outputs open as popup windows, storage in IndexedDB) |
| `bun run test` | Unit tests for the domain logic |

## Build

```sh
bun run desktop:build
```

Installers are written to `src-tauri/target/release/bundle/` (`msi`/`nsis` on Windows, `dmg`/`macos` on macOS, `deb`/`appimage` on Linux). Each OS can only build its own installers.

### Build all platforms with GitHub Actions

1. Push the code to GitHub.
2. Open **Actions → Build desktop app → Run workflow**.
3. After ~15 minutes a draft **Release** contains the Windows, macOS and Linux installers.

Code signing (to remove OS warnings) requires an Apple Developer ID and a Windows certificate added as GitHub secrets.

## Project structure

- `src/domain/` — pure TypeScript rules (songs, revisions, schedules, music/ChordPro, Bibles, PPTX/PDF/ChurchTools import)
- `src/services/` — platform interfaces with `web.ts` and `tauri.ts` implementations
- `src/state/` — zustand stores
- `src/components/`, `src/routes/` — UI
- `src-tauri/` — native Tauri 2 shell (SQLite, monitors, Stage Wi-Fi server, ChurchTools HTTP client)
- `docs/TAURI.md` — details on native features and desktop builds
- `docs/MUSIC.md` — ChordPro, transposition, arrangements, and print sheets
- `docs/SONG_FILES.md` — plain-text `.ll` song folder format
- `docs/BIBLES.md` — offline Zefania/OpenSong/OSIS XML Bibles and slide formatting
- `docs/PRESENTATIONS.md` — hybrid PowerPoint (`.pptx`) import (Option B native Office export + Option C built-in offline renderer, plus Option A reference)
- `docs/LIVESTREAM.md` — livestream overlay capture guide
- `docs/CHURCHTOOLS.md` — optional ChurchTools event & agenda import

## Key features

- **Offline-first song library & schedules:** Plain-text `.ll` song files in a local folder, inline ChordPro chords with non-destructive per-schedule transposition, named placeholders, countdown timers, and Drag & Drop into the schedule.
- **Presentations & images:** Hybrid `.pptx` (PowerPoint) import — automatically uses locally installed Microsoft PowerPoint (Windows COM / macOS AppleScript) or LibreOffice (`--headless`) for pixel-exact slides, with automatic `<p:timing>` click-reveal step expansion and seamless fallback to the built-in offline OOXML renderer (hanging bullets + click steps), plus `.pdf` and image (`.png`/`.jpg`/`.webp`) import (see [docs/PRESENTATIONS.md](docs/PRESENTATIONS.md)).
- **Offline Bibles:** Zefania, OpenSong, and OSIS XML import with smart clause-aware wrapping, verse number styles, colored scripture references, and independent alignment (see [docs/BIBLES.md](docs/BIBLES.md)).
- **Stage Wi-Fi & remote clicker:** Embedded LAN web server with QR code pairing (temporarily projectable on Stage/Audience with `Q`/`Shift+Q`), per-device tablet display settings, and opt-in Prev/Next remote slide control.
- **ChurchTools import (optional):** Import upcoming ChurchTools event agendas, match local songs (or auto-import missing `.ll`/`.sng`/`.pdf`/`.txt` songs), auto-create Bible slides, download event `.pptx`/`.pdf`/image decks, and create named placeholders — then run 100 % offline (see [docs/CHURCHTOOLS.md](docs/CHURCHTOOLS.md)).

## Livestream overlay

Open **Settings → Livestream display** for independent text size, position, font, shadow and transparent/chroma backgrounds. Toggle **Livestream** in the toolbar or Live panel. For a separate streaming PC over HDMI, choose chroma green/blue and apply a chroma-key filter in your streaming software; standard HDMI does not carry transparency. See [the capture guide](docs/LIVESTREAM.md) for local capture, fullscreen setup and limitations.

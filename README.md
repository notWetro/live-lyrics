# Live Lyrics

If you want to support the further development you can [buy me a coffee](https://buymeacoffee.com/wetro)

**Offline desktop presentation software for churches and live music:** song library, service schedules, offline Bibles, PowerPoint/PDF/image slideshows, and separate **Audience**, **Stage**, and **Livestream** outputs on multiple displays. Built with React + TypeScript + Vite and packaged as a native app with **Tauri 2** (Windows, macOS, optional Linux). All data stays local (SQLite on desktop, IndexedDB in browser preview).

> **[Current Features](docs/FEATURES.md)** · **[Keyboard Shortcuts](docs/FEATURES.md#keyboard-shortcuts)** · **[Downloads / Releases](https://github.com/notWetro/live-lyrics/releases)** · **[Roadmap](docs/ROADMAP.md)**

---

## Current features

See **[docs/FEATURES.md](docs/FEATURES.md)** for the full compact feature list. Highlights:

- **Offline-first song library & schedules:** Plain-text `.ll` files in one or more local folders, pinned schedule revisions, inline ChordPro chords with non-destructive per-schedule transposition, drag-and-drop song versions, colored section dividers, countdown timers, **Quick Search (`⌘K` / `Ctrl+K`)**, and **Undo/Redo (`⌘Z` / `⌘⇧Z`)**.
- **Live projection polish:** Flicker-free **Crossfade transitions** (separately configurable for Lyrics/Text and PPT/PDF), optional **Audience background image** with dim overlay, **Stage Alerts** (`⌘⇧A`), and opt-in **Quick-Jump** section hotkeys (`V`, `C`, `P`, `G`, `I`, `O`, `T`).
- **Flexible song import:** Chord PDFs (e.g. SongSelect), **ChordPro** (`.cho`/`.pro`), **OpenLyrics** (`.xml`), **SongBeamer** (`.sng`), `.ll`, and plain text — via drag-and-drop, file picker, paste, or directly from ChurchTools.
- **Presentations & slideshows:** Hybrid `.pptx` (PowerPoint) import using locally installed PowerPoint/LibreOffice with `<p:timing>` click-reveal expansion and automatic fallback to the built-in offline OOXML renderer, plus `.pdf`, single images, and auto-advancing image slideshows ([docs/PRESENTATIONS.md](docs/PRESENTATIONS.md)).
- **Offline Bibles:** Zefania, OpenSong, and OSIS XML import with clause-aware wrapping, verse number styles, and colored references ([docs/BIBLES.md](docs/BIBLES.md)).
- **Stage Wi-Fi & remote clicker:** Embedded offline LAN server with QR pairing (`Q` / `⇧Q`), per-tablet display settings, live Stage Alerts, and opt-in Prev/Next remote slide control.
- **Livestream overlay:** Independent text-only transparent or chroma-key (green/blue) output for OBS/vMix ([docs/LIVESTREAM.md](docs/LIVESTREAM.md)).
- **ChurchTools integration (optional):** Import event agendas, match/import songs (prioritizing `.ll` > Chord PDF > ChordPro > OpenLyrics > `.sng` > PDF > `.txt`), **batch-import** missing songs, use reusable import templates, and run 100 % offline afterward ([docs/CHURCHTOOLS.md](docs/CHURCHTOOLS.md)).
- **Team ergonomics:** Instant **German / English** UI toggle in Settings, portable **Settings & Templates JSON backup** (excluding tokens), and self-contained schedule export/import.

---

## Install (end users)

Download the latest installer from the **[Releases page](https://github.com/notWetro/live-lyrics/releases)**:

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
git clone https://github.com/notWetro/live-lyrics.git
cd live-lyrics
bun install
```

## Run

| Command | What it does |
| --- | --- |
| `bun run desktop:dev` | Native desktop app with hot reload (real SQLite, monitors, output windows) |
| `bun run dev` | Browser preview at http://localhost:8080 (outputs open as popup windows, storage in IndexedDB) |
| `bun run test` | Unit and UI tests |

## Build

```sh
bun run desktop:build
```

Installers are written to `src-tauri/target/release/bundle/` (`msi`/`nsis` on Windows, `dmg`/`macos` on macOS, `deb`/`appimage` on Linux). Each OS can only build its own installers.

### Build all platforms with GitHub Actions

1. Push the code (or a version tag) to [GitHub](https://github.com/notWetro/live-lyrics).
2. Open **Actions → Build desktop app → Run workflow**.
3. After ~15 minutes a draft **Release** contains the Windows, macOS and Linux installers.

Code signing (to remove OS warnings) requires an Apple Developer ID and a Windows certificate added as GitHub secrets.

## Documentation & project structure

- `src/domain/` — pure TypeScript rules (songs, revisions, schedules, history, i18n, backup, music/ChordPro, Bibles, PPTX/PDF/ChordPro/OpenLyrics/ChurchTools import)
- `src/services/` — platform interfaces with `web.ts` and `tauri.ts` implementations
- `src/state/` — zustand stores
- `src/components/`, `src/routes/` — UI
- `src-tauri/` — native Tauri 2 shell (SQLite, monitors, Stage Wi-Fi server, Office export, ChurchTools HTTP client)
- [docs/FEATURES.md](docs/FEATURES.md) — compact overview of all current features
- [docs/ROADMAP.md](docs/ROADMAP.md) — implemented milestones & planned ideas
- [docs/TAURI.md](docs/TAURI.md) — native features and desktop builds
- [docs/MUSIC.md](docs/MUSIC.md) — ChordPro, transposition, arrangements, and print sheets
- [docs/SONG_FILES.md](docs/SONG_FILES.md) — plain-text `.ll` song folder format
- [docs/BIBLES.md](docs/BIBLES.md) — offline Zefania/OpenSong/OSIS XML Bibles and slide formatting
- [docs/PRESENTATIONS.md](docs/PRESENTATIONS.md) — hybrid PowerPoint (`.pptx`) import
- [docs/LIVESTREAM.md](docs/LIVESTREAM.md) — livestream overlay capture guide (OBS / vMix / HDMI)
- [docs/CHURCHTOOLS.md](docs/CHURCHTOOLS.md) — optional ChurchTools event, template & song import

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

- `src/domain/` — pure TypeScript rules (songs, revisions, schedules, import)
- `src/services/` — platform interfaces with `web.ts` and `tauri.ts` implementations
- `src/state/` — zustand stores
- `src/components/`, `src/routes/` — UI
- `src-tauri/` — native Tauri 2 shell
- `docs/TAURI.md` — details on native features and next steps

## Livestream overlay

Open **Settings → Livestream display** for independent text size, position, font, shadow and transparent/chroma backgrounds. Toggle **Livestream** in the toolbar or Live panel. For a separate streaming PC over HDMI, choose chroma green/blue and apply a chroma-key filter in your streaming software; standard HDMI does not carry transparency. See [the capture guide](docs/LIVESTREAM.md) for local capture, fullscreen setup and limitations.

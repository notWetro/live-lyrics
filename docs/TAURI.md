# Live Lyrics — desktop app (Tauri 2)

The app runs as a native desktop program on **Windows and macOS** (Linux optional).
Native code lives in `src-tauri/`; the UI is the same React app, built as a static SPA.

## What is native
| Feature | Implementation |
| --- | --- |
| Library storage | SQLite file `livelyrics.db` in the app data folder (`tauri-plugin-sql`), table `kv` |
| Monitors | `availableMonitors()` → Settings → Displays lists every connected screen |
| Output windows | `WebviewWindow("output-audience" / "output-stage")` placed on the chosen monitor, borderless + fullscreen |
| Control → output sync | Tauri events (`live-lyrics-bus`) |
| Open / save files | Native file dialogs (`tauri-plugin-dialog` + `tauri-plugin-fs`) |
| Quit | Closing the main window quits the app and its output windows |

`src/services/index.ts` picks these automatically inside the desktop app; the browser preview keeps
the web implementations (IndexedDB, popup windows).

## Build installers without a local setup (recommended)
1. Connect the project to GitHub (Project settings → Git).
2. On GitHub open **Actions → Build desktop app → Run workflow**.
3. After ~15 minutes a draft **Release** contains: Windows `.msi` and `.exe` setup, macOS `.dmg`
   (universal: Apple Silicon + Intel), Linux `.deb` / `.AppImage`.

Unsigned builds: Windows shows "Unknown publisher" (More info → Run anyway); macOS: right-click → Open,
or `xattr -cr "/Applications/Live Lyrics.app"`. Code signing needs an Apple Developer ID and a Windows
certificate added as GitHub secrets (see tauri-action docs).

## Build locally
Requirements: Bun, Rust (rustup), plus on Windows the WebView2 runtime + MSVC build tools, on macOS Xcode
command line tools, on Linux `libwebkit2gtk-4.1-dev`.
```
bun install
bun run desktop:dev     # app window with hot reload
bun run desktop:build   # installers in src-tauri/target/release/bundle/
```

## Next steps
- Normalized SQLite schema (songs, revisions, schedules) instead of one JSON value.
- Native OS menu on macOS (top-of-screen menu bar) mirroring the in-window menu.
- Remember output window placement per monitor.

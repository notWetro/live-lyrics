<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

# Live Lyrics — project rules
- Offline-only desktop app (target: Tauri 2). No Lovable Cloud, Supabase, auth or internet services; fonts are bundled via @fontsource. Why: must run with no internet.
- All native/browser-platform access (storage, displays, windows, files, output bus) goes through `src/services/` interfaces; web impls in `web.ts`, Tauri impls in `tauri.ts`, chosen by `isTauri()`. Why: one UI for browser preview and desktop.
- Native shell lives in `src-tauri/` (Tauri 2; plugins sql, dialog, fs); new native APIs need a permission in `src-tauri/capabilities/default.json`. Installers are built by `.github/workflows/desktop.yml`. Why: Windows/macOS can't be built in the sandbox.
- Desktop builds are a static SPA: vite.config.ts enables TanStack Start SPA mode when `TAURI_ENV_PLATFORM` is set (output in `dist/client` or `.output/public`, copied to `dist-desktop/` by `scripts/collect-desktop-dist.ts`). Why: Tauri loads files from disk, no server.
- UI is classic desktop chrome (menu bar, toolbar, status bar in `src/components/app/DesktopChrome.tsx`); app-wide dialogs open via the `useUi` store. Why: menus on every page can trigger them.
- `src/domain/` is pure TypeScript (no React/DOM) and holds the rules; tests in `src/test/domain.test.ts`. Why: testable, portable logic.
- State lives in zustand stores in `src/state/` (library persisted via StorageService, live state in memory). Why: one source of truth for control and outputs.
- Every route uses `ssr: false`. Why: client-only app that can be bundled as static files.
- Schedule song entries pin a `revisionId`; saving a song always creates a new revision. Why: schedules must never change silently.
- Output colors/fonts come from user settings (inline styles on a 1920x1080 canvas), not theme tokens. Why: previews must match the real output.
- Musical logic (ChordPro, transposition, arrangements, print layout) lives in `src/domain/music/` and `src/domain/print.ts`, documented in `docs/MUSIC.md`. Why: complex rules stay pure and tested.
- Chords are stored inline as ChordPro in slide text; transposition is always computed from the original key, and the chosen version/key/BPM live on the schedule entry. Why: the library song never changes and repeated transposing can't drift.
- Song files use the pure .ll codec in src/domain/ll.ts: lyrics separated by --- and non-lyric metadata in a JSON footer. Why: editable plain text with lossless song information.
- Folder access uses SongFolderService; src/state/songFiles.ts serializes scans/writes, caches immutable revisions, and never automatically updates pinned schedules. Why: files are authoritative without changing live services silently.
- The library only lists connected-folder songs and never seeds example data; persisted revisions remain for schedules. Why: user's folder is the library, not sample content.
- Audience next-line text is rendered inside AudienceSlide from the same setting and next slide used in thumbnails and live outputs. Why: previews must match the projection.
- Audience next-line control lives in Audience settings but retains its existing workspace persistence key; stage showSongTitle is independent of showInfo and inherits legacy showInfo on restore. Why: existing saved preferences survive the UI split.
- Audience song-title and section-name visibility is decided by audienceLabels in src/domain/output.ts and rendered by AudienceSlide on all preview/output paths; use the flattened arrangement index for first-slide detection. Why: labels must stay consistent and never overlay text entries or PDF decks.
- Schedule placeholders are labeled zero-slide entries; live navigation and next-slide lookup skip them, while Go live does nothing on a placeholder. Why: organization must never interrupt projection.
- Schedule Up/Down keys are scoped to the focused entry list and select entries without changing live output; click and keyboard selection share file freshness checks. Why: browsing a schedule must not interrupt projection or bypass folder updates.
- Chord-sheet PDFs (e.g. SongSelect) are read with bundled pdfjs-dist in src/lib/pdfText.ts; layout-to-ChordPro rules are pure in src/domain/import/pdfChords.ts. Why: offline, testable from a JSON fixture.
- Bibles are imported Zefania/OpenSong XML parsed by pure src/domain/bible.ts, stored per translation via StorageService (src/state/bibles.ts); passages are added as ordinary text schedule entries. Why: offline, no licensing/API dependency, outputs and schedule export need no new entry type.
- Countdown timers are a `countdown` schedule entry (target time of day "HH:MM", 9-grid position, optional downscaled JPEG data-URL background); time math in pure src/domain/countdown.ts; the 24h/12h clock format is `settings.general.timeFormat`. Why: travels with schedule export and renders identically in previews and outputs.

- Livestream uses LivestreamSlide and settings.livestream on the local output bus; it is text-only, with independent hide/enabled state, monitor and fullscreen choice. Hide/clear preserve its alpha/chroma background; native windows are transparent and macOSPrivateApi is enabled for older Tauri. Why: OBS capture must not inherit audience backgrounds or show PDF/timer graphics.

- Stage Wi-Fi is an opt-in embedded Rust/axum server with main-window-only commands, session pairing tokens and sanitized stage frames via StageWifiService; read-only by default with an optional host-enabled Prev/Next remote slide clicker; its standalone React client is bundled by vite.stage.config.ts into dist-desktop/stage-client. Why: musicians need offline LAN access without exposing the control app or local library.

- ChurchTools integration is an opt-in offline-first schedule importer: native HTTPS requests run through main-window-only Rust commands (`src-tauri/src/churchtools.rs`, capability `churchtools.json`) via `ChurchToolsService`, pure matching/planning/Bible extraction live in `src/domain/churchtools.ts`, and credentials stay in local `StorageService` (`live-lyrics-churchtools`) separate from exportable settings/schedules. Why: services must stay 100% offline after import without leaking tokens or hitting browser CORS.

- PowerPoint (`.pptx`) import uses a hybrid B+C pipeline (`src/lib/pptxPresentation.ts`, `docs/PRESENTATIONS.md`): on desktop, `OfficeService` (`src-tauri/src/office.rs`, capability `office.json`) prefers locally installed PowerPoint/LibreOffice PDF export after pre-expanding `<p:timing>` click-reveal steps (`src/domain/import/pptxSteps.ts`), falling back seamlessly to the pure built-in OOXML parser/Canvas renderer (`src/domain/import/pptx.ts`) with hanging bullets and click steps. Why: pixel-exact Office fidelity when installed, zero external dependency otherwise.

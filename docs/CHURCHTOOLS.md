# ChurchTools Integration

Live Lyrics can optionally import an upcoming service agenda from your **ChurchTools** instance directly into a new local schedule.

> **Offline-first guarantee:** ChurchTools is only contacted while you explicitly click *Import from ChurchTools…* or *Test connection*. Once imported, every song, Bible slide, placeholder, and rendered PowerPoint/PDF/image deck is stored locally (SQLite + your song folder) and runs **100 % offline** during the service.

## Setup

1. In ChurchTools, open your user profile and create a personal **Login Token** (*Profile → Permissions / Login Token*).
   - Required read permissions in ChurchTools: Events & Agendas, Songs & Arrangements (for downloading missing song files), and Event Files (for `.pptx`/`.pdf`/image attachments).
2. In Live Lyrics, open **Settings → Integrations** and enter:
   - **ChurchTools URL**, e.g. `https://mychurch.church.tools` (`https://` is required)
   - **Login Token**
   - **Default offline Bible** (optional, used whenever a scripture reference is detected in an agenda item)
3. Click **Test connection** to verify your token (`GET /api/whoami`).

## Importing an Event

Open **Schedule → Import from ChurchTools…** (also in the **File** menu or the **Schedule dropdown** at the top of the schedule sidebar):

1. **Choose an upcoming event** (next 35 days).
2. **Review the import preview:**
   - **Matched songs (`Song`):** Fuzzy-matched against your local `.ll` song folder (tolerating songbook numbers, umlauts, and parenthetical notes). Key, BPM, and matching arrangement names from ChurchTools are carried onto the schedule entry without altering the library song.
   - **Preferred song version (`Default` / `Jugend` / …):** If your local `.ll` songs define versions/arrangements, quick-select buttons at the top of the import preview (and in **Settings → Integrations**) let you pick a target version (e.g. *Jugend*) for the whole service — every song that has that version selects it automatically, while songs without it stay on *Default*. You can also fine-tune the version per song right inside the preview.
   - **New songs (`New song`):** If a song is not in your local library yet, Live Lyrics checks the ChurchTools song arrangement files in priority order **`.ll` → `.sng` → `.pdf` (chord sheet matching the ChurchTools key first, e.g. `-chords-G.pdf`) → `.txt`**, lets you switch between multiple attached files in the preview if needed, parses the file, saves it as a new `.ll` file in your connected song folder (or as a schedule-pinned revision if no folder is connected), and highlights it in the post-import summary with an **Edit song** shortcut.
   - **Missing songs (`Missing`):** Songs without a local match or importable file can be manually linked to any local song right inside the preview, or imported as a named placeholder.
   - **Bible passages (`Bible`):** German and English scripture references embedded in agenda titles or notes (e.g. *„Textlesung: Johannes 3,16-18“*, *„Predigt (Röm 8,28)“*) are automatically turned into formatted Bible slides using your chosen offline Bible and saved `BibleDialog` layout settings.
   - **Event presentations & images (`Deck`):** Event attachments are fetched from both `/api/files/service/{eventId}` (ChurchTools' primary Event-Dateien store), `/api/files/event/{eventId}`, and `include=eventFiles`. All discovered attachments appear in an **Event attachments** checklist at the top of the preview so you can select/deselect which `.pptx`, `.pdf`, `.png`, `.jpg`, or `.webp` files to download and render offline to 1920×1080 slides (placed next to matching agenda items like *Predigt* or appended at the end). Unsupported attachments such as legacy binary `.ppt` files or audio/links are shown with a clear note.
   - **Named placeholders (`Placeholder`):** Other program items (e.g. *Chorlied*, *Ansagen*, *Gebet*) become zero-slide placeholders that keep the schedule organized without interrupting live projection.
   - **Pre-event items** are unchecked by default and can be toggled on with one click.
3. **Review the import summary:** Every newly created song, Bible passage, imported presentation, and warning is listed clearly after import.

## Importing Individual Songs & Chord PDFs

Open **Import → ChurchTools** (or **File → Import songs from ChurchTools…**):

1. Search and filter your ChurchTools song database (`GET /api/songs`) by title, author, category, CCLI, or whether a song is already in your local library.
2. Select a song to inspect all of its arrangements and attached files (`GET /api/files/song_arrangement/{arrangementId}`).
3. Click any attached **Chord PDF**, `.sng` SongBeamer file, `.ll` file, or `.txt` lyrics file to download and preview the parsed sections and inline chords live (including adjusting *Max lines / slide* or *Title override*).
4. Click **Save to library** to write the `.ll` file directly into your connected song folder, or **Review & edit** to fine-tune the song in the Song Editor first.

## Security & Architecture Notes

- **Native HTTP client (`src-tauri/src/churchtools.rs`):** In the desktop app, requests go directly from Rust (`reqwest` with `rustls` + cookie store) to your configured `https://` ChurchTools host — bypassing browser CORS without any proxy server. File downloads first establish a ChurchTools session cookie via `GET /api/whoami` so protected `?q=churchdb/filedownload` links authenticate cleanly without login redirect loops.
- **Main-window capability:** The `churchtools_request` and `churchtools_download` Tauri commands are restricted via `src-tauri/capabilities/churchtools.json` to the `main` window only.
- **No token leaks:** Redirects to third-party hosts never receive the `Authorization: Login <token>` header, and the token is stored separately under `live-lyrics-churchtools` in `StorageService` (never exported in `.livelyrics.json` schedules and never included in Stage Wi-Fi frames).
- **Browser preview limitation:** In `bun run dev` browser preview, most ChurchTools servers reject cross-origin browser `fetch()` requests via CORS; use the installed desktop app for live ChurchTools imports.

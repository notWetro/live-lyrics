# Live Lyrics — Current Features

A compact overview of everything currently built into **Live Lyrics**. All core presentation features run **100 % offline** with bundled fonts and local storage.

---

## Live Operation & Projection

- **3-pane desktop workspace:** Schedule sidebar, slide grid with adjustable thumbnail size, and resizable Live panel with simultaneous **Audience**, **Stage**, and **Livestream** previews.
- **Quick song search (`⌘K` / `Ctrl+K`):** Search the song library from anywhere — press `Enter` to insert/jump into the schedule without interrupting live output, or `⇧Enter` to insert and go live immediately.
- **Undo / Redo (`⌘Z` / `⌘⇧Z`):** Full undo/redo history for both the **live schedule** (adding, removing, moving, editing entries — including keeping deleted presentation slides safe for undo) and the **Song Editor**.
- **Flicker-free Crossfade transitions:** Configurable smooth crossfade duration, separately toggleable for **Lyrics & text slides** (on by default) and **Presentations (PPTX / PDF / images)**.
- **Quick-Jump section hotkeys (opt-in):** Optional keyboard shortcuts (`V` Verse, `C` Chorus, `P` Pre-Chorus, `G`/`⇧B` Bridge, `I` Intro, `O` Outro, `T` Tag) to jump directly to song parts while keeping `B` dedicated to Audience Black.
- **Stage Alerts / Messages (`⌘⇧A` / `Ctrl+Shift+A`):** Standout bottom banner on the Stage display and Stage Wi-Fi tablets (customizable highlight color in Settings, never shown on Audience or Livestream), accessible directly from the status bar.
- **Colored section dividers:** Zero-slide schedule markers with color swatches to structure services visually; automatically skipped during live navigation.
- **Countdown timers:** Target time of day (`24h`/`12h`), 9-grid position, optional heading text, and optional background image.

## Displays, Livestream & Stage Wi-Fi

- **Multi-display outputs:** Independent **Audience**, **Stage**, and **Livestream** output windows with monitor selection, fullscreen toggle, and per-output Black/Hide controls.
- **Audience display customization:** Custom font, max font size, auto-scaling, alignment, position, colors, **optional background image with adjustable dark dim overlay**, optional next-line preview, song title on first slide, section name overlay, and optional chords/key/BPM.
- **Stage display:** Dedicated musician view with current & next slide, inline chords, key/BPM, stage notes, clock, and bottom alert banner.
- **Livestream overlay:** Text-only transparent or chroma-key (green/blue) output with independent font, box position, shadow, and hide toggle for OBS/vMix capture (see [LIVESTREAM.md](LIVESTREAM.md)).
- **Stage Wi-Fi & remote clicker:** Embedded offline LAN web server with QR code pairing (projectable on Stage/Audience via `Q` / `⇧Q`), per-device tablet preferences, live Stage Alerts, and optional host-enabled Prev/Next remote slide clicker.

## Song Library, Editor & Music

- **Local song folders (`.ll` format):** Connect one or more local folders; songs are stored as readable plain-text `.ll` files with lossless metadata (see [SONG_FILES.md](SONG_FILES.md)).
- **Pinned schedule revisions:** Saving a song creates a new revision so existing schedules never change silently; outdated entries show an optional one-click *Update* badge.
- **Inline ChordPro chords & transposition:** Store chords inline (`[G]Amazing [C]grace`); transpose non-destructively per schedule entry (key + BPM) without altering the library song (see [MUSIC.md](MUSIC.md)).
- **Song versions / arrangements:** Define custom play orders (with repeated sections), per-version keys/BPM, and **drag-and-drop section reordering** in the Song Editor.
- **Print & PDF chord sheets:** Print-ready lyric and chord sheets directly from the library or Song Editor.

## Song Import & Formats

- **Unified Import view** with live slide/chord preview, live `Max lines / slide` re-chunking, duplicate detection, and *Review & edit* before saving:
  - **Files & Drag-and-Drop:** Chord PDFs (e.g. SongSelect), **ChordPro** (`.cho`, `.pro`, `.chopro`, `.crd`), **OpenLyrics** (`.xml`), **SongBeamer** (`.sng`), **Live Lyrics** (`.ll`), and plain text (`.txt`, `.md`).
  - **Paste lyrics:** Auto-detects plain text, SongBeamer, ChordPro, OpenLyrics, and `.ll`.
  - **Drag & Drop onto Schedule:** Drop `.pptx`, `.pdf`, images (2+ images auto-create a slideshow), `.ll`, `.cho`/`.pro`, `.xml`, `.sng`, `.txt`, or `.livelyrics.json` schedule files straight into the active schedule.

## Presentations, Slideshows & Offline Bibles

- **Hybrid PowerPoint (`.pptx`) import:** Uses locally installed PowerPoint or LibreOffice for pixel-exact slide rendering (with automatic `<p:timing>` click-reveal step expansion), falling back seamlessly to the built-in offline OOXML renderer (see [PRESENTATIONS.md](PRESENTATIONS.md)).
- **PDF decks & image slideshows:** Import multi-page PDFs, single images, or create multi-image slideshows with configurable **auto-advance interval**, loop mode, and live Pause/Resume controls.
- **Offline Bibles:** Import Zefania, OpenSong, or OSIS XML translations with clause-aware line wrapping, superscript/plain/hidden verse numbers, colored references, and book/chapter picker (see [BIBLES.md](BIBLES.md)).

## ChurchTools Integration (Optional, Offline-First)

- **Event & agenda schedule import:** Pull upcoming ChurchTools events, match local songs (with preferred version/arrangement support), auto-import missing songs, extract Bible references, import `.pptx`/`.pdf`/image attachments (including routing images into template slideshows), and run 100 % offline afterward (see [CHURCHTOOLS.md](CHURCHTOOLS.md)).
- **Song & Chord-PDF browser + Batch Import:** Browse/filter the ChurchTools song catalog in *Import → ChurchTools*, inspect arrangements & attached files, or use **Multi-select → Select all missing** to batch-import songs into your local folder. File prioritization always prefers **`.ll` > Chord PDF > ChordPro > OpenLyrics > `.sng` > PDF > `.txt`**.
- **Import templates:** Reusable schedule templates (e.g. recurring countdowns, pre-service slideshows, dividers) placed before/after imported ChurchTools agendas.

## Technical Quality & Team Ergonomics

- **German / English UI (i18n):** Instant live switch between **English** and **Deutsch** in *Settings → General*.
- **Settings & Templates Backup:** Export/import all display/app settings and import templates (including template slideshows) as a portable JSON file — never exporting ChurchTools login tokens or local folder paths.
- **Portable schedules:** Export/import self-contained `.livelyrics.json` schedule files (including pinned song revisions and rendered presentation pages) for easy transfer between computers.
- **Dark & Light themes**, native Tauri 2 desktop shell (Windows, macOS, Linux), and single-source version sync from `tauri.conf.json`.

---

## Keyboard Shortcuts

Hovering over toolbar or live buttons briefly also shows each button's shortcut directly in the app. You can open the full shortcut overview anytime via **Help → Keyboard shortcuts**. *(On macOS, use `⌘` instead of `Ctrl`.)*

| Action | Shortcut |
| --- | --- |
| Next slide | `→` / `Page Down` / `Space` |
| Previous slide | `←` / `Page Up` |
| Send selected slide live | `Enter` |
| Clear text / hide QR overlay | `Esc` |
| Black audience output | `B` |
| Stage alert message | `Ctrl+Shift+A` / `⌘⇧A` |
| Quick song search (Workspace) | `Ctrl+K` / `⌘K` *(in search: `Enter` insert/jump · `⇧Enter` go live)* |
| Undo / Redo (Schedule & Song Editor) | `Ctrl+Z` / `Ctrl+Shift+Z` (`Ctrl+Y`) |
| Quick-Jump song sections *(when enabled in Settings)* | `V` Verse · `C` Chorus · `P` Pre-Chorus · `G` / `⇧B` Bridge · `I` Intro · `O` Outro · `T` Tag |
| Show Stage Wi-Fi QR on Stage / Audience | `Q` / `Shift+Q` |
| Toggle Live panel | `Ctrl+L` / `⌘L` |
| New schedule | `Ctrl+Shift+N` / `⌘⇧N` |
| Open / Save schedule file | `Ctrl+O` / `Ctrl+S` |
| Open Settings | `Ctrl+,` / `⌘,` |
| Full screen | `F11` |


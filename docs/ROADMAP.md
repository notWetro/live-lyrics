# Live Lyrics — Feature Roadmap & Ideas

Tracking planned and implemented enhancements for Live Lyrics.

---

## Upcoming Ideas (v0.6.0+)

### 4. Quick Wins & Live Polish
- [ ] **Church Logo Screen (`L` hotkey)** — Configurable logo/title image toggleable beside *Clear* and *Black* with smooth crossfade for breaks, pre-service, and transitions.
- [ ] **Complete German (DE) i18n Polish** — Translate remaining detail dialogs (`BibleDialog` options, `ChurchToolsImportDialog` internals, `PrintDialog`, `EntryMusicBar`, `StageWifiSettings`, toast notifications) so DE is 100 % consistent.
- [ ] **Spontaneous Bible Passages in Quick Search (`⌘K` / `Ctrl+K`)** — Recognize Bible references like `Joh 3,16-18` or `Psalm 23` directly inside Quick Search to insert or send live immediately during a sermon.
- [ ] **Optional Update Check (*About Live Lyrics*)** — Opt-in "Check for updates" button querying GitHub Releases (`notWetro/live-lyrics`) while staying 100 % silent and offline-safe when disconnected.

### 5. Media & Live Presentation
- [ ] **Local Looping Video Backgrounds & Video Entries (`.mp4` / `.webm`)** — Offline HTML5 `<video>` motion backgrounds for worship slides and video clips in the schedule with Play/Pause, scrubbing, and audio mute controls in the Live panel.
- [ ] **Lower-Thirds / Announcement Overlays** — Independent bottom-third banners (e.g. speaker name, info/announcement) for Audience and Livestream outputs without interrupting the current slide.
- [ ] **Audience Look / Background Presets** — Save 2–4 reusable Audience visual looks (e.g. *Worship*, *Sermon*, *Communion*) assignable per schedule entry.

### 6. Musician, Song & ChurchTools Workflow
- [ ] **Stage Wi-Fi Per-Tablet Capo / Local Transposition** — Let each musician independently set a Capo or local key transpose on their own tablet without changing the global song key or other displays.
- [ ] **CCLI Reporting & Song Usage Export** — Aggregate played songs and CCLI numbers across schedules and export a CSV report for annual CCLI reporting.
- [ ] **ChurchTools `.ll` Upload / Back-Sync** — Upload edited/cleaned `.ll` song files back to a ChurchTools song arrangement in one click so the whole team benefits from the `.ll`-first import priority.

### 7. App Design & Hardware Control
- [ ] **Selectable UI Themes & Accent Colors** — Optional theme presets in *Settings → General* (e.g. *Classic Studio*, *Liquid Glass · Aurora*, *Midnight Velvet*, selectable accent color Teal/Violet/Blue) while keeping the classic studio look as an option.
- [ ] **Bitfocus Companion / Stream Deck / MIDI Remote API (opt-in)** — Local HTTP/WebSocket control endpoints on the embedded Rust server for hardware button decks.

---

## Completed (v0.5.0)

### 1. Live Operation (Gottesdienst-Betrieb)
- [x] **Drag-and-drop play order in Song Editor Versions** — Reorder sections inside any version/arrangement via drag handle in addition to arrow buttons.
- [x] **Stage Alerts / Messages** — Standout bottom-area alert banner on the Stage display and Stage Wi-Fi tablets (configurable highlight color in *Settings → Stage*), quickly accessible from the bottom-left corner of the status bar (`Ctrl+Shift+A` / `⌘⇧A`).
- [x] **Audience Background Image** — Optional background picture with adjustable dark dim overlay for Audience lyrics & text slides (keeps Livestream alpha/chroma unaffected and does not cover full-screen PPT/PDF decks or countdowns).
- [x] **Crossfade Transitions** — Optional smooth crossfade with configurable duration, separately configurable for **Lyrics / Text slides** and **Presentations (PPT / PDF / Images)**.
- [x] **Quick-Jump to Song Sections by Keyboard** — Opt-in setting (OFF by default in *Settings → General*) to jump straight to Verse (`V`), Chorus (`C`), Pre-Chorus (`P`), Bridge (`G` / `Shift+B`), Intro (`I`), Outro (`O`), or Tag (`T`) while keeping `B` dedicated to Audience Black.

### 2. Song Workflow & Library
- [x] **Workspace Quick Search / Command Palette (`⌘K` / `Ctrl+K`)** — Search the song library directly from Workspace to jump live or insert a song into the active schedule without leaving the live view.
- [x] **Undo / Redo in Song Editor & Live Schedule** — Revert accidental slide edits, reorders, or schedule removals (`⌘Z` / `Ctrl+Z`, `⌘⇧Z` / `Ctrl+Y`).
- [x] **ChurchTools Batch Song Import** — Multi-select missing songs in *Import → ChurchTools* to download and save multiple `.ll` / chord PDF / ChordPro / OpenLyrics / `.sng` song files into the local library at once (prioritizing `.ll` > Chord PDF > `.cho`/`.pro` > `.xml` > `.sng` > PDF > `.txt`).
- [x] **Additional Song Formats** — Pure domain importers for ChordPro (`.cho`, `.pro`, `.chopro`, `.crd`) and OpenLyrics (`.xml`).

### 3. Technical Quality & Team Ergonomics
- [x] **German / English UI Language Switch (i18n)** — Selectable DE / EN interface language in *Settings → General*.
- [x] **Single-Source App Version** — Read version string in *About Live Lyrics* automatically from `src-tauri/tauri.conf.json` instead of hardcoding it.
- [x] **Settings & Templates Backup Export/Import** — Export/import display settings, templates (including template slideshows), and preferences as a portable JSON file (excluding local credentials such as the ChurchTools login token).

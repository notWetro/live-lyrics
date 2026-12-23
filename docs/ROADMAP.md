# Live Lyrics — Feature Roadmap & Ideas

Tracking planned and implemented enhancements for upcoming versions of Live Lyrics.

## 1. Live Operation (Gottesdienst-Betrieb)

- [x] **Drag-and-drop play order in Song Editor Versions** — Reorder sections inside any version/arrangement via drag handle in addition to arrow buttons.
- [x] **Stage Alerts / Messages** — Standout bottom-area alert banner on the Stage display and Stage Wi-Fi tablets (configurable highlight color in *Settings → Stage*), quickly accessible from the bottom-left corner of the status bar (`Ctrl+Shift+A` / `⌘⇧A`).
- [x] **Audience Background Image** — Optional background picture with adjustable dark dim overlay for Audience lyrics & text slides (keeps Livestream alpha/chroma unaffected and does not cover full-screen PPT/PDF decks or countdowns).
- [x] **Crossfade Transitions** — Optional smooth crossfade with configurable duration, separately configurable for **Lyrics / Text slides** and **Presentations (PPT / PDF / Images)**.
- [x] **Quick-Jump to Song Sections by Keyboard** — Opt-in setting (OFF by default in *Settings → General*) to jump straight to Verse (`V`), Chorus (`C`), Pre-Chorus (`P`), Bridge (`G` / `Shift+B`), Intro (`I`), Outro (`O`), or Tag (`T`) while keeping `B` dedicated to Audience Black.

## 2. Song Workflow & Library

- [x] **Workspace Quick Search / Command Palette (`⌘K` / `Ctrl+K`)** — Search the song library directly from Workspace to jump live or insert a song into the active schedule without leaving the live view.
- [x] **Undo / Redo in Song Editor & Live Schedule** — Revert accidental slide edits, reorders, or schedule removals (`⌘Z` / `Ctrl+Z`, `⌘⇧Z` / `Ctrl+Y`).
- [x] **ChurchTools Batch Song Import** — Multi-select missing songs in *Import → ChurchTools* to download and save multiple `.ll` / chord PDF / ChordPro / OpenLyrics / `.sng` song files into the local library at once (prioritizing `.ll` > Chord PDF > `.cho`/`.pro` > `.xml` > `.sng` > PDF > `.txt`).
- [x] **Additional Song Formats** — Pure domain importers for ChordPro (`.cho`, `.pro`, `.chopro`, `.crd`) and OpenLyrics (`.xml`).

## 3. Technical Quality & Team Ergonomics

- [x] **German / English UI Language Switch (i18n)** — Selectable DE / EN interface language in *Settings → General*.
- [x] **Single-Source App Version** — Read version string in *About Live Lyrics* automatically from `src-tauri/tauri.conf.json` instead of hardcoding it.
- [x] **Settings & Templates Backup Export/Import** — Export/import display settings, templates (including template slideshows), and preferences as a portable JSON file (excluding local credentials such as the ChurchTools login token).

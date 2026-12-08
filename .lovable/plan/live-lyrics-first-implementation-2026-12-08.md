# Live Lyrics – First Implementation

## Goal
Build a working foundation for a desktop lyrics presentation app. It has three panels (Schedule, Slides, Live), plus a Song Library, Song Editor, Text Import, Settings, and separate Audience and Stage outputs. Everything runs offline with local data. The architecture is ready for Tauri 2.

## Layout
```text
+--------------------------------------------------------------------------+
| Top bar: Workspace | Library | Settings     schedule name     output LEDs |
+--------------+-------------------------------------------+---------------+
| SCHEDULE     | SLIDES (grid of output-accurate thumbs)   | LIVE          |
| + Song       |  [Verse 1][Verse 1b][Chorus]...           | Preview / Live|
| + Text slide |  selected = outline, live = red border    | << PREV NEXT>>|
| drag reorder |  Next-slide preview + first line          | BLACK  CLEAR  |
| dup / remove |  Edit song button                         | Audience on/off|
|              |                                           | Stage on/off  |
|              |                                           | Slide 3 / 9   |
+--------------+-------------------------------------------+---------------+
```

## Features in this version
- **Schedules:** create, rename, duplicate, delete, open and save. You can add songs or free-text slides, drag to reorder, and duplicate or remove entries. Each song entry is pinned to a specific song revision. If a newer revision exists, you get an "Update to latest version" badge.
- **Slides:** a grid of thumbnails that look like the real output. Click selects a slide; double-click or Enter sends it live. The live slide and the next slide are highlighted, with an optional preview of the next slide's first line.
- **Live controls:** previous and next (also with the arrow keys and space), black screen, clear, separate on/off switches for the audience and stage outputs, an indicator of what is active, and a slide counter.
- **Song library:** search by title, artist or tag, with tag filters.
- **Song editor:** edit the song's details (title, artist, key, language, tags, notes). Add and reorder sections (Verse, Chorus, Bridge, Intro, Outro, Custom), add, remove and reorder slides, enter chords and notes for the stage only, and see a live preview. Saving creates a new revision.
- **Import:** from a .txt file or pasted text. It detects sections from headings like "Verse 1" or "[Chorus]" and from blank lines, and splits long sections by a maximum number of lines. You can correct everything in a preview before saving; nothing is saved automatically.
- **Settings:** General, Audience, Stage (layout and what to show), and Displays.
- **Outputs:** in the browser, an "Open output window" button opens a separate output view (/output/audience, /output/stage), kept in sync live. Each has fullscreen, automatic font sizing, and its own black-screen and on/off state. A label makes clear this is not native monitor assignment.
- **Example content:** about 5 public-domain hymns (Amazing Grace, How Great Thou Art, Holy Holy Holy, Be Thou My Vision, Great Is Thy Faithfulness) and 2 example schedules.

## Not real yet (interfaces plus documentation)
- Detecting monitors and assigning outputs to them, and native fullscreen windows. These come with Tauri.
- Storing data in SQLite. For now it uses the browser's own storage behind the same interface.
- Native open and save file dialogs. The browser's file picker is used for now.

## Technical details
- The project currently runs on TanStack Start (Vite + React + TS + Tailwind 4 + shadcn). The UI is client-only: the routes render on the client, and there are no server functions. That keeps it packageable as a static Tauri frontend. Option: convert to a plain Vite SPA later if Tauri bundling needs it.
- Structure:
  - `src/domain/` – types (Song, SongRevision, Section, Slide, Schedule, ScheduleEntry, OutputConfig), pure logic (slide flattening, the text-import parser, fitting font size to the slide)
  - `src/services/` – interfaces: `StorageService`, `DisplayService`, `WindowService`, `FileService`, `OutputBus`. Web implementations: IndexedDB through `idb`, `window.open` + BroadcastChannel, File input/Blob. Tauri stubs with TODOs. One `services/index.ts` chooses between them (`window.__TAURI__`).
  - `src/state/` – zustand stores: library, schedule, live presentation and settings. Each output's state (enabled, black, current slide) is independent.
  - `src/components/{schedule,slides,live,library,editor,import,settings,output}`
  - Routes: `/` workspace, `/library`, `/library/$songId`, `/import`, `/settings`, `/output/$kind`
- Versioning: `songs` (stable id, latestRevision) and `songRevisions` (id, songId, rev, content, createdAt). A schedule entry stores `{songId, revisionId}`.
- Drag and drop: @dnd-kit.
- Vitest tests for the import parser, slide splitting, revision pinning, and live navigation.
- `docs/TAURI.md` lists the Rust commands still needed: available_monitors, create_output_window(monitor, fullscreen), tauri-plugin-sql schema, and dialog/fs plugins.
- AGENTS.md records: offline only and no cloud, all native access through services/, and pure domain logic.
- Design tokens: charcoal oklch palette, 1px borders, small corner rounding, Inter UI font plus a lyrics font, a red "live" accent and an amber "preview" accent.

# Live Lyrics — Tauri 2 desktop build: what remains

The React app runs in a browser today with web implementations of every native service
(`src/services/web.ts`). Desktop builds swap in `src/services/tauri.ts`, which currently
throws "not implemented". `src/services/index.ts` picks the Tauri services only when
running inside Tauri **and** `VITE_USE_TAURI_SERVICES=1`, so the desktop shell can be
started before every service is done.

## 1. Project setup
- `bun add -d @tauri-apps/cli && bunx tauri init` (frontend dist: the client build output).
- The UI is client-only (`ssr: false` on every route, no server functions), so it can be
  served as static files. If the TanStack Start build output doesn't suit Tauri, switch
  to a SPA/prerender build; no app code depends on SSR.
- Plugins: `tauri-plugin-sql` (sqlite), `tauri-plugin-dialog`, `tauri-plugin-fs`.

## 2. StorageService → SQLite
Today: one IndexedDB key-value store holding the persisted library JSON.
Step 1 (drop-in): table `kv(key TEXT PRIMARY KEY, value TEXT)`, implement get/set/remove.
Step 2 (normalized, recommended):
```sql
CREATE TABLE songs (id TEXT PRIMARY KEY, latest_revision_id TEXT, latest_rev INT, created_at INT, updated_at INT);
CREATE TABLE song_revisions (id TEXT PRIMARY KEY, song_id TEXT, rev INT, created_at INT, content_json TEXT);
CREATE TABLE schedules (id TEXT PRIMARY KEY, name TEXT, created_at INT, updated_at INT);
CREATE TABLE schedule_entries (id TEXT PRIMARY KEY, schedule_id TEXT, position INT, type TEXT, song_id TEXT, revision_id TEXT, payload_json TEXT);
CREATE TABLE settings (key TEXT PRIMARY KEY, value_json TEXT);
```
Revisions are immutable; never delete a revision a schedule references.

## 3. DisplayService → monitors
`availableMonitors()` from `@tauri-apps/api/window` → map to `DisplayInfo`
(id = monitor name + position, label, size, primary).

## 4. WindowService → output windows
`openOutput(kind, { displayId, fullscreen })`: create `WebviewWindow("output-"+kind, { url: "/output/"+kind,
decorations: false, x, y })` positioned on the chosen monitor, then `setFullscreen(fullscreen)`.
Close via `WebviewWindow.getByLabel`.

## 5. OutputBus
BroadcastChannel works between same-origin Tauri webviews. Switch to `emit/listen` events if needed;
the message shape (`BusMessage`) stays the same.

## 6. FileService
`open({ filters })` + `readTextFile`, `save()` + `writeTextFile`.

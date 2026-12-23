import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { pushHistory, redoHistory, undoHistory, type HistoryStack } from "@/domain/history";
import { uid } from "@/domain/id";
import { DEFAULT_SETTINGS, mergeSettings, type Settings } from "@/domain/settings";
import { createSong, reviseSong, updateEntryToLatest } from "@/domain/songs";
import type { Schedule, ScheduleEntry, ScheduleTemplate, Song, SongContent, SongRevision } from "@/domain/types";
import { services } from "@/services";

export interface SongFolderRef {
  id: string;
  label: string;
}

export interface SongSourceRef {
  name: string;
  text: string;
  modifiedAt: number;
  folderId?: string;
}

interface LibraryState {
  hydrated: boolean;
  /** Primary connected song folder (first entry of `songFolders`), kept for backwards compatibility. */
  songFolder: SongFolderRef | null;
  /** All connected song folders scanned into the library. */
  songFolders: SongFolderRef[];
  songSources: Record<string, SongSourceRef>;
  folderError: string | null;
  folderBusy: boolean;
  songs: Record<string, Song>;
  revisions: Record<string, SongRevision>;
  schedules: Record<string, Schedule>;
  templates: Record<string, ScheduleTemplate>;
  activeScheduleId: string | null;
  /** In-memory undo/redo stacks per schedule ID (not persisted across sessions). */
  scheduleHistory: Record<string, HistoryStack<ScheduleEntry[]>>;
  settings: Settings;

  addSong(content: SongContent): Song;
  saveSong(songId: string, content: SongContent): Song | null;
  deleteSong(songId: string): void;

  createSchedule(name: string): string;
  renameSchedule(id: string, name: string): void;
  duplicateSchedule(id: string): string | null;
  deleteSchedule(id: string): void;
  setActiveSchedule(id: string): void;
  importSchedule(schedule: Schedule, revisions: SongRevision[]): string;

  addEntry(entry: ScheduleEntry, afterId?: string): void;
  removeEntry(entryId: string): void;
  duplicateEntry(entryId: string): void;
  moveEntry(from: number, to: number): void;
  updateEntry(entry: ScheduleEntry): void;
  updateEntryToLatest(entryId: string): void;
  undoSchedule(): boolean;
  redoSchedule(): boolean;

  saveTemplate(template: ScheduleTemplate): void;
  deleteTemplate(id: string): void;

  updateSettings(patch: (s: Settings) => Settings): void;
}

const persistentStorage = createJSONStorage(() => ({
  getItem: (k: string) => services.storage.get(k),
  setItem: (k: string, v: string) => services.storage.set(k, v),
  removeItem: (k: string) => services.storage.remove(k),
}));

function withActive(state: LibraryState, fn: (s: Schedule) => Schedule): Partial<LibraryState> {
  const id = state.activeScheduleId;
  const sch = id ? state.schedules[id] : undefined;
  if (!id || !sch) return {};
  const nextSch = fn(sch);
  if (nextSch === sch) return {};
  const nextHistory = {
    ...state.scheduleHistory,
    [id]: pushHistory(state.scheduleHistory[id], sch.entries),
  };
  return {
    schedules: { ...state.schedules, [id]: { ...nextSch, updatedAt: Date.now() } },
    scheduleHistory: nextHistory,
  };
}

export const useLibrary = create<LibraryState>()(
  persist(
    (set, get) => ({
      hydrated: false,
      songFolder: null,
      songFolders: [],
      songSources: {},
      folderError: null,
      folderBusy: false,
      songs: {},
      revisions: {},
      schedules: {},
      templates: {},
      activeScheduleId: null,
      scheduleHistory: {},
      settings: DEFAULT_SETTINGS,

      addSong(content) {
        const { song, revision } = createSong(content);
        set((s) => ({ songs: { ...s.songs, [song.id]: song }, revisions: { ...s.revisions, [revision.id]: revision } }));
        return song;
      },
      saveSong(songId, content) {
        const current = get().songs[songId];
        if (!current) return null;
        const { song, revision } = reviseSong(current, content);
        set((s) => ({ songs: { ...s.songs, [song.id]: song }, revisions: { ...s.revisions, [revision.id]: revision } }));
        return song;
      },
      deleteSong(songId) {
        // Revisions stay so schedules that pin them keep working.
        set((s) => {
          const songs = { ...s.songs };
          delete songs[songId];
          return { songs };
        });
      },

      createSchedule(name) {
        const now = Date.now();
        const sch: Schedule = { id: uid("sch"), name, entries: [], createdAt: now, updatedAt: now };
        set((s) => ({ schedules: { ...s.schedules, [sch.id]: sch }, activeScheduleId: sch.id }));
        return sch.id;
      },
      renameSchedule(id, name) {
        set((s) => {
          const sch = s.schedules[id];
          return sch ? { schedules: { ...s.schedules, [id]: { ...sch, name, updatedAt: Date.now() } } } : {};
        });
      },
      duplicateSchedule(id) {
        const sch = get().schedules[id];
        if (!sch) return null;
        const now = Date.now();
        const copy: Schedule = {
          ...sch,
          id: uid("sch"),
          name: `${sch.name} (copy)`,
          createdAt: now,
          updatedAt: now,
          entries: sch.entries.map((e) => ({ ...e, id: uid("ent") })),
        };
        set((s) => ({ schedules: { ...s.schedules, [copy.id]: copy }, activeScheduleId: copy.id }));
        return copy.id;
      },
      deleteSchedule(id) {
        set((s) => {
          const schedules = { ...s.schedules };
          delete schedules[id];
          const scheduleHistory = { ...s.scheduleHistory };
          delete scheduleHistory[id];
          const nextActive = s.activeScheduleId === id ? (Object.keys(schedules)[0] ?? null) : s.activeScheduleId;
          return { schedules, scheduleHistory, activeScheduleId: nextActive };
        });
      },
      setActiveSchedule(id) {
        set({ activeScheduleId: id });
      },
      importSchedule(schedule, revisions) {
        const now = Date.now();
        const sch: Schedule = { ...schedule, id: uid("sch"), createdAt: now, updatedAt: now };
        set((s) => {
          const revs = { ...s.revisions };
          for (const r of revisions) revs[r.id] ??= r;
          return { schedules: { ...s.schedules, [sch.id]: sch }, revisions: revs, activeScheduleId: sch.id };
        });
        return sch.id;
      },

      addEntry(entry, afterId) {
        set((s) =>
          withActive(s, (sch) => {
            const idx = afterId ? sch.entries.findIndex((e) => e.id === afterId) : -1;
            const entries = [...sch.entries];
            if (idx >= 0) entries.splice(idx + 1, 0, entry);
            else entries.push(entry);
            return { ...sch, entries };
          }),
        );
      },
      removeEntry(entryId) {
        set((s) => withActive(s, (sch) => ({ ...sch, entries: sch.entries.filter((e) => e.id !== entryId) })));
      },
      duplicateEntry(entryId) {
        set((s) =>
          withActive(s, (sch) => {
            const idx = sch.entries.findIndex((e) => e.id === entryId);
            const e = sch.entries[idx];
            if (!e) return sch;
            const entries = [...sch.entries];
            entries.splice(idx + 1, 0, { ...e, id: uid("ent") });
            return { ...sch, entries };
          }),
        );
      },
      moveEntry(from, to) {
        set((s) =>
          withActive(s, (sch) => {
            const entries = [...sch.entries];
            const [item] = entries.splice(from, 1);
            if (!item) return sch;
            entries.splice(to, 0, item);
            return { ...sch, entries };
          }),
        );
      },
      updateEntry(entry) {
        set((s) => withActive(s, (sch) => ({ ...sch, entries: sch.entries.map((e) => (e.id === entry.id ? entry : e)) })));
      },
      updateEntryToLatest(entryId) {
        set((s) => withActive(s, (sch) => updateEntryToLatest(sch, entryId, s.songs)));
      },
      undoSchedule() {
        const state = get();
        const id = state.activeScheduleId;
        const sch = id ? state.schedules[id] : undefined;
        if (!id || !sch) return false;
        const res = undoHistory(state.scheduleHistory[id], sch.entries);
        if (!res) return false;
        set((s) => ({
          schedules: { ...s.schedules, [id]: { ...sch, entries: res.next, updatedAt: Date.now() } },
          scheduleHistory: { ...s.scheduleHistory, [id]: res.stack },
        }));
        return true;
      },
      redoSchedule() {
        const state = get();
        const id = state.activeScheduleId;
        const sch = id ? state.schedules[id] : undefined;
        if (!id || !sch) return false;
        const res = redoHistory(state.scheduleHistory[id], sch.entries);
        if (!res) return false;
        set((s) => ({
          schedules: { ...s.schedules, [id]: { ...sch, entries: res.next, updatedAt: Date.now() } },
          scheduleHistory: { ...s.scheduleHistory, [id]: res.stack },
        }));
        return true;
      },

      saveTemplate(template) {
        set((s) => ({ templates: { ...s.templates, [template.id]: template } }));
      },
      deleteTemplate(id) {
        set((s) => {
          const templates = { ...s.templates };
          delete templates[id];
          return { templates };
        });
      },

      updateSettings(patch) {
        set((s) => ({ settings: patch(s.settings) }));
      },
    }),
    {
      name: "live-lyrics-library",
      version: 1,
      storage: persistentStorage,
      skipHydration: true,
      partialize: (s) => ({
        songs: s.songs,
        revisions: s.revisions,
        schedules: s.schedules,
        templates: s.templates,
        activeScheduleId: s.activeScheduleId,
        settings: s.settings,
        songFolder: s.songFolder,
        songFolders: s.songFolders,
        songSources: s.songSources,
      }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<LibraryState>;
        const folders = p.songFolders?.length ? p.songFolders : p.songFolder ? [p.songFolder] : [];
        return {
          ...current,
          ...p,
          templates: p.templates ?? {},
          songFolders: folders,
          songFolder: folders[0] ?? null,
          settings: mergeSettings(p.settings),
        };
      },
    },
  ),
);

let hydrating: Promise<void> | null = null;
/** Load cached revisions/settings, then refresh the connected folder. Never seed songs. */
export function hydrateLibrary(): Promise<void> {
  hydrating ??= (async () => {
    await useLibrary.persist.rehydrate();
    const state = useLibrary.getState();
    if (state.songFolders.length > 0 || state.songFolder) {
      const { refreshSongFolder } = await import("./songFiles");
      await refreshSongFolder().catch(() => {});
    }
    useLibrary.setState({ hydrated: true });
  })();
  return hydrating;
}

export function useActiveSchedule(): Schedule | null {
  return useLibrary((s) => (s.activeScheduleId ? (s.schedules[s.activeScheduleId] ?? null) : null));
}

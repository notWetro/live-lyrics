import { uid } from "@/domain/id";
import { llFilename, parseLl, serializeLl } from "@/domain/ll";
import { createSong, reviseSong } from "@/domain/songs";
import type { Song, SongContent } from "@/domain/types";
import { services } from "@/services";
import { useLibrary, type SongFolderRef } from "./library";

let queue = Promise.resolve();
function run<T>(operation: () => Promise<T>): Promise<T> {
  const task = queue.then(async () => {
    useLibrary.setState({ folderBusy: true, folderError: null });
    try { return await operation(); }
    catch (error) {
      useLibrary.setState({ folderError: error instanceof Error ? error.message : String(error) });
      throw error;
    } finally { useLibrary.setState({ folderBusy: false }); }
  });
  queue = task.then(() => {}, () => {});
  return task;
}

export function getConnectedSongFolders(state = useLibrary.getState()): SongFolderRef[] {
  if (state.songFolders.length > 0) return state.songFolders;
  return state.songFolder ? [state.songFolder] : [];
}

function dedupeFolders(folders: SongFolderRef[]): SongFolderRef[] {
  const seen = new Set<string>();
  const out: SongFolderRef[] = [];
  for (const folder of folders) {
    if (seen.has(folder.id)) continue;
    seen.add(folder.id);
    out.push(folder);
  }
  return out;
}

async function scan(foldersInput: SongFolderRef[]) {
  const folders = dedupeFolders(foldersInput);
  const state = useLibrary.getState();
  if (folders.length === 0) {
    useLibrary.setState({ songFolder: null, songFolders: [], songs: {}, songSources: {} });
    return;
  }

  const prevFolders = getConnectedSongFolders(state);
  const prevFolderIds = new Set(prevFolders.map((f) => f.id));
  const fallbackPrevFolderId = state.songFolder?.id;

  const files: { folder: SongFolderRef; file: { name: string; text: string; modifiedAt: number }; parsed: ReturnType<typeof parseLl> }[] = [];
  for (const folder of folders) {
    const names = await services.songFolder.list(folder.id);
    const folderFiles = await Promise.all(
      names.map(async (name) => {
        try {
          const file = await services.songFolder.read(folder.id, name);
          return { folder, file, parsed: parseLl(file.text, name) };
        } catch (error) {
          throw new Error(`${name}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }),
    );
    files.push(...folderFiles);
  }

  const songs: typeof state.songs = {};
  const revisions = { ...state.revisions };
  const songSources: typeof state.songSources = {};

  for (const { folder, file, parsed } of files) {
    const knownFolder = prevFolderIds.has(folder.id);
    const oldId = knownFolder
      ? Object.keys(state.songSources).find((id) => {
          const src = state.songSources[id];
          return src && (src.folderId ?? fallbackPrevFolderId) === folder.id && src.name === file.name;
        })
      : undefined;
    const id = parsed.songId ?? oldId ?? uid("song");
    if (songs[id]) throw new Error(`Duplicate song ID in ${file.name}. Give each .ll file its own songId.`);
    const old = state.songs[id];
    const source = knownFolder ? state.songSources[id] : undefined;
    if (old && source?.text === file.text) songs[id] = { ...old, updatedAt: file.modifiedAt };
    else if (old) {
      const updated = reviseSong(old, parsed.content, file.modifiedAt);
      songs[id] = updated.song;
      revisions[updated.revision.id] = updated.revision;
    } else {
      const created = createSong(parsed.content, file.modifiedAt);
      songs[id] = { ...created.song, id };
      revisions[created.revision.id] = { ...created.revision, songId: id };
    }
    songSources[id] = { ...file, folderId: folder.id };
  }
  useLibrary.setState({ songFolder: folders[0] ?? null, songFolders: folders, songs, revisions, songSources });
}

/** Connects a song folder, replacing the currently connected folder(s). */
export function connectSongFolder() {
  // Show the picker immediately, while the browser still has a user gesture.
  const picked = services.songFolder.connect();
  return run(async () => {
    const folder = await picked;
    if (folder) await scan([folder]);
  });
}

/** Adds an additional song folder alongside any already connected folders. */
export function addSongFolder() {
  const picked = services.songFolder.connect();
  return run(async () => {
    const folder = await picked;
    if (!folder) return;
    const current = getConnectedSongFolders();
    await scan([...current, folder]);
  });
}

/** Disconnects one song folder and refreshes the remaining connected folders. */
export function removeSongFolder(folderId: string) {
  return run(async () => {
    const remaining = getConnectedSongFolders().filter((f) => f.id !== folderId);
    await scan(remaining);
  });
}

export function refreshSongFolder() {
  return run(async () => {
    const folders = getConnectedSongFolders();
    if (folders.length > 0) await scan(folders);
  });
}

export function checkSongFile(songId: string): Promise<boolean> {
  return run(async () => {
    const state = useLibrary.getState();
    const source = state.songSources[songId];
    const folderId = source?.folderId ?? state.songFolder?.id;
    if (!folderId || !source) return false;
    const file = await services.songFolder.read(folderId, source.name);
    if (file.text === source.text) return false;
    const parsed = parseLl(file.text, file.name);
    if (parsed.songId && parsed.songId !== songId) throw new Error("The file's songId has changed. Refresh the library before using it.");
    state.saveSong(songId, parsed.content);
    useLibrary.setState((s) => ({ songSources: { ...s.songSources, [songId]: { ...file, folderId } } }));
    return true;
  });
}

export function saveSongFile(songId: string | null, content: SongContent, targetFolderId?: string): Promise<Song> {
  return run(async () => {
    const state = useLibrary.getState();
    const folders = getConnectedSongFolders(state);
    const source = songId ? state.songSources[songId] : undefined;
    const folderId = source
      ? (source.folderId ?? state.songFolder?.id ?? folders[0]?.id)
      : (targetFolderId && folders.some((f) => f.id === targetFolderId) ? targetFolderId : folders[0]?.id);
    if (!folderId) throw new Error("Connect a song folder in the library before saving.");
    if (source) {
      const current = await services.songFolder.read(folderId, source.name);
      if (current.text !== source.text) throw new Error("This song changed in its file. Close the editor, refresh the library, and reopen it before saving.");
    }
    const id = songId ?? uid("song");
    const name = source?.name ?? llFilename(content.title, id);
    if (!source && (await services.songFolder.list(folderId)).some((n) => n.toLowerCase() === name.toLowerCase())) throw new Error("A file with this name already exists. Refresh the library first.");
    const text = serializeLl(content, id);
    await services.songFolder.write(folderId, name, text);
    const file = await services.songFolder.read(folderId, name);
    const existing = state.songs[id];
    const saved = existing ? reviseSong(existing, content, file.modifiedAt) : createSong(content, file.modifiedAt);
    const song = { ...saved.song, id };
    const revision = { ...saved.revision, songId: id };
    useLibrary.setState((s) => ({
      songs: { ...s.songs, [id]: song },
      revisions: { ...s.revisions, [revision.id]: revision },
      songSources: { ...s.songSources, [id]: { ...file, folderId } },
    }));
    return song;
  });
}

export function deleteSongFile(songId: string) {
  return run(async () => {
    const state = useLibrary.getState();
    const source = state.songSources[songId];
    const folderId = source?.folderId ?? state.songFolder?.id;
    if (folderId && source) await services.songFolder.remove(folderId, source.name);
    state.deleteSong(songId);
    useLibrary.setState((s) => { const songSources = { ...s.songSources }; delete songSources[songId]; return { songSources }; });
  });
}

import { uid } from "@/domain/id";
import { llFilename, parseLl, serializeLl } from "@/domain/ll";
import { createSong, reviseSong } from "@/domain/songs";
import type { Song, SongContent } from "@/domain/types";
import { services } from "@/services";
import { useLibrary } from "./library";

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

async function scan(folder: { id: string; label: string }) {
  const state = useLibrary.getState();
  const sameFolder = state.songFolder?.id === folder.id;
  const names = await services.songFolder.list(folder.id);
  const files = await Promise.all(names.map(async (name) => {
    try {
      const file = await services.songFolder.read(folder.id, name);
      return { file, parsed: parseLl(file.text, name) };
    } catch (error) { throw new Error(`${name}: ${error instanceof Error ? error.message : String(error)}`); }
  }));
  const songs: typeof state.songs = {};
  const revisions = { ...state.revisions };
  const songSources: typeof state.songSources = {};
  for (const { file, parsed } of files) {
    const oldId = sameFolder ? Object.keys(state.songSources).find((id) => state.songSources[id]?.name === file.name) : undefined;
    const id = parsed.songId ?? oldId ?? uid("song");
    if (songs[id]) throw new Error(`Duplicate song ID in ${file.name}. Give each .ll file its own songId.`);
    const old = state.songs[id];
    const source = sameFolder ? state.songSources[id] : undefined;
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
    songSources[id] = file;
  }
  useLibrary.setState({ songFolder: folder, songs, revisions, songSources });
}

export function connectSongFolder() {
  // Show the picker immediately, while the browser still has a user gesture.
  const picked = services.songFolder.connect();
  return run(async () => { const folder = await picked; if (folder) await scan(folder); });
}
export function refreshSongFolder() {
  return run(async () => { const folder = useLibrary.getState().songFolder; if (folder) await scan(folder); });
}

export function checkSongFile(songId: string): Promise<boolean> {
  return run(async () => {
    const state = useLibrary.getState();
    const source = state.songSources[songId];
    if (!state.songFolder || !source) return false;
    const file = await services.songFolder.read(state.songFolder.id, source.name);
    if (file.text === source.text) return false;
    const parsed = parseLl(file.text, file.name);
    if (parsed.songId && parsed.songId !== songId) throw new Error("The file's songId has changed. Refresh the library before using it.");
    state.saveSong(songId, parsed.content);
    useLibrary.setState((s) => ({ songSources: { ...s.songSources, [songId]: file } }));
    return true;
  });
}

export function saveSongFile(songId: string | null, content: SongContent): Promise<Song> {
  return run(async () => {
    const state = useLibrary.getState();
    const folder = state.songFolder;
    if (!folder) throw new Error("Connect a song folder in the library before saving.");
    const source = songId ? state.songSources[songId] : undefined;
    if (source) {
      const current = await services.songFolder.read(folder.id, source.name);
      if (current.text !== source.text) throw new Error("This song changed in its file. Close the editor, refresh the library, and reopen it before saving.");
    }
    const id = songId ?? uid("song");
    const name = source?.name ?? llFilename(content.title, id);
    if (!source && (await services.songFolder.list(folder.id)).some((n) => n.toLowerCase() === name.toLowerCase())) throw new Error("A file with this name already exists. Refresh the library first.");
    const text = serializeLl(content, id);
    await services.songFolder.write(folder.id, name, text);
    const file = await services.songFolder.read(folder.id, name);
    const existing = state.songs[id];
    const saved = existing ? reviseSong(existing, content, file.modifiedAt) : createSong(content, file.modifiedAt);
    const song = { ...saved.song, id };
    const revision = { ...saved.revision, songId: id };
    useLibrary.setState((s) => ({ songs: { ...s.songs, [id]: song }, revisions: { ...s.revisions, [revision.id]: revision }, songSources: { ...s.songSources, [id]: file } }));
    return song;
  });
}

export function deleteSongFile(songId: string) {
  return run(async () => {
    const state = useLibrary.getState();
    const source = state.songSources[songId];
    if (state.songFolder && source) await services.songFolder.remove(state.songFolder.id, source.name);
    state.deleteSong(songId);
    useLibrary.setState((s) => { const songSources = { ...s.songSources }; delete songSources[songId]; return { songSources }; });
  });
}
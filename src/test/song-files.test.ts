import { beforeEach, describe, expect, it, vi } from "vitest";
import { LL_METADATA, parseLl, serializeLl } from "@/domain/ll";
import { audienceNextLine } from "@/domain/output";
import { entrySlides } from "@/domain/slides";
import type { SongContent } from "@/domain/types";

const disk = vi.hoisted(() => ({
  files: new Map<string, { text: string; modifiedAt: number }>(),
  folders: new Map<string, Map<string, { text: string; modifiedAt: number }>>(),
  folder: { id: "/songs", label: "Songs" },
  windowCalls: [] as string[],
}));
function folderMap(id: string) {
  if (id === "/songs") return disk.files;
  let map = disk.folders.get(id);
  if (!map) {
    map = new Map();
    disk.folders.set(id, map);
  }
  return map;
}
vi.mock("@/services", () => ({ services: {
  storage: { get: async () => null, set: async () => {}, remove: async () => {} },
  windows: {
    native: false,
    openOutput: async (kind: string, opts: { displayId: string; fullscreen: boolean }) => { disk.windowCalls.push(`open:${kind}:${opts.displayId}:${opts.fullscreen}`); },
    closeOutput: async (kind: string) => { disk.windowCalls.push(`close:${kind}`); },
    toggleFullscreen: async () => {},
    quit: async () => {},
  },
  songFolder: {
    connect: async () => disk.folder,
    list: async (id: string) => [...folderMap(id).keys()].filter((n) => n.endsWith(".ll")),
    read: async (id: string, name: string) => { const f = folderMap(id).get(name); if (!f) throw new Error("File missing"); return { name, ...f }; },
    write: async (id: string, name: string, text: string) => { folderMap(id).set(name, { text, modifiedAt: 1234 }); },
    remove: async (id: string, name: string) => { folderMap(id).delete(name); },
  },
} }));
import { hydrateLibrary, useLibrary } from "@/state/library";
import { addSongFolder, checkSongFile, connectSongFolder, deleteSongFile, refreshSongFolder, removeSongFolder, saveSongFile } from "@/state/songFiles";
import { buildFrames, sendSelectedLive, setOutputEnabled, stepLive, syncOpenOutputDisplay } from "@/state/presentation";
import { useLive } from "@/state/live";
import { DEFAULT_SETTINGS } from "@/domain/settings";

const song: SongContent = { title: "Test Song", artist: "Author", key: "G", bpm: 120, language: "English", tags: ["Worship"], notes: "Stage only", sections: [
  { id: "verse", type: "verse", label: "Verse 1", slides: [{ id: "one", text: "[G]First line\n\nSecond line", stageNotes: "Solo" }, { id: "two", text: "Next line\nLast line", chords: "C G" }] },
], arrangements: [{ id: "version", name: "Acoustic", description: "Quiet", sectionIds: ["verse"], key: "A", bpm: 100 }] };

beforeEach(() => {
  disk.files.clear();
  disk.folders.clear();
  disk.folder = { id: "/songs", label: "Songs" };
  useLibrary.setState({ songs: {}, revisions: {}, schedules: {}, activeScheduleId: null, songFolder: null, songFolders: [], songSources: {}, folderError: null });
  useLive.setState({ selectedEntryId: null, selectedSlideIndex: 0, liveEntryId: null, liveSlideIndex: 0, cleared: true });
});

describe(".ll format", () => {
  it("separates slides with --- and stores all metadata below the lyrics", () => {
    const text = serializeLl(song, "test_song");
    expect(text.split(LL_METADATA)[0]).toBe("[G]First line\n\nSecond line\n---\nNext line\nLast line\n\n");
    expect(parseLl(text)).toEqual({ songId: "test_song", content: song });
  });
  it("accepts lyrics-only .ll files without splitting blank lines", () => {
    const parsed = parseLl("Line one\n\nLine two\n---\nLine three", "My Song.ll");
    expect(parsed.content.title).toBe("My Song");
    expect(parsed.content.sections.flatMap((s) => s.slides.map((sl) => sl.text))).toEqual(["Line one\n\nLine two", "Line three"]);
  });
  it("preserves empty slides and normalizes Windows line endings", () => {
    const content = { ...song, sections: [{ id: "s", type: "verse" as const, label: "V", slides: [{ id: "a", text: "" }, { id: "b", text: "Text" }, { id: "c", text: "" }] }], arrangements: [] };
    expect(parseLl(serializeLl(content, "s").replace(/\n/g, "\r\n")).content).toEqual(content);
  });
  it("rejects invalid footer data rather than saving it as lyrics", () => {
    expect(() => parseLl(`Lyrics\n${LL_METADATA}\n{bad}`)).toThrow();
    expect(() => serializeLl({ ...song, sections: [{ id: "s", type: "verse", label: "V", slides: [{ id: "a", text: "---" }] }] }, "s")).toThrow();
  });
});

describe("folder library", () => {
  it("starts without random library or schedule data", async () => {
    await hydrateLibrary();
    expect(useLibrary.getState().songs).toEqual({});
    expect(useLibrary.getState().schedules).toEqual({});
  });
  it("reads songs and modification dates directly from a connected folder", async () => {
    disk.files.set("song.ll", { text: serializeLl(song, "test_song"), modifiedAt: 500 });
    disk.files.set("ignore.txt", { text: "Not a song", modifiedAt: 600 });
    await connectSongFolder();
    expect(Object.keys(useLibrary.getState().songs)).toEqual(["test_song"]);
    expect(useLibrary.getState().songSources["test_song"]?.modifiedAt).toBe(500);
    expect(useLibrary.getState().songFolder?.id).toBe("/songs");
  });
  it("checks changed files and offers a new revision without changing scheduled pins", async () => {
    disk.files.set("song.ll", { text: serializeLl(song, "test_song"), modifiedAt: 500 });
    await connectSongFolder();
    const lib = useLibrary.getState();
    const revisionId = lib.songs["test_song"]?.latestRevisionId ?? "missing";
    lib.createSchedule("Service");
    useLibrary.getState().addEntry({ id: "entry", type: "song", songId: "test_song", revisionId });
    disk.files.set("song.ll", { text: serializeLl({ ...song, title: "Updated" }, "test_song"), modifiedAt: 700 });
    expect(await checkSongFile("test_song")).toBe(true);
    expect(await checkSongFile("test_song")).toBe(false);
    const current = useLibrary.getState();
    expect(current.songs["test_song"]?.latestRev).toBe(2);
    expect(current.revisions[revisionId]?.content.title).toBe("Test Song");
    expect(current.schedules[current.activeScheduleId ?? ""]?.entries[0]).toMatchObject({ revisionId });
  });
  it("writes new songs as .ll and removes deleted files from the library", async () => {
    await connectSongFolder();
    const saved = await saveSongFile(null, song);
    const source = useLibrary.getState().songSources[saved.id];
    expect(source?.name.endsWith(".ll")).toBe(true);
    expect(parseLl(disk.files.get(source?.name ?? "")?.text ?? "").content).toEqual(song);
    await deleteSongFile(saved.id);
    expect(disk.files.size).toBe(0);
    expect(useLibrary.getState().songs[saved.id]).toBeUndefined();
    expect(useLibrary.getState().revisions[saved.latestRevisionId]?.content).toEqual(song);
  });
  it("does not overwrite externally changed files", async () => {
    await connectSongFolder();
    const saved = await saveSongFile(null, song);
    const name = useLibrary.getState().songSources[saved.id]?.name ?? "missing";
    disk.files.set(name, { text: "External edit", modifiedAt: 900 });
    await expect(saveSongFile(saved.id, song)).rejects.toThrow("changed in its file");
    expect(disk.files.get(name)?.text).toBe("External edit");
  });
  it("refresh removes missing files but retains immutable snapshots", async () => {
    await connectSongFolder();
    const saved = await saveSongFile(null, song);
    disk.files.clear();
    await refreshSongFolder();
    expect(useLibrary.getState().songs).toEqual({});
    expect(useLibrary.getState().revisions[saved.latestRevisionId]?.content).toEqual(song);
  });
  it("a malformed folder file does not discard the last readable library", async () => {
    await connectSongFolder();
    const saved = await saveSongFile(null, song);
    disk.files.set("broken.ll", { text: `Bad\n${LL_METADATA}\n{`, modifiedAt: 0 });
    await expect(refreshSongFolder()).rejects.toThrow("broken.ll");
    expect(useLibrary.getState().songs[saved.id]).toBeDefined();
  });
  it("adds multiple song folders, edits/checks songs in their own folder, and removes folders independently", async () => {
    disk.files.set("song-a.ll", { text: serializeLl({ ...song, title: "Song A" }, "song_a"), modifiedAt: 100 });
    await connectSongFolder();

    const extraFiles = folderMap("/youth");
    extraFiles.set("song-b.ll", { text: serializeLl({ ...song, title: "Song B" }, "song_b"), modifiedAt: 200 });
    disk.folder = { id: "/youth", label: "Youth" };
    await addSongFolder();

    const state = useLibrary.getState();
    expect(state.songFolders.map((f) => f.id)).toEqual(["/songs", "/youth"]);
    expect(Object.keys(state.songs).sort()).toEqual(["song_a", "song_b"]);
    expect(state.songSources["song_a"]?.folderId).toBe("/songs");
    expect(state.songSources["song_b"]?.folderId).toBe("/youth");

    // Editing a song from the second folder saves back into the second folder.
    await saveSongFile("song_b", { ...song, title: "Song B Edited" });
    expect(parseLl(extraFiles.get("song-b.ll")?.text ?? "").content.title).toBe("Song B Edited");
    expect(disk.files.has("song-b.ll")).toBe(false);

    // Removing the first folder keeps the second folder and its songs intact.
    await removeSongFolder("/songs");
    const afterRemove = useLibrary.getState();
    expect(afterRemove.songFolders.map((f) => f.id)).toEqual(["/youth"]);
    expect(afterRemove.songFolder?.id).toBe("/youth");
    expect(Object.keys(afterRemove.songs)).toEqual(["song_b"]);
  });
});

describe("audience next line and placeholders", () => {
  it("shows only the first next lyric line when enabled", () => {
    expect(audienceNextLine({ text: "Current" }, { text: "Next line\nOther line" }, true)).toBe("Next line");
    expect(audienceNextLine({ text: "Current" }, { text: "Next" }, false)).toBe("");
    expect(audienceNextLine(null, { text: "Next" }, true)).toBe("");
    expect(audienceNextLine({ text: "Current" }, null, true)).toBe("");
  });
  it("placeholders are saved, duplicated, renamed and removed without slides", () => {
    const lib = useLibrary.getState();
    const id = lib.createSchedule("Service");
    lib.addEntry({ id: "marker", type: "placeholder", title: "Opening worship" });
    lib.duplicateEntry("marker");
    lib.updateEntry({ id: "marker", type: "placeholder", title: "Closing worship" });
    const entries = useLibrary.getState().schedules[id]?.entries ?? [];
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({ type: "placeholder", title: "Closing worship" });
    const first = entries[0];
    expect(first && entrySlides(first, {})).toEqual([]);
    lib.removeEntry("marker");
    expect(useLibrary.getState().schedules[id]?.entries).toHaveLength(1);
  });
  it("live navigation and next-line lookup skip placeholders, and Go live does not project them", () => {
    const lib = useLibrary.getState();
    const id = lib.createSchedule("Service");
    lib.addEntry({ id: "a", type: "text", title: "A", slides: [{ id: "sl_a1", text: "Line one" }, { id: "sl_a2", text: "Last slide" }] });
    lib.addEntry({ id: "marker", type: "placeholder", title: "Prayer" });
    lib.addEntry({ id: "b", type: "text", title: "B", slides: [{ id: "sl_b", text: "Next lyric\nOther lyric" }] });
    // Inside a song, audience next line shows the next slide of the same song.
    useLive.getState().goLive("a", 0);
    const firstFrames = buildFrames(useLibrary.getState().schedules[id] ?? null, {}, DEFAULT_SETTINGS, useLive.getState());
    expect(firstFrames.audience.next?.text).toBe("Last slide");
    // On the last slide of a song, audience next line is empty (never crosses to the next song), while stage still looks ahead skipping placeholders.
    useLive.getState().goLive("a", 1);
    const lastFrames = buildFrames(useLibrary.getState().schedules[id] ?? null, {}, DEFAULT_SETTINGS, useLive.getState());
    expect(lastFrames.audience.next).toBeNull();
    expect(audienceNextLine(lastFrames.audience.slide, lastFrames.audience.next, true)).toBe("");
    expect(lastFrames.stage.next?.text).toBe("Next lyric\nOther lyric");
    useLive.getState().selectEntry("marker");
    sendSelectedLive();
    expect(useLive.getState().liveEntryId).toBe("a");
    stepLive(1);
    expect(useLive.getState().liveEntryId).toBe("b");
    stepLive(-1);
    expect(useLive.getState().liveEntryId).toBe("a");
    useLive.getState().clear();
    useLive.getState().selectEntry("marker");
    stepLive(1);
    expect(useLive.getState().liveEntryId).toBe("b");
  });

  it("output on/off switch opens and closes the output window on the configured monitor", async () => {
    disk.windowCalls.length = 0;
    useLibrary.getState().updateSettings((s) => ({ ...s, displays: { ...s.displays, audienceDisplayId: "mon-2", stageDisplayId: "mon-3", fullscreen: true } }));
    await setOutputEnabled("audience", true);
    expect(useLive.getState().outputs.audience.enabled).toBe(true);
    expect(disk.windowCalls).toEqual(["open:audience:mon-2:true"]);

    useLibrary.getState().updateSettings((s) => ({ ...s, displays: { ...s.displays, audienceDisplayId: "mon-4" } }));
    await syncOpenOutputDisplay("audience");
    expect(disk.windowCalls).toEqual(["open:audience:mon-2:true", "open:audience:mon-4:true"]);

    await setOutputEnabled("audience", false);
    expect(useLive.getState().outputs.audience.enabled).toBe(false);
    expect(disk.windowCalls).toEqual(["open:audience:mon-2:true", "open:audience:mon-4:true", "close:audience"]);
  });

  it("respects endOfEntryAction (next, stay, clear) when stepping forward on the last slide of a song or PDF", () => {
    const lib = useLibrary.getState();
    lib.createSchedule("Service");
    lib.addEntry({ id: "pdf", type: "presentation", title: "Deck", presentationId: "p1", pageCount: 2 });
    lib.addEntry({ id: "next", type: "text", title: "Next", slides: [{ id: "n1", text: "Hello" }] });

    // Mode: stay
    useLibrary.getState().updateSettings((s) => ({ ...s, general: { ...s.general, endOfEntryAction: "stay" } }));
    useLive.getState().goLive("pdf", 1);
    stepLive(1);
    expect(useLive.getState()).toMatchObject({ liveEntryId: "pdf", liveSlideIndex: 1, cleared: false });

    // Mode: clear (go black / blank)
    useLibrary.getState().updateSettings((s) => ({ ...s, general: { ...s.general, endOfEntryAction: "clear" } }));
    stepLive(1);
    expect(useLive.getState()).toMatchObject({ liveEntryId: "pdf", liveSlideIndex: 1, cleared: true });
    // A second accidental Next click stays cleared rather than flashing the last slide back on air.
    stepLive(1);
    expect(useLive.getState().cleared).toBe(true);
    // Prev restores the last slide cleanly.
    stepLive(-1);
    expect(useLive.getState()).toMatchObject({ liveEntryId: "pdf", liveSlideIndex: 1, cleared: false });
    // Selecting the next entry while cleared and pressing Next puts it live.
    stepLive(1);
    expect(useLive.getState().cleared).toBe(true);
    useLive.getState().selectEntry("next");
    stepLive(1);
    expect(useLive.getState()).toMatchObject({ liveEntryId: "next", liveSlideIndex: 0, cleared: false });

    // Mode: next (default)
    useLibrary.getState().updateSettings((s) => ({ ...s, general: { ...s.general, endOfEntryAction: "next" } }));
    useLive.getState().goLive("pdf", 1);
    stepLive(1);
    expect(useLive.getState()).toMatchObject({ liveEntryId: "next", liveSlideIndex: 0, cleared: false });
  });
});
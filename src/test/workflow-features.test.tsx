import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SongEditor } from "@/components/editor/SongEditor";
import { ChurchToolsSongPane } from "@/components/import/ChurchToolsSongPane";
import { QuickSearchDialog } from "@/components/schedule/QuickSearchDialog";
import { emptyHistory, pushHistory, redoHistory, undoHistory } from "@/domain/history";
import { looksLikeChordPro, parseChordPro } from "@/domain/import/chordpro";
import { looksLikeOpenLyrics, parseOpenLyrics } from "@/domain/import/openlyrics";
import { serializeLl } from "@/domain/ll";
import { DEFAULT_SETTINGS } from "@/domain/settings";
import { createSong } from "@/domain/songs";
import type { SongContent } from "@/domain/types";
import { services } from "@/services";
import { useChurchTools } from "@/state/churchtools";
import { useLibrary } from "@/state/library";
import { useLive } from "@/state/live";
import { loadPresentationPage, removePresentationIfUnused, savePresentation, usePresentations } from "@/state/presentations";

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}));

describe("ChordPro & OpenLyrics pure importers", () => {
  it("parses ChordPro directives, sections, inline chords, metadata, and ignores guitar tabs", () => {
    const raw = `# Comment line
{title: Amazing Grace}
{artist: John Newton}
{key: G}
{tempo: 72}
{ccli: 22025}
{tags: Classic, Hymn}

{sov: Verse 1}
[G]Amazing [G7]grace how [C]sweet the [G]sound
That saved a wretch like [D]me
{eov}

{sot}
e|---3---3---|
{eot}

{soc}
[G]My chains are [C]gone
I've been set [G]free
{eoc}

{c: Bridge}
[Em]Praise God [C]praise God`;

    expect(looksLikeChordPro(raw)).toBe(true);
    const song = parseChordPro(raw, { maxLinesPerSlide: 4 });
    expect(song.title).toBe("Amazing Grace");
    expect(song.artist).toBe("John Newton");
    expect(song.key).toBe("G");
    expect(song.bpm).toBe(72);
    expect(song.tags).toEqual(["Classic", "Hymn"]);
    expect(song.notes).toContain("CCLI 22025");
    expect(song.sections.map((s) => `${s.type}:${s.label}`)).toEqual([
      "verse:Verse 1",
      "chorus:Chorus",
      "bridge:Bridge",
    ]);
    expect(song.sections[0]?.slides[0]?.text).toBe(
      "[G]Amazing [G7]grace how [C]sweet the [G]sound\nThat saved a wretch like [D]me",
    );
    expect(song.sections.flatMap((s) => s.slides).map((sl) => sl.text).join("\n")).not.toContain("e|---3");
  });

  it("parses OpenLyrics XML with inline chords, properties, and repeated verseOrder arrangement", () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
<song xmlns="http://openlyrics.info/namespace/2009/song" version="0.9" xml:lang="de">
  <properties>
    <titles><title>Großer Gott</title></titles>
    <authors><author>Ignaz Franz</author></authors>
    <key>F</key>
    <tempo type="bpm">84</tempo>
    <ccliNo>12345</ccliNo>
    <verseOrder>v1 c1 v2 c1</verseOrder>
    <themes><theme>Lobpreis</theme></themes>
  </properties>
  <lyrics>
    <verse name="v1">
      <lines><chord name="F"/>Großer Gott, wir <chord root="C" structure="7"/>loben dich<br/>Herr, wir preisen deine Stärke</lines>
    </verse>
    <verse name="c1">
      <lines><chord root="D" structure="min" bass="F"/>Heilig, heilig, heilig</lines>
    </verse>
    <verse name="v2">
      <lines>Alles, was dich preisen kann</lines>
    </verse>
  </lyrics>
</song>`;

    expect(looksLikeOpenLyrics(xml)).toBe(true);
    const song = parseOpenLyrics(xml, { maxLinesPerSlide: 4 });
    expect(song.title).toBe("Großer Gott");
    expect(song.artist).toBe("Ignaz Franz");
    expect(song.key).toBe("F");
    expect(song.bpm).toBe(84);
    expect(song.language).toBe("de");
    expect(song.tags).toEqual(["Lobpreis"]);
    expect(song.notes).toContain("CCLI 12345");
    expect(song.sections.map((s) => `${s.type}:${s.label}`)).toEqual([
      "verse:Verse 1",
      "chorus:Chorus 1",
      "verse:Verse 2",
    ]);
    expect(song.sections[0]?.slides[0]?.text).toBe("[F]Großer Gott, wir [C7]loben dich\nHerr, wir preisen deine Stärke");
    expect(song.sections[1]?.slides[0]?.text).toBe("[Dm/F]Heilig, heilig, heilig");
    expect(song.arrangements).toHaveLength(1);
    expect(song.arrangements?.[0]?.sectionIds).toEqual([
      song.sections[0]!.id,
      song.sections[1]!.id,
      song.sections[2]!.id,
      song.sections[1]!.id,
    ]);
  });
});

describe("Undo / Redo history & schedule protection", () => {
  const mem = new Map<string, string>();

  beforeEach(() => {
    mem.clear();
    vi.spyOn(services.storage, "get").mockImplementation(async (k) => mem.get(k) ?? null);
    vi.spyOn(services.storage, "set").mockImplementation(async (k, v) => { mem.set(k, v); });
    vi.spyOn(services.storage, "remove").mockImplementation(async (k) => { mem.delete(k); });
    useLibrary.setState({
      songs: {},
      revisions: {},
      schedules: {},
      templates: {},
      activeScheduleId: null,
      scheduleHistory: {},
      settings: DEFAULT_SETTINGS,
    });
    usePresentations.setState({ metas: {}, pages: {} });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("handles bounded pure push/undo/redo operations", () => {
    let h = emptyHistory<number>();
    h = pushHistory(h, 1, 2);
    h = pushHistory(h, 2, 2);
    h = pushHistory(h, 3, 2);
    expect(h.past).toEqual([2, 3]);

    const u1 = undoHistory(h, 4, 2);
    expect(u1?.next).toBe(3);
    expect(u1?.stack.future).toEqual([4]);

    const r1 = redoHistory(u1!.stack, 3, 2);
    expect(r1?.next).toBe(4);
    expect(r1?.stack.past).toEqual([2, 3]);
  });

  it("undoes and redoes schedule mutations while preserving deleted presentation pages in undo stack", async () => {
    const lib = useLibrary.getState();
    const schId = lib.createSchedule("Sunday");
    const presMeta = await savePresentation("Deck", [
      { data: "data:image/jpeg;base64,SLIDE1", width: 1920, height: 1080 },
    ]);

    lib.addEntry({ id: "e1", type: "placeholder", title: "Welcome" });
    lib.addEntry({ id: "e2", type: "presentation", title: "Deck", presentationId: presMeta.id, pageCount: 1 });
    lib.moveEntry(1, 0);
    expect(useLibrary.getState().schedules[schId]?.entries.map((e) => e.id)).toEqual(["e2", "e1"]);

    // Remove presentation entry & attempt cleanup — must keep pages because undo stack references it!
    lib.removeEntry("e2");
    await removePresentationIfUnused(presMeta.id);
    expect(await loadPresentationPage(presMeta.id, 0)).toBe("data:image/jpeg;base64,SLIDE1");

    // Undo removal -> deck is back in schedule
    expect(useLibrary.getState().undoSchedule()).toBe(true);
    expect(useLibrary.getState().schedules[schId]?.entries.map((e) => e.id)).toEqual(["e2", "e1"]);

    // Undo move -> back to [e1, e2]
    expect(useLibrary.getState().undoSchedule()).toBe(true);
    expect(useLibrary.getState().schedules[schId]?.entries.map((e) => e.id)).toEqual(["e1", "e2"]);

    // Redo move -> [e2, e1]
    expect(useLibrary.getState().redoSchedule()).toBe(true);
    expect(useLibrary.getState().schedules[schId]?.entries.map((e) => e.id)).toEqual(["e2", "e1"]);
  });

  it("undoes and redoes edits inside SongEditor via buttons and Ctrl+Z / Ctrl+Shift+Z", () => {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;

    const initial: SongContent = {
      title: "Original Title",
      artist: "",
      key: "G",
      language: "en",
      tags: [],
      notes: "",
      sections: [{ id: "sec1", type: "verse", label: "Verse 1", slides: [{ id: "sl1", text: "Line 1" }] }],
    };

    render(<SongEditor songId="song_1" initial={initial} revLabel="rev 1" />);

    const titleInput = screen.getByLabelText("Title") as HTMLInputElement;
    fireEvent.change(titleInput, { target: { value: "Changed Title" } });
    expect(titleInput.value).toBe("Changed Title");

    fireEvent.click(screen.getByRole("button", { name: "Add slide" }));
    expect(screen.getAllByLabelText("Slide text")).toHaveLength(2);

    // Undo adding slide via Ctrl+Z
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(screen.getAllByLabelText("Slide text")).toHaveLength(1);

    // Undo title edit via button
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(titleInput.value).toBe("Original Title");

    // Redo title edit via Ctrl+Shift+Z
    fireEvent.keyDown(window, { key: "z", ctrlKey: true, shiftKey: true });
    expect(titleInput.value).toBe("Changed Title");
  });
});

describe("Workspace Quick Search (Ctrl/Cmd+K)", () => {
  beforeEach(() => {
    const mem = new Map<string, string>();
    vi.spyOn(services.storage, "get").mockImplementation(async (k) => mem.get(k) ?? null);
    vi.spyOn(services.storage, "set").mockImplementation(async (k, v) => { mem.set(k, v); });
    vi.spyOn(services.storage, "remove").mockImplementation(async (k) => { mem.delete(k); });

    const s1 = createSong({
      title: "Amazing Grace",
      artist: "John Newton",
      key: "G",
      language: "en",
      tags: ["hymn"],
      notes: "",
      sections: [{ id: "s1", type: "verse", label: "Verse 1", slides: [{ id: "sl1", text: "Amazing grace" }] }],
    });
    const s2 = createSong({
      title: "Oceans",
      artist: "Hillsong",
      key: "D",
      language: "en",
      tags: ["worship"],
      notes: "",
      sections: [{ id: "s2", type: "verse", label: "Verse 1", slides: [{ id: "sl2", text: "You call me out" }] }],
    });

    useLibrary.setState({
      songs: { [s1.song.id]: s1.song, [s2.song.id]: s2.song },
      revisions: { [s1.revision.id]: s1.revision, [s2.revision.id]: s2.revision },
      songSources: {
        [s1.song.id]: { name: "Amazing Grace.ll", text: "", modifiedAt: 1 },
        [s2.song.id]: { name: "Oceans.ll", text: "", modifiedAt: 1 },
      },
      schedules: {
        sch1: {
          id: "sch1",
          name: "Sunday",
          createdAt: 1,
          updatedAt: 1,
          entries: [{ id: "ent_existing", type: "song", songId: s1.song.id, revisionId: s1.revision.id }],
        },
      },
      activeScheduleId: "sch1",
      scheduleHistory: {},
      settings: DEFAULT_SETTINGS,
    });
    useLive.setState({
      selectedEntryId: null,
      selectedSlideIndex: 0,
      liveEntryId: null,
      liveSlideIndex: 0,
      cleared: true,
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("shows scheduled songs with badge and inserts + sends live on Shift+Enter", async () => {
    const onOpenChange = vi.fn();
    render(<QuickSearchDialog open onOpenChange={onOpenChange} />);

    // Amazing Grace is already in schedule -> badged
    expect(screen.getByText("In schedule")).toBeTruthy();

    // Filter to Oceans and press Shift+Enter to insert & go live
    const input = screen.getByRole("textbox", { name: "Quick song search" });
    fireEvent.change(input, { target: { value: "Oceans" } });
    fireEvent.keyDown(input, { key: "Enter", shiftKey: true });

    await waitFor(() => {
      expect(useLibrary.getState().schedules["sch1"]?.entries).toHaveLength(2);
    });
    const inserted = useLibrary.getState().schedules["sch1"]!.entries[1]!;
    expect(useLive.getState().liveEntryId).toBe(inserted.id);
    expect(useLive.getState().cleared).toBe(false);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe("ChurchTools Batch Song Import", () => {
  beforeEach(() => {
    const mem = new Map<string, string>();
    vi.spyOn(services.storage, "get").mockImplementation(async (k) => mem.get(k) ?? null);
    vi.spyOn(services.storage, "set").mockImplementation(async (k, v) => { mem.set(k, v); });
    vi.spyOn(services.storage, "remove").mockImplementation(async (k) => { mem.delete(k); });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("multi-selects missing songs, prioritizes .ll over chord PDF, skips songs without files, and saves to folder", async () => {
    const writtenFiles: Record<string, string> = {};
    const existingSong = createSong({
      title: "Already Local",
      artist: "",
      key: "C",
      language: "en",
      tags: [],
      notes: "",
      sections: [{ id: "s0", type: "verse", label: "Verse 1", slides: [{ id: "sl0", text: "Hi" }] }],
    });

    useLibrary.setState({
      songFolder: { id: "fld1", label: "Songs" },
      songFolders: [{ id: "fld1", label: "Songs" }],
      songs: { [existingSong.song.id]: existingSong.song },
      revisions: { [existingSong.revision.id]: existingSong.revision },
      songSources: { [existingSong.song.id]: { name: "Already Local.ll", text: "", modifiedAt: 1, folderId: "fld1" } },
      settings: DEFAULT_SETTINGS,
    });
    useChurchTools.setState({
      loaded: true,
      baseUrl: "https://demo.church.tools",
      token: "tok",
    });

    vi.spyOn(services, "songFolder", "get").mockReturnValue({
      connect: async () => null,
      list: async () => Object.keys(writtenFiles),
      read: async (_id, name) => ({ name, text: writtenFiles[name] ?? "", modifiedAt: 1000 }),
      write: async (_id, name, text) => { writtenFiles[name] = text; },
      remove: async (_id, name) => { delete writtenFiles[name]; },
    });

    const llSample = serializeLl(
      {
        title: "With LL File",
        artist: "Band",
        key: "G",
        language: "de",
        tags: [],
        notes: "",
        sections: [{ id: "s1", type: "verse", label: "Verse 1", slides: [{ id: "sl1", text: "[G]Hallo Welt" }] }],
      },
      "song_ct_2",
    );
    const downloadedUrls: string[] = [];

    vi.spyOn(services, "churchTools", "get").mockReturnValue({
      native: true,
      getJson: async (_u, _t, path) => {
        if (path === "/api/songs?limit=100&page=1") {
          return {
            data: [
              { id: 1, name: "Already Local", arrangements: [] },
              {
                id: 2,
                name: "With LL File",
                author: "Band",
                arrangements: [
                  {
                    id: 20,
                    name: "Default",
                    isDefault: true,
                    keyOfArrangement: "G",
                    files: [
                      { id: 201, name: "With LL File-chords-G.pdf", filename: "With LL File-chords-G.pdf", fileUrl: "/files/201" },
                      { id: 202, name: "With LL File.ll", filename: "With LL File.ll", fileUrl: "/files/202" },
                    ],
                  },
                ],
              },
              { id: 3, name: "No Files Song", arrangements: [{ id: 30, name: "Default", isDefault: true, files: [] }] },
            ],
            meta: { pagination: { current: 1, lastPage: 1, total: 3 } },
          } as never;
        }
        return { data: [] } as never;
      },
      downloadFile: async (_u, _t, fileUrl) => {
        downloadedUrls.push(fileUrl);
        return new TextEncoder().encode(llSample).buffer;
      },
    });

    render(<ChurchToolsSongPane active targetFolderId="fld1" onPreviewChange={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText("With LL File")).toBeTruthy();
    });

    // Enable multi-select & select all missing (2 songs: "With LL File" and "No Files Song")
    fireEvent.click(screen.getByRole("button", { name: "Multi-select" }));
    fireEvent.click(screen.getByRole("button", { name: "Select all missing" }));

    const importBtn = screen.getByRole("button", { name: "Import selected (2)" });
    fireEvent.click(importBtn);

    await waitFor(() => {
      expect(screen.getByText("Imported 1 songs · 1 skipped · 0 failed")).toBeTruthy();
    });

    // Verify .ll (/files/202) was downloaded instead of chord PDF (/files/201)!
    expect(downloadedUrls).toEqual(["/files/202"]);
    expect(Object.keys(writtenFiles)).toHaveLength(1);
    expect(Object.keys(writtenFiles)[0]).toMatch(/^With LL File.*\.ll$/);
  });
});

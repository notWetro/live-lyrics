import { afterEach, describe, expect, it, vi } from "vitest";
import { parseBibleXml, type Bible } from "@/domain/bible";
import {
  applyPreferredVersionToPlanItems,
  applyTemplateImageDefaults,
  buildChurchToolsImportPlan,
  classifySongFile,
  collectLocalArrangementNames,
  createEmptySongFromChurchTools,
  ctFileName,
  deduplicateCtFiles,
  extractBibleReferences,
  extractKeyFromFilename,
  filterPresentationFiles,
  listSongCandidateFiles,
  matchLocalSong,
  mergeChurchToolsSongMetadata,
  normalizeChurchToolsUrl,
  parseCtAgenda,
  parseCtEvents,
  parseCtFile,
  parseCtSongs,
  parseCtSongsPage,
  pickBestSongFile,
  preserveAttachmentChoices,
  resolveSongArrangementId,
  stripAutoSectionDividers,
  type CtEvent,
  type CtFile,
} from "@/domain/churchtools";
import { createSong } from "@/domain/songs";
import type { PresentationEntry, ScheduleTemplate, Song, SongContent, SongRevision } from "@/domain/types";
import { services } from "@/services";
import { useBibles } from "@/state/bibles";
import {
  executeChurchToolsImport,
  fetchChurchToolsSongArrangements,
  fetchChurchToolsSongs,
  useChurchTools,
} from "@/state/churchtools";
import { loadPresentationPage, removePresentationIfUnused, savePresentation, usePresentations } from "@/state/presentations";
import { useLibrary } from "@/state/library";

function makeSong(title: string, opts?: Partial<SongContent>): { song: Song; revision: SongRevision } {
  return createSong({
    title,
    artist: opts?.artist ?? "",
    key: opts?.key ?? "G",
    language: opts?.language ?? "de",
    tags: opts?.tags ?? [],
    notes: opts?.notes ?? "",
    ...(opts?.bpm ? { bpm: opts.bpm } : {}),
    ...(opts?.arrangements ? { arrangements: opts.arrangements } : {}),
    sections: opts?.sections ?? [
      { id: "sec-1", type: "verse", label: "Verse 1", slides: [{ id: "sl-1", text: "[G]Sample line" }] },
    ],
  });
}

const SAMPLE_BIBLE_XML = `<?xml version="1.0" encoding="utf-8"?>
<XMLBIBLE biblename="Luther 1912">
  <BIBLEBOOK bnumber="43" bname="Johannes">
    <CHAPTER cnumber="3">
      <VERS vnumber="16">Also hat Gott die Welt geliebt, dass er seinen eingeborenen Sohn gab.</VERS>
      <VERS vnumber="17">Denn Gott hat seinen Sohn nicht gesandt in die Welt, dass er die Welt richte.</VERS>
      <VERS vnumber="18">Wer an ihn glaubt, der wird nicht gerichtet.</VERS>
    </CHAPTER>
  </BIBLEBOOK>
  <BIBLEBOOK bnumber="45" bname="Römer">
    <CHAPTER cnumber="8">
      <VERS vnumber="28">Wir wissen aber, dass denen, die Gott lieben, alle Dinge zum Besten dienen.</VERS>
    </CHAPTER>
  </BIBLEBOOK>
  <BIBLEBOOK bnumber="19" bname="Psalm">
    <CHAPTER cnumber="23">
      <VERS vnumber="1">Der HERR ist mein Hirte, mir wird nichts mangeln.</VERS>
      <VERS vnumber="2">Er weidet mich auf einer grünen Aue.</VERS>
    </CHAPTER>
  </BIBLEBOOK>
</XMLBIBLE>`;

const SAMPLE_BIBLE: Bible = parseBibleXml(SAMPLE_BIBLE_XML, "luther.xml");

describe("ChurchTools URL normalization & payload parsers", () => {
  it("normalizes https URLs and rejects http or empty inputs", () => {
    expect(normalizeChurchToolsUrl("gemeinde.church.tools/")).toBe("https://gemeinde.church.tools");
    expect(normalizeChurchToolsUrl("  https://demo.church.tools/// ")).toBe("https://demo.church.tools");
    expect(() => normalizeChurchToolsUrl("http://demo.church.tools")).toThrow(/https/i);
    expect(() => normalizeChurchToolsUrl("   ")).toThrow();
  });

  it("parses events filtering out canceled ones and sorting chronologically", () => {
    const events = parseCtEvents({
      data: [
        { id: 2, name: "Abendgottesdienst", startDate: "2026-12-20T18:00:00Z", isCanceled: false },
        { id: 3, name: "Abgesagt", startDate: "2026-12-19T10:00:00Z", isCanceled: true },
        { id: 1, name: "Gottesdienst", startDate: "2026-12-20T10:00:00Z", eventFiles: [{ id: 9, name: "Predigt.pptx", fileUrl: "/files/9" }] },
      ],
    });
    expect(events.map((e) => e.id)).toEqual([1, 2]);
    expect(events[0]?.eventFiles).toHaveLength(1);
  });

  it("parses ChurchTools DomainObject eventFiles (frontendUrl / domainAttributes) and deduplicates with /api/files/service", () => {
    const domainObj = parseCtFile({
      title: "Predigt",
      domainType: "file",
      domainIdentifier: "777",
      frontendUrl: "https://demo.church.tools/?q=churchcore/filedownload&id=777&filename=Predigt%20Sonntag.pptx",
      domainAttributes: { filename: "Predigt Sonntag.pptx" },
    });
    const restFile = parseCtFile({
      id: 777,
      name: "Predigt Sonntag.pptx",
      filename: "Predigt Sonntag.pptx",
      fileUrl: "https://demo.church.tools/?q=churchcore/filedownload&id=777&filename=Predigt%20Sonntag.pptx",
    });
    expect(domainObj).not.toBeNull();
    expect(ctFileName(domainObj!)).toBe("Predigt Sonntag.pptx");
    expect(deduplicateCtFiles([domainObj!, restFile!])).toHaveLength(1);
  });

  it("parses agenda items defensively including string BPM and pre-event flags", () => {
    const agenda = parseCtAgenda({
      data: {
        id: 50,
        name: "Ablauf",
        items: [
          { id: 10, position: 2, title: "Song", type: "song", isBeforeEvent: false, song: { songId: 7, arrangementId: 70, title: "Amazing Grace", key: "D", bpm: "74", arrangement: "Akustik" } },
          { id: 11, position: 1, title: "Soundcheck", type: "normal", isBeforeEvent: true },
        ],
      },
    });
    expect(agenda.items.map((i) => i.id)).toEqual([11, 10]);
    expect(agenda.items[1]?.song?.bpm).toBe(74);
    expect(agenda.items[0]?.isBeforeEvent).toBe(true);
  });
});

describe("ChurchTools fuzzy song matching", () => {
  it("matches exact, umlaut, songbook-numbered, and parenthetical titles plus arrangements", () => {
    const a = makeSong("Großer Gott, wir loben dich", {
      arrangements: [{ id: "arr-akustik", name: "Akustik Band", description: "", sectionIds: ["sec-1"] }],
    });
    const b = makeSong("Amazing Grace");
    const songs = [a.song, b.song];
    const revisions = { [a.revision.id]: a.revision, [b.revision.id]: b.revision };

    const m1 = matchLocalSong({ title: "123 - Grosser Gott wir loben dich (Live)", arrangement: "Akustik" }, songs, revisions);
    expect(m1?.song.id).toBe(a.song.id);
    expect(m1?.arrangementId).toBe("arr-akustik");

    const m2 = matchLocalSong({ title: "EG 321 Amazing Grace" }, songs, revisions);
    expect(m2?.song.id).toBe(b.song.id);

    const m3 = matchLocalSong({ title: "Completely Different Song" }, songs, revisions);
    expect(m3).toBeNull();
  });

  it("applies a preferred song version (e.g. 'Jugend') when available and falls back to default otherwise", () => {
    const withJugend = makeSong("Großer Gott", {
      arrangements: [
        { id: "arr-band", name: "Band", description: "", sectionIds: ["sec-1"] },
        { id: "arr-jugend", name: "Jugend", description: "", sectionIds: ["sec-1"] },
      ],
    });
    const withoutJugend = makeSong("Amazing Grace", {
      arrangements: [{ id: "arr-akustik", name: "Akustik", description: "", sectionIds: ["sec-1"] }],
    });
    const songs = [withJugend.song, withoutJugend.song];
    const revisions = {
      [withJugend.revision.id]: withJugend.revision,
      [withoutJugend.revision.id]: withoutJugend.revision,
    };

    expect(collectLocalArrangementNames(songs, revisions)).toEqual(["Akustik", "Band", "Jugend"]);
    expect(resolveSongArrangementId(withJugend.revision, "Jugend", "Band")).toBe("arr-jugend");
    expect(resolveSongArrangementId(withoutJugend.revision, "Jugend", "Akustik")).toBeUndefined();
    expect(resolveSongArrangementId(withoutJugend.revision, "", "Akustik")).toBe("arr-akustik");

    const plan = buildChurchToolsImportPlan({
      event: { id: 1, name: "Jugendgottesdienst", startDate: "2026-12-20T18:00:00Z", eventFiles: [] },
      agenda: parseCtAgenda({
        data: {
          id: 1,
          name: "Ablauf",
          items: [
            { id: 1, position: 1, title: "Großer Gott", type: "song", isBeforeEvent: false, song: { songId: 1, arrangementId: 1, title: "Großer Gott", arrangement: "Band" } },
            { id: 2, position: 2, title: "Amazing Grace", type: "song", isBeforeEvent: false, song: { songId: 2, arrangementId: 2, title: "Amazing Grace", arrangement: "Akustik" } },
          ],
        },
      }),
      songs,
      revisions,
      arrangementFiles: {},
      eventFiles: [],
      preferredVersion: "Jugend",
    });

    expect(plan.items[0]?.matchedArrangementId).toBe("arr-jugend");
    expect(plan.items[1]?.matchedArrangementId).toBeUndefined();

    // Switching back to Default ("") restores ChurchTools arrangement matching
    const reset = applyPreferredVersionToPlanItems(plan.items, revisions, "");
    expect(reset[0]?.matchedArrangementId).toBe("arr-band");
    expect(reset[1]?.matchedArrangementId).toBe("arr-akustik");
  });
});

describe("ChurchTools Bible reference extraction", () => {
  it("detects embedded German and English scripture references without false positives", () => {
    const r1 = extractBibleReferences("Textlesung: Johannes 3,16-18", SAMPLE_BIBLE);
    expect(r1).toHaveLength(1);
    expect(r1[0]?.formatted).toBe("Johannes 3:16-18");
    expect(r1[0]?.verseCount).toBe(3);

    const r2 = extractBibleReferences("Predigt (Röm 8,28)", SAMPLE_BIBLE);
    expect(r2).toHaveLength(1);
    expect(r2[0]?.formatted).toBe("Römer 8:28");

    const r3 = extractBibleReferences("Lesung Psalm 23", SAMPLE_BIBLE);
    expect(r3).toHaveLength(1);
    expect(r3[0]?.verseCount).toBe(2);

    // Must NOT false-match ordinary agenda text, times, dates, or words starting with book prefixes
    expect(extractBibleReferences("Ansagen")).toEqual([]);
    expect(extractBibleReferences("Chorlied")).toEqual([]);
    expect(extractBibleReferences("Predigt Teil 2")).toEqual([]);
    expect(extractBibleReferences("Am 15.03.2026 um 10:00 Uhr")).toEqual([]);
    expect(extractBibleReferences("Hi 5 Begrüßung")).toEqual([]);
  });
});

describe("ChurchTools file prioritization & import planning", () => {
  it("prioritizes .ll > chord PDF > .cho > .xml > .sng > plain PDF > .txt and ignores audio", () => {
    const files: CtFile[] = [
      { id: 1, name: "song.mp3", filename: "song.mp3", fileUrl: "/1" },
      { id: 2, name: "song.txt", filename: "song.txt", fileUrl: "/2" },
      { id: 3, name: "song-piano-noten.pdf", filename: "song-piano-noten.pdf", fileUrl: "/3" },
      { id: 4, name: "song-chords-G.pdf", filename: "song-chords-G.pdf", fileUrl: "/4" },
    ];
    expect(pickBestSongFile(files)?.id).toBe(4);

    // Chord PDF beats .sng, .xml, and .cho
    const withSngAndFormats: CtFile[] = [
      ...files,
      { id: 5, name: "song.sng", filename: "song.sng", fileUrl: "/5" },
      { id: 7, name: "song.cho", filename: "song.cho", fileUrl: "/7" },
      { id: 8, name: "song.xml", filename: "song.xml", fileUrl: "/8" },
    ];
    expect(listSongCandidateFiles(withSngAndFormats).map((f) => f.id)).toEqual([4, 7, 8, 5, 3, 2]);

    // .ll ALWAYS wins over everything (including chord PDF)
    const withLl: CtFile[] = [...withSngAndFormats, { id: 6, name: "song.ll", filename: "song.ll", fileUrl: "/6" }];
    expect(pickBestSongFile(withLl)?.id).toBe(6);

    // Real-world ChurchTools multi-key chord PDF list + lyrics.txt + Spotify link
    const gloriaFiles: CtFile[] = [
      { id: 101, name: "Gloria (Dieses Lob)-chords-A.pdf", filename: "Gloria (Dieses Lob)-chords-A.pdf", fileUrl: "/101" },
      { id: 102, name: "Gloria (Dieses Lob)-chords-C.pdf", filename: "Gloria (Dieses Lob)-chords-C.pdf", fileUrl: "/102" },
      { id: 103, name: "Gloria (Dieses Lob)-chords-E.pdf", filename: "Gloria (Dieses Lob)-chords-E.pdf", fileUrl: "/103" },
      { id: 104, name: "Gloria (Dieses Lob)-chords-G.pdf", filename: "Gloria (Dieses Lob)-chords-G.pdf", fileUrl: "/104" },
      { id: 105, name: "Gloria (Dieses Lob)-lyrics.txt", filename: "Gloria (Dieses Lob)-lyrics.txt", fileUrl: "/105" },
      { id: 106, name: "Spotify", filename: "Spotify", fileUrl: "https://open.spotify.com/track/xyz" },
    ];
    expect(extractKeyFromFilename("Gloria (Dieses Lob)-chords-G.pdf")).toBe("G");
    expect(pickBestSongFile(gloriaFiles, "G")?.id).toBe(104);
    expect(pickBestSongFile(gloriaFiles, "E")?.id).toBe(103);
    expect(listSongCandidateFiles(gloriaFiles, "C").map((f) => f.id)).toEqual([102, 101, 103, 104, 105]);

    const pres = filterPresentationFiles([
      { id: 10, name: "Predigt.pptx", filename: "Predigt.pptx", fileUrl: "/10" },
      { id: 11, name: "Intro.png", filename: "Intro.png", fileUrl: "/11" },
      { id: 12, name: "Track.wav", filename: "Track.wav", fileUrl: "/12" },
    ]);
    expect(pres.map((f) => f.id)).toEqual([10, 11]);
  });

  it("builds an ordered import plan with matched/new/missing songs, Bible passages, placeholders, and matched presentations", () => {
    const known = makeSong("Amazing Grace");
    const event: CtEvent = {
      id: 42,
      name: "Gottesdienst",
      startDate: "2026-12-20T10:00:00Z",
      eventFiles: [],
    };
    const agenda = parseCtAgenda({
      data: {
        id: 1,
        name: "Sonntag",
        items: [
          { id: 1, position: 1, title: "Einlass", type: "normal", isBeforeEvent: true },
          { id: 2, position: 2, title: "Lobpreis", type: "header", isBeforeEvent: false },
          { id: 3, position: 3, title: "Amazing Grace", type: "song", isBeforeEvent: false, song: { songId: 1, arrangementId: 11, title: "Amazing Grace", key: "A", bpm: 72 } },
          { id: 4, position: 4, title: "Neues Lied", type: "song", isBeforeEvent: false, song: { songId: 2, arrangementId: 22, title: "Neues Lied", key: "C" } },
          { id: 5, position: 5, title: "Chorlied", type: "normal", isBeforeEvent: false },
          { id: 6, position: 6, title: "Textlesung: Johannes 3,16-18", type: "normal", isBeforeEvent: false },
          { id: 7, position: 7, title: "Predigt", type: "normal", note: "Text: Röm 8,28", isBeforeEvent: false },
          { id: 8, position: 8, title: "Unbekanntes Lied", type: "song", isBeforeEvent: false, song: { songId: 3, arrangementId: 33, title: "Unbekanntes Lied" } },
        ],
      },
    });

    const plan = buildChurchToolsImportPlan({
      event,
      agenda,
      songs: [known.song],
      revisions: { [known.revision.id]: known.revision },
      arrangementFiles: {
        22: [{ id: 99, name: "Neues Lied.sng", filename: "Neues Lied.sng", fileUrl: "/files/99" }],
        33: [],
      },
      eventFiles: [
        { id: 200, name: "Predigt.pptx", filename: "Predigt.pptx", fileUrl: "/files/200" },
        { id: 201, name: "Ansagen.pdf", filename: "Ansagen.pdf", fileUrl: "/files/201" },
        { id: 202, name: "Alt.ppt", filename: "Alt.ppt", fileUrl: "/files/202" },
      ],
      bible: SAMPLE_BIBLE,
    });

    expect(plan.scheduleName).toBe("Gottesdienst (20.12.2026)");
    expect(plan.hasPreEventItems).toBe(true);
    expect(plan.unsupportedAttachments).toHaveLength(1);
    expect(plan.unsupportedAttachments[0]?.fileName).toBe("Alt.ppt");
    expect(plan.unsupportedAttachments[0]?.reason).toMatch(/\.pptx/i);
    expect(plan.items.map((i) => `${i.kind}:${i.title}:${i.included}`)).toEqual([
      "placeholder:Einlass:false",
      "matched-song:Amazing Grace:true",
      "new-song:Neues Lied:true",
      "placeholder:Chorlied:true",
      "bible:Johannes 3:16-18:true",
      "placeholder:Predigt:true",
      "presentation:Predigt:true",
      "bible:Römer 8:28:true",
      "missing-song:Unbekanntes Lied:true",
      "presentation:Ansagen:true",
    ]);
  });
});

describe("ChurchTools end-to-end import execution", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("creates a new schedule, saves newly downloaded .sng songs as .ll files in the song folder, and builds Bible slides", async () => {
    const known = makeSong("Amazing Grace");
    const writtenFiles: Record<string, string> = {};
    const memStorage = new Map<string, string>();
    vi.spyOn(services, "storage", "get").mockReturnValue({
      backend: "memory",
      get: async (k) => memStorage.get(k) ?? null,
      set: async (k, v) => { memStorage.set(k, v); },
      remove: async (k) => { memStorage.delete(k); },
    });

    useLibrary.setState({
      songFolder: { id: "folder-1", label: "Songs" },
      songs: { [known.song.id]: known.song },
      revisions: { [known.revision.id]: known.revision },
      songSources: {},
      schedules: {},
      activeScheduleId: null,
    });

    useBibles.setState({
      loaded: true,
      metas: [{ id: "b1", name: SAMPLE_BIBLE.name, language: "de", bookCount: 3, importedAt: 1 }],
      cache: { b1: SAMPLE_BIBLE },
    });

    useChurchTools.setState({
      loaded: true,
      baseUrl: "https://demo.church.tools",
      token: "secret-token",
      bibleId: "b1",
    });

    vi.spyOn(services, "songFolder", "get").mockReturnValue({
      connect: async () => null,
      list: async () => Object.keys(writtenFiles),
      read: async (_id, name) => ({ name, text: writtenFiles[name] ?? "", modifiedAt: 1000 }),
      write: async (_id, name, text) => { writtenFiles[name] = text; },
      remove: async (_id, name) => { delete writtenFiles[name]; },
    });

    const sngText = "#Title=Neues Lied\n#Author=Band\n#Key=C\n---\nVerse 1\nZeile eins\nZeile zwei\n";
    vi.spyOn(services, "churchTools", "get").mockReturnValue({
      native: true,
      getJson: async () => ({ data: {} }) as never,
      downloadFile: async () => new TextEncoder().encode(sngText).buffer,
    });

    const plan = buildChurchToolsImportPlan({
      event: { id: 1, name: "Sonntag", startDate: "2026-12-20T10:00:00Z", eventFiles: [] },
      agenda: parseCtAgenda({
        data: {
          id: 1,
          name: "Ablauf",
          items: [
            { id: 1, position: 1, title: "Amazing Grace", type: "song", isBeforeEvent: false, song: { songId: 1, arrangementId: 10, title: "Amazing Grace", key: "D", bpm: 76 } },
            { id: 2, position: 2, title: "Neues Lied", type: "song", isBeforeEvent: false, song: { songId: 2, arrangementId: 20, title: "Neues Lied", key: "C" } },
            { id: 3, position: 3, title: "Chorlied", type: "normal", isBeforeEvent: false },
            { id: 4, position: 4, title: "Textlesung: Johannes 3,16-17", type: "normal", isBeforeEvent: false },
          ],
        },
      }),
      songs: [known.song],
      revisions: { [known.revision.id]: known.revision },
      arrangementFiles: {
        20: [{ id: 55, name: "Neues Lied.sng", filename: "Neues Lied.sng", fileUrl: "/files/55" }],
      },
      eventFiles: [],
      bible: SAMPLE_BIBLE,
    });

    const summary = await executeChurchToolsImport({
      scheduleName: plan.scheduleName,
      items: plan.items,
      bibleId: "b1",
    });

    expect(summary.totalEntries).toBe(4);
    expect(summary.matchedSongs).toEqual(["Amazing Grace"]);
    expect(summary.createdSongs).toHaveLength(1);
    expect(summary.createdSongs[0]?.savedToFolder).toBe(true);
    expect(summary.createdSongs[0]?.title).toBe("Neues Lied");
    expect(Object.keys(writtenFiles)).toHaveLength(1);
    expect(Object.keys(writtenFiles)[0]).toMatch(/\.ll$/);
    expect(summary.placeholders).toEqual(["Chorlied"]);
    expect(summary.createdBibles).toHaveLength(1);

    const schedule = useLibrary.getState().schedules[summary.scheduleId];
    expect(schedule?.entries).toHaveLength(4);
    expect(schedule?.entries[0]?.type).toBe("song");
    if (schedule?.entries[0]?.type === "song") {
      expect(schedule.entries[0].key).toBe("D");
      expect(schedule.entries[0].bpm).toBe(76);
    }
    expect(schedule?.entries[1]?.type).toBe("song");
    expect(schedule?.entries[2]?.type).toBe("placeholder");
    expect(schedule?.entries[3]?.type).toBe("text");
    if (schedule?.entries[3]?.type === "text") {
      expect(schedule.entries[3].slides.length).toBeGreaterThan(0);
      expect(schedule.entries[3].slides[0]?.text).toContain("Also hat Gott die Welt geliebt");
    }
  });

  it("imports only ChurchTools agenda headers as colored auto section dividers and strips them when disabled", () => {
    const agenda = parseCtAgenda({
      data: {
        id: 2,
        name: "Sonntag",
        items: [
          { id: 1, position: 1, title: "Begrüßung", type: "normal", isBeforeEvent: false },
          { id: 2, position: 2, title: "Lied 1", type: "song", isBeforeEvent: false, song: { songId: 1, arrangementId: 10, title: "Lied 1" } },
          { id: 3, position: 3, title: "Lied 2", type: "song", isBeforeEvent: false, song: { songId: 2, arrangementId: 11, title: "Lied 2" } },
          { id: 4, position: 4, title: "Predigt", type: "header", isBeforeEvent: false },
          { id: 5, position: 5, title: "Abschlusslied", type: "song", isBeforeEvent: false, song: { songId: 3, arrangementId: 12, title: "Abschlusslied" } },
        ],
      },
    });

    const withAuto = buildChurchToolsImportPlan({
      event: { id: 2, name: "Sonntag", startDate: "2026-12-20T10:00:00Z", eventFiles: [] },
      agenda,
      songs: [],
      revisions: {},
      arrangementFiles: {},
      eventFiles: [],
      autoSectionDividers: true,
    });

    // Only ChurchTools header ("Predigt") becomes an auto section divider — no synthetic "Songs" divider before song blocks.
    expect(withAuto.items.map((i) => ({ title: i.title, kind: i.kind, color: i.sectionColor, auto: Boolean(i.autoSection) }))).toEqual([
      { title: "Begrüßung", kind: "placeholder", color: undefined, auto: false },
      { title: "Lied 1", kind: "missing-song", color: undefined, auto: false },
      { title: "Lied 2", kind: "missing-song", color: undefined, auto: false },
      { title: "Predigt", kind: "placeholder", color: "#f59e0b", auto: true },
      { title: "Abschlusslied", kind: "missing-song", color: undefined, auto: false },
    ]);

    // Toggling off removes header dividers while preserving normal agenda items.
    const stripped = stripAutoSectionDividers(withAuto.items);
    expect(stripped.map((i) => i.title)).toEqual(["Begrüßung", "Lied 1", "Lied 2", "Abschlusslied"]);
  });

  it("applies templates with slideshows and routes downloaded images into slideshow, separate, or both", async () => {
    const kv = new Map<string, string>();
    vi.spyOn(services.storage, "get").mockImplementation(async (k) => kv.get(k) ?? null);
    vi.spyOn(services.storage, "set").mockImplementation(async (k, v) => { kv.set(k, v); });
    vi.spyOn(services.storage, "remove").mockImplementation(async (k) => { kv.delete(k); });

    const imgMod = await import("@/lib/imagePresentation");
    vi.spyOn(imgMod, "renderImagePresentation").mockImplementation(async (_data, name) => [
      { data: `data:image/jpeg;base64,${name}`, width: 1920, height: 1080 },
    ]);

    usePresentations.setState({ metas: {}, pages: {} });
    const baseMeta = await savePresentation("Vorlauf-Diashow", [
      { data: "data:image/jpeg;base64,base-welcome.jpg", width: 1920, height: 1080 },
    ]);

    const template: ScheduleTemplate = {
      id: "tpl-sunday",
      name: "Sonntagsgottesdienst",
      createdAt: 1,
      updatedAt: 1,
      items: [
        {
          id: "tpl-slideshow",
          position: "before",
          entry: {
            id: "ent-tpl-ss",
            type: "presentation",
            kind: "slideshow",
            title: "Vorlauf-Diashow",
            presentationId: baseMeta.id,
            pageCount: 1,
            autoAdvance: { enabled: true, intervalSeconds: 5, loop: true },
          },
        },
        {
          id: "tpl-end",
          position: "after",
          entry: { id: "ent-tpl-end", type: "placeholder", title: "Abschluss", color: "#06b6d4" },
        },
      ],
    };

    useLibrary.setState({
      songs: {},
      revisions: {},
      schedules: {},
      templates: { [template.id]: template },
      activeScheduleId: null,
    });
    useChurchTools.setState({
      loaded: true,
      baseUrl: "https://demo.church.tools",
      token: "secret-token",
      bibleId: "",
      preferredVersion: "",
      autoSectionDividers: false,
      defaultTemplateId: template.id,
    });

    vi.spyOn(services, "churchTools", "get").mockReturnValue({
      native: true,
      getJson: async () => ({ data: {} }) as never,
      downloadFile: async () => new ArrayBuffer(4),
    });

    const plan = buildChurchToolsImportPlan({
      event: { id: 3, name: "Sonntag", startDate: "2026-12-20T10:00:00Z", eventFiles: [] },
      agenda: parseCtAgenda({
        data: {
          id: 3,
          name: "Ablauf",
          items: [{ id: 1, position: 1, title: "Begrüßung", type: "normal", isBeforeEvent: false }],
        },
      }),
      songs: [],
      revisions: {},
      arrangementFiles: {},
      eventFiles: [
        { id: 10, name: "info-only.jpg", filename: "info-only.jpg", fileUrl: "/files/10" },
        { id: 11, name: "highlight-both.png", filename: "highlight-both.png", fileUrl: "/files/11" },
      ],
    });

    // Apply template defaults -> images default to "slideshow" targeting tpl-slideshow.
    const routedItems = applyTemplateImageDefaults(plan.items, ["tpl-slideshow"], true).map((it) =>
      it.title === "highlight-both" ? { ...it, imageMode: "both" as const, imageModeUserSet: true } : it,
    );
    expect(routedItems.find((i) => i.title === "info-only")?.imageMode).toBe("slideshow");

    // Re-applying template defaults or refreshing plan MUST preserve explicit "both" choice!
    const afterTemplateSwitch = applyTemplateImageDefaults(routedItems, ["tpl-other-slideshow"], true);
    expect(afterTemplateSwitch.find((i) => i.title === "highlight-both")).toMatchObject({
      imageMode: "both",
      targetSlideshowId: "tpl-other-slideshow",
    });
    const afterRefresh = applyTemplateImageDefaults(
      preserveAttachmentChoices(plan.items, routedItems),
      ["tpl-slideshow"],
      true,
    );
    expect(afterRefresh.find((i) => i.title === "highlight-both")).toMatchObject({
      imageMode: "both",
      targetSlideshowId: "tpl-slideshow",
    });

    const summary = await executeChurchToolsImport({
      scheduleName: plan.scheduleName,
      items: routedItems,
      template,
    });

    const schedule = useLibrary.getState().schedules[summary.scheduleId];
    // Order: [Vorlauf-Diashow (before), Begrüßung, highlight-both (separate because "both"), Abschluss (after)]
    // Note: info-only is NOT a separate schedule entry!
    expect(schedule?.entries.map((e) => ({ type: e.type, title: e.type === "song" ? "" : e.title }))).toEqual([
      { type: "presentation", title: "Vorlauf-Diashow" },
      { type: "placeholder", title: "Begrüßung" },
      { type: "presentation", title: "highlight-both" },
      { type: "placeholder", title: "Abschluss" },
    ]);

    const importedSlideshow = schedule?.entries[0] as PresentationEntry;
    expect(importedSlideshow.kind).toBe("slideshow");
    expect(importedSlideshow.pageCount).toBe(3); // 1 base image + 2 routed CT images
    expect(importedSlideshow.presentationId).not.toBe(baseMeta.id); // Original template presentation untouched!
    expect(await loadPresentationPage(importedSlideshow.presentationId, 0)).toBe("data:image/jpeg;base64,base-welcome.jpg");
    expect(await loadPresentationPage(importedSlideshow.presentationId, 1)).toBe("data:image/jpeg;base64,info-only.jpg");
    expect(await loadPresentationPage(importedSlideshow.presentationId, 2)).toBe("data:image/jpeg;base64,highlight-both.png");

    // Deleting the schedule must NOT delete the template's base presentation images.
    useLibrary.getState().deleteSchedule(summary.scheduleId);
    await removePresentationIfUnused(baseMeta.id);
    expect(kv.get(`live-lyrics-presentation:${baseMeta.id}:page:0`)).toBe("data:image/jpeg;base64,base-welcome.jpg");
  });
});

describe("ChurchTools song catalog & chord PDF helpers", () => {
  it("parses paginated song responses, arrangements, inline files, and classifies chord PDFs", () => {
    const page = parseCtSongsPage({
      data: [
        {
          id: 20,
          name: "Oceans",
          author: "Hillsong United",
          ccli: "6428767",
          category: { id: 1, name: "Worship" },
          arrangements: [
            {
              id: 201,
              name: "Acoustic",
              isDefault: false,
              keyOfArrangement: "C",
              tempo: "66",
            },
            {
              id: 200,
              name: "Standard",
              isDefault: true,
              keyOfArrangement: "D",
              tempo: 66,
              files: [
                { id: 1, name: "Oceans-chords-D.pdf", filename: "Oceans-chords-D.pdf", fileUrl: "/files/1" },
                { id: 2, name: "Oceans-piano-score.pdf", filename: "Oceans-piano-score.pdf", fileUrl: "/files/2" },
                { id: 3, name: "Oceans.mp3", filename: "Oceans.mp3", fileUrl: "/files/3" },
              ],
            },
          ],
        },
        { id: 10, name: "Amazing Grace", author: "John Newton", arrangements: [] },
      ],
      meta: { pagination: { current: 1, lastPage: 2, total: 120 } },
    });

    expect(page.currentPage).toBe(1);
    expect(page.lastPage).toBe(2);
    expect(page.total).toBe(120);
    // Alphabetically sorted by song name
    expect(page.songs.map((s) => s.name)).toEqual(["Amazing Grace", "Oceans"]);
    // Default arrangement sorted first
    const oceans = page.songs[1]!;
    expect(oceans.arrangements.map((a) => a.name)).toEqual(["Standard", "Acoustic"]);
    expect(oceans.category).toBe("Worship");
    expect(oceans.arrangements[0]?.bpm).toBe(66);

    const files = oceans.arrangements[0]!.files;
    expect(classifySongFile(files[0]!)).toMatchObject({ kind: "chord-pdf", label: "Chord PDF", key: "D", importable: true });
    expect(classifySongFile(files[1]!)).toMatchObject({ kind: "pdf", label: "PDF", key: null, importable: true });
    expect(classifySongFile(files[2]!)).toMatchObject({ kind: "unsupported", importable: false });
  });

  it("merges ChurchTools metadata without overwriting a chord PDF's own key and builds metadata-only fallback songs", () => {
    const song = parseCtSongs({
      data: [{ id: 5, name: "Gloria", author: "Lothar Kosse", ccli: "123456", category: { name: "Lobpreis" } }],
    })[0]!;
    const arr = { id: 50, name: "Standard", isDefault: true, key: "G", bpm: 120, files: [] };

    const merged = mergeChurchToolsSongMetadata(
      {
        title: "Untitled",
        artist: "",
        key: "C",
        language: "",
        tags: [],
        notes: "",
        sections: [{ id: "s1", type: "verse", label: "Verse 1", slides: [{ id: "sl1", text: "[C]Gloria" }] }],
      },
      song,
      arr,
      { id: 9, name: "Gloria-chords-C.pdf", filename: "Gloria-chords-C.pdf", fileUrl: "/files/9" },
    );
    expect(merged.title).toBe("Gloria");
    expect(merged.artist).toBe("Lothar Kosse");
    expect(merged.key).toBe("C"); // PDF key preserved over arrangement key G
    expect(merged.bpm).toBe(120);
    expect(merged.notes).toContain("CCLI 123456");

    const empty = createEmptySongFromChurchTools(song, arr);
    expect(empty.title).toBe("Gloria");
    expect(empty.key).toBe("G");
    expect(empty.tags).toEqual(["Lobpreis"]);
  });

  it("fetches paginated ChurchTools songs and merges arrangement files from /api/files/song_arrangement", async () => {
    useChurchTools.setState({ loaded: true, baseUrl: "https://demo.church.tools", token: "tok" });
    const getJson = vi.spyOn(services.churchTools, "getJson").mockImplementation(async (_u, _t, path) => {
      if (path === "/api/songs?limit=100&page=1") {
        return {
          data: [{ id: 1, name: "Song B", arrangements: [] }],
          meta: { pagination: { current: 1, lastPage: 2, total: 2 } },
        };
      }
      if (path === "/api/songs?limit=100&page=2") {
        return {
          data: [{ id: 2, name: "Song A", arrangements: [{ id: 20, name: "Default", isDefault: true, keyOfArrangement: "E" }] }],
          meta: { pagination: { current: 2, lastPage: 2, total: 2 } },
        };
      }
      if (path === "/api/songs/1") {
        return {
          data: { id: 1, name: "Song B", arrangements: [{ id: 10, name: "Band", isDefault: true, keyOfArrangement: "G" }] },
        };
      }
      if (path === "/api/files/song_arrangement/10") {
        return {
          data: [{ id: 99, name: "Song B-chords-G.pdf", filename: "Song B-chords-G.pdf", fileUrl: "/files/99" }],
        };
      }
      return { data: [] };
    });

    const songs = await fetchChurchToolsSongs();
    expect(songs.map((s) => s.name)).toEqual(["Song A", "Song B"]);

    const arrs = await fetchChurchToolsSongArrangements(songs[1]!);
    expect(arrs).toHaveLength(1);
    expect(arrs[0]?.files).toHaveLength(1);
    expect(arrs[0]?.files[0]?.filename).toBe("Song B-chords-G.pdf");
    expect(getJson).toHaveBeenCalledWith("https://demo.church.tools", "tok", "/api/files/song_arrangement/10");
  });
});

import { describe, expect, it } from "vitest";
import { formatMusicInfo, resolveEntryMusic, shiftKey, withArrangement, withKey } from "@/domain/music/arrangements";
import { parseChordLine, stripChords, toChordOverLyrics, transposeChordPro } from "@/domain/music/chordpro";
import { keyUsesFlats, semitonesBetween, transposeChord, transposeKey } from "@/domain/music/transpose";
import { audienceContent } from "@/domain/output";
import { buildPrintParts, DEFAULT_PRINT_OPTIONS, partPrintsChords, printLayout, printLineUnits, setAllPartChords } from "@/domain/print";
import { contentSlides } from "@/domain/slides";
import type { SongContent, SongEntry } from "@/domain/types";

const song: SongContent = {
  title: "Amazing Grace",
  artist: "",
  key: "G",
  bpm: 76,
  language: "",
  tags: [],
  notes: "",
  sections: [
    { id: "v1", type: "verse", label: "Verse 1", slides: [{ id: "s1", text: "[G]Amazing [G7]grace, how [C]sweet the [G]sound" }] },
    { id: "c", type: "chorus", label: "Chorus", slides: [{ id: "s2", text: "[C/E]My chains are [D]gone" }] },
    { id: "v2", type: "verse", label: "Verse 2", slides: [{ id: "s3", text: "No chords here" }] },
  ],
  arrangements: [
    { id: "edu", name: "Edu", description: "", sectionIds: ["v1", "c", "c"] },
    { id: "manu", name: "Manu", description: "", key: "A", bpm: 90, sectionIds: ["c", "v1"] },
  ],
};
const entry = (patch: Partial<SongEntry> = {}): SongEntry => ({ id: "e", type: "song", songId: "x", revisionId: "r", ...patch });

describe("ChordPro", () => {
  it("separates chords from lyrics and keeps their positions", () => {
    expect(stripChords("[C]Amazing [G]Grace, how [Am]sweet the [F]sound")).toBe("Amazing Grace, how sweet the sound");
    expect(parseChordLine("A[G]mazing grace")).toEqual([{ chord: null, text: "A" }, { chord: "G", text: "mazing grace" }]);
    const { chords, lyrics } = toChordOverLyrics("[C]Amazing [G]Grace, how [Am]sweet the [F]sound");
    expect(lyrics).toBe("Amazing Grace, how sweet the sound");
    expect(chords.indexOf("G")).toBe(lyrics.indexOf("Grace"));
    expect(chords.indexOf("Am")).toBe(lyrics.indexOf("sweet"));
    expect(chords.indexOf("F")).toBe(lyrics.indexOf("sound"));
  });
});

describe("transposition", () => {
  it("handles qualities, accidentals and slash chords", () => {
    expect(transposeChord("C", 2, false)).toBe("D");
    expect(transposeChord("Am7", 2, false)).toBe("Bm7");
    expect(transposeChord("C/E", 2, false)).toBe("D/F#");
    expect(transposeChord("Gsus4", 1, true)).toBe("Absus4");
    expect(transposeChord("F#dim", 1, false)).toBe("Gdim");
    expect(transposeChord("Bbmaj7", 2, false)).toBe("Cmaj7");
    expect(transposeChord("Eaug", -1, true)).toBe("Ebaug");
    expect(transposeChord("Dadd9", 5, false)).toBe("Gadd9");
    expect(transposeChord("N.C.", 3, false)).toBe("N.C.");
  });
  it("uses international notation and key-appropriate spelling", () => {
    expect(transposeKey("A", 2)).toBe("B");
    expect(transposeKey("G", 3)).toBe("Bb");
    expect(transposeKey("Em", 2)).toBe("F#m");
    expect(keyUsesFlats("F")).toBe(true);
    expect(keyUsesFlats("Dm")).toBe(true);
    expect(keyUsesFlats("E")).toBe(false);
    expect(semitonesBetween("G", "A")).toBe(2);
  });
  it("only changes chords, never lyrics", () => {
    expect(transposeChordPro("[G]Amazing [C]grace", 2, false)).toBe("[A]Amazing [D]grace");
  });
});

describe("schedule entry music", () => {
  it("transposes from the original key, never twice", () => {
    let e = entry();
    e = shiftKey(e, song, 1);
    e = shiftKey(e, song, 1);
    expect(e.key).toBe("A");
    const slide = contentSlides(song, e)[0];
    expect(slide?.chordText).toBe("[A]Amazing [A7]grace, how [D]sweet the [A]sound");
    expect(slide?.text).toBe("Amazing grace, how sweet the sound");
    expect(song.key).toBe("G");
    expect(song.sections[0]?.slides[0]?.text).toBe("[G]Amazing [G7]grace, how [C]sweet the [G]sound");
    expect(withKey(e, song, "G").key).toBeUndefined();
  });
  it("lets the same song appear twice with different keys and versions", () => {
    const a = entry({ id: "a", key: "Bb" });
    const b = entry({ id: "b", arrangementId: "edu" });
    expect(contentSlides(song, a)[1]?.chordText).toBe("[Eb/G]My chains are [F]gone");
    const bs = contentSlides(song, b);
    expect(bs.map((s) => s.sectionLabel)).toEqual(["Verse 1", "Chorus", "Chorus"]);
    expect(new Set(bs.map((s) => s.key)).size).toBe(3);
    expect(bs[1]?.chordText).toBe("[C/E]My chains are [D]gone");
  });
  it("keeps the chosen key unless the new version has its own key", () => {
    const e = entry({ key: "A" });
    expect(withArrangement(e, song, "edu").key).toBe("A");
    const m = withArrangement(e, song, "manu");
    expect(m.key).toBeUndefined();
    const music = resolveEntryMusic(song, m);
    expect([music.key, music.bpm]).toEqual(["A", 90]);
  });
  it("shows BPM only together with the key", () => {
    expect(formatMusicInfo("G", 120)).toBe("Key: G | BPM: 120");
    expect(formatMusicInfo("G", null)).toBe("Key: G | BPM: –");
    expect(formatMusicInfo("", null)).toBe("");
  });
});

describe("chords per output", () => {
  it("never gives chords to an output that has them off", () => {
    const slide = { text: "Amazing", chordText: "[G]Amazing" };
    expect(audienceContent(slide, { showChords: false })?.chordText).toBeNull();
    expect(audienceContent(slide, { showChords: true })?.chordText).toBe("[G]Amazing");
  });
});

describe("printing", () => {
  it("prints chords only for chosen sections and never edits the song", () => {
    const parts = buildPrintParts(song);
    const v1 = parts[0];
    const ch = parts[1];
    const v2 = parts[2];
    if (!v1 || !ch || !v2) throw new Error("parts");
    const o = { ...DEFAULT_PRINT_OPTIONS, parts: { [v1.key]: { include: true, chords: false } } };
    expect(partPrintsChords(o, v1)).toBe(false);
    expect(partPrintsChords(o, ch)).toBe(true);
    expect(partPrintsChords(o, v2)).toBe(false);
    expect(partPrintsChords({ ...o, chords: false }, ch)).toBe(false);
    expect(parts.every((p) => !partPrintsChords(setAllPartChords(o, parts, false), p))).toBe(true);
    expect(song.sections[0]?.slides[0]?.text).toContain("[G]");
  });
  it("fits short songs on one page and never goes below a readable size", () => {
    expect(printLayout(printLineUnits(buildPrintParts(song), DEFAULT_PRINT_OPTIONS)).pages).toBe(1);
    const long = printLayout(400);
    expect(long.fontPt).toBeGreaterThanOrEqual(10);
    expect(long.pages).toBeGreaterThan(1);
  });
});

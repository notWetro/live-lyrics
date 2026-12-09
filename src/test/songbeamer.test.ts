import { describe, expect, it } from "vitest";
import { looksLikeSongBeamer, parseSongBeamer } from "@/domain/import/songbeamer";

const PASTED = `Beautiful One\n\nVers 1\n\nChorus\n\nVers 2\n\nChorus\n\nBridge\n\nBridge\n\nChorus\n\nChorus\n\n---\n\nVers 1\n\nWonderful so wonderful\n\nYour cross has spoken\n\n---\n\nChorus\n\nBeautiful One I love You\n\n---\n\nVers 2\n\nPowerful so powerful\n\n---\n\nBridge\n\nYou opened my eyes`;

describe("SongBeamer import", () => {
  it("applies the order list from pasted text", () => {
    expect(looksLikeSongBeamer(PASTED)).toBe(true);
    const c = parseSongBeamer(PASTED, { maxLinesPerSlide: 4 });
    expect(c.title).toBe("Beautiful One");
    expect(c.sections.map((s) => s.label)).toEqual(["Verse 1", "Chorus", "Verse 2", "Chorus", "Bridge", "Bridge", "Chorus", "Chorus"]);
    expect(c.sections[0]?.slides[0]?.text).toBe("Wonderful so wonderful\nYour cross has spoken");
  });
  it("reads .sng headers, VerseOrder and -- page breaks", () => {
    const sng = `#Title=Test\n#Author=Me\n#VerseOrder=Refrain,Strophe 1,Refrain\n---\nStrophe 1\nA\n--\nB\n---\nRefrain\nC`;
    const c = parseSongBeamer(sng, { maxLinesPerSlide: 4 });
    expect(c.artist).toBe("Me");
    expect(c.sections.map((s) => s.label)).toEqual(["Chorus", "Verse 1", "Chorus"]);
    expect(c.sections[1]?.slides.map((s) => s.text)).toEqual(["A", "B"]);
  });
  it("does not treat ordinary lyrics as SongBeamer", () => {
    expect(looksLikeSongBeamer("Amazing grace\nHow sweet\n\nI once was lost")).toBe(false);
  });
});

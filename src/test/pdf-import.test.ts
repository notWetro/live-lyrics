import { describe, expect, it } from "vitest";
import { parseChordPdf, type PdfPage } from "@/domain/import/pdfChords";
import page from "./fixtures/songselect-page.json";

describe("SongSelect chord PDF import", () => {
  const song = parseChordPdf([page as PdfPage], { maxLinesPerSlide: 4, fileName: "All_ihr_Geschöpfe_unsres_Herrn-chords-C.pdf" });

  it("reads title, tempo and the key the chords are written in", () => {
    expect(song.title).toBe("All ihr Geschöpfe unsres Herrn");
    expect(song.bpm).toBe(78);
    expect(song.key).toBe("C");
    expect(song.notes).toContain("CCLI 7027777");
  });

  it("keeps the section order across both columns", () => {
    expect(song.sections.map((s) => s.label)).toEqual(["Intro", "Verse 1", "Turnaround", "Verse 2", "Verse 3", "Verse 4"]);
  });

  it("puts chords inline above the right syllable", () => {
    const v1 = song.sections[1]!.slides.map((s) => s.text).join("\n");
    expect(v1).toContain("[C]All ihr Geschöpfe unsres Herrn,");
    expect(v1).toContain("Kommt [F]preist ihn halleluja");
    expect(v1).toContain("[Gsus]lu [G]- [Am]ja");
    expect(song.sections[0]!.slides[0]!.text).toBe("[C] [Am] [C] [Am]");
  });

  it("drops the copyright footer", () => {
    const all = song.sections.flatMap((s) => s.slides.map((x) => x.text)).join("\n");
    expect(all).not.toMatch(/CCLI|Rechte/);
  });
});

describe("SongSelect two-column lines", () => {
  it("keeps long lyric lines in their column", () => {
    const song = parseChordPdf([page as PdfPage], { maxLinesPerSlide: 8 });
    const v1 = song.sections[1]!.slides[0]!.text;
    expect(v1).toContain("[Am]Mond der du schimmerst in der Nacht");
    expect(song.notes).not.toContain("Mond");
  });

  it("does not mutate input pages or duplicate superscripts across repeated parses", () => {
    const pages: PdfPage[] = [{ width: page.width, items: page.items.map((it) => ({ ...it })) }];
    const first = parseChordPdf(pages, { maxLinesPerSlide: 4 });
    const second = parseChordPdf(pages, { maxLinesPerSlide: 2 });
    const third = parseChordPdf(pages, { maxLinesPerSlide: 4 });

    const textOf = (s: typeof first) => s.sections.flatMap((sec) => sec.slides.map((sl) => sl.text)).join("\n");
    expect(textOf(first)).toContain("[Gsus]");
    expect(textOf(second)).toContain("[Gsus]");
    expect(textOf(second)).not.toContain("[Gsussus]");
    expect(textOf(third)).toBe(textOf(first));
  });
});

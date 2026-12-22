import { describe, expect, it } from "vitest";
import { parsePlainText } from "@/domain/import/plainText";
import { resolveLiveStep, stepPosition } from "@/domain/live";
import { createSong, isOutdated, reviseSong, updateEntryToLatest } from "@/domain/songs";
import { visibleSlide } from "@/domain/output";
import { entrySlides, entryTitle } from "@/domain/slides";
import type { Schedule, SongContent } from "@/domain/types";

const content = (title: string): SongContent => ({ title, artist: "", key: "", language: "", tags: [], notes: "", sections: [] });

describe("plain text import", () => {
  it("uses headers for sections and the first line as title", () => {
    const c = parsePlainText("My Song\nVerse 1\na\nb\n\n[Chorus]\nc\nd", { maxLinesPerSlide: 4 });
    expect(c.title).toBe("My Song");
    expect(c.sections.map((s) => [s.type, s.label])).toEqual([["verse", "Verse 1"], ["chorus", "Chorus"]]);
  });
  it("splits long sections into slides of at most N lines", () => {
    const c = parsePlainText("T\nVerse 1\n1\n2\n3\n4\n5", { maxLinesPerSlide: 2 });
    expect(c.sections[0]?.slides.map((s) => s.text)).toEqual(["1\n2", "3\n4", "5"]);
  });
  it("without headers, each blank-line block becomes a verse", () => {
    const c = parsePlainText("T\na\nb\n\nc\nd", { maxLinesPerSlide: 4 });
    expect(c.sections.map((s) => s.label)).toEqual(["Verse 1", "Verse 2"]);
  });
});

describe("song versioning", () => {
  it("schedules keep their pinned revision until updated", () => {
    const { song, revision } = createSong(content("A"));
    const schedule: Schedule = { id: "s", name: "S", createdAt: 0, updatedAt: 0, entries: [{ id: "e", type: "song", songId: song.id, revisionId: revision.id }] };
    const revised = reviseSong(song, content("A2"));
    const entry = schedule.entries[0];
    expect(entry?.type === "song" && entry.revisionId).toBe(revision.id);
    expect(isOutdated(revision.id, revised.song)).toBe(true);
    const updated = updateEntryToLatest(schedule, "e", { [song.id]: revised.song });
    const e2 = updated.entries[0];
    expect(e2?.type === "song" && e2.revisionId).toBe(revised.revision.id);
    expect(revised.song.latestRev).toBe(2);
  });
});

describe("presentation entries", () => {
  it("turns every stored PDF page into a presentable slide", () => {
    const entry = { id: "e", type: "presentation" as const, title: "Announcements", presentationId: "deck", pageCount: 3 };
    const slides = entrySlides(entry, {});
    expect(slides.map((s) => s.presentation)).toEqual([
      { id: "deck", page: 0 },
      { id: "deck", page: 1 },
      { id: "deck", page: 2 },
    ]);
    expect(slides.map((s) => s.text)).toEqual(["Slide 1", "Slide 2", "Slide 3"]);
    expect(entryTitle(entry, {})).toBe("Announcements");
  });

  it("participates in live stepping like any other entry", () => {
    const counts = [1, 3, 0, 2];
    expect(stepPosition(counts, { entryIndex: 1, slideIndex: 2 }, 1)).toEqual({ entryIndex: 3, slideIndex: 0 });
    expect(stepPosition(counts, { entryIndex: 3, slideIndex: 0 }, -1)).toEqual({ entryIndex: 1, slideIndex: 2 });
  });
});

describe("live navigation", () => {
  it("steps across entries and stops at the ends", () => {
    const counts = [2, 0, 3];
    expect(stepPosition(counts, { entryIndex: 0, slideIndex: 1 }, 1)).toEqual({ entryIndex: 2, slideIndex: 0 });
    expect(stepPosition(counts, { entryIndex: 2, slideIndex: 0 }, -1)).toEqual({ entryIndex: 0, slideIndex: 1 });
    expect(stepPosition(counts, { entryIndex: 2, slideIndex: 2 }, 1)).toBeNull();
    expect(stepPosition(counts, { entryIndex: 0, slideIndex: 0 }, -1)).toBeNull();
  });
  it("applies endOfEntryAction (next, stay, clear) when stepping forward on the last slide", () => {
    const counts = [2, 3];
    // Not on last slide: always advances normally regardless of mode.
    expect(resolveLiveStep(counts, { entryIndex: 0, slideIndex: 0 }, 1, "stay")).toEqual({ type: "move", pos: { entryIndex: 0, slideIndex: 1 } });
    expect(resolveLiveStep(counts, { entryIndex: 0, slideIndex: 0 }, 1, "clear")).toEqual({ type: "move", pos: { entryIndex: 0, slideIndex: 1 } });
    // On last slide:
    expect(resolveLiveStep(counts, { entryIndex: 0, slideIndex: 1 }, 1, "next")).toEqual({ type: "move", pos: { entryIndex: 1, slideIndex: 0 } });
    expect(resolveLiveStep(counts, { entryIndex: 0, slideIndex: 1 }, 1, "stay")).toEqual({ type: "noop" });
    expect(resolveLiveStep(counts, { entryIndex: 0, slideIndex: 1 }, 1, "clear")).toEqual({ type: "clear" });
    // Even on the last slide of the final schedule item, "clear" clears output.
    expect(resolveLiveStep(counts, { entryIndex: 1, slideIndex: 2 }, 1, "clear")).toEqual({ type: "clear" });
    // Stepping backwards is unaffected.
    expect(resolveLiveStep(counts, { entryIndex: 1, slideIndex: 0 }, -1, "stay")).toEqual({ type: "move", pos: { entryIndex: 0, slideIndex: 1 } });
  });
  it("black or disabled output hides the slide independently", () => {
    const slide = { key: "k", index: 0, sectionType: "verse" as const, sectionLabel: "V", text: "x" };
    expect(visibleSlide({ enabled: true, black: false, slide })).toBe(slide);
    expect(visibleSlide({ enabled: true, black: true, slide })).toBeNull();
    expect(visibleSlide({ enabled: false, black: false, slide })).toBeNull();
  });
});

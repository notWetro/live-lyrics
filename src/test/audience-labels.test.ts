import { describe, expect, it } from "vitest";
import { audienceLabels } from "@/domain/output";
import { DEFAULT_SETTINGS, mergeSettings, resolveAudienceStyle } from "@/domain/settings";
import { contentSlides } from "@/domain/slides";
import type { SongContent } from "@/domain/types";

const song: SongContent = {
  title: "Test Song", artist: "", key: "", language: "", tags: [], notes: "",
  sections: [
    { id: "v", type: "verse", label: "Verse 1", slides: [{ id: "v1", text: "First" }, { id: "v2", text: "Second" }] },
    { id: "c", type: "chorus", label: "Chorus", slides: [{ id: "c1", text: "Chorus lyrics" }] },
  ],
  arrangements: [{ id: "repeat", name: "Repeat", description: "", sectionIds: ["c", "v", "c"] }],
};
const on = { showSongTitle: true, showSectionName: true };

describe("audience song labels", () => {
  it("shows the title only on the first song slide, including reordered and repeated sections", () => {
    const slides = contentSlides(song, { arrangementId: "repeat" });
    expect(slides.map((s) => audienceLabels(s, song.title, on).title)).toEqual(["Test Song", "", "", ""]);
  });

  it("shows the section name on each slide and toggles independently of the title", () => {
    const slides = contentSlides(song);
    expect(slides.map((s) => audienceLabels(s, song.title, { ...on, showSongTitle: false }))).toEqual([
      { title: "", section: "Verse 1" }, { title: "", section: "Verse 1" }, { title: "", section: "Chorus" },
    ]);
    expect(audienceLabels(slides[0] ?? null, song.title, { ...on, showSectionName: false })).toEqual({ title: "Test Song", section: "" });
    expect(audienceLabels(slides[0] ?? null, song.title, { showSongTitle: false, showSectionName: false })).toEqual({ title: "", section: "" });
  });

  it("does not label cleared outputs, text slides or presentation pages", () => {
    for (const slide of [null, { index: 0, sectionType: "text" as const, sectionLabel: "Welcome" }, { index: 0, sectionType: "media" as const, sectionLabel: "Deck" }]) {
      expect(audienceLabels(slide, "Not a song", on)).toEqual({ title: "", section: "" });
    }
  });

  it("keeps both settings off by default and restores saved choices", () => {
    expect(resolveAudienceStyle(mergeSettings({ audience: { fontSize: 100 } }))).toMatchObject({ showSongTitle: false, showSectionName: false });
    expect(resolveAudienceStyle({ ...DEFAULT_SETTINGS, audience: { ...DEFAULT_SETTINGS.audience, ...on } })).toMatchObject(on);
  });
});
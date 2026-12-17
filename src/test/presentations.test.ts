import { beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => new Map<string, string>());

vi.mock("@/services", () => ({
  services: {
    storage: {
      get: async (key: string) => store.get(key) ?? null,
      set: async (key: string, value: string) => {
        store.set(key, value);
      },
      remove: async (key: string) => {
        store.delete(key);
      },
    },
    files: {
      pickBinaryFile: async () => null,
    },
  },
}));

import type { PresentationBundle } from "@/domain/types";
import { serializeLl } from "@/domain/ll";
import { imageMimeForName, isImageFileName } from "@/lib/imagePresentation";
import { useLibrary } from "@/state/library";
import { handleDroppedScheduleFiles } from "@/state/scheduleDrop";
import {
  exportPresentationBundles,
  importPresentationBundles,
  loadPresentationMeta,
  loadPresentationPage,
  removePresentationIfUnused,
  savePresentation,
  usePresentations,
} from "@/state/presentations";

const page = (data: string) => ({ data, width: 1920, height: 1080 });

beforeEach(() => {
  store.clear();
  usePresentations.setState({ metas: {}, pages: {} });
  useLibrary.setState({ schedules: {}, activeScheduleId: null });
});

describe("presentation storage", () => {
  it("stores each page separately and exports a bundle", async () => {
    const meta = await savePresentation("Deck", [page("data:one"), page("data:two")]);
    expect(store.get(`live-lyrics-presentation:${meta.id}`)).toContain("Deck");
    expect(store.get(`live-lyrics-presentation:${meta.id}:page:1`)).toBe("data:two");

    usePresentations.setState({ metas: {}, pages: {} });
    const bundles = await exportPresentationBundles([meta.id, meta.id]);
    expect(bundles).toHaveLength(1);
    expect(bundles[0]?.pages.map((p) => p.data)).toEqual(["data:one", "data:two"]);
  });

  it("restores a presentation from a schedule file", async () => {
    const bundle: PresentationBundle = {
      meta: { id: "imported", name: "Imported", pageCount: 1, createdAt: 1 },
      pages: [page("data:restored")],
    };
    await importPresentationBundles([bundle]);
    usePresentations.setState({ metas: {}, pages: {} });
    expect(await loadPresentationMeta("imported")).toMatchObject({
      name: "Imported",
      pageCount: 1,
    });
    expect(await loadPresentationPage("imported", 0)).toBe("data:restored");
  });

  it("only deletes page images when no schedule references the deck", async () => {
    const meta = await savePresentation("Deck", [page("data:one")]);
    useLibrary.setState({
      schedules: {
        service: {
          id: "service",
          name: "Service",
          createdAt: 0,
          updatedAt: 0,
          entries: [
            {
              id: "entry",
              type: "presentation",
              title: "Deck",
              presentationId: meta.id,
              pageCount: 1,
            },
          ],
        },
      },
      activeScheduleId: "service",
    });

    await removePresentationIfUnused(meta.id);
    expect(store.has(`live-lyrics-presentation:${meta.id}`)).toBe(true);

    useLibrary.setState({ schedules: {}, activeScheduleId: null });
    await removePresentationIfUnused(meta.id);
    expect(store.has(`live-lyrics-presentation:${meta.id}`)).toBe(false);
    expect(store.has(`live-lyrics-presentation:${meta.id}:page:0`)).toBe(false);
  });

  it("recognizes PNG, JPG, JPEG, and WebP image slide files", () => {
    expect(isImageFileName("announcement.png")).toBe(true);
    expect(isImageFileName("PHOTO.JPG")).toBe(true);
    expect(isImageFileName("banner.jpeg")).toBe(true);
    expect(isImageFileName("graphic.webp")).toBe(true);
    expect(isImageFileName("deck.pptx")).toBe(false);
    expect(imageMimeForName("photo.JPG")).toBe("image/jpeg");
    expect(imageMimeForName("logo.png")).toBe("image/png");
  });

  it("adds dropped .ll, .sng, and .txt files into the active schedule", async () => {
    const id = useLibrary.getState().createSchedule("Sunday");
    const llText = serializeLl(
      {
        title: "Amazing Grace",
        artist: "John Newton",
        key: "G",
        language: "en",
        tags: [],
        notes: "",
        sections: [{ id: "sec1", type: "verse", label: "Verse 1", slides: [{ id: "sl1", text: "[G]Amazing grace" }] }],
      },
      "song-dropped",
    );
    const sngText = "#Title=Bless the Lord\n#VerseOrder=Chorus\n---\nChorus\nBless the Lord oh my soul";
    const txtText = "Welcome everyone!\n\nCoffee after service";

    const added = await handleDroppedScheduleFiles([
      { name: "Amazing.ll", readText: async () => llText, readBinary: async () => new ArrayBuffer(0) },
      { name: "Bless.sng", readText: async () => sngText, readBinary: async () => new ArrayBuffer(0) },
      { name: "Announcements.txt", readText: async () => txtText, readBinary: async () => new ArrayBuffer(0) },
      { name: "unknown.xyz", readText: async () => "", readBinary: async () => new ArrayBuffer(0) },
    ]);

    expect(added).toBe(3);
    const entries = useLibrary.getState().schedules[id]?.entries ?? [];
    expect(entries).toHaveLength(3);
    expect(entries[0]?.type).toBe("song");
    expect(entries[1]?.type).toBe("song");
    expect(entries[2]?.type).toBe("text");
    if (entries[2]?.type === "text") {
      expect(entries[2].title).toBe("Announcements");
      expect(entries[2].slides).toHaveLength(2);
    }
  });
});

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

import type { PresentationBundle, Schedule } from "@/domain/types";
import { serializeLl } from "@/domain/ll";
import {
  presentationDecodeWindow,
  presentationPreloadOrder,
  schedulePreloadDecks,
} from "@/domain/presentations";
import { imageMimeForName, isImageFileName } from "@/lib/imagePresentation";
import { useLibrary } from "@/state/library";
import { handleDroppedScheduleFiles } from "@/state/scheduleDrop";
import {
  clearPresentationRenderCache,
  exportPresentationBundles,
  importPresentationBundles,
  loadPresentationMeta,
  loadPresentationPage,
  preloadPresentation,
  preloadScheduleDecks,
  removePresentationIfUnused,
  savePresentation,
  usePresentations,
} from "@/state/presentations";

const page = (data: string) => ({ data, width: 1920, height: 1080 });

beforeEach(() => {
  store.clear();
  clearPresentationRenderCache();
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

  it("orders presentation preload pages from current slide outward", () => {
    expect(presentationPreloadOrder(8, 2)).toEqual([2, 3, 4, 1, 5, 6, 7, 0]);
    expect(presentationPreloadOrder(3, 0)).toEqual([0, 1, 2]);
    expect(presentationPreloadOrder(0, 0)).toEqual([]);
    expect(presentationDecodeWindow(10, 2, 4)).toEqual([2, 3, 4, 1]);
  });

  it("extracts prioritized schedule preload hints for live, upcoming, and selected decks", () => {
    const schedule: Schedule = {
      id: "svc",
      name: "Sunday",
      createdAt: 0,
      updatedAt: 0,
      entries: [
        { id: "e1", type: "presentation", title: "Welcome", presentationId: "p1", pageCount: 5 },
        { id: "ph", type: "placeholder", title: "Pause" },
        { id: "e2", type: "presentation", title: "Sermon", presentationId: "p2", pageCount: 12 },
        { id: "e3", type: "presentation", title: "Closing", presentationId: "p3", pageCount: 3 },
      ],
    };
    const hints = schedulePreloadDecks(schedule, {
      liveEntryId: "e1",
      liveSlideIndex: 2,
      selectedEntryId: "e3",
      selectedSlideIndex: 1,
      cleared: false,
    });
    expect(hints).toEqual([
      { id: "p1", pageCount: 5, page: 2, priority: true },
      { id: "p2", pageCount: 12, page: 0, priority: true },
      { id: "p3", pageCount: 3, page: 1, priority: true },
    ]);
  });

  it("preloads the full presentation and schedule decks into memory cache", async () => {
    const deckA = await savePresentation("Deck A", [
      page("data:a0"),
      page("data:a1"),
      page("data:a2"),
      page("data:a3"),
      page("data:a4"),
    ]);
    const deckB = await savePresentation("Deck B", [page("data:b0"), page("data:b1")]);

    // Simulate a fresh output window with an empty in-memory Zustand cache.
    clearPresentationRenderCache();
    usePresentations.setState({ metas: {}, pages: {} });

    await preloadPresentation(deckA.id, 1, { pageCount: 5 });
    const cachedA = usePresentations.getState().pages;
    expect(cachedA[`${deckA.id}:0`]).toBe("data:a0");
    expect(cachedA[`${deckA.id}:1`]).toBe("data:a1");
    expect(cachedA[`${deckA.id}:2`]).toBe("data:a2");
    expect(cachedA[`${deckA.id}:3`]).toBe("data:a3");
    expect(cachedA[`${deckA.id}:4`]).toBe("data:a4");

    await preloadScheduleDecks([
      { id: deckA.id, pageCount: 5, page: 1, priority: true },
      { id: deckB.id, pageCount: 2, page: 0, priority: false },
    ]);
    const cachedAll = usePresentations.getState().pages;
    expect(cachedAll[`${deckB.id}:0`]).toBe("data:b0");
    expect(cachedAll[`${deckB.id}:1`]).toBe("data:b1");
  });
});

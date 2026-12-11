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
import { useLibrary } from "@/state/library";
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
});

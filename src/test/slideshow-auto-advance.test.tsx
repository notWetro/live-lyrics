import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const storage = vi.hoisted(() => new Map<string, string>());
const pickBinaryFilesMock = vi.hoisted(() => vi.fn(async () => [] as { name: string; data: ArrayBuffer }[]));

vi.mock("@/services", () => ({
  services: {
    storage: {
      get: async (key: string) => storage.get(key) ?? null,
      set: async (key: string, value: string) => {
        storage.set(key, value);
      },
      remove: async (key: string) => {
        storage.delete(key);
      },
    },
    files: {
      pickTextFile: vi.fn(async () => null),
      pickBinaryFile: vi.fn(async () => null),
      pickBinaryFiles: pickBinaryFilesMock,
      saveTextFile: vi.fn(async () => {}),
    },
  },
}));

vi.mock("@/lib/imagePresentation", () => ({
  isImageFileName: (name: string) => /\.(png|jpe?g|webp)$/i.test(name),
  renderImagePresentation: vi.fn(async (_data: ArrayBuffer, fileName: string) => [
    { data: `data:image/jpeg;base64,${fileName}`, width: 1920, height: 1080 },
  ]),
}));

import { EntryPresentationBar } from "@/components/schedule/EntryPresentationBar";
import { SlideshowDialog } from "@/components/schedule/SlideshowDialog";
import {
  clampAutoAdvanceSeconds,
  nextAutoAdvanceSlide,
  normalizeAutoAdvance,
  resolveActiveAutoAdvance,
  sortNamedFiles,
  withPresentationAutoAdvance,
} from "@/domain/presentations";
import type { PresentationEntry, Schedule } from "@/domain/types";
import { startPresentationAutoAdvance } from "@/state/autoAdvance";
import { useLibrary } from "@/state/library";
import { useLive } from "@/state/live";
import { clearPresentationRenderCache, usePresentations } from "@/state/presentations";
import { handleDroppedScheduleFiles } from "@/state/scheduleDrop";

function makeSchedule(entries: Schedule["entries"]): Schedule {
  return { id: "sch", name: "Sunday", createdAt: 0, updatedAt: 0, entries };
}

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
  storage.clear();
  clearPresentationRenderCache();
  usePresentations.setState({ metas: {}, pages: {} });
  useLibrary.setState({
    activeScheduleId: "sch",
    songs: {},
    revisions: {},
    schedules: { sch: makeSchedule([]) },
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
  vi.useRealTimers();
});

describe("presentation auto-advance domain logic", () => {
  it("clamps and normalizes auto-advance settings", () => {
    expect(clampAutoAdvanceSeconds(0)).toBe(1);
    expect(clampAutoAdvanceSeconds(-5)).toBe(1);
    expect(clampAutoAdvanceSeconds(7.4)).toBe(7);
    expect(clampAutoAdvanceSeconds(9999)).toBe(3600);
    expect(clampAutoAdvanceSeconds(Number.NaN)).toBe(5);
    expect(normalizeAutoAdvance(undefined)).toEqual({ enabled: false, intervalSeconds: 5, loop: true });
    expect(normalizeAutoAdvance({ enabled: true, intervalSeconds: 10, loop: false })).toEqual({
      enabled: true,
      intervalSeconds: 10,
      loop: false,
    });
  });

  it("computes the next slide with or without looping and never jumps entries", () => {
    expect(nextAutoAdvanceSlide(0, 3, true)).toBe(1);
    expect(nextAutoAdvanceSlide(2, 3, true)).toBe(0);
    expect(nextAutoAdvanceSlide(2, 3, false)).toBeNull();
    expect(nextAutoAdvanceSlide(0, 1, true)).toBeNull();
  });

  it("sorts image filenames naturally (img2 before img10)", () => {
    const sorted = sortNamedFiles([{ name: "img10.jpg" }, { name: "img2.jpg" }, { name: "img1.jpg" }]);
    expect(sorted.map((f) => f.name)).toEqual(["img1.jpg", "img2.jpg", "img10.jpg"]);
  });

  it("resolves active auto-advance only for live, un-cleared, enabled presentations", () => {
    const pdf: PresentationEntry = {
      id: "pdf1",
      type: "presentation",
      title: "Sermon PDF",
      presentationId: "pres1",
      pageCount: 4,
      autoAdvance: { enabled: true, intervalSeconds: 10, loop: false },
    };
    const sch = makeSchedule([pdf]);
    expect(resolveActiveAutoAdvance(sch, { liveEntryId: "pdf1", liveSlideIndex: 1, cleared: false })).toEqual({
      entryId: "pdf1",
      nextSlideIndex: 2,
      intervalMs: 10000,
    });
    expect(resolveActiveAutoAdvance(sch, { liveEntryId: "pdf1", liveSlideIndex: 1, cleared: true })).toBeNull();
    expect(resolveActiveAutoAdvance(sch, { liveEntryId: "pdf1", liveSlideIndex: 3, cleared: false })).toBeNull();
  });
});

describe("live auto-advance timer engine", () => {
  it("advances slides automatically at custom intervals, loops when enabled, and preserves preview selection", () => {
    vi.useFakeTimers();
    const deck: PresentationEntry = {
      id: "deck1",
      type: "presentation",
      kind: "slideshow",
      title: "Photos",
      presentationId: "pres_photos",
      pageCount: 3,
      autoAdvance: { enabled: true, intervalSeconds: 3, loop: true },
    };
    const other = { id: "welcome", type: "text" as const, title: "Welcome", slides: [{ id: "s1", text: "Hi" }] };
    useLibrary.setState({ schedules: { sch: makeSchedule([deck, other]) } });
    useLive.getState().goLive("deck1", 0);
    // Operator clicks another schedule entry to preview it while slideshow runs live.
    useLive.getState().selectEntry("welcome");

    const stop = startPresentationAutoAdvance();
    try {
      vi.advanceTimersByTime(2999);
      expect(useLive.getState().liveSlideIndex).toBe(0);

      vi.advanceTimersByTime(1);
      expect(useLive.getState().liveSlideIndex).toBe(1);
      expect(useLive.getState().selectedEntryId).toBe("welcome");

      vi.advanceTimersByTime(3000);
      expect(useLive.getState().liveSlideIndex).toBe(2);

      // Wraps back to slide 0 because loop is true.
      vi.advanceTimersByTime(3000);
      expect(useLive.getState().liveSlideIndex).toBe(0);
    } finally {
      stop();
    }
  });

  it("works for imported PDF/PPTX presentations, stops at end without loop, and halts on clear or pause", () => {
    vi.useFakeTimers();
    const pptx: PresentationEntry = {
      id: "pptx1",
      type: "presentation",
      title: "Announcements",
      presentationId: "pres_pptx",
      pageCount: 2,
      autoAdvance: { enabled: true, intervalSeconds: 7, loop: false },
    };
    const nextSong = { id: "txt", type: "text" as const, title: "Next item", slides: [{ id: "s1", text: "Next" }] };
    useLibrary.setState({ schedules: { sch: makeSchedule([pptx, nextSong]) } });
    useLive.getState().goLive("pptx1", 0);

    const stop = startPresentationAutoAdvance();
    try {
      vi.advanceTimersByTime(7000);
      expect(useLive.getState().liveEntryId).toBe("pptx1");
      expect(useLive.getState().liveSlideIndex).toBe(1);

      // Must stop at the last slide and never jump into the next schedule entry.
      vi.advanceTimersByTime(14000);
      expect(useLive.getState().liveEntryId).toBe("pptx1");
      expect(useLive.getState().liveSlideIndex).toBe(1);

      // Enabling loop resumes advancing back to slide 0, then pausing stops it.
      useLibrary.getState().updateEntry(withPresentationAutoAdvance(pptx, { loop: true }));
      vi.advanceTimersByTime(7000);
      expect(useLive.getState().liveSlideIndex).toBe(0);

      useLibrary.getState().updateEntry(withPresentationAutoAdvance(pptx, { enabled: false, loop: true }));
      vi.advanceTimersByTime(14000);
      expect(useLive.getState().liveSlideIndex).toBe(0);
    } finally {
      stop();
    }
  });
});

describe("EntryPresentationBar & SlideshowDialog UI", () => {
  it("configures preset and custom intervals, auto-advance toggle, and loop for any presentation", () => {
    const pdf: PresentationEntry = {
      id: "pdf_entry",
      type: "presentation",
      title: "Sermon Slides",
      presentationId: "pres_pdf",
      pageCount: 5,
    };
    useLibrary.setState({ schedules: { sch: makeSchedule([pdf]) } });
    const getEntry = () => useLibrary.getState().schedules["sch"]?.entries[0] as PresentationEntry;

    const view = render(<EntryPresentationBar entry={pdf} />);
    fireEvent.click(screen.getByRole("button", { name: "10s" }));
    expect(getEntry().autoAdvance?.intervalSeconds).toBe(10);

    view.rerender(<EntryPresentationBar entry={getEntry()} />);
    fireEvent.change(screen.getByLabelText("Auto-advance seconds"), { target: { value: "12" } });
    expect(getEntry().autoAdvance?.intervalSeconds).toBe(12);

    view.rerender(<EntryPresentationBar entry={getEntry()} />);
    fireEvent.click(screen.getByRole("button", { name: /Auto-advance/i }));
    expect(getEntry().autoAdvance?.enabled).toBe(true);

    view.rerender(<EntryPresentationBar entry={getEntry()} />);
    fireEvent.click(screen.getByRole("button", { name: /Loop/i }));
    expect(getEntry().autoAdvance?.loop).toBe(false);
  });

  it("creates an image slideshow with reordered images and custom auto-advance timing", async () => {
    pickBinaryFilesMock.mockResolvedValueOnce([
      { name: "photo10.jpg", data: new ArrayBuffer(4) },
      { name: "photo2.jpg", data: new ArrayBuffer(4) },
    ]);
    const onOpenChange = vi.fn();

    render(<SlideshowDialog open onOpenChange={onOpenChange} />);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Welcome Photos" } });
    fireEvent.click(screen.getByRole("button", { name: "Add images…" }));

    await waitFor(() => {
      expect(screen.getByText("Images (2)")).toBeInTheDocument();
    });

    // Move image 2 left so order flips from [photo2, photo10] to [photo10, photo2].
    fireEvent.click(screen.getByLabelText("Move image 2 left"));
    fireEvent.change(screen.getByLabelText("Custom interval in seconds"), { target: { value: "8" } });
    fireEvent.click(screen.getByRole("button", { name: "Add slideshow" }));

    await waitFor(() => {
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    const entry = useLibrary.getState().schedules["sch"]?.entries[0] as PresentationEntry | undefined;
    expect(entry).toMatchObject({
      type: "presentation",
      kind: "slideshow",
      title: "Welcome Photos",
      pageCount: 2,
      autoAdvance: { enabled: true, intervalSeconds: 8, loop: true },
    });
    expect(storage.get(`live-lyrics-presentation:${entry?.presentationId}:page:0`)).toBe("data:image/jpeg;base64,photo10.jpg");
    expect(storage.get(`live-lyrics-presentation:${entry?.presentationId}:page:1`)).toBe("data:image/jpeg;base64,photo2.jpg");
  });

  it("groups multiple dropped images into one slideshow sorted naturally", async () => {
    const added = await handleDroppedScheduleFiles([
      { name: "b2.png", readBinary: async () => new ArrayBuffer(2), readText: async () => "" },
      { name: "b10.png", readBinary: async () => new ArrayBuffer(2), readText: async () => "" },
      { name: "b1.png", readBinary: async () => new ArrayBuffer(2), readText: async () => "" },
    ]);
    expect(added).toBe(1);
    const entries = useLibrary.getState().schedules["sch"]?.entries ?? [];
    expect(entries).toHaveLength(1);
    const entry = entries[0] as PresentationEntry;
    expect(entry.type).toBe("presentation");
    expect(entry.kind).toBe("slideshow");
    expect(entry.pageCount).toBe(3);
    expect(storage.get(`live-lyrics-presentation:${entry.presentationId}:page:0`)).toBe("data:image/jpeg;base64,b1.png");
    expect(storage.get(`live-lyrics-presentation:${entry.presentationId}:page:1`)).toBe("data:image/jpeg;base64,b2.png");
    expect(storage.get(`live-lyrics-presentation:${entry.presentationId}:page:2`)).toBe("data:image/jpeg;base64,b10.png");
  });
});

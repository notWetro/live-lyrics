import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { LivePanel } from "@/components/live/LivePanel";
import { LivestreamSlide } from "@/components/output/LivestreamSlide";
import { audienceLabels, livestreamBackground, livestreamContent, visibleSlide } from "@/domain/output";
import { DEFAULT_SETTINGS, mergeSettings } from "@/domain/settings";
import type { PresentSlide, Schedule } from "@/domain/types";
import { services } from "@/services";
import { useLibrary } from "@/state/library";
import { useLive } from "@/state/live";
import { buildFrames, setOutputEnabled } from "@/state/presentation";

const slide: PresentSlide = { key: "s", text: "Sing together", chordText: "[C]Sing together", index: 0, sectionType: "verse", sectionLabel: "Verse 1" };
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("livestream overlay", () => {
  it("restores independent streaming preferences without changing audience or stage", () => {
    const settings = mergeSettings({ livestream: { fontSize: 48, position: "top", background: "green" } });
    expect(settings.livestream).toMatchObject({ fontSize: 48, position: "top", background: "green" });
    expect(settings.audience).toEqual(DEFAULT_SETTINGS.audience);
    expect(settings.stage).toEqual(DEFAULT_SETTINGS.stage);
    expect(mergeSettings({}).livestream).toEqual(DEFAULT_SETTINGS.livestream);
  });

  it("offers alpha and exact chroma colors without inheriting the audience background", () => {
    expect(livestreamBackground("transparent")).toBe("transparent");
    expect(livestreamBackground("green")).toBe("#00ff00");
    expect(livestreamBackground("blue")).toBe("#0000ff");
  });

  it("shows lyrics, not chords, and removes text when hidden", () => {
    const view = render(<LivestreamSlide slide={slide} style={DEFAULT_SETTINGS.livestream} />);
    expect(screen.getByTestId("livestream-lyrics")).toHaveTextContent("Sing together");
    expect(screen.queryByText("[C]Sing together")).not.toBeInTheDocument();
    view.rerender(<LivestreamSlide slide={slide} style={DEFAULT_SETTINGS.livestream} hidden />);
    expect(screen.queryByTestId("livestream-lyrics")).not.toBeInTheDocument();
  });

  it("allows song and text slides but excludes PDF, media and timers", () => {
    expect(livestreamContent(slide)).toBe(slide);
    const text = { ...slide, sectionType: "text" as const };
    expect(livestreamContent(text)).toBe(text);
    expect(livestreamContent({ ...slide, presentation: { id: "pdf", page: 0 } })).toBeNull();
    expect(livestreamContent({ ...slide, countdown: { target: "10:00", position: "middle-center" } })).toBeNull();
    expect(livestreamContent({ ...slide, sectionType: "media" })).toBeNull();
    expect(livestreamContent(null)).toBeNull();
  });

  it("keeps title and section visibility independent and first-slide-only", () => {
    const style = { ...DEFAULT_SETTINGS.livestream, showSongTitle: true };
    expect(audienceLabels(slide, "Song", style)).toEqual({ title: "Song", section: "" });
    expect(audienceLabels({ ...slide, index: 1 }, "Song", style)).toEqual({ title: "", section: "" });
    expect(audienceLabels(slide, "Song", { ...style, showSongTitle: false, showSectionName: true })).toEqual({ title: "", section: "Verse 1" });
  });

  it("follows live navigation and clear while blackout stays independent", () => {
    const schedule: Schedule = { id: "s", name: "S", createdAt: 0, updatedAt: 0, entries: [{ id: "e", type: "text", title: "Welcome", slides: [{ id: "1", text: "First" }, { id: "2", text: "Second" }] }] };
    const live = { ...useLive.getState(), cleared: false, liveEntryId: "e", liveSlideIndex: 1, outputs: {
      audience: { enabled: true, black: true }, stage: { enabled: true, black: false }, livestream: { enabled: true, black: false },
    } };
    const frames = buildFrames(schedule, {}, DEFAULT_SETTINGS, live);
    expect(visibleSlide(frames.audience)).toBeNull();
    expect(visibleSlide(frames.livestream)?.text).toBe("Second");
    expect(frames.livestream.next).toBeNull();
    expect(visibleSlide(buildFrames(schedule, {}, DEFAULT_SETTINGS, { ...live, cleared: true }).livestream)).toBeNull();
    expect(visibleSlide({ ...frames.livestream, black: true })).toBeNull();
  });

  it("opens and closes its own assigned output without affecting the others", async () => {
    vi.spyOn(services.storage, "set").mockResolvedValue();
    const settings = useLibrary.getState().settings;
    const outputs = useLive.getState().outputs;
    useLibrary.setState({ settings: mergeSettings({ displays: { livestreamDisplayId: "monitor-3", livestreamFullscreen: true } }) });
    const open = vi.spyOn(services.windows, "openOutput").mockResolvedValue();
    const close = vi.spyOn(services.windows, "closeOutput").mockResolvedValue();
    try {
      await setOutputEnabled("livestream", true);
      expect(open).toHaveBeenCalledWith("livestream", { displayId: "monitor-3", fullscreen: true });
      expect(useLive.getState().outputs.livestream.enabled).toBe(true);
      expect(useLive.getState().outputs.audience).toEqual(outputs.audience);
      expect(useLive.getState().outputs.stage).toEqual(outputs.stage);
      await setOutputEnabled("livestream", false);
      expect(close).toHaveBeenCalledWith("livestream");
      expect(useLive.getState().outputs.livestream.enabled).toBe(false);
    } finally {
      useLibrary.setState({ settings }); useLive.setState({ outputs });
    }
  });

  it("renders the Stage preview above the Livestream preview in LivePanel", () => {
    const prevRO = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    try {
      render(<LivePanel />);
      const stage = screen.getByText(/Stage preview/i);
      const livestream = screen.getByText(/Livestream preview/i);
      expect(stage.compareDocumentPosition(livestream) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    } finally {
      globalThis.ResizeObserver = prevRO;
    }
  });
});
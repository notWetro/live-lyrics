import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LivePanel } from "@/components/live/LivePanel";
import { AudienceSlide } from "@/components/output/AudienceSlide";
import { StageView } from "@/components/output/StageView";
import { SlidePanel } from "@/components/slides/SlidePanel";
import { clampPreviewWidth, clampSlideSize, clampStageCurrentShare, DEFAULT_SETTINGS, mergeSettings, resolveAudienceStyle, resolveStageLayout } from "@/domain/settings";
import { services } from "@/services";
import { useLibrary } from "@/state/library";
import { buildFrames } from "@/state/presentation";
import { useLive } from "@/state/live";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function renderStage(showSongTitle: boolean, showInfo: boolean, showMusicInfo = false) {
  const frames = buildFrames(null, {}, DEFAULT_SETTINGS, { ...useLive.getState(), cleared: true, outputs: {
    ...useLive.getState().outputs, audience: { enabled: true, black: false }, stage: { enabled: true, black: false },
  },
  });
  render(<StageView frame={{ ...frames.stage, title: "Test Song", info: "Test Artist", slideNumber: 2, slideCount: 4, key: "G", bpm: 76,
    stage: { ...DEFAULT_SETTINGS.stage, showSongTitle, showInfo, showMusicInfo } }} />);
}

describe("display settings", () => {
  it("shows the stage title without information", () => {
    renderStage(true, false);
    expect(screen.getByText("Test Song")).toBeInTheDocument();
    expect(screen.queryByText("Test Artist")).not.toBeInTheDocument();
    expect(screen.queryByText("2 / 4")).not.toBeInTheDocument();
  });

  it("shows stage information without the title", () => {
    renderStage(false, true);
    expect(screen.queryByText("Test Song")).not.toBeInTheDocument();
    expect(screen.getByText("Test Artist")).toBeInTheDocument();
    expect(screen.getByText("2 / 4")).toBeInTheDocument();
  });

  it("keeps key and BPM independent when title and information are off", () => {
    renderStage(false, false, true);
    expect(screen.queryByText("Test Song")).not.toBeInTheDocument();
    expect(screen.queryByText("Test Artist")).not.toBeInTheDocument();
    expect(screen.getByTestId("stage-music-info")).toHaveTextContent("G");
    expect(screen.getByTestId("stage-music-info")).toHaveTextContent("76");
  });

  it("preserves the legacy combined stage preference and new independent choices", () => {
    expect(mergeSettings({ stage: { showInfo: false } }).stage).toMatchObject({ showSongTitle: false, showInfo: false });
    expect(mergeSettings({ stage: { showInfo: true } }).stage).toMatchObject({ showSongTitle: true, showInfo: true });
    expect(mergeSettings({ stage: { showSongTitle: true, showInfo: false } }).stage).toMatchObject({ showSongTitle: true, showInfo: false });
    expect(mergeSettings({ stage: { showSongTitle: false, showInfo: true } }).stage).toMatchObject({ showSongTitle: false, showInfo: true });
  });

  it("keeps the saved audience next-line preference", () => {
    expect(resolveAudienceStyle(mergeSettings({ workspace: { showNextFirstLine: false } })).showNextFirstLine).toBe(false);
    expect(resolveAudienceStyle(mergeSettings({ workspace: { showNextFirstLine: true } })).showNextFirstLine).toBe(true);
  });

  it("renders Bible slide reference color and left alignment without changing centered song alignment", () => {
    const style = resolveAudienceStyle(DEFAULT_SETTINGS);
    expect(style.align).toBe("center");

    const { container } = render(
      <AudienceSlide
        slide={{
          text: "¹⁶ Denn so sehr hat Gott die Welt geliebt.",
          reference: "Johannes 3:16 · LUT",
          referencePosition: "bottom",
          referenceColor: "#38bdf8",
          align: "left",
        }}
        style={style}
      />,
    );
    const ref = screen.getByTestId("audience-reference");
    expect(ref).toHaveTextContent("Johannes 3:16 · LUT");
    expect(ref).toHaveStyle({ color: "rgb(56, 189, 248)", textAlign: "left" });
    expect(container.firstElementChild).toHaveStyle({ alignItems: "flex-start" });
    cleanup();

    // Ordinary song slide still uses Audience's centered alignment
    const songRender = render(<AudienceSlide slide={{ text: "Amazing Grace" }} style={style} />);
    expect(songRender.container.firstElementChild).toHaveStyle({ alignItems: "center" });
    expect(screen.queryByTestId("audience-reference")).not.toBeInTheDocument();
  });

  it("clamps and adjusts workspace slide thumbnail size and live preview size", () => {
    vi.spyOn(services.storage, "set").mockResolvedValue();
    expect(clampSlideSize(50)).toBe(130);
    expect(clampSlideSize(900)).toBe(420);
    expect(clampPreviewWidth(100)).toBe(240);
    expect(clampPreviewWidth(999)).toBe(560);
    expect(mergeSettings({ workspace: { slideSize: 300, previewWidth: 420 } }).workspace).toMatchObject({
      slideSize: 300,
      previewWidth: 420,
    });

    const prevRO = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    const prevLib = useLibrary.getState();
    const prevLive = useLive.getState();
    try {
      useLibrary.setState({
        settings: DEFAULT_SETTINGS,
        activeScheduleId: "s",
        schedules: {
          s: {
            id: "s",
            name: "Service",
            createdAt: 0,
            updatedAt: 0,
            entries: [{ id: "t", type: "text", title: "Welcome", slides: [{ id: "sl1", text: "Hello" }] }],
          },
        },
      });
      useLive.setState({ selectedEntryId: "t", selectedSlideIndex: 0, liveEntryId: null, liveSlideIndex: 0, cleared: true });

      render(<SlidePanel />);
      const slideSlider = screen.getByLabelText("Slide size");
      fireEvent.change(slideSlider, { target: { value: "300" } });
      expect(useLibrary.getState().settings.workspace.slideSize).toBe(300);
      expect(screen.getByTestId("slide-grid")).toHaveStyle({ gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))" });
      cleanup();

      render(<LivePanel />);
      const previewSlider = screen.getByLabelText("Preview size");
      fireEvent.change(previewSlider, { target: { value: "440" } });
      expect(useLibrary.getState().settings.workspace.previewWidth).toBe(440);
      fireEvent.click(screen.getByRole("button", { name: "Larger previews" }));
      expect(useLibrary.getState().settings.workspace.previewWidth).toBe(460);
    } finally {
      globalThis.ResizeObserver = prevRO;
      useLibrary.setState({ settings: prevLib.settings, activeScheduleId: prevLib.activeScheduleId, schedules: prevLib.schedules });
      useLive.setState({
        selectedEntryId: prevLive.selectedEntryId,
        selectedSlideIndex: prevLive.selectedSlideIndex,
        liveEntryId: prevLive.liveEntryId,
        liveSlideIndex: prevLive.liveSlideIndex,
        cleared: prevLive.cleared,
      });
    }
  });

  it("supports separate stage layout and current/next size ratio for PPT/PDF presentations", () => {
    expect(clampStageCurrentShare(30)).toBe(50);
    expect(clampStageCurrentShare(95)).toBe(85);

    const stage = mergeSettings({
      stage: {
        layout: "stacked",
        currentShare: 65,
        presentationLayoutEnabled: true,
        presentationLayout: "split",
        presentationCurrentShare: 80,
      },
    }).stage;

    // Songs keep the general stage layout and ratio.
    expect(resolveStageLayout(stage, false)).toEqual({
      layout: "stacked",
      showNextPanel: true,
      currentFlex: 65,
      nextFlex: 35,
    });
    // PPT/PDF decks use the separate layout and larger current slide ratio.
    expect(resolveStageLayout(stage, true)).toEqual({
      layout: "split",
      showNextPanel: true,
      currentFlex: 80,
      nextFlex: 20,
    });

    const baseFrames = buildFrames(null, {}, DEFAULT_SETTINGS, {
      ...useLive.getState(),
      cleared: false,
      outputs: { ...useLive.getState().outputs, stage: { enabled: true, black: false } },
    });
    const pdfSlide = {
      key: "p:0",
      index: 0,
      sectionType: "media" as const,
      sectionLabel: "Sermon",
      text: "Slide 1",
      presentation: { id: "deck", page: 0 },
    };
    const nextPdfSlide = { ...pdfSlide, key: "p:1", index: 1, text: "Slide 2", presentation: { id: "deck", page: 1 } };

    render(
      <StageView
        frame={{
          ...baseFrames.stage,
          enabled: true,
          slide: pdfSlide,
          next: nextPdfSlide,
          stage,
        }}
      />,
    );
    expect(screen.getByTestId("stage-layout-container")).toHaveAttribute("data-layout", "split");
    expect(screen.getByTestId("stage-current-pane")).toHaveStyle({ flex: "80" });
    expect(screen.getByTestId("stage-next-pane")).toHaveStyle({ flex: "20" });
    cleanup();

    // "current-only" hides the next pane for PPT/PDF while leaving songs untouched.
    render(
      <StageView
        frame={{
          ...baseFrames.stage,
          enabled: true,
          slide: pdfSlide,
          next: nextPdfSlide,
          stage: { ...stage, presentationLayout: "current-only" },
        }}
      />,
    );
    expect(screen.getByTestId("stage-current-pane")).toBeInTheDocument();
    expect(screen.queryByTestId("stage-next-pane")).not.toBeInTheDocument();
  });
});
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { AudienceSlide } from "@/components/output/AudienceSlide";
import { StageView } from "@/components/output/StageView";
import { DEFAULT_SETTINGS, mergeSettings, resolveAudienceStyle } from "@/domain/settings";
import { buildFrames } from "@/state/presentation";
import { useLive } from "@/state/live";

afterEach(cleanup);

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
});
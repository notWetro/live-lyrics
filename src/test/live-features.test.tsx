import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ArrangementsEditor } from "@/components/editor/ArrangementsEditor";
import { AudienceSlide } from "@/components/output/AudienceSlide";
import { RemoteStage } from "@/components/output/RemoteStage";
import { StageView } from "@/components/output/StageView";
import { findQuickJumpSlide, quickJumpSectionType } from "@/domain/live";
import { contrastTextColor, DEFAULT_SETTINGS, mergeSettings, resolveAudienceStyle } from "@/domain/settings";
import { createSong } from "@/domain/songs";
import { remoteStageFrame } from "@/domain/stageWifi";
import type { PresentSlide, Schedule } from "@/domain/types";
import { services } from "@/services";
import { useLibrary } from "@/state/library";
import { useLive } from "@/state/live";
import { buildFrames, jumpToSection } from "@/state/presentation";

beforeEach(() => {
  vi.spyOn(services.storage, "get").mockResolvedValue(null);
  vi.spyOn(services.storage, "set").mockResolvedValue();
  vi.spyOn(services.storage, "remove").mockResolvedValue();
});

afterEach(() => {
  cleanup();
  useLive.setState({
    selectedEntryId: null,
    selectedSlideIndex: 0,
    liveEntryId: null,
    liveSlideIndex: 0,
    cleared: true,
    stageAlert: "",
  });
  vi.restoreAllMocks();
});

describe("Quick-Jump song sections", () => {
  const slides: Pick<PresentSlide, "sectionType" | "sectionLabel">[] = [
    { sectionType: "verse", sectionLabel: "Verse 1" },
    { sectionType: "verse", sectionLabel: "Verse 1" },
    { sectionType: "chorus", sectionLabel: "Chorus" },
    { sectionType: "verse", sectionLabel: "Verse 2" },
    { sectionType: "bridge", sectionLabel: "Bridge" },
    { sectionType: "chorus", sectionLabel: "Chorus" },
  ];

  it("is disabled by default and preserves plain B for Audience Black", () => {
    expect(DEFAULT_SETTINGS.general.quickJumpEnabled).toBe(false);
    expect(quickJumpSectionType("b", false)).toBeNull();
    expect(quickJumpSectionType("B", true)).toBe("bridge");
    expect(quickJumpSectionType("g", false)).toBe("bridge");
    expect(quickJumpSectionType("c", false)).toBe("chorus");
    expect(quickJumpSectionType("v", false)).toBe("verse");
    expect(quickJumpSectionType("p", false)).toBe("pre-chorus");
    expect(quickJumpSectionType("i", false)).toBe("intro");
    expect(quickJumpSectionType("o", false)).toBe("outro");
    expect(quickJumpSectionType("t", false)).toBe("tag");
  });

  it("jumps to the first matching section and cycles through repeated sections", () => {
    expect(findQuickJumpSlide(slides, 0, "chorus")).toBe(2);
    expect(findQuickJumpSlide(slides, 2, "chorus")).toBe(5);
    expect(findQuickJumpSlide(slides, 5, "chorus")).toBe(2);
    expect(findQuickJumpSlide(slides, 0, "verse")).toBe(3); // inside Verse 1 -> jumps to Verse 2
    expect(findQuickJumpSlide(slides, 1, "verse")).toBe(3); // slide 2 of Verse 1 -> jumps to Verse 2
    expect(findQuickJumpSlide(slides, 3, "verse")).toBe(0); // wraps back to Verse 1
    expect(findQuickJumpSlide(slides, 0, "bridge")).toBe(4);
    expect(findQuickJumpSlide(slides, 0, "outro")).toBeNull();
  });

  it("jumps live when on air via jumpToSection", () => {
    const { song, revision } = createSong({
      title: "Grace",
      artist: "",
      key: "G",
      language: "en",
      tags: [],
      notes: "",
      sections: [
        { id: "s1", type: "verse", label: "Verse 1", slides: [{ id: "sl1", text: "Line 1" }] },
        { id: "s2", type: "chorus", label: "Chorus", slides: [{ id: "sl2", text: "Chorus line" }] },
        { id: "s3", type: "bridge", label: "Bridge", slides: [{ id: "sl3", text: "Bridge line" }] },
      ],
    });
    const schedule: Schedule = {
      id: "sch-1",
      name: "Sunday",
      createdAt: 0,
      updatedAt: 0,
      entries: [{ id: "ent-1", type: "song", songId: song.id, revisionId: revision.id }],
    };
    useLibrary.setState({
      activeScheduleId: "sch-1",
      songs: { [song.id]: song },
      revisions: { [revision.id]: revision },
      schedules: { "sch-1": schedule },
    });
    useLive.getState().goLive("ent-1", 0);

    expect(jumpToSection("bridge")).toBe(true);
    expect(useLive.getState().liveSlideIndex).toBe(2);
    expect(jumpToSection("chorus")).toBe(true);
    expect(useLive.getState().liveSlideIndex).toBe(1);
    expect(jumpToSection("outro")).toBe(false);
    expect(useLive.getState().liveSlideIndex).toBe(1);
  });
});

describe("Audience background image & separate crossfade settings", () => {
  it("clamps separate lyrics and PPT/PDF crossfade durations and background dim", () => {
    const merged = mergeSettings({
      audience: {
        ...DEFAULT_SETTINGS.audience,
        fadeEnabled: true,
        fadeDurationMs: 20,
        presentationFadeEnabled: true,
        presentationFadeDurationMs: 9999,
        backgroundDim: 120,
        backgroundImage: "data:image/jpeg;base64,abc",
      },
    });
    expect(merged.audience.fadeEnabled).toBe(true);
    expect(merged.audience.fadeDurationMs).toBe(50);
    expect(merged.audience.presentationFadeEnabled).toBe(true);
    expect(merged.audience.presentationFadeDurationMs).toBe(1500);
    expect(merged.audience.backgroundDim).toBe(90);
    expect(merged.audience.backgroundImage).toBe("data:image/jpeg;base64,abc");
  });

  it("renders background image + dim overlay behind lyrics, but not on black or presentation slides", () => {
    const style = resolveAudienceStyle(
      mergeSettings({
        audience: {
          ...DEFAULT_SETTINGS.audience,
          backgroundImage: "data:image/jpeg;base64,bg",
          backgroundDim: 40,
        },
      }),
    );

    const { rerender } = render(
      <AudienceSlide slide={{ text: "Amazing Grace" }} style={style} />,
    );
    expect(screen.getByTestId("audience-bg-image")).toHaveAttribute("src", "data:image/jpeg;base64,bg");
    expect(screen.getByTestId("audience-bg-dim")).toBeInTheDocument();

    rerender(<AudienceSlide slide={{ text: "Amazing Grace" }} style={style} black />);
    expect(screen.queryByTestId("audience-bg-image")).not.toBeInTheDocument();

    rerender(<AudienceSlide slide={{ text: "", presentation: { id: "p1", page: 0 } }} style={style} />);
    expect(screen.queryByTestId("audience-bg-image")).not.toBeInTheDocument();
  });

  it("crossfades slides synchronously via CSS keyframes without a 1-frame flash", () => {
    const style = resolveAudienceStyle(
      mergeSettings({
        audience: {
          ...DEFAULT_SETTINGS.audience,
          fadeEnabled: true,
          fadeDurationMs: 250,
        },
      }),
    );
    const { rerender } = render(
      <AudienceSlide slide={{ text: "First slide" }} style={style} animate />,
    );
    expect(screen.queryByTestId("crossfade-outgoing")).not.toBeInTheDocument();
    expect(screen.getByTestId("crossfade-current")).toHaveTextContent("First slide");

    // On the very first commit after changing slides, outgoing + incoming layers are both animated immediately.
    rerender(<AudienceSlide slide={{ text: "Second slide" }} style={style} animate />);
    const outgoing = screen.getByTestId("crossfade-outgoing");
    const current = screen.getByTestId("crossfade-current");
    expect(outgoing).toHaveTextContent("First slide");
    expect(outgoing.style.animation).toContain("ll-fade-out 250ms");
    expect(current).toHaveTextContent("Second slide");
    expect(current.style.animation).toContain("ll-fade-in 250ms");
  });
});

describe("Stage Alert", () => {
  it("computes high-contrast text color for bright and dark alert backgrounds", () => {
    expect(contrastTextColor("#f59e0b")).toBe("#0b0b0c");
    expect(contrastTextColor("#dc2626")).toBe("#ffffff");
  });

  it("routes stageAlert only to stage frames & Stage Wi-Fi tablets (never audience or livestream)", () => {
    const settings = mergeSettings({ stage: { ...DEFAULT_SETTINGS.stage, alertColor: "#ef4444" } });
    useLive.setState({
      ...useLive.getState(),
      stageAlert: "Kind abholen (Nr. 12)",
      outputs: {
        audience: { enabled: true, black: false },
        stage: { enabled: true, black: false },
        livestream: { enabled: true, black: false },
      },
    });
    const frames = buildFrames(null, {}, settings, useLive.getState());
    expect(frames.stage.stageAlert).toBe("Kind abholen (Nr. 12)");
    expect(frames.audience.stageAlert).toBeUndefined();
    expect(frames.livestream.stageAlert).toBeUndefined();

    // Renders in StageView bottom banner with configured alertColor
    render(<StageView frame={frames.stage} />);
    const banner = screen.getByTestId("stage-alert-banner");
    expect(banner).toHaveTextContent("Kind abholen (Nr. 12)");
    expect(banner).toHaveStyle({ background: "rgb(239, 68, 68)" });
    cleanup();

    // Renders in RemoteStage tablet view and hides when stage is black
    const remote = remoteStageFrame(frames.stage, "24h", new Date());
    expect(remote.stageAlert).toBe("Kind abholen (Nr. 12)");
    render(
      <RemoteStage
        connect={(c) => {
          c.frame(remote);
          c.status("Connected");
          return () => {};
        }}
      />,
    );
    expect(screen.getByTestId("remote-stage-alert")).toHaveTextContent("Kind abholen (Nr. 12)");

    const blackRemote = remoteStageFrame({ ...frames.stage, black: true }, "24h", new Date());
    expect(blackRemote.stageAlert).toBeUndefined();
  });
});

describe("ArrangementsEditor drag-and-drop play order", () => {
  it("renders drag handles for every section in play order including repeated sections", () => {
    const content = {
      title: "Test",
      artist: "",
      key: "G",
      language: "en",
      tags: [],
      notes: "",
      sections: [
        { id: "v1", type: "verse" as const, label: "Verse 1", slides: [{ id: "s1", text: "A" }] },
        { id: "c1", type: "chorus" as const, label: "Chorus", slides: [{ id: "s2", text: "B" }] },
      ],
      arrangements: [
        { id: "a1", name: "Band", description: "", sectionIds: ["v1", "c1", "c1"] },
      ],
    };
    render(<ArrangementsEditor content={content} onChange={() => {}} />);
    expect(screen.getByRole("button", { name: "Drag Verse 1 to reorder" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Drag Chorus to reorder" })).toHaveLength(2);
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { DEFAULT_SETTINGS, mergeSettings } from "@/domain/settings";
import type { OutputFrame } from "@/domain/output";
import { remoteStageFrame, stageJoinUrl, validStagePort } from "@/domain/stageWifi";
import { RemoteStage } from "@/components/output/RemoteStage";
import { AudienceSlide } from "@/components/output/AudienceSlide";
import { StageView } from "@/components/output/StageView";
import { StageWifiSettings } from "@/components/settings/StageWifiSettings";
import { activeStageWifiQr, useStageWifi } from "@/state/stageWifi";
import { buildFrames } from "@/state/presentation";
import { useLive } from "@/state/live";
import { services } from "@/services";

const frame: OutputFrame = {
  kind: "stage", enabled: false, black: false,
  title: "Test Song", info: "Musician information", key: "G", bpm: 120, slideNumber: 1, slideCount: 2,
  slide: { key: "one", index: 0, text: "Sing together", chordText: "[C]Sing together", sectionType: "verse", sectionLabel: "Verse 1", stageNotes: "Play quietly" },
  next: { key: "two", index: 1, text: "Next words\nAnother line", chordText: "[G]Next words\n[D]Another line", sectionType: "chorus", sectionLabel: "Chorus" },
  audience: { ...DEFAULT_SETTINGS.audience, showNextFirstLine: false }, stage: DEFAULT_SETTINGS.stage,
  livestream: DEFAULT_SETTINGS.livestream,
};
afterEach(() => { cleanup(); try { window.localStorage?.removeItem?.("ll.remoteStage"); } catch { /* noop */ } vi.restoreAllMocks(); });

describe("stage Wi-Fi", () => {
  it("sends stage content even with the physical stage window off", () => {
    const remote = remoteStageFrame(frame, "24h", new Date());
    expect(remote.slide?.text).toBe("Sing together");
    expect(remote.next?.text).toContain("Next words");
    expect(remote).not.toHaveProperty("audience");
    expect(remote).not.toHaveProperty("livestream");
  });
  it("obeys Stage Black and cleared slides independently of audience output", () => {
    const black = remoteStageFrame({ ...frame, black: true }, "24h", new Date());
    expect(black.slide).toBeNull(); expect(black.next).toBeNull(); expect(black.title).toBe("");
    const cleared = remoteStageFrame({ ...frame, slide: null, next: null }, "24h", new Date());
    expect(cleared.slide).toBeNull(); expect(cleared.next).toBeNull();
  });
  it("strips PDF references and timer background pictures from network frames", () => {
    const pdf = remoteStageFrame({ ...frame, slide: { ...frame.slide!, presentation: { id: "private-pdf", page: 2 } } }, "24h", new Date());
    expect(pdf.slide?.text).toBe("PDF · Page 3");
    expect(pdf.slide).not.toHaveProperty("presentation");
    const date = new Date(2026, 0, 1, 9, 0);
    const timer = remoteStageFrame({ ...frame, slide: { ...frame.slide!, countdown: { target: "10:00", position: "middle-center", background: "data:image/jpeg;private" } } }, "12h", date);
    expect(timer.slide?.countdown).not.toHaveProperty("background");
    expect(timer.countdownEnd).toBe(new Date(2026, 0, 1, 10, 0).getTime());
  });
  it("restores the port and keeps pairing credentials out of persistent settings", () => {
    expect(mergeSettings({}).stageWifi).toEqual({ port: 8088 });
    expect(mergeSettings({ stageWifi: { port: 9000 } }).stageWifi.port).toBe(9000);
    expect(stageJoinUrl("192.168.1.10", 8088, "test-token")).toBe("http://192.168.1.10:8088/remote/stage#test-token");
    expect(validStagePort(1023)).toBe(false); expect(validStagePort(65536)).toBe(false);
    expect(validStagePort(8088)).toBe(true); expect(validStagePort(8088.5)).toBe(false);
  });
  it("shows stage information and lets each device hide chords without hiding lyrics", () => {
    const connect = (c: Parameters<NonNullable<Parameters<typeof RemoteStage>[0]["connect"]>>[0]) => {
      c.frame(remoteStageFrame(frame, "24h", new Date())); c.status("Connected"); return () => {};
    };
    render(<RemoteStage connect={connect} />);
    expect(screen.getByRole("heading", { name: "Test Song" })).toBeInTheDocument();
    expect(screen.getByText("Key: G | BPM: 120")).toBeInTheDocument();
    expect(screen.getByText("C", { exact: true })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "Show chords" }));
    expect(screen.queryByText("C", { exact: true })).not.toBeInTheDocument();
    expect(screen.getByText("Sing together")).toBeInTheDocument();
    expect(screen.getByText("Play quietly")).toBeInTheDocument();
  });
  it("clearly disables the native server in the browser preview", () => {
    render(<StageWifiSettings port={8088} onPort={() => {}} />);
    expect(screen.getByRole("switch", { name: "Enable Stage Wi-Fi server" })).toBeDisabled();
    expect(screen.getByText(/not in this browser preview/)).toBeInTheDocument();
  });
  it("can start and stop the server, and reports port errors without pretending it started", async () => {
    const status = { running: true, port: 8088, clients: 0, addresses: ["192.168.1.10"], remoteControl: false };
    vi.spyOn(services.stageWifi, "start").mockResolvedValue(status);
    const stop = vi.spyOn(services.stageWifi, "stop").mockResolvedValue();
    await useStageWifi.getState().start(8088);
    expect(useStageWifi.getState().status.running).toBe(true);
    expect(useStageWifi.getState().token.length).toBeGreaterThanOrEqual(32);
    await useStageWifi.getState().stop();
    expect(stop).toHaveBeenCalled();
    expect(useStageWifi.getState().status.running).toBe(false);
    expect(useStageWifi.getState().token).toBe("");
    vi.spyOn(services.stageWifi, "start").mockRejectedValue(new Error("Port in use"));
    await useStageWifi.getState().start(8088);
    expect(useStageWifi.getState().status.running).toBe(false);
    expect(useStageWifi.getState().error).toContain("Port in use");
  });
  it("lets each iPad show chords independently of the physical stage display setting and collapse controls", () => {
    const noStageChords: OutputFrame = { ...frame, stage: { ...frame.stage, showChords: false } };
    const connect = (c: Parameters<NonNullable<Parameters<typeof RemoteStage>[0]["connect"]>>[0]) => {
      c.frame(remoteStageFrame(noStageChords, "24h", new Date())); c.status("Connected"); return () => {};
    };
    render(<RemoteStage connect={connect} />);
    expect(screen.getByText("C", { exact: true })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Increase text size" }));
    expect(screen.getByRole("slider", { name: "Text size" })).toHaveValue("52");
    fireEvent.click(screen.getByRole("button", { name: "Hide controls" }));
    expect(screen.queryByRole("slider", { name: "Text size" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show controls" }));
    expect(screen.getByRole("slider", { name: "Text size" })).toBeInTheDocument();
  });
  it("projects a temporary QR overlay on Stage or Audience without leaking to Livestream, and clears on stop", async () => {
    const status = { running: true, port: 8088, clients: 1, addresses: ["192.168.1.10"], remoteControl: false };
    vi.spyOn(services.stageWifi, "start").mockResolvedValue(status);
    vi.spyOn(services.stageWifi, "stop").mockResolvedValue();
    await useStageWifi.getState().start(8088);
    useStageWifi.getState().toggleProjectQr("stage");
    useStageWifi.getState().toggleProjectQr("audience");
    const qr = activeStageWifiQr(useStageWifi.getState());
    expect(qr.stage?.label).toBe("http://192.168.1.10:8088");
    expect(qr.audience?.url).toContain("/remote/stage#");
    const frames = buildFrames(null, {}, DEFAULT_SETTINGS, useLive.getState(), qr);
    expect(frames.stage.qrOverlay?.label).toBe("http://192.168.1.10:8088");
    expect(frames.audience.qrOverlay?.label).toBe("http://192.168.1.10:8088");
    expect(frames.livestream.qrOverlay).toBeNull();
    render(<StageView frame={{ ...frames.stage, enabled: true }} />);
    expect(screen.getByTestId("stage-wifi-qr-overlay")).toBeInTheDocument();
    cleanup();
    render(<AudienceSlide slide={null} style={frames.audience.audience} qrOverlay={frames.audience.qrOverlay} />);
    expect(screen.getByTestId("stage-wifi-qr-overlay")).toBeInTheDocument();
    await useStageWifi.getState().stop();
    expect(useStageWifi.getState().projectQr).toEqual({ audience: false, stage: false });
  });
  it("keeps the port setting valid when clearing the port input", () => {
    const onPort = vi.fn();
    render(<StageWifiSettings port={8088} onPort={onPort} />);
    const input = screen.getByLabelText("Port");
    fireEvent.change(input, { target: { value: "" } });
    expect(onPort).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: "9090" } });
    expect(onPort).toHaveBeenCalledWith(9090);
  });
  it("lets each iPad customize layout, next-slide mode, next-slide chords, display toggles, and reset to host defaults", () => {
    const hostFirstLineOnly: OutputFrame = {
      ...frame,
      stage: { ...frame.stage, layout: "stacked", showNext: false, showNextFirstLine: true, showNextChords: false },
    };
    const connect = (c: Parameters<NonNullable<Parameters<typeof RemoteStage>[0]["connect"]>>[0]) => {
      c.frame(remoteStageFrame(hostFirstLineOnly, "24h", new Date()));
      c.status("Connected");
      return () => {};
    };
    const { container } = render(<RemoteStage connect={connect} />);
    // Inherits host defaults: stacked, first line only, no next-slide chords
    expect(container.querySelector(".remote-split")).toBeNull();
    expect(screen.getByText("Next words")).toBeInTheDocument();
    expect(screen.queryByText(/Another line/)).not.toBeInTheDocument();
    expect(screen.queryByText("G", { exact: true })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Display settings" }));
    // Switch layout to Left / Right
    fireEvent.click(screen.getByRole("button", { name: "Left / Right" }));
    expect(container.querySelector(".remote-split")).not.toBeNull();
    // Switch next slide to Full slide and enable next-slide chords
    fireEvent.click(screen.getByRole("button", { name: "Full slide" }));
    expect(screen.getByText(/Another line/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "Next slide chords" }));
    expect(screen.getByText("G", { exact: true })).toBeInTheDocument();
    expect(screen.getByText("D", { exact: true })).toBeInTheDocument();
    // Hide song title and musician notes on this device
    fireEvent.click(screen.getByRole("checkbox", { name: "Song title" }));
    expect(screen.queryByRole("heading", { name: "Test Song" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "Musician notes" }));
    expect(screen.queryByText("Play quietly")).not.toBeInTheDocument();
    // Turn next slide off
    fireEvent.click(screen.getByRole("button", { name: "Off" }));
    expect(screen.queryByRole("region", { name: "Next slide" })).not.toBeInTheDocument();
    // Reset to host defaults restores everything
    fireEvent.click(screen.getByRole("button", { name: "Reset to host defaults" }));
    expect(container.querySelector(".remote-split")).toBeNull();
    expect(screen.getByRole("heading", { name: "Test Song" })).toBeInTheDocument();
    expect(screen.getByText("Play quietly")).toBeInTheDocument();
    expect(screen.queryByText("G", { exact: true })).not.toBeInTheDocument();
  });
  it("renders next-slide chords on the physical StageView when showNextChords is enabled", () => {
    expect(mergeSettings({}).stage.showNextChords).toBe(false);
    render(<StageView frame={{ ...frame, enabled: true, stage: { ...frame.stage, showNext: true, showNextChords: true } }} />);
    expect(screen.getByText("G", { exact: true })).toBeInTheDocument();
    expect(screen.getByText("D", { exact: true })).toBeInTheDocument();
  });
  it("keeps remote clicker hidden by default and sends Prev/Next when host allows remote control", async () => {
    const sent: string[] = [];
    const startStatus = { running: true, port: 8088, clients: 1, addresses: ["192.168.1.10"], remoteControl: false };
    vi.spyOn(services.stageWifi, "start").mockResolvedValue(startStatus);
    vi.spyOn(services.stageWifi, "stop").mockResolvedValue();
    vi.spyOn(services.stageWifi, "setRemoteControl").mockImplementation(async (enabled) => ({ ...startStatus, remoteControl: enabled }));

    await useStageWifi.getState().start(8088);
    expect(useStageWifi.getState().status.remoteControl).toBe(false);
    await useStageWifi.getState().setRemoteControl(true);
    expect(useStageWifi.getState().status.remoteControl).toBe(true);

    // Read-only frame hides clicker
    const connectOff = (c: Parameters<NonNullable<Parameters<typeof RemoteStage>[0]["connect"]>>[0]) => {
      c.send?.((cmd) => sent.push(cmd));
      c.frame(remoteStageFrame(frame, "24h", new Date(), false));
      c.status("Connected");
      return () => {};
    };
    render(<RemoteStage connect={connectOff} />);
    expect(screen.queryByRole("navigation", { name: "Slide remote control" })).not.toBeInTheDocument();
    cleanup();

    // Enabled frame shows Prev/Next buttons and handles arrow keys + local hide toggle
    const connectOn = (c: Parameters<NonNullable<Parameters<typeof RemoteStage>[0]["connect"]>>[0]) => {
      c.send?.((cmd) => sent.push(cmd));
      c.frame(remoteStageFrame(frame, "24h", new Date(), true));
      c.status("Connected");
      return () => {};
    };
    render(<RemoteStage connect={connectOn} />);
    fireEvent.click(screen.getByRole("button", { name: "Next slide" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous slide" }));
    fireEvent.keyDown(window, { key: "ArrowRight" });
    fireEvent.keyDown(window, { key: "PageUp" });
    expect(sent).toEqual(["next", "prev", "next", "prev"]);

    // Musician can locally hide clicker buttons on their own device
    fireEvent.click(screen.getByRole("button", { name: "Display settings" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Show clicker buttons" }));
    expect(screen.queryByRole("navigation", { name: "Slide remote control" })).not.toBeInTheDocument();

    await useStageWifi.getState().stop();
    expect(useStageWifi.getState().status.remoteControl).toBe(false);
  });
});

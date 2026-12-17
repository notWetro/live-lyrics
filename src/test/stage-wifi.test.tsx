import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { DEFAULT_SETTINGS, mergeSettings } from "@/domain/settings";
import type { OutputFrame } from "@/domain/output";
import { remoteStageFrame, stageJoinUrl, validStagePort } from "@/domain/stageWifi";
import { RemoteStage } from "@/components/output/RemoteStage";
import { StageWifiSettings } from "@/components/settings/StageWifiSettings";
import { useStageWifi } from "@/state/stageWifi";
import { services } from "@/services";

const frame: OutputFrame = {
  kind: "stage", enabled: false, black: false,
  title: "Test Song", info: "Musician information", key: "G", bpm: 120, slideNumber: 1, slideCount: 2,
  slide: { key: "one", index: 0, text: "Sing together", chordText: "[C]Sing together", sectionType: "verse", sectionLabel: "Verse 1", stageNotes: "Play quietly" },
  next: { key: "two", index: 1, text: "Next words\nAnother line", sectionType: "chorus", sectionLabel: "Chorus" },
  audience: { ...DEFAULT_SETTINGS.audience, showNextFirstLine: false }, stage: DEFAULT_SETTINGS.stage,
  livestream: DEFAULT_SETTINGS.livestream,
};
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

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
    const status = { running: true, port: 8088, clients: 0, addresses: ["192.168.1.10"] };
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
});

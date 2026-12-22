import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const navigateMock = vi.fn(async () => {});
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigateMock }));
vi.mock("@/services", () => ({ services: { storage: { get: async () => null, set: async () => {}, remove: async () => {} } } }));
vi.mock("@/state/songFiles", () => ({ checkSongFile: vi.fn(async () => false) }));
vi.mock("@/components/app/AppShell", () => ({ PanelHeader: () => null }));
vi.mock("@/components/schedule/ScheduleMenu", () => ({ ScheduleMenu: () => null }));
vi.mock("@/components/schedule/AddSongDialog", () => ({ AddSongDialog: () => null }));
vi.mock("@/components/schedule/TextEntryDialog", () => ({ TextEntryDialog: () => null }));
vi.mock("@/components/schedule/PlaceholderDialog", () => ({ PlaceholderDialog: () => null }));
vi.mock("@/components/schedule/BibleDialog", () => ({ BibleDialog: () => null }));
vi.mock("@/components/schedule/CountdownDialog", () => ({ CountdownDialog: () => null }));

import { ScheduleSidebar } from "@/components/schedule/ScheduleSidebar";
import { normalizeSectionColor } from "@/domain/slides";
import type { PlaceholderEntry } from "@/domain/types";
import { useLibrary } from "@/state/library";
import { useLive } from "@/state/live";
import { checkSongFile } from "@/state/songFiles";

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
  useLibrary.setState({ activeScheduleId: "service", songs: {}, revisions: {}, schedules: {
    service: { id: "service", name: "Service", createdAt: 0, updatedAt: 0, entries: [
      { id: "first", type: "text", title: "Welcome", slides: [{ id: "slide", text: "Welcome" }] },
      { id: "heading", type: "placeholder", title: "Worship" },
      { id: "song", type: "song", songId: "song-file", revisionId: "revision" },
    ] },
  } });
  useLive.setState({ selectedEntryId: "first", selectedSlideIndex: 2, liveEntryId: "first", liveSlideIndex: 1, cleared: false });
});

describe("schedule arrow navigation", () => {
  it("moves down and up through entries including placeholders, without changing live output", () => {
    render(<ScheduleSidebar />);
    const rows = screen.getAllByTestId("schedule-entry");
    const first = rows[0];
    if (!first) throw new Error("Missing first entry");
    fireEvent.click(first);
    fireEvent.keyDown(document.activeElement ?? first, { key: "ArrowDown" });
    expect(useLive.getState().selectedEntryId).toBe("heading");
    expect(useLive.getState().selectedSlideIndex).toBe(0);
    expect(document.activeElement).toBe(rows[1]);
    fireEvent.keyDown(document.activeElement ?? first, { key: "ArrowUp" });
    expect(useLive.getState().selectedEntryId).toBe("first");
    expect(useLive.getState().liveEntryId).toBe("first");
    expect(useLive.getState().liveSlideIndex).toBe(1);
    expect(useLive.getState().cleared).toBe(false);
  });

  it("stops at both ends and checks song files when navigating to songs", () => {
    render(<ScheduleSidebar />);
    const list = screen.getByLabelText("Schedule entries");
    fireEvent.keyDown(list, { key: "ArrowUp" });
    expect(useLive.getState().selectedEntryId).toBe("first");
    fireEvent.keyDown(list, { key: "ArrowDown" });
    fireEvent.keyDown(list, { key: "ArrowDown" });
    expect(useLive.getState().selectedEntryId).toBe("song");
    expect(checkSongFile).toHaveBeenCalledWith("song-file");
    fireEvent.keyDown(list, { key: "ArrowDown" });
    expect(useLive.getState().selectedEntryId).toBe("song");
    expect(checkSongFile).toHaveBeenCalledTimes(1);
  });

  it("selects the first or last entry when the list has no selection", () => {
    useLive.getState().selectEntry(null);
    render(<ScheduleSidebar />);
    const list = screen.getByLabelText("Schedule entries");
    fireEvent.keyDown(list, { key: "ArrowDown" });
    expect(useLive.getState().selectedEntryId).toBe("first");
    act(() => useLive.getState().selectEntry(null));
    fireEvent.keyDown(list, { key: "ArrowUp" });
    expect(useLive.getState().selectedEntryId).toBe("song");
  });

  it("leaves button and modified arrow keys alone", () => {
    render(<ScheduleSidebar />);
    fireEvent.keyDown(screen.getAllByRole("button", { name: "Entry actions" })[0] ?? screen.getByLabelText("Schedule entries"), { key: "ArrowDown" });
    fireEvent.keyDown(screen.getByLabelText("Schedule entries"), { key: "ArrowDown", ctrlKey: true });
    expect(useLive.getState().selectedEntryId).toBe("first");
  });

  it("opens the song editor from a song's right-click context menu", async () => {
    render(<ScheduleSidebar />);
    const rows = screen.getAllByTestId("schedule-entry");
    const songRow = rows[2];
    if (!songRow) throw new Error("Missing song entry");
    fireEvent.contextMenu(songRow);
    const editItem = await screen.findByRole("menuitem", { name: /Edit song/i });
    fireEvent.click(editItem);
    await waitFor(() => {
      expect(checkSongFile).toHaveBeenCalledWith("song-file");
      expect(navigateMock).toHaveBeenCalledWith({ to: "/library/$songId", params: { songId: "song-file" } });
    });
  });

  it("opens the song editor from a song's three-dots menu and omits it on non-songs", async () => {
    render(<ScheduleSidebar />);
    const triggers = screen.getAllByRole("button", { name: "Entry actions" });
    const textTrigger = triggers[0];
    const songTrigger = triggers[2];
    if (!textTrigger || !songTrigger) throw new Error("Missing entry action triggers");

    fireEvent.pointerDown(textTrigger, { button: 0, ctrlKey: false });
    expect(await screen.findByRole("menuitem", { name: /Edit text/i })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /Edit song/i })).not.toBeInTheDocument();

    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

    fireEvent.pointerDown(songTrigger, { button: 0, ctrlKey: false });
    const editItem = await screen.findByRole("menuitem", { name: /Edit song/i });
    fireEvent.click(editItem);
    await waitFor(() => {
      expect(checkSongFile).toHaveBeenCalledWith("song-file");
      expect(navigateMock).toHaveBeenCalledWith({ to: "/library/$songId", params: { songId: "song-file" } });
    });
  });

  it("highlights section dividers with a chosen color via the context menu and clears it cleanly", async () => {
    expect(normalizeSectionColor("#3B82F6")).toBe("#3b82f6");
    expect(normalizeSectionColor("not-a-color")).toBeUndefined();

    render(<ScheduleSidebar />);
    const sectionRow = screen.getAllByTestId("schedule-entry")[1];
    if (!sectionRow) throw new Error("Missing section entry");

    fireEvent.contextMenu(sectionRow);
    const blueSwatch = await screen.findByRole("button", { name: "Set section color Blue" });
    fireEvent.click(blueSwatch);

    const updated = useLibrary.getState().schedules["service"]?.entries[1] as PlaceholderEntry;
    expect(updated.color).toBe("#3b82f6");
    expect(sectionRow.style.backgroundColor).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Clear section color" }));
    const cleared = useLibrary.getState().schedules["service"]?.entries[1] as PlaceholderEntry;
    expect(cleared.color).toBeUndefined();
  });
});
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ImportView } from "@/components/import/ImportView";
import { services } from "@/services";
import { useChurchTools } from "@/state/churchtools";
import { useLibrary } from "@/state/library";
import songselectFixture from "./fixtures/songselect-page.json";
import type { PdfPage } from "@/domain/import/pdfChords";

const mockNavigate = vi.fn();
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => mockNavigate,
}));

vi.mock("@/lib/pdfText", () => ({
  readPdfPages: vi.fn(async (): Promise<PdfPage[]> => [songselectFixture as PdfPage]),
}));

beforeEach(() => {
  if (typeof globalThis.ResizeObserver === "undefined") {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  }
  vi.spyOn(services.storage, "get").mockResolvedValue(null);
  vi.spyOn(services.storage, "set").mockResolvedValue();
  vi.spyOn(services.storage, "remove").mockResolvedValue();
});

afterEach(() => {
  cleanup();
  useChurchTools.setState({
    loaded: false,
    baseUrl: "",
    token: "",
    bibleId: "",
    preferredVersion: "",
    autoSectionDividers: true,
    defaultTemplateId: "",
  });
  useLibrary.setState({
    songFolder: null,
    songFolders: [],
    songs: {},
    revisions: {},
    songSources: {},
  });
  vi.restoreAllMocks();
  mockNavigate.mockReset();
});

describe("ImportView", () => {
  it("switches to Paste lyrics, detects sections, renders preview, and opens/returns from Review & edit", async () => {
    render(<ImportView initialSource="paste" />);

    const textarea = screen.getByLabelText("Paste lyrics");
    fireEvent.change(textarea, {
      target: {
        value: "Amazing Grace\nVerse 1\n[G]Amazing [C]grace\nHow [G]sweet the sound\n\nChorus\n[D]My chains are gone",
      },
    });

    expect(screen.getByText("Amazing Grace")).toBeInTheDocument();
    expect(screen.getAllByText("Verse 1").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("Chorus")).toBeInTheDocument();
    expect(screen.getByText("Inline chords detected")).toBeInTheDocument();

    // Open SongEditor for review, then go back without losing pasted text
    fireEvent.click(screen.getByRole("button", { name: /Review & edit/i }));
    expect(screen.getByText(/Song editor — Amazing Grace/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Back to import/i }));
    expect(screen.getByLabelText("Paste lyrics")).toHaveValue(
      "Amazing Grace\nVerse 1\n[G]Amazing [C]grace\nHow [G]sweet the sound\n\nChorus\n[D]My chains are gone",
    );
  });

  it("imports a Chord PDF from ChurchTools, shows parsed chords, re-chunks live, and saves to the connected folder", async () => {
    const folderFiles = new Map<string, string>();
    useLibrary.setState({
      songFolder: { id: "folder-1", label: "/Songs" },
      songFolders: [{ id: "folder-1", label: "/Songs" }],
      songs: {},
      revisions: {},
      songSources: {},
    });
    vi.spyOn(services.songFolder, "list").mockImplementation(async () => [...folderFiles.keys()]);
    vi.spyOn(services.songFolder, "write").mockImplementation(async (_id, name, text) => {
      folderFiles.set(name, text);
    });
    vi.spyOn(services.songFolder, "read").mockImplementation(async (_id, name) => ({
      name,
      text: folderFiles.get(name) ?? "",
      modifiedAt: Date.now(),
    }));

    useChurchTools.setState({
      loaded: true,
      baseUrl: "https://demo.church.tools",
      token: "secret-token",
    });

    vi.spyOn(services.churchTools, "getJson").mockImplementation(async (_u, _t, path) => {
      if (path.startsWith("/api/songs?")) {
        return {
          data: [
            {
              id: 42,
              name: "Barmherzig und gnädig",
              author: "Albert Frey",
              ccli: "7001234",
              category: { name: "Lobpreis" },
              arrangements: [
                { id: 420, name: "Standard", isDefault: true, keyOfArrangement: "D", tempo: 72 },
              ],
            },
          ],
          meta: { pagination: { current: 1, lastPage: 1, total: 1 } },
        };
      }
      if (path === "/api/files/song_arrangement/420") {
        return {
          data: [
            {
              id: 901,
              name: "Barmherzig-chords-C.pdf",
              filename: "Barmherzig-chords-C.pdf",
              fileUrl: "/files/901",
            },
            {
              id: 902,
              name: "Barmherzig-audio.mp3",
              filename: "Barmherzig-audio.mp3",
              fileUrl: "/files/902",
            },
          ],
        };
      }
      return { data: [] };
    });

    vi.spyOn(services.churchTools, "downloadFile").mockResolvedValue(new ArrayBuffer(16));

    render(<ImportView initialSource="churchtools" />);

    // Song appears in the ChurchTools browser
    const songRow = await screen.findByRole("button", { name: /Barmherzig und gnädig/i });
    fireEvent.click(songRow);

    // Arrangement files load and the Chord PDF is auto-selected and parsed into the preview
    await waitFor(() => {
      expect(screen.getByText("Barmherzig-chords-C.pdf")).toBeInTheDocument();
      expect(screen.getByText("Inline chords detected")).toBeInTheDocument();
    });

    // Chord PDF key badge & non-importable audio notice are both visible
    expect(screen.getAllByText("Chord PDF").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Barmherzig-audio\.mp3/)).toBeInTheDocument();
    expect(screen.getAllByText(/Key C/).length).toBeGreaterThanOrEqual(1);

    // Live re-chunking: reducing max lines / slide from 4 to 2 increases slide count on the PDF
    const maxLinesInput = document.getElementById("imp-ct-lines") as HTMLInputElement;
    expect(maxLinesInput).toBeTruthy();
    const beforeSlideText = screen.getByText(/sections · \d+ slides/).textContent ?? "";
    fireEvent.change(maxLinesInput, { target: { value: "2" } });
    const afterSlideText = screen.getByText(/sections · \d+ slides/).textContent ?? "";
    expect(afterSlideText).not.toBe(beforeSlideText);

    // Save directly to library folder
    const saveBtn = screen.getByRole("button", { name: /Save to library/i });
    expect(saveBtn).not.toBeDisabled();
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(folderFiles.size).toBe(1);
    });
    const savedContent = [...folderFiles.values()][0] ?? "";
    expect(savedContent).toContain("CCLI 7001234");
    expect(savedContent).toContain("Albert Frey");
  });

  it("shows quick connect setup in ChurchTools tab when not configured yet", async () => {
    vi.spyOn(services.storage, "get").mockResolvedValue(null);

    render(<ImportView initialSource="churchtools" />);

    await waitFor(() => {
      expect(screen.getByLabelText("ChurchTools URL")).toBeInTheDocument();
      expect(screen.getByLabelText("Personal Login Token")).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: /Connect & load songs/i })).toBeDisabled();
  });
});

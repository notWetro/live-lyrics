import type { PdfPage } from "@/domain/import/pdfChords";
import { parseChordPdf } from "@/domain/import/pdfChords";
import { chordProImporter, looksLikeChordPro } from "@/domain/import/chordpro";
import { looksLikeOpenLyrics, openLyricsImporter } from "@/domain/import/openlyrics";
import { plainTextImporter } from "@/domain/import/plainText";
import { looksLikeSongBeamer, songBeamerImporter } from "@/domain/import/songbeamer";
import { LL_METADATA, parseLl } from "@/domain/ll";
import { hasChords } from "@/domain/music/chordpro";
import type { SongContent } from "@/domain/types";
import { decodeTextBuffer } from "@/state/churchtools";

export type ImportSource = "files" | "paste" | "churchtools";

export const IMPORT_FILE_EXTENSIONS = [".pdf", ".sng", ".ll", ".cho", ".pro", ".chopro", ".crd", ".xml", ".txt", ".md"];

export type LoadedFileSource =
  | { kind: "pdf"; pages: PdfPage[]; fileName: string }
  | { kind: "text"; text: string; fileName: string; isLl: boolean };

export interface ImportPreviewState {
  content: SongContent | null;
  formatLabel: string;
  sourceLabel?: string | undefined;
  loading?: boolean | undefined;
  loadingText?: string | undefined;
  error?: string | undefined;
  onDirectSaved?: ((songId: string) => void) | undefined;
}

export function isSupportedSongFileName(name: string): boolean {
  const lower = name.toLowerCase();
  return IMPORT_FILE_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export function songHasAnyChords(content: SongContent): boolean {
  return content.sections.some((sec) =>
    sec.slides.some((sl) => hasChords(sl.text) || Boolean(sl.chords)),
  );
}

/** Reads a binary file buffer (.pdf, .sng, .ll, .txt, .md) into a reusable parsed source. */
export async function readSongFileBuffer(fileName: string, data: ArrayBuffer): Promise<LoadedFileSource> {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".pdf")) {
    const { readPdfPages } = await import("@/lib/pdfText");
    const pages = await readPdfPages(data);
    return { kind: "pdf", pages, fileName };
  }
  const text = decodeTextBuffer(data);
  return {
    kind: "text",
    text,
    fileName,
    isLl: lower.endsWith(".ll"),
  };
}

/** Parses a loaded file source into SongContent reactively (supports live maxLines & title updates). */
export function parseLoadedSongSource(
  source: LoadedFileSource,
  opts: { maxLinesPerSlide: number; titleOverride?: string | undefined },
): { content: SongContent; formatLabel: string } {
  const override = opts.titleOverride?.trim() ?? "";
  const fallbackTitle = source.fileName.replace(/\.[^.]+$/, "").replace(/_/g, " ").trim();

  if (source.kind === "pdf") {
    const parsed = parseChordPdf(source.pages, {
      maxLinesPerSlide: opts.maxLinesPerSlide,
      fileName: source.fileName,
    });
    if (parsed.sections.length === 0) {
      throw new Error("No song sections found in this PDF. Make sure the PDF contains selectable text (not a scanned image).");
    }
    const content: SongContent = override ? { ...parsed, title: override } : parsed;
    return {
      content,
      formatLabel: songHasAnyChords(content) ? "Chord PDF" : "PDF",
    };
  }

  if (source.isLl || source.text.includes(LL_METADATA)) {
    const parsed = parseLl(source.text, source.fileName || "Untitled.ll").content;
    const content: SongContent = override ? { ...parsed, title: override } : parsed;
    return { content, formatLabel: "Live Lyrics (.ll)" };
  }

  const lower = source.fileName.toLowerCase();

  if (lower.endsWith(".xml") || looksLikeOpenLyrics(source.text)) {
    const content = openLyricsImporter.parse(source.text, {
      maxLinesPerSlide: opts.maxLinesPerSlide,
      title: override || fallbackTitle,
    });
    if (content.sections.length === 0 && lower.endsWith(".xml")) {
      throw new Error("No OpenLyrics song sections found in this XML file.");
    }
    return { content, formatLabel: "OpenLyrics (.xml)" };
  }

  if (/\.(cho|pro|chopro|crd)$/i.test(lower) || looksLikeChordPro(source.text)) {
    const content = chordProImporter.parse(source.text, {
      maxLinesPerSlide: opts.maxLinesPerSlide,
      title: override || fallbackTitle,
    });
    return { content, formatLabel: "ChordPro" };
  }

  if (looksLikeSongBeamer(source.text)) {
    const content = songBeamerImporter.parse(source.text, {
      maxLinesPerSlide: opts.maxLinesPerSlide,
      title: override || fallbackTitle,
    });
    return { content, formatLabel: "SongBeamer (.sng)" };
  }

  const content = plainTextImporter.parse(source.text, {
    maxLinesPerSlide: opts.maxLinesPerSlide,
    title: override || fallbackTitle,
  });
  return { content, formatLabel: "Plain text" };
}

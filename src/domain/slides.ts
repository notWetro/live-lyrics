import { resolveEntryMusic, type EntryMusic } from "./music/arrangements";
import { hasChords, stripChords, transposeChordPro } from "./music/chordpro";
import { transposeChordLine } from "./music/transpose";
import type { PresentSlide, PresentationEntry, ScheduleEntry, SongContent, SongEntry, SongRevision } from "./types";

type EntrySettings = Partial<Pick<SongEntry, "arrangementId" | "key" | "bpm">>;

/** Slides of a song for an arrangement and key. Chords are transposed from the stored originals. */
export function contentSlides(content: SongContent, settings: EntrySettings = {}, music: EntryMusic = resolveEntryMusic(content, settings)): PresentSlide[] {
  const out: PresentSlide[] = [];
  const seen = new Map<string, number>();
  for (const section of music.sections) {
    const occurrence = seen.get(section.id) ?? 0;
    seen.set(section.id, occurrence + 1);
    for (const s of section.slides) {
      const slide: PresentSlide = {
        key: `${section.id}:${occurrence}:${s.id}`,
        index: out.length,
        sectionType: section.type,
        sectionLabel: section.label,
        text: stripChords(s.text),
      };
      if (hasChords(s.text)) slide.chordText = transposeChordPro(s.text, music.semitones, music.flats);
      if (s.chords) slide.chords = transposeChordLine(s.chords, music.semitones, music.flats);
      if (s.stageNotes) slide.stageNotes = s.stageNotes;
      out.push(slide);
    }
  }
  return out;
}

export function revisionSlides(rev: SongRevision, settings: EntrySettings = {}): PresentSlide[] {
  return contentSlides(rev.content, settings);
}

/** One presentable slide per imported PDF page; the image itself is loaded from local storage. */
export function presentationSlides(entry: PresentationEntry): PresentSlide[] {
  const count = Math.max(0, entry.pageCount);
  return Array.from({ length: count }, (_, i) => ({
    key: `${entry.presentationId}:${i}`,
    index: i,
    sectionType: "media" as const,
    sectionLabel: entry.title || "Presentation",
    text: `Slide ${i + 1}`,
    presentation: { id: entry.presentationId, page: i },
  }));
}

export function entrySlides(entry: ScheduleEntry, revisions: Record<string, SongRevision>): PresentSlide[] {
  if (entry.type === "placeholder") return [];
  if (entry.type === "presentation") return presentationSlides(entry);
  if (entry.type === "countdown") {
    const countdown: NonNullable<PresentSlide["countdown"]> = { target: entry.target, position: entry.position };
    if (entry.message) countdown.message = entry.message;
    if (entry.background) countdown.background = entry.background;
    return [{ key: `${entry.id}:countdown`, index: 0, sectionType: "text" as const, sectionLabel: entry.title || "Countdown", text: entry.title || "Countdown", countdown }];
  }
  if (entry.type === "text") {
    return entry.slides.map((s, i) => ({
      key: s.id,
      index: i,
      sectionType: "text" as const,
      sectionLabel: entry.title,
      text: s.text,
      ...(s.reference ? { reference: s.reference } : {}),
      ...(s.referencePosition ? { referencePosition: s.referencePosition } : {}),
      ...(s.referenceColor ? { referenceColor: s.referenceColor } : {}),
      ...(s.align ? { align: s.align } : {}),
    }));
  }
  const rev = revisions[entry.revisionId];
  return rev ? revisionSlides(rev, entry) : [];
}

/** Key, BPM and arrangement in effect for a song entry. */
export function entryMusic(entry: ScheduleEntry | undefined, revisions: Record<string, SongRevision>): EntryMusic | null {
  if (!entry || entry.type !== "song") return null;
  const rev = revisions[entry.revisionId];
  return rev ? resolveEntryMusic(rev.content, entry) : null;
}

export function entryTitle(entry: ScheduleEntry, revisions: Record<string, SongRevision>): string {
  if (entry.type === "placeholder") return entry.title || "Placeholder";
  if (entry.type === "presentation") return entry.title || "Presentation";
  if (entry.type === "countdown") return entry.title || "Countdown";
  if (entry.type === "text") return entry.title || "Text";
  return revisions[entry.revisionId]?.content.title ?? "Missing song";
}

export function firstLine(text: string | undefined): string {
  return (text ?? "").split("\n").find((l) => l.trim().length > 0)?.trim() ?? "";
}

export const SECTION_COLORS = [
  { value: "#3b82f6", label: "Blue" },
  { value: "#10b981", label: "Green" },
  { value: "#f59e0b", label: "Amber" },
  { value: "#8b5cf6", label: "Purple" },
  { value: "#f43f5e", label: "Rose" },
  { value: "#06b6d4", label: "Cyan" },
  { value: "#f97316", label: "Orange" },
  { value: "#64748b", label: "Slate" },
] as const;

export function normalizeSectionColor(color?: string | null): string | undefined {
  if (!color) return undefined;
  const trimmed = color.trim();
  return /^#[0-9a-f]{6}$/i.test(trimmed) ? trimmed.toLowerCase() : undefined;
}

/** Splits free text into slides on blank lines. */
export function textToSlideTexts(text: string): string[] {
  return text
    .replace(/\r\n/g, "\n")
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean);
}

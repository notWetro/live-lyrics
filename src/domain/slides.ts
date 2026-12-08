import type { PresentSlide, ScheduleEntry, SongRevision } from "./types";

export function revisionSlides(rev: SongRevision): PresentSlide[] {
  const out: PresentSlide[] = [];
  for (const section of rev.content.sections) {
    for (const s of section.slides) {
      const slide: PresentSlide = {
        key: s.id,
        index: out.length,
        sectionType: section.type,
        sectionLabel: section.label,
        text: s.text,
      };
      if (s.chords) slide.chords = s.chords;
      if (s.stageNotes) slide.stageNotes = s.stageNotes;
      out.push(slide);
    }
  }
  return out;
}

export function entrySlides(
  entry: ScheduleEntry,
  revisions: Record<string, SongRevision>,
): PresentSlide[] {
  if (entry.type === "text") {
    return entry.slides.map((s, i) => ({
      key: s.id,
      index: i,
      sectionType: "text" as const,
      sectionLabel: entry.title,
      text: s.text,
    }));
  }
  const rev = revisions[entry.revisionId];
  return rev ? revisionSlides(rev) : [];
}

export function entryTitle(entry: ScheduleEntry, revisions: Record<string, SongRevision>): string {
  if (entry.type === "text") return entry.title || "Text";
  return revisions[entry.revisionId]?.content.title ?? "Missing song";
}

export function firstLine(text: string | undefined): string {
  return (text ?? "").split("\n").find((l) => l.trim().length > 0)?.trim() ?? "";
}

/** Splits free text into slides on blank lines. */
export function textToSlideTexts(text: string): string[] {
  return text
    .replace(/\r\n/g, "\n")
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean);
}

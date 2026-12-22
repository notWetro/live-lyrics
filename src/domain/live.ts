import type { PresentSlide, SectionType } from "./types";

export interface LivePos {
  entryIndex: number;
  slideIndex: number;
}

/** What happens when stepping forward (Next) on the last slide of a schedule entry. */
export type EndOfEntryAction = "next" | "stay" | "clear";

export type StepResult =
  | { type: "move"; pos: LivePos }
  | { type: "clear" }
  | { type: "noop" };

/** Maps a Quick-Jump hotkey to its song section type. Keeps plain `B` dedicated to Audience Black. */
export function quickJumpSectionType(key: string, shiftKey = false): SectionType | null {
  const k = key.toLowerCase();
  if (k === "v") return "verse";
  if (k === "c") return "chorus";
  if (k === "p") return "pre-chorus";
  if (k === "g" || (k === "b" && shiftKey)) return "bridge";
  if (k === "i") return "intro";
  if (k === "o") return "outro";
  if (k === "t") return "tag";
  return null;
}

/**
 * Finds the target slide index when jumping to a song section type (e.g. Verse, Chorus, Bridge).
 * If `currentIndex` is already inside a matching section, cycles to the next occurrence (wrapping to the first).
 */
export function findQuickJumpSlide(
  slides: Pick<PresentSlide, "sectionType" | "sectionLabel">[],
  currentIndex: number,
  targetType: SectionType,
): number | null {
  const groups: { type: PresentSlide["sectionType"]; start: number; end: number }[] = [];
  for (let i = 0; i < slides.length; i++) {
    const sl = slides[i]!;
    const prev = slides[i - 1];
    const sameGroup = prev && prev.sectionType === sl.sectionType && prev.sectionLabel === sl.sectionLabel;
    if (sameGroup && groups.length > 0) {
      groups[groups.length - 1]!.end = i;
    } else {
      groups.push({ type: sl.sectionType, start: i, end: i });
    }
  }
  const matching = groups.filter((g) => g.type === targetType);
  if (matching.length === 0) return null;
  const activeIdx = matching.findIndex((g) => currentIndex >= g.start && currentIndex <= g.end);
  if (activeIdx >= 0) {
    return matching[(activeIdx + 1) % matching.length]!.start;
  }
  return matching[0]!.start;
}

/**
 * Moves one slide forward/back across schedule entries.
 * counts[i] = number of slides of entry i. Returns null at the ends.
 */
export function stepPosition(counts: number[], pos: LivePos, dir: 1 | -1): LivePos | null {
  let { entryIndex, slideIndex } = pos;
  slideIndex += dir;
  for (;;) {
    const count = counts[entryIndex];
    if (count === undefined) return null;
    if (slideIndex >= 0 && slideIndex < count) return { entryIndex, slideIndex };
    entryIndex += dir;
    const next = counts[entryIndex];
    if (next === undefined) return null;
    slideIndex = dir === 1 ? 0 : next - 1;
  }
}

/**
 * Resolves a manual Prev/Next step from a live slide, applying `endOfEntryAction` when
 * stepping forward on the last slide of the current entry.
 */
export function resolveLiveStep(
  counts: number[],
  pos: LivePos,
  dir: 1 | -1,
  endOfEntryAction: EndOfEntryAction = "next",
): StepResult {
  const count = counts[pos.entryIndex] ?? 0;
  if (dir === 1 && count > 0 && pos.slideIndex >= count - 1) {
    if (endOfEntryAction === "stay") return { type: "noop" };
    if (endOfEntryAction === "clear") return { type: "clear" };
  }
  const next = stepPosition(counts, pos, dir);
  return next ? { type: "move", pos: next } : { type: "noop" };
}

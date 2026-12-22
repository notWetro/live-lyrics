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

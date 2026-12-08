export interface LivePos {
  entryIndex: number;
  slideIndex: number;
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

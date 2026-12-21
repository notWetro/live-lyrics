import type { Schedule } from "./types";

/** Hints sent from the control window so output windows can preload presentations ahead of time. */
export interface PreloadDeckHint {
  id: string;
  pageCount: number;
  /** Preferred starting page to load/decode first. */
  page: number;
  /** True for the currently live or selected presentation. */
  priority: boolean;
}

/**
 * Returns every page index `0..pageCount-1` ordered for flicker-free presentation playback:
 * current page first, then immediate next/previous neighbors, then the rest of the deck forward,
 * then earlier pages backwards.
 */
export function presentationPreloadOrder(pageCount: number, currentPage: number): number[] {
  const total = Math.max(0, Math.floor(pageCount));
  if (total === 0) return [];
  const cur = Math.max(0, Math.min(total - 1, Math.floor(currentPage)));
  const out: number[] = [];
  const seen = new Set<number>();
  const add = (p: number) => {
    if (p >= 0 && p < total && !seen.has(p)) {
      seen.add(p);
      out.push(p);
    }
  };

  add(cur);
  add(cur + 1);
  add(cur + 2);
  add(cur - 1);
  add(cur + 3);
  for (let p = cur + 4; p < total; p++) add(p);
  for (let p = cur - 2; p >= 0; p--) add(p);
  return out;
}

/**
 * Subset of pages to keep pre-decoded as bitmaps around `currentPage`.
 * Small/medium decks (<= limit) decode every slide; huge decks keep a forward-biased sliding window.
 */
export function presentationDecodeWindow(
  pageCount: number,
  currentPage: number,
  limit = 20,
): number[] {
  const cap = Math.max(0, Math.floor(limit));
  if (cap === 0) return [];
  return presentationPreloadOrder(pageCount, currentPage).slice(0, cap);
}

/**
 * Extracts presentations in the active schedule ordered by playback priority:
 * currently live deck, upcoming deck right after live, selected deck, then remaining schedule decks.
 */
export function schedulePreloadDecks(
  schedule: Schedule | null,
  live: {
    liveEntryId: string | null;
    liveSlideIndex: number;
    selectedEntryId: string | null;
    selectedSlideIndex: number;
    cleared: boolean;
  },
): PreloadDeckHint[] {
  if (!schedule) return [];
  const out: PreloadDeckHint[] = [];
  const seen = new Set<string>();

  const pushEntry = (
    entry: Schedule["entries"][number] | undefined,
    page: number,
    priority: boolean,
  ) => {
    if (!entry || entry.type !== "presentation" || entry.pageCount <= 0) return;
    if (seen.has(entry.presentationId)) return;
    seen.add(entry.presentationId);
    out.push({
      id: entry.presentationId,
      pageCount: entry.pageCount,
      page: Math.max(0, Math.min(entry.pageCount - 1, page)),
      priority,
    });
  };

  const liveIdx = live.liveEntryId
    ? schedule.entries.findIndex((e) => e.id === live.liveEntryId)
    : -1;
  if (liveIdx >= 0 && !live.cleared) {
    pushEntry(schedule.entries[liveIdx], live.liveSlideIndex, true);
    for (const nextEntry of schedule.entries.slice(liveIdx + 1)) {
      if (nextEntry.type === "placeholder") continue;
      if (nextEntry.type === "presentation") pushEntry(nextEntry, 0, true);
      break;
    }
  }

  if (live.selectedEntryId) {
    const selected = schedule.entries.find((e) => e.id === live.selectedEntryId);
    pushEntry(selected, live.selectedSlideIndex, true);
  }

  for (const entry of schedule.entries) {
    pushEntry(entry, 0, false);
  }

  return out;
}

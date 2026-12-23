/** Pure bounded undo/redo stack usable for schedules, editors, or any immutable state snapshot. */
export interface HistoryStack<T> {
  past: T[];
  future: T[];
}

export const DEFAULT_HISTORY_LIMIT = 50;

export function emptyHistory<T>(): HistoryStack<T> {
  return { past: [], future: [] };
}

export function pushHistory<T>(
  stack: HistoryStack<T> | undefined,
  snapshot: T,
  limit = DEFAULT_HISTORY_LIMIT,
): HistoryStack<T> {
  const prev = stack?.past ?? [];
  const nextPast = [...prev, snapshot];
  const trimmed = nextPast.length > limit ? nextPast.slice(nextPast.length - limit) : nextPast;
  return { past: trimmed, future: [] };
}

export function undoHistory<T>(
  stack: HistoryStack<T> | undefined,
  current: T,
  limit = DEFAULT_HISTORY_LIMIT,
): { next: T; stack: HistoryStack<T> } | null {
  if (!stack || stack.past.length === 0) return null;
  const next = stack.past[stack.past.length - 1]!;
  const past = stack.past.slice(0, -1);
  const future = [current, ...stack.future].slice(0, limit);
  return { next, stack: { past, future } };
}

export function redoHistory<T>(
  stack: HistoryStack<T> | undefined,
  current: T,
  limit = DEFAULT_HISTORY_LIMIT,
): { next: T; stack: HistoryStack<T> } | null {
  if (!stack || stack.future.length === 0) return null;
  const next = stack.future[0]!;
  const future = stack.future.slice(1);
  const past = [...stack.past, current];
  const trimmedPast = past.length > limit ? past.slice(past.length - limit) : past;
  return { next, stack: { past: trimmedPast, future } };
}

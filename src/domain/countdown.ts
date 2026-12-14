import type { TimeFormat } from "./settings";

/** Parses "10:00", "9:30", "10:00 pm", "10am" into 24-hour "HH:MM"; null when invalid. */
export function parseTargetTime(input: string): string | null {
  const m = input.trim().toLowerCase().match(/^(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] ?? "0");
  const suffix = m[3]?.replace(/\./g, "");
  if (min > 59) return null;
  if (suffix) {
    if (h < 1 || h > 12) return null;
    if (suffix === "am") h = h === 12 ? 0 : h;
    else h = h === 12 ? 12 : h + 12;
  } else if (h > 23) return null;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

/** Seconds left until today's target time; 0 once it has passed. */
export function secondsUntil(target: string, now: Date): number {
  const [h, m] = target.split(":").map(Number);
  const t = new Date(now);
  t.setHours(h ?? 0, m ?? 0, 0, 0);
  return Math.max(0, Math.ceil((t.getTime() - now.getTime()) / 1000));
}

/** "4:05", "59:59" or "1:02:03". */
export function formatRemaining(total: number): string {
  const s = Math.max(0, Math.floor(total));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/** Formats "HH:MM" (or hours/minutes/seconds) in the chosen clock format. */
export function formatClock(hours: number, minutes: number, format: TimeFormat, seconds?: number): string {
  const mm = String(minutes).padStart(2, "0");
  const ss = seconds === undefined ? "" : `:${String(seconds).padStart(2, "0")}`;
  if (format === "24h") return `${String(hours).padStart(2, "0")}:${mm}${ss}`;
  const h12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${h12}:${mm}${ss} ${hours < 12 ? "AM" : "PM"}`;
}

export function formatTarget(target: string, format: TimeFormat): string {
  const [h, m] = target.split(":").map(Number);
  return formatClock(h ?? 0, m ?? 0, format);
}

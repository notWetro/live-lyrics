import { formatClock } from "./countdown";
import type { DateFormat, TimeFormat } from "./settings";

/** Formats calendar parts (year, 1-based month, day) according to the chosen date format. */
export function formatDateParts(year: number, month: number, day: number, format: DateFormat = "DMY"): string {
  const yyyy = String(year).padStart(4, "0");
  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  if (format === "YMD") return `${yyyy}-${mm}-${dd}`;
  if (format === "MDY") return `${mm}/${dd}/${yyyy}`;
  return `${dd}.${mm}.${yyyy}`;
}

/** Formats a Date instance using the chosen date format. */
export function formatDate(date: Date, format: DateFormat = "DMY"): string {
  return formatDateParts(date.getFullYear(), date.getMonth() + 1, date.getDate(), format);
}

/** Formats a Date instance with both date and time using the chosen formats. */
export function formatDateTime(date: Date, dateFormat: DateFormat = "DMY", timeFormat: TimeFormat = "24h"): string {
  return `${formatDate(date, dateFormat)} ${formatClock(date.getHours(), date.getMinutes(), timeFormat)}`;
}

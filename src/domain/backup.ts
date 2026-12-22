import { APP_VERSION } from "./appVersion";
import { mergeSettings, type Settings } from "./settings";
import type { PresentationBundle, ScheduleTemplate, SongRevision } from "./types";

export const BACKUP_FORMAT = "live-lyrics-backup" as const;
export const BACKUP_VERSION = 1 as const;

/**
 * Portable backup of user settings and import templates (including referenced template slideshows).
 * Never contains credentials (such as ChurchTools tokens or URLs), local folder handles, or schedules.
 */
export interface SettingsBackupPayload {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  appVersion: string;
  exportedAt: string;
  settings: Settings;
  templates: ScheduleTemplate[];
  revisions: SongRevision[];
  presentations: PresentationBundle[];
}

export function serializeSettingsBackup(input: {
  settings: Settings;
  templates: ScheduleTemplate[];
  revisions?: SongRevision[];
  presentations?: PresentationBundle[];
  now?: Date;
}): string {
  const payload: SettingsBackupPayload = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    appVersion: APP_VERSION,
    exportedAt: (input.now ?? new Date()).toISOString(),
    settings: mergeSettings(input.settings),
    templates: input.templates,
    revisions: input.revisions ?? [],
    presentations: input.presentations ?? [],
  };
  return JSON.stringify(payload, null, 2);
}

export interface ParsedSettingsBackup {
  appVersion: string;
  exportedAt: string;
  settings: Settings;
  templates: ScheduleTemplate[];
  revisions: SongRevision[];
  presentations: PresentationBundle[];
}

function isValidTemplate(raw: unknown): raw is ScheduleTemplate {
  if (!raw || typeof raw !== "object") return false;
  const t = raw as Record<string, unknown>;
  return (
    typeof t["id"] === "string" &&
    t["id"].length > 0 &&
    typeof t["name"] === "string" &&
    Array.isArray(t["items"])
  );
}

export function parseSettingsBackup(rawText: string): ParsedSettingsBackup {
  let data: unknown;
  try {
    data = JSON.parse(rawText);
  } catch {
    throw new Error("Invalid JSON file.");
  }
  if (!data || typeof data !== "object") {
    throw new Error("This file is not a Live Lyrics backup.");
  }
  const rec = data as Record<string, unknown>;
  if (rec["format"] !== BACKUP_FORMAT || typeof rec["settings"] !== "object" || rec["settings"] === null) {
    throw new Error("This file is not a Live Lyrics settings backup.");
  }
  const settings = mergeSettings(rec["settings"]);
  const templates = Array.isArray(rec["templates"]) ? rec["templates"].filter(isValidTemplate) : [];
  const revisions = Array.isArray(rec["revisions"])
    ? (rec["revisions"] as SongRevision[]).filter((r) => r && typeof r === "object" && typeof r.id === "string")
    : [];
  const presentations = Array.isArray(rec["presentations"])
    ? (rec["presentations"] as PresentationBundle[]).filter(
        (p) =>
          p &&
          typeof p === "object" &&
          p.meta &&
          typeof p.meta === "object" &&
          typeof p.meta.id === "string" &&
          Array.isArray(p.pages),
      )
    : [];
  return {
    appVersion: typeof rec["appVersion"] === "string" ? rec["appVersion"] : "",
    exportedAt: typeof rec["exportedAt"] === "string" ? rec["exportedAt"] : "",
    settings,
    templates,
    revisions,
    presentations,
  };
}

export function backupFileName(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `live-lyrics-settings-${y}-${m}-${d}.json`;
}

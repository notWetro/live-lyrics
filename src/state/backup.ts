import { toast } from "sonner";
import { backupFileName, parseSettingsBackup, serializeSettingsBackup } from "@/domain/backup";
import type { SongRevision } from "@/domain/types";
import { services } from "@/services";
import { useLibrary } from "./library";
import { exportPresentationBundles, importPresentationBundles } from "./presentations";

/** Exports all display/app settings and schedule templates (never ChurchTools tokens) to a JSON file. */
export async function exportSettingsBackup(): Promise<boolean> {
  const lib = useLibrary.getState();
  const templates = Object.values(lib.templates);
  const revisionIds = new Set<string>();
  const presentationIds = new Set<string>();
  for (const tpl of templates) {
    for (const item of tpl.items) {
      if (item.entry.type === "song") revisionIds.add(item.entry.revisionId);
      if (item.entry.type === "presentation") presentationIds.add(item.entry.presentationId);
    }
  }
  const revisions: SongRevision[] = [];
  for (const id of revisionIds) {
    const rev = lib.revisions[id];
    if (rev) revisions.push(rev);
  }
  const presentations = await exportPresentationBundles([...presentationIds]);
  const json = serializeSettingsBackup({
    settings: lib.settings,
    templates,
    revisions,
    presentations,
  });
  await services.files.saveTextFile(backupFileName(), json);
  return true;
}

/** Imports settings and schedule templates from a backup JSON file (never touches ChurchTools credentials). */
export async function importSettingsBackupText(text: string): Promise<{ templateCount: number }> {
  const parsed = parseSettingsBackup(text);
  if (parsed.presentations.length > 0) {
    await importPresentationBundles(parsed.presentations);
  }
  useLibrary.setState((s) => {
    const nextTemplates = { ...s.templates };
    for (const tpl of parsed.templates) {
      nextTemplates[tpl.id] = tpl;
    }
    const nextRevisions = { ...s.revisions };
    for (const rev of parsed.revisions) {
      nextRevisions[rev.id] ??= rev;
    }
    return {
      settings: parsed.settings,
      templates: nextTemplates,
      revisions: nextRevisions,
    };
  });
  return { templateCount: parsed.templates.length };
}

export async function importSettingsBackupFile(): Promise<boolean> {
  const file = await services.files.pickTextFile([".json"]);
  if (!file) return false;
  try {
    const { templateCount } = await importSettingsBackupText(file.text);
    const de = useLibrary.getState().settings.general.language === "de";
    toast.success(
      de
        ? templateCount > 0
          ? `Einstellungen & ${templateCount} ${templateCount === 1 ? "Vorlage" : "Vorlagen"} importiert`
          : "Einstellungen importiert"
        : templateCount > 0
          ? `Imported settings & ${templateCount} ${templateCount === 1 ? "template" : "templates"}`
          : "Imported settings",
    );
    return true;
  } catch (e) {
    toast.error(e instanceof Error ? e.message : "Could not import settings backup.");
    return false;
  }
}

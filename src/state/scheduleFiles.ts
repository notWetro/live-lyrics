import { toast } from "sonner";
import type { PresentationBundle, Schedule, SongRevision } from "@/domain/types";
import { services } from "@/services";
import { useLibrary } from "./library";
import { exportPresentationBundles, importPresentationBundles } from "./presentations";

export async function exportActiveSchedule() {
  const lib = useLibrary.getState();
  const schedule = lib.activeScheduleId ? lib.schedules[lib.activeScheduleId] : undefined;
  if (!schedule) return;
  const used: SongRevision[] = schedule.entries.flatMap((e) => {
    const r = e.type === "song" ? lib.revisions[e.revisionId] : undefined;
    return r ? [r] : [];
  });
  const presentationIds = schedule.entries.flatMap((e) =>
    e.type === "presentation" ? [e.presentationId] : [],
  );
  const presentations = await exportPresentationBundles(presentationIds);
  await services.files.saveTextFile(
    `${schedule.name}.livelyrics.json`,
    JSON.stringify(
      { format: "live-lyrics-schedule", version: 2, schedule, revisions: used, presentations },
      null,
      2,
    ),
  );
}

export async function importScheduleText(text: string): Promise<boolean> {
  try {
    const data = JSON.parse(text) as {
      format?: string;
      schedule?: Schedule;
      revisions?: SongRevision[];
      presentations?: PresentationBundle[];
    };
    if (data.format !== "live-lyrics-schedule" || !data.schedule) throw new Error("format");
    if (data.presentations?.length) await importPresentationBundles(data.presentations);
    useLibrary.getState().importSchedule(data.schedule, data.revisions ?? []);
    toast.success(`Opened “${data.schedule.name}”`);
    return true;
  } catch {
    toast.error("This file is not a Live Lyrics schedule.");
    return false;
  }
}

export async function importScheduleFile() {
  const file = await services.files.pickTextFile([".json"]);
  if (!file) return;
  await importScheduleText(file.text);
}

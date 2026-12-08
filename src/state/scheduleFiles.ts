import { toast } from "sonner";
import type { Schedule, SongRevision } from "@/domain/types";
import { services } from "@/services";
import { useLibrary } from "./library";

export async function exportActiveSchedule() {
  const lib = useLibrary.getState();
  const schedule = lib.activeScheduleId ? lib.schedules[lib.activeScheduleId] : undefined;
  if (!schedule) return;
  const used: SongRevision[] = schedule.entries.flatMap((e) => {
    const r = e.type === "song" ? lib.revisions[e.revisionId] : undefined;
    return r ? [r] : [];
  });
  await services.files.saveTextFile(
    `${schedule.name}.livelyrics.json`,
    JSON.stringify({ format: "live-lyrics-schedule", version: 1, schedule, revisions: used }, null, 2),
  );
}

export async function importScheduleFile() {
  const file = await services.files.pickTextFile([".json"]);
  if (!file) return;
  try {
    const data = JSON.parse(file.text) as { format?: string; schedule?: Schedule; revisions?: SongRevision[] };
    if (data.format !== "live-lyrics-schedule" || !data.schedule) throw new Error("format");
    useLibrary.getState().importSchedule(data.schedule, data.revisions ?? []);
    toast.success(`Opened “${data.schedule.name}”`);
  } catch {
    toast.error("This file is not a Live Lyrics schedule.");
  }
}

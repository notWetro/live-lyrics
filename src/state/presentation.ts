import { useMemo } from "react";
import { stepPosition } from "@/domain/live";
import type { OutputFrame } from "@/domain/output";
import { resolveAudienceStyle } from "@/domain/settings";
import { entryMusic, entrySlides, entryTitle } from "@/domain/slides";
import type { OutputKind, PresentSlide, Schedule, SongRevision } from "@/domain/types";
import type { Settings } from "@/domain/settings";
import { useActiveSchedule, useLibrary } from "./library";
import { useLive } from "./live";

export function useEntrySlides(entryId: string | null): PresentSlide[] {
  const schedule = useActiveSchedule();
  const revisions = useLibrary((s) => s.revisions);
  return useMemo(() => {
    const entry = schedule?.entries.find((e) => e.id === entryId);
    return entry ? entrySlides(entry, revisions) : [];
  }, [schedule, revisions, entryId]);
}

function currentSchedule(): Schedule | null {
  const s = useLibrary.getState();
  return s.activeScheduleId ? (s.schedules[s.activeScheduleId] ?? null) : null;
}

/** Next/previous slide on air, continuing into neighbouring schedule entries. */
export function stepLive(dir: 1 | -1) {
  const schedule = currentSchedule();
  if (!schedule) return;
  const { revisions } = useLibrary.getState();
  const live = useLive.getState();
  const counts = schedule.entries.map((e) => entrySlides(e, revisions).length);
  const startEntryId = live.cleared || !live.liveEntryId ? live.selectedEntryId : live.liveEntryId;
  const entryIndex = schedule.entries.findIndex((e) => e.id === startEntryId);
  if (entryIndex < 0) {
    const first = schedule.entries[counts.findIndex((count) => count > 0)];
    if (first) live.goLive(first.id, 0);
    return;
  }
  // From a cleared state, "next" puts the selected slide on air.
  if (live.cleared) {
    if ((counts[entryIndex] ?? 0) > 0) live.goLive(schedule.entries[entryIndex]?.id ?? "", live.selectedSlideIndex);
    else {
      const next = stepPosition(counts, { entryIndex, slideIndex: dir === 1 ? -1 : 0 }, dir);
      const nextEntry = next ? schedule.entries[next.entryIndex] : undefined;
      if (next && nextEntry) live.goLive(nextEntry.id, next.slideIndex);
    }
    return;
  }
  const pos = stepPosition(counts, { entryIndex, slideIndex: live.liveSlideIndex }, dir);
  const entry = pos ? schedule.entries[pos.entryIndex] : undefined;
  if (pos && entry) live.goLive(entry.id, pos.slideIndex);
}

export function sendSelectedLive() {
  const live = useLive.getState();
  const entry = currentSchedule()?.entries.find((e) => e.id === live.selectedEntryId);
  if (entry && entrySlides(entry, useLibrary.getState().revisions)[live.selectedSlideIndex]) live.goLive(entry.id, live.selectedSlideIndex);
}

export function buildFrames(
  schedule: Schedule | null,
  revisions: Record<string, SongRevision>,
  settings: Settings,
  live: ReturnType<typeof useLive.getState>,
): Record<OutputKind, OutputFrame> {
  const entry = schedule?.entries.find((e) => e.id === live.liveEntryId);
  const slides = entry ? entrySlides(entry, revisions) : [];
  const slide = live.cleared ? null : (slides[live.liveSlideIndex] ?? null);
  let next = slides[live.liveSlideIndex + 1] ?? null;
  if (!next && schedule && entry) {
    const idx = schedule.entries.findIndex((e) => e.id === entry.id);
    for (const nextEntry of schedule.entries.slice(idx + 1)) {
      next = entrySlides(nextEntry, revisions)[0] ?? null;
      if (next) break;
    }
  }
  const rev = entry?.type === "song" ? revisions[entry.revisionId] : undefined;
  const music = entryMusic(entry, revisions);
  const info = rev ? [rev.content.artist, music?.arrangement?.name, rev.content.notes].filter(Boolean).join(" · ") : "";
  const base = {
    slide,
    next: live.cleared ? null : next,
    title: entry ? entryTitle(entry, revisions) : "",
    info,
    key: music?.key ?? "",
    bpm: music?.bpm ?? null,
    slideNumber: slide ? live.liveSlideIndex + 1 : 0,
    slideCount: slides.length,
    audience: resolveAudienceStyle(settings),
    stage: settings.stage,
  };
  return {
    audience: { kind: "audience", ...live.outputs.audience, ...base },
    stage: { kind: "stage", ...live.outputs.stage, ...base },
  };
}

export function useFrames(): Record<OutputKind, OutputFrame> {
  const schedule = useActiveSchedule();
  const revisions = useLibrary((s) => s.revisions);
  const settings = useLibrary((s) => s.settings);
  const live = useLive();
  return useMemo(() => buildFrames(schedule, revisions, settings, live), [schedule, revisions, settings, live]);
}

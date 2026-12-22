import { useMemo } from "react";
import { toast } from "sonner";
import { findQuickJumpSlide, resolveLiveStep, stepPosition } from "@/domain/live";
import type { OutputFrame, QrOverlay } from "@/domain/output";
import { resolveAudienceStyle } from "@/domain/settings";
import { entryMusic, entrySlides, entryTitle } from "@/domain/slides";
import type { OutputKind, PresentSlide, Schedule, SectionType, SongRevision } from "@/domain/types";
import type { Settings } from "@/domain/settings";
import { services } from "@/services";
import { useActiveSchedule, useLibrary } from "./library";
import { useLive } from "./live";
import { activeStageWifiQr, useStageWifi, type QrTarget } from "./stageWifi";

function outputOptions(kind: OutputKind) {
  const d = useLibrary.getState().settings.displays;
  return {
    displayId: kind === "audience" ? d.audienceDisplayId : kind === "stage" ? d.stageDisplayId : d.livestreamDisplayId,
    fullscreen: kind === "livestream" ? d.livestreamFullscreen : d.fullscreen,
  };
}

/** Turn a display output on (open its window on the assigned monitor) or off (close it). */
export async function setOutputEnabled(kind: OutputKind, enabled: boolean) {
  if (enabled) {
    try {
      await services.windows.openOutput(kind, outputOptions(kind));
      useLive.getState().setEnabled(kind, true);
    } catch (err) {
      useLive.getState().setEnabled(kind, false);
      toast.error(err instanceof Error ? err.message : `Could not open ${kind} output.`);
    }
  } else {
    await services.windows.closeOutput(kind);
    useLive.getState().setEnabled(kind, false);
  }
}

export async function toggleOutput(kind: OutputKind) {
  await setOutputEnabled(kind, !useLive.getState().outputs[kind].enabled);
}

/** If an output is already open, move/resize it to match updated display settings. */
export async function syncOpenOutputDisplay(kind: OutputKind) {
  if (!useLive.getState().outputs[kind].enabled) return;
  try {
    await services.windows.openOutput(kind, outputOptions(kind));
  } catch (err) {
    toast.error(err instanceof Error ? err.message : `Could not update ${kind} output display.`);
  }
}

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

/** Next/previous slide on air, respecting the end-of-entry setting ("next", "stay", or "clear"). */
export function stepLive(dir: 1 | -1) {
  const schedule = currentSchedule();
  if (!schedule) return;
  const { revisions, settings } = useLibrary.getState();
  const endOfEntryAction = settings.general.endOfEntryAction ?? "next";
  const live = useLive.getState();
  const counts = schedule.entries.map((e) => entrySlides(e, revisions).length);
  const startEntryId = live.cleared || !live.liveEntryId ? live.selectedEntryId : live.liveEntryId;
  const entryIndex = schedule.entries.findIndex((e) => e.id === startEntryId);
  if (entryIndex < 0) {
    const first = schedule.entries[counts.findIndex((count) => count > 0)];
    if (first) live.goLive(first.id, 0);
    return;
  }
  // From a cleared state, "next" puts the selected slide on air (unless already cleared at the end in "clear" mode).
  if (live.cleared) {
    const entryCount = counts[entryIndex] ?? 0;
    const clearedAtEnd =
      dir === 1 &&
      endOfEntryAction === "clear" &&
      live.liveEntryId === schedule.entries[entryIndex]?.id &&
      entryCount > 0 &&
      live.selectedSlideIndex >= entryCount - 1;
    if (clearedAtEnd) return;
    if (entryCount > 0) live.goLive(schedule.entries[entryIndex]?.id ?? "", live.selectedSlideIndex);
    else {
      const next = stepPosition(counts, { entryIndex, slideIndex: dir === 1 ? -1 : 0 }, dir);
      const nextEntry = next ? schedule.entries[next.entryIndex] : undefined;
      if (next && nextEntry) live.goLive(nextEntry.id, next.slideIndex);
    }
    return;
  }
  const result = resolveLiveStep(counts, { entryIndex, slideIndex: live.liveSlideIndex }, dir, endOfEntryAction);
  if (result.type === "clear") {
    live.clear();
    return;
  }
  if (result.type === "move") {
    const entry = schedule.entries[result.pos.entryIndex];
    if (entry) live.goLive(entry.id, result.pos.slideIndex);
  }
}

export function sendSelectedLive() {
  const live = useLive.getState();
  const entry = currentSchedule()?.entries.find((e) => e.id === live.selectedEntryId);
  if (entry && entrySlides(entry, useLibrary.getState().revisions)[live.selectedSlideIndex]) live.goLive(entry.id, live.selectedSlideIndex);
}

/** Jumps directly to a song section type (Verse/Chorus/Bridge/...) when Quick-Jump is active. */
export function jumpToSection(targetType: SectionType): boolean {
  const schedule = currentSchedule();
  if (!schedule) return false;
  const live = useLive.getState();
  const isLive = !live.cleared && Boolean(live.liveEntryId);
  const entryId = isLive ? live.liveEntryId : live.selectedEntryId;
  const entry = schedule.entries.find((e) => e.id === entryId);
  if (!entry || entry.type !== "song") return false;
  const slides = entrySlides(entry, useLibrary.getState().revisions);
  const currentIndex = isLive ? live.liveSlideIndex : live.selectedSlideIndex;
  const targetIndex = findQuickJumpSlide(slides, currentIndex, targetType);
  if (targetIndex === null) return false;
  if (isLive) live.goLive(entry.id, targetIndex);
  else live.selectSlide(targetIndex);
  return true;
}

export function buildFrames(
  schedule: Schedule | null,
  revisions: Record<string, SongRevision>,
  settings: Settings,
  live: ReturnType<typeof useLive.getState>,
  qr: Record<QrTarget, QrOverlay | null> = { audience: null, stage: null },
): Record<OutputKind, OutputFrame> {
  const entry = schedule?.entries.find((e) => e.id === live.liveEntryId);
  const slides = entry ? entrySlides(entry, revisions) : [];
  const slide = live.cleared ? null : (slides[live.liveSlideIndex] ?? null);
  const nextInEntry = slides[live.liveSlideIndex + 1] ?? null;
  let stageNext = nextInEntry;
  if (!stageNext && schedule && entry) {
    const idx = schedule.entries.findIndex((e) => e.id === entry.id);
    for (const nextEntry of schedule.entries.slice(idx + 1)) {
      stageNext = entrySlides(nextEntry, revisions)[0] ?? null;
      if (stageNext) break;
    }
  }
  const rev = entry?.type === "song" ? revisions[entry.revisionId] : undefined;
  const music = entryMusic(entry, revisions);
  const info = rev ? [rev.content.artist, music?.arrangement?.name, rev.content.notes].filter(Boolean).join(" · ") : "";
  const base = {
    slide,
    title: entry ? entryTitle(entry, revisions) : "",
    info,
    key: music?.key ?? "",
    bpm: music?.bpm ?? null,
    slideNumber: slide ? live.liveSlideIndex + 1 : 0,
    slideCount: slides.length,
    audience: resolveAudienceStyle(settings),
    stage: settings.stage,
    livestream: settings.livestream,
  };
  const stageAlert = live.stageAlert?.trim() || undefined;
  return {
    audience: { kind: "audience", ...live.outputs.audience, ...base, next: live.cleared ? null : nextInEntry, qrOverlay: qr.audience },
    stage: { kind: "stage", ...live.outputs.stage, ...base, next: live.cleared ? null : stageNext, qrOverlay: qr.stage, ...(stageAlert ? { stageAlert } : {}) },
    livestream: { kind: "livestream", ...live.outputs.livestream, ...base, next: null, qrOverlay: null },
  };
}

export function useFrames(): Record<OutputKind, OutputFrame> {
  const schedule = useActiveSchedule();
  const revisions = useLibrary((s) => s.revisions);
  const settings = useLibrary((s) => s.settings);
  const live = useLive();
  const wifiStatus = useStageWifi((s) => s.status);
  const wifiToken = useStageWifi((s) => s.token);
  const wifiAddress = useStageWifi((s) => s.selectedAddress);
  const projectQr = useStageWifi((s) => s.projectQr);
  return useMemo(
    () =>
      buildFrames(
        schedule,
        revisions,
        settings,
        live,
        activeStageWifiQr({ status: wifiStatus, token: wifiToken, selectedAddress: wifiAddress, projectQr }),
      ),
    [schedule, revisions, settings, live, wifiStatus, wifiToken, wifiAddress, projectQr],
  );
}

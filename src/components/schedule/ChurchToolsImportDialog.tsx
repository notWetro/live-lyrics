import { useNavigate } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Calendar,
  CalendarSync,
  Check,
  CheckCircle2,
  ExternalLink,
  FilePlus2,
  Images,
  LayoutTemplate,
  ListMinus,
  Loader2,
  Music,
  Paperclip,
  Presentation,
  RefreshCw,
  Settings2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  applyPreferredVersionToPlanItems,
  applyTemplateImageDefaults,
  buildMatchedSongSubtitle,
  collectLocalArrangementNames,
  ctFileExtension,
  ctFileName,
  NEW_SLIDESHOW_TARGET,
  preserveAttachmentChoices,
  resolveSongArrangementId,
  stripAutoSectionDividers,
  type ChurchToolsImportPlan,
  type CtEvent,
  type ImageAttachmentMode,
  type PlannedImportItem,
  type PlannedItemKind,
} from "@/domain/churchtools";
import { entryTitle } from "@/domain/slides";
import { TemplateDialog } from "./TemplateDialog";
import { loadBibleIndex, useBibles } from "@/state/bibles";
import {
  analyzeChurchToolsEvent,
  executeChurchToolsImport,
  fetchUpcomingChurchToolsEvents,
  isChurchToolsConfigured,
  loadChurchToolsConfig,
  saveChurchToolsConfig,
  testChurchToolsConnection,
  useChurchTools,
  type ChurchToolsImportSummary,
} from "@/state/churchtools";
import { formatDateTime } from "@/domain/date";
import type { DateFormat, TimeFormat } from "@/domain/settings";
import { useT } from "@/lib/i18n";
import { useLibrary } from "@/state/library";

type Step = "events" | "preview" | "done";

function formatEventDate(iso: string, dateFormat: DateFormat, timeFormat: TimeFormat): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16);
  let weekday = "";
  try {
    weekday = new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(d);
  } catch {
    weekday = "";
  }
  const formatted = formatDateTime(d, dateFormat, timeFormat);
  return weekday ? `${weekday}, ${formatted}` : formatted;
}

const KIND_META: Record<PlannedItemKind, { label: string; cls: string }> = {
  "matched-song": { label: "Song", cls: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
  "new-song": { label: "New song", cls: "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300" },
  "missing-song": { label: "Missing", cls: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300" },
  bible: { label: "Bible", cls: "border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-300" },
  presentation: { label: "Deck", cls: "border-indigo-500/40 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300" },
  placeholder: { label: "Placeholder", cls: "border-border bg-muted/60 text-muted-foreground" },
};

function KindIcon({ kind }: { kind: PlannedItemKind }) {
  switch (kind) {
    case "matched-song": return <Music className="h-3.5 w-3.5 shrink-0 text-emerald-500" />;
    case "new-song": return <FilePlus2 className="h-3.5 w-3.5 shrink-0 text-sky-500" />;
    case "missing-song": return <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-500" />;
    case "bible": return <BookOpen className="h-3.5 w-3.5 shrink-0 text-violet-500" />;
    case "presentation": return <Presentation className="h-3.5 w-3.5 shrink-0 text-indigo-500" />;
    default: return <ListMinus className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />;
  }
}

export function ChurchToolsImportDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useT();
  const navigate = useNavigate();
  const cfg = useChurchTools();
  const bibles = useBibles((s) => s.metas);
  const songsMap = useLibrary((s) => s.songs);
  const revisions = useLibrary((s) => s.revisions);
  const templatesMap = useLibrary((s) => s.templates);
  const songFolder = useLibrary((s) => s.songFolder);
  const dateFormat = useLibrary((s) => s.settings.general.dateFormat ?? "DMY");
  const timeFormat = useLibrary((s) => s.settings.general.timeFormat ?? "24h");

  const templates = useMemo(
    () => Object.values(templatesMap).sort((a, b) => b.updatedAt - a.updatedAt),
    [templatesMap],
  );

  const [step, setStep] = useState<Step>("events");
  const [events, setEvents] = useState<CtEvent[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [analyzingId, setAnalyzingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Quick setup fields when not configured yet
  const [setupUrl, setSetupUrl] = useState("");
  const [setupToken, setSetupToken] = useState("");
  const [savingSetup, setSavingSetup] = useState(false);

  // Preview state
  const [plan, setPlan] = useState<ChurchToolsImportPlan | null>(null);
  const [scheduleName, setScheduleName] = useState("");
  const [items, setItems] = useState<PlannedImportItem[]>([]);
  const [includePreEvent, setIncludePreEvent] = useState(false);
  const [selectedBibleId, setSelectedBibleId] = useState("");
  const [preferredVersion, setPreferredVersion] = useState("");
  const [autoSectionDividers, setAutoSectionDividers] = useState(true);
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [templateDialogOpen, setTemplateDialogOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState("");
  const [previewTab, setPreviewTab] = useState<"agenda" | "attachments">("agenda");

  const selectedTemplate = selectedTemplateId ? (templatesMap[selectedTemplateId] ?? null) : null;
  const templateSlideshows = useMemo(
    () =>
      (selectedTemplate?.items ?? []).filter(
        (it) => it.entry.type === "presentation" && it.entry.kind === "slideshow",
      ),
    [selectedTemplate],
  );

  // Done summary
  const [summary, setSummary] = useState<ChurchToolsImportSummary | null>(null);

  const localSongs = useMemo(
    () =>
      Object.values(songsMap)
        .map((song) => ({ song, title: revisions[song.latestRevisionId]?.content.title ?? "Untitled" }))
        .sort((a, b) => a.title.localeCompare(b.title)),
    [songsMap, revisions],
  );

  const versionNames = useMemo(
    () => collectLocalArrangementNames(Object.values(songsMap), revisions),
    [songsMap, revisions],
  );

  const loadEvents = useCallback(async () => {
    setLoadingEvents(true);
    setError(null);
    try {
      const list = await fetchUpcomingChurchToolsEvents(35);
      setEvents(list);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoadingEvents(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setStep("events");
    setPlan(null);
    setSummary(null);
    setError(null);
    setAnalyzingId(null);
    setImporting(false);
    setProgress("");
    void loadBibleIndex();
    void loadChurchToolsConfig().then((loaded) => {
      setSetupUrl(loaded.baseUrl);
      setSetupToken(loaded.token);
      setSelectedBibleId(loaded.bibleId);
      setPreferredVersion(loaded.preferredVersion);
      setAutoSectionDividers(loaded.autoSectionDividers);
      setSelectedTemplateId(loaded.defaultTemplateId);
      if (isChurchToolsConfigured(loaded)) {
        void loadEvents();
      }
    });
  }, [open, loadEvents]);

  const handleQuickConnect = async () => {
    setSavingSetup(true);
    setError(null);
    try {
      await testChurchToolsConnection(setupUrl, setupToken);
      await saveChurchToolsConfig({ baseUrl: setupUrl, token: setupToken });
      await loadEvents();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSavingSetup(false);
    }
  };

  const handleSelectEvent = async (ev: CtEvent) => {
    setAnalyzingId(ev.id);
    setError(null);
    try {
      const nextPlan = await analyzeChurchToolsEvent(
        ev,
        selectedBibleId || undefined,
        preferredVersion,
        autoSectionDividers,
      );
      setPlan(nextPlan);
      setScheduleName(nextPlan.scheduleName);
      const tpl = selectedTemplateId ? (useLibrary.getState().templates[selectedTemplateId] ?? null) : null;
      const slideshowIds = (tpl?.items ?? [])
        .filter((it) => it.entry.type === "presentation" && it.entry.kind === "slideshow")
        .map((it) => it.id);
      setItems(applyTemplateImageDefaults(nextPlan.items, slideshowIds, true));
      setIncludePreEvent(false);
      setPreviewTab("agenda");
      setStep("preview");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setAnalyzingId(null);
    }
  };

  const handleTemplateChange = (nextTemplateId: string) => {
    const id = nextTemplateId === "__none" ? "" : nextTemplateId;
    setSelectedTemplateId(id);
    void saveChurchToolsConfig({ defaultTemplateId: id });
    const tpl = id ? (useLibrary.getState().templates[id] ?? null) : null;
    const slideshowIds = (tpl?.items ?? [])
      .filter((it) => it.entry.type === "presentation" && it.entry.kind === "slideshow")
      .map((it) => it.id);
    setItems((prev) => applyTemplateImageDefaults(prev, slideshowIds, true));
  };

  const handleAutoSectionsChange = async (enabled: boolean) => {
    setAutoSectionDividers(enabled);
    void saveChurchToolsConfig({ autoSectionDividers: enabled });
    if (!enabled) {
      setItems((prev) => stripAutoSectionDividers(prev));
      return;
    }
    if (plan) {
      setAnalyzingId(plan.event.id);
      try {
        const refreshed = await analyzeChurchToolsEvent(
          plan.event,
          selectedBibleId || undefined,
          preferredVersion,
          true,
        );
        setPlan(refreshed);
        const slideshowIds = templateSlideshows.map((it) => it.id);
        setItems((prev) =>
          applyTemplateImageDefaults(
            preserveAttachmentChoices(
              refreshed.items.map((it) => ({ ...it, included: it.isBeforeEvent ? includePreEvent : it.included })),
              prev,
            ),
            slideshowIds,
            true,
          ),
        );
      } catch {
        // Keep current preview items if refresh fails.
      } finally {
        setAnalyzingId(null);
      }
    }
  };

  const setImageMode = (itemId: string, mode: ImageAttachmentMode) => {
    const fallbackTarget = templateSlideshows[0]?.id ?? NEW_SLIDESHOW_TARGET;
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== itemId || !it.isImageAttachment) return it;
        return {
          ...it,
          imageMode: mode,
          imageModeUserSet: true,
          targetSlideshowId: mode === "separate" ? it.targetSlideshowId : (it.targetSlideshowId || fallbackTarget),
        };
      }),
    );
  };

  const setImageTarget = (itemId: string, targetId: string) => {
    setItems((prev) =>
      prev.map((it) =>
        it.id === itemId && it.isImageAttachment
          ? { ...it, targetSlideshowId: targetId, imageModeUserSet: true }
          : it,
      ),
    );
  };

  const setAllImagesMode = (mode: ImageAttachmentMode) => {
    const fallbackTarget = templateSlideshows[0]?.id ?? NEW_SLIDESHOW_TARGET;
    setItems((prev) =>
      prev.map((it) =>
        it.isImageAttachment
          ? {
              ...it,
              imageMode: mode,
              imageModeUserSet: true,
              targetSlideshowId: mode === "separate" ? it.targetSlideshowId : (it.targetSlideshowId || fallbackTarget),
            }
          : it,
      ),
    );
  };

  const handlePreferredVersionChange = (nextVersion: string) => {
    setPreferredVersion(nextVersion);
    void saveChurchToolsConfig({ preferredVersion: nextVersion });
    setItems((prev) => applyPreferredVersionToPlanItems(prev, revisions, nextVersion));
  };

  const setItemArrangement = (itemId: string, arrangementId: string | undefined) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== itemId || !it.matchedRevisionId) return it;
        const rev = revisions[it.matchedRevisionId];
        if (!rev) return it;
        return {
          ...it,
          matchedArrangementId: arrangementId,
          subtitle: buildMatchedSongSubtitle(rev, arrangementId, it.ctSong),
        };
      }),
    );
  };

  const selectCandidateFile = (itemId: string, fileKey: string) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== itemId || !it.candidateFiles?.length) return it;
        const picked = it.candidateFiles.find((f) => String(f.id || f.fileUrl) === fileKey);
        if (!picked) return it;
        const ext = ctFileExtension(picked).toUpperCase();
        return {
          ...it,
          sourceFile: picked,
          subtitle: `Import from ${ctFileName(picked)} (${ext})${it.ctSong?.key ? ` · Key ${it.ctSong.key}` : ""}`,
        };
      }),
    );
  };

  const handleBibleChange = async (nextBibleId: string) => {
    const id = nextBibleId === "__auto" ? "" : nextBibleId;
    setSelectedBibleId(id);
    void saveChurchToolsConfig({ bibleId: id });
    if (plan) {
      setAnalyzingId(plan.event.id);
      try {
        const refreshed = await analyzeChurchToolsEvent(
          plan.event,
          id || undefined,
          preferredVersion,
          autoSectionDividers,
        );
        setPlan(refreshed);
        const slideshowIds = templateSlideshows.map((it) => it.id);
        setItems((prev) =>
          applyTemplateImageDefaults(
            preserveAttachmentChoices(
              refreshed.items.map((it) => ({ ...it, included: it.isBeforeEvent ? includePreEvent : it.included })),
              prev,
            ),
            slideshowIds,
            true,
          ),
        );
      } catch {
        // Keep existing preview if re-analysis fails.
      } finally {
        setAnalyzingId(null);
      }
    }
  };

  const toggleItem = (id: string) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, included: !it.included } : it)));
  };

  const togglePreEvent = (checked: boolean) => {
    setIncludePreEvent(checked);
    setItems((prev) => prev.map((it) => (it.isBeforeEvent ? { ...it, included: checked } : it)));
  };

  const assignLocalSong = (itemId: string, songId: string) => {
    if (songId === "__none") {
      setItems((prev) =>
        prev.map((it) => {
          if (it.id !== itemId) return it;
          const fallbackKind: PlannedItemKind = it.sourceFile ? "new-song" : "missing-song";
          return {
            ...it,
            kind: fallbackKind,
            title: it.ctSong?.title || it.title,
            matchedSongId: undefined,
            matchedRevisionId: undefined,
            matchedArrangementId: undefined,
          };
        }),
      );
      return;
    }
    const song = songsMap[songId];
    const rev = song ? revisions[song.latestRevisionId] : undefined;
    if (!song || !rev) return;
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== itemId) return it;
        const arrangementId = resolveSongArrangementId(rev, preferredVersion, it.ctSong?.arrangement);
        return {
          ...it,
          kind: "matched-song",
          title: rev.content.title,
          subtitle: buildMatchedSongSubtitle(rev, arrangementId, it.ctSong, "Manual match"),
          matchedSongId: song.id,
          matchedRevisionId: rev.id,
          matchedArrangementId: arrangementId,
          included: true,
        };
      }),
    );
  };

  const handleRunImport = async () => {
    if (!plan) return;
    setImporting(true);
    setError(null);
    setProgress("Preparing new schedule…");
    try {
      const result = await executeChurchToolsImport({
        scheduleName,
        items,
        bibleId: selectedBibleId || undefined,
        template: selectedTemplate,
        onProgress: setProgress,
      });
      setSummary(result);
      setStep("done");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setImporting(false);
      setProgress("");
    }
  };

  const configured = isChurchToolsConfigured(cfg);
  const includedCount = items.filter((i) => i.included).length;
  const newSongCount = items.filter((i) => i.included && i.kind === "new-song").length;
  const agendaItems = items.filter((i) => i.kind !== "presentation");
  const selectedAgendaCount = agendaItems.filter((i) => i.included).length;
  const attachmentItems = items.filter((i) => i.kind === "presentation");
  const imageAttachments = attachmentItems.filter((i) => i.isImageAttachment);
  const unsupportedAttachments = plan?.unsupportedAttachments ?? [];
  const hasAnyAttachments = attachmentItems.length > 0 || unsupportedAttachments.length > 0;
  const selectedAttachmentCount = attachmentItems.filter((i) => i.included).length;
  const templateEntryCount = selectedTemplate?.items.length ?? 0;

  const setAllAttachmentsIncluded = (included: boolean) => {
    setItems((prev) => prev.map((it) => (it.kind === "presentation" ? { ...it, included } : it)));
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !importing && onOpenChange(v)}>
      <DialogContent
        className={
          step === "preview"
            ? "flex h-[84vh] max-h-[780px] max-w-4xl flex-col gap-3 p-4"
            : "flex max-h-[85vh] max-w-xl flex-col gap-3 p-4"
        }
      >
        <DialogHeader className="space-y-1">
          <div className="flex items-center justify-between gap-2 pr-6">
            <DialogTitle className="flex items-center gap-2 text-sm">
              <CalendarSync className="h-4 w-4 text-primary" />
              {step === "events" && t("dialog.ctImportSchedule")}
              {step === "preview" && t("dialog.ctImportPreview", { name: plan?.event.name ?? "" })}
              {step === "done" && t("dialog.ctImportDone")}
            </DialogTitle>
            {step === "events" && configured && (
              <div className="flex items-center gap-1">
                <Button type="button" size="sm" variant="ghost" className="h-6 gap-1 px-2 text-[11px]" onClick={() => void loadEvents()} disabled={loadingEvents}>
                  <RefreshCw className={`h-3 w-3 ${loadingEvents ? "animate-spin" : ""}`} /> {t("settings.refresh")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-6 gap-1 px-2 text-[11px]"
                  onClick={() => {
                    onOpenChange(false);
                    void navigate({ to: "/settings", search: { tab: "integrations" } });
                  }}
                >
                  <Settings2 className="h-3 w-3" /> {t("toolbar.settings")}
                </Button>
              </div>
            )}
          </div>
        </DialogHeader>

        {error && (
          <div role="alert" className="border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive">
            {error}
          </div>
        )}

        {/* STEP 1: Configure or Pick Event */}
        {step === "events" && !configured && (
          <div className="space-y-3 py-1 text-xs">
            <p className="text-muted-foreground">
              Connect your ChurchTools instance once with your URL and personal Login Token to import upcoming service agendas into offline schedules.
            </p>
            <div className="space-y-2">
              <div className="space-y-1">
                <Label htmlFor="ct-quick-url" className="text-xs">ChurchTools URL</Label>
                <Input
                  id="ct-quick-url"
                  value={setupUrl}
                  onChange={(e) => setSetupUrl(e.target.value)}
                  placeholder="https://mychurch.church.tools"
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ct-quick-token" className="text-xs">Personal Login Token</Label>
                <Input
                  id="ct-quick-token"
                  type="password"
                  value={setupToken}
                  onChange={(e) => setSetupToken(e.target.value)}
                  placeholder="Profile → Login Token in ChurchTools"
                  className="h-8 font-mono text-xs"
                  onKeyDown={(e) => e.key === "Enter" && setupUrl.trim() && setupToken.trim() && void handleQuickConnect()}
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" size="sm" variant="ghost" onClick={() => onOpenChange(false)}>{t("common.cancel")}</Button>
              <Button
                type="button"
                size="sm"
                disabled={!setupUrl.trim() || !setupToken.trim() || savingSetup}
                onClick={() => void handleQuickConnect()}
                className="gap-1.5"
              >
                {savingSetup && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Connect & load events
              </Button>
            </DialogFooter>
          </div>
        )}

        {step === "events" && configured && (
          <>
            <div className="min-h-[220px] flex-1 overflow-y-auto border border-border">
              {loadingEvents ? (
                <div className="flex h-48 items-center justify-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading upcoming ChurchTools events…
                </div>
              ) : events.length === 0 ? (
                <div className="flex h-48 flex-col items-center justify-center gap-2 p-6 text-center text-xs text-muted-foreground">
                  <Calendar className="h-5 w-5 opacity-60" />
                  <div>No upcoming events found in the next 35 days.</div>
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {events.map((ev) => {
                    const busy = analyzingId === ev.id;
                    return (
                      <button
                        key={ev.id}
                        type="button"
                        disabled={analyzingId !== null}
                        onClick={() => void handleSelectEvent(ev)}
                        className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-xs transition-colors hover:bg-muted/60 disabled:opacity-60"
                      >
                        <Calendar className="h-4 w-4 shrink-0 text-muted-foreground" />
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium">{ev.name}</div>
                          <div className="text-[11px] text-muted-foreground">{formatEventDate(ev.startDate, dateFormat, timeFormat)}</div>
                        </div>
                        {ev.eventFiles.length > 0 && (
                          <span className="flex items-center gap-1 rounded border border-border bg-muted/50 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                            <Paperclip className="h-2.5 w-2.5" /> {ev.eventFiles.length}
                          </span>
                        )}
                        {busy && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-primary" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            <DialogFooter>
              <Button type="button" size="sm" variant="ghost" onClick={() => onOpenChange(false)}>{t("common.close")}</Button>
            </DialogFooter>
          </>
        )}

        {/* STEP 2: Preview & Customize — clean 2-column layout (Agenda/Attachments left, Options right) */}
        {step === "preview" && plan && (
          <>
            <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_272px] gap-0 overflow-hidden border border-border">
              {/* Left: Agenda & Attachments tabs */}
              <div className="flex min-h-0 flex-col bg-background/30">
                <div className="flex h-8 shrink-0 items-center justify-between gap-2 border-b border-border bg-panel-header px-2">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setPreviewTab("agenda")}
                      className={`flex h-6 items-center gap-1.5 rounded-sm px-2 text-[11px] font-medium transition-colors ${
                        previewTab === "agenda" || !hasAnyAttachments
                          ? "bg-well text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <span>Agenda</span>
                      <span className="tabular-nums opacity-75">
                        {selectedAgendaCount}/{agendaItems.length}
                      </span>
                    </button>
                    {hasAnyAttachments && (
                      <button
                        type="button"
                        onClick={() => setPreviewTab("attachments")}
                        className={`flex h-6 items-center gap-1.5 rounded-sm px-2 text-[11px] font-medium transition-colors ${
                          previewTab === "attachments"
                            ? "bg-well text-foreground shadow-xs"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <Paperclip className="h-3 w-3 text-indigo-500" />
                        <span>Attachments</span>
                        <span className="tabular-nums opacity-75">
                          {selectedAttachmentCount}/{attachmentItems.length}
                        </span>
                      </button>
                    )}
                  </div>

                  {previewTab === "attachments" && hasAnyAttachments && attachmentItems.length > 1 && (
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-5 px-1.5 text-[10px]"
                        disabled={importing}
                        onClick={() => setAllAttachmentsIncluded(true)}
                      >
                        Select all
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-5 px-1.5 text-[10px]"
                        disabled={importing}
                        onClick={() => setAllAttachmentsIncluded(false)}
                      >
                        None
                      </Button>
                    </div>
                  )}
                </div>

                {/* Agenda list */}
                {(previewTab === "agenda" || !hasAnyAttachments) && (
                  <div className="min-h-0 flex-1 overflow-y-auto">
                    {agendaItems.length === 0 ? (
                      <div className="flex h-40 items-center justify-center p-6 text-center text-xs text-muted-foreground">
                        No agenda items found for this event.
                        {hasAnyAttachments ? " Check the Attachments tab for event files." : ""}
                      </div>
                    ) : (
                      <div className="divide-y divide-border/70">
                        {agendaItems.map((item) => {
                          const badge = KIND_META[item.kind];
                          const canAssignSong =
                            item.kind === "missing-song" ||
                            item.kind === "new-song" ||
                            item.kind === "matched-song";
                          const matchedRev = item.matchedRevisionId
                            ? revisions[item.matchedRevisionId]
                            : undefined;
                          const songArrangements = matchedRev?.content.arrangements ?? [];
                          const isSectionDivider =
                            item.kind === "placeholder" && Boolean(item.sectionColor);
                          return (
                            <div
                              key={item.id}
                              style={
                                isSectionDivider && item.sectionColor
                                  ? {
                                      backgroundColor: `${item.sectionColor}1c`,
                                      borderLeft: `3px solid ${item.sectionColor}`,
                                    }
                                  : undefined
                              }
                              className={`flex items-start gap-2.5 px-3 py-2 text-xs ${item.included ? "" : "opacity-50"}`}
                            >
                              <Checkbox
                                checked={item.included}
                                onCheckedChange={() => toggleItem(item.id)}
                                disabled={importing}
                                className="mt-0.5"
                                aria-label={`Include ${item.title}`}
                              />
                              <div className="mt-0.5">
                                <KindIcon kind={item.kind} />
                              </div>
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`truncate font-medium ${isSectionDivider ? "text-[11px] uppercase tracking-wide" : ""}`}
                                  >
                                    {item.title}
                                  </span>
                                  <span
                                    className={`rounded-sm border px-1.5 py-0 text-[10px] font-medium ${badge.cls}`}
                                  >
                                    {isSectionDivider ? "Section" : badge.label}
                                  </span>
                                  {item.isBeforeEvent && (
                                    <span className="rounded-sm border border-border px-1 text-[10px] text-muted-foreground">
                                      Pre-event
                                    </span>
                                  )}
                                </div>
                                {item.subtitle && (
                                  <div className="truncate text-[11px] text-muted-foreground">
                                    {item.subtitle}
                                  </div>
                                )}
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {item.kind === "matched-song" && songArrangements.length > 0 && (
                                    <Select
                                      value={item.matchedArrangementId ?? "__default"}
                                      onValueChange={(v) =>
                                        setItemArrangement(item.id, v === "__default" ? undefined : v)
                                      }
                                      disabled={importing}
                                    >
                                      <SelectTrigger className="h-6 w-40 text-[11px]" aria-label={`Version for ${item.title}`}>
                                        <SelectValue />
                                      </SelectTrigger>
                                      <SelectContent>
                                        <SelectItem value="__default">Version: Default</SelectItem>
                                        {songArrangements.map((arr) => (
                                          <SelectItem key={arr.id} value={arr.id}>
                                            {arr.name}
                                          </SelectItem>
                                        ))}
                                      </SelectContent>
                                    </Select>
                                  )}
                                  {item.kind === "new-song" && (item.candidateFiles?.length ?? 0) > 1 && (
                                    <Select
                                      value={String(item.sourceFile?.id || item.sourceFile?.fileUrl || "")}
                                      onValueChange={(v) => selectCandidateFile(item.id, v)}
                                      disabled={importing}
                                    >
                                      <SelectTrigger className="h-6 w-52 text-[11px]" aria-label={`File for ${item.title}`}>
                                        <SelectValue />
                                      </SelectTrigger>
                                      <SelectContent>
                                        {item.candidateFiles!.map((f) => (
                                          <SelectItem
                                            key={String(f.id || f.fileUrl)}
                                            value={String(f.id || f.fileUrl)}
                                          >
                                            {ctFileName(f)}
                                          </SelectItem>
                                        ))}
                                      </SelectContent>
                                    </Select>
                                  )}
                                  {canAssignSong &&
                                    localSongs.length > 0 &&
                                    (item.kind === "missing-song" || item.kind === "new-song") && (
                                      <Select
                                        value={item.matchedSongId ?? "__none"}
                                        onValueChange={(v) => assignLocalSong(item.id, v)}
                                        disabled={importing}
                                      >
                                        <SelectTrigger className="h-6 w-52 text-[11px]" aria-label={`Match local song for ${item.title}`}>
                                          <SelectValue placeholder="Link local song…" />
                                        </SelectTrigger>
                                        <SelectContent>
                                          <SelectItem value="__none">
                                            {item.kind === "new-song"
                                              ? "Import new song from file"
                                              : "Import as placeholder"}
                                          </SelectItem>
                                          {localSongs.map((s) => (
                                            <SelectItem key={s.song.id} value={s.song.id}>
                                              {s.title}
                                            </SelectItem>
                                          ))}
                                        </SelectContent>
                                      </Select>
                                    )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Dedicated Attachments view (no duplicate checkboxes!) */}
                {previewTab === "attachments" && hasAnyAttachments && (
                  <div className="flex min-h-0 flex-1 flex-col">
                    {imageAttachments.length > 1 && (
                      <div className="flex flex-wrap items-center gap-1 border-b border-border bg-panel/60 px-3 py-1.5 text-[11px] text-muted-foreground">
                        <span>Set all images:</span>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-5 px-2 text-[10px]"
                          disabled={importing}
                          onClick={() => setAllImagesMode("slideshow")}
                        >
                          In slideshow
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-5 px-2 text-[10px]"
                          disabled={importing}
                          onClick={() => setAllImagesMode("separate")}
                        >
                          Separate items
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-5 px-2 text-[10px]"
                          disabled={importing}
                          onClick={() => setAllImagesMode("both")}
                        >
                          Both
                        </Button>
                      </div>
                    )}
                    <div className="min-h-0 flex-1 divide-y divide-border/70 overflow-y-auto">
                      {attachmentItems.map((att) => {
                        const mode = att.imageMode ?? "separate";
                        const targetId =
                          att.targetSlideshowId ?? templateSlideshows[0]?.id ?? NEW_SLIDESHOW_TARGET;
                        return (
                          <div
                            key={`att-${att.id}`}
                            className={`space-y-1.5 px-3 py-2 text-xs ${att.included ? "" : "opacity-55"}`}
                          >
                            <div className="flex items-center gap-2">
                              <Checkbox
                                checked={att.included}
                                onCheckedChange={() => toggleItem(att.id)}
                                disabled={importing}
                                aria-label={`Download attachment ${att.title}`}
                              />
                              {att.isImageAttachment ? (
                                <Images className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
                              ) : (
                                <Presentation className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
                              )}
                              <div className="min-w-0 flex-1">
                                <div className="truncate font-medium">
                                  {att.sourceFile ? ctFileName(att.sourceFile) : att.title}
                                </div>
                                {att.subtitle && (
                                  <div className="truncate text-[10px] text-muted-foreground">
                                    {att.subtitle}
                                  </div>
                                )}
                              </div>
                            </div>
                            {att.isImageAttachment && (
                              <div className="flex flex-wrap items-center gap-1.5 pl-6">
                                <Select
                                  value={mode}
                                  onValueChange={(v) => setImageMode(att.id, v as ImageAttachmentMode)}
                                  disabled={importing || !att.included}
                                >
                                  <SelectTrigger
                                    className="h-6 w-32 text-[11px]"
                                    aria-label={`Image placement for ${att.title}`}
                                  >
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="slideshow">In slideshow</SelectItem>
                                    <SelectItem value="separate">Separate item</SelectItem>
                                    <SelectItem value="both">Slideshow + item</SelectItem>
                                  </SelectContent>
                                </Select>
                                {(mode === "slideshow" || mode === "both") && (
                                  <Select
                                    value={targetId}
                                    onValueChange={(v) => setImageTarget(att.id, v)}
                                    disabled={importing || !att.included}
                                  >
                                    <SelectTrigger
                                      className="h-6 w-40 text-[11px]"
                                      aria-label={`Target slideshow for ${att.title}`}
                                    >
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {templateSlideshows.map((ts) => (
                                        <SelectItem key={ts.id} value={ts.id}>
                                          → {entryTitle(ts.entry, revisions)}
                                        </SelectItem>
                                      ))}
                                      <SelectItem value={NEW_SLIDESHOW_TARGET}>→ New slideshow</SelectItem>
                                    </SelectContent>
                                  </Select>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                      {unsupportedAttachments.map((att) => (
                        <div
                          key={`unsup-${att.id}`}
                          className="flex items-start gap-2 px-3 py-2 text-xs text-muted-foreground opacity-70"
                        >
                          <Checkbox
                            checked={false}
                            disabled
                            className="mt-0.5"
                            aria-label={`Unsupported attachment ${att.fileName}`}
                          />
                          <Paperclip className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <div className="min-w-0 flex-1">
                            <div className="truncate">{att.fileName}</div>
                            {att.reason && <div className="text-[10px]">{att.reason}</div>}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Right: Clean Import Options Sidebar */}
              <div className="min-h-0 space-y-3 overflow-y-auto border-l border-border bg-panel p-3 text-xs">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Import options
                </div>

                <div className="space-y-1">
                  <Label htmlFor="ct-schedule-name" className="text-[11px] text-muted-foreground">
                    Schedule name
                  </Label>
                  <Input
                    id="ct-schedule-name"
                    value={scheduleName}
                    onChange={(e) => setScheduleName(e.target.value)}
                    className="h-7 text-xs"
                    disabled={importing}
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <Label className="text-[11px] text-muted-foreground">Template</Label>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-5 gap-1 px-1.5 text-[10px] text-muted-foreground hover:text-foreground"
                      disabled={importing}
                      onClick={() => setTemplateDialogOpen(true)}
                    >
                      <LayoutTemplate className="h-3 w-3" /> Manage…
                    </Button>
                  </div>
                  <Select
                    value={selectedTemplate ? selectedTemplate.id : "__none"}
                    onValueChange={handleTemplateChange}
                    disabled={importing}
                  >
                    <SelectTrigger className="h-7 w-full text-xs" aria-label="Import template">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none">None (agenda only)</SelectItem>
                      {templates.map((tpl) => {
                        const slideshows = tpl.items.filter(
                          (i) => i.entry.type === "presentation" && i.entry.kind === "slideshow",
                        ).length;
                        return (
                          <SelectItem key={tpl.id} value={tpl.id}>
                            {tpl.name} · {tpl.items.length}
                            {slideshows > 0 ? ` (${slideshows} slideshow)` : ""}
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>
                  {selectedTemplate && selectedTemplate.items.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-1">
                      {selectedTemplate.items.map((tplItem) => {
                        const routed = imageAttachments.filter(
                          (img) =>
                            img.included &&
                            (img.imageMode === "slideshow" || img.imageMode === "both") &&
                            img.targetSlideshowId === tplItem.id,
                        ).length;
                        return (
                          <span
                            key={tplItem.id}
                            className="rounded-sm border border-border bg-well/60 px-1.5 py-0.5 text-[10px] text-muted-foreground"
                          >
                            {tplItem.position === "before" ? "Start" : "End"}: {entryTitle(tplItem.entry, revisions)}
                            {routed > 0 ? ` (+${routed})` : ""}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground">Offline Bible</Label>
                  <Select
                    value={selectedBibleId || "__auto"}
                    onValueChange={(v) => void handleBibleChange(v)}
                    disabled={importing}
                  >
                    <SelectTrigger className="h-7 w-full text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__auto">
                        {bibles[0] ? `Auto (${bibles[0].name})` : "No offline Bible"}
                      </SelectItem>
                      {bibles.map((b) => (
                        <SelectItem key={b.id} value={b.id}>
                          {b.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {versionNames.length > 0 && (
                  <div className="space-y-1">
                    <Label className="text-[11px] text-muted-foreground">Song version</Label>
                    <div className="flex flex-wrap gap-1">
                      <Button
                        type="button"
                        size="sm"
                        variant={preferredVersion === "" ? "secondary" : "outline"}
                        className="h-6 px-2 text-[11px]"
                        disabled={importing}
                        onClick={() => handlePreferredVersionChange("")}
                      >
                        Default
                      </Button>
                      {versionNames.map((vName) => (
                        <Button
                          key={vName}
                          type="button"
                          size="sm"
                          variant={
                            preferredVersion.toLowerCase() === vName.toLowerCase()
                              ? "default"
                              : "outline"
                          }
                          className="h-6 px-2 text-[11px]"
                          disabled={importing}
                          onClick={() => handlePreferredVersionChange(vName)}
                        >
                          {vName}
                        </Button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-2 border-t border-border pt-2.5">
                  <label className="flex cursor-pointer items-center justify-between gap-2 text-[11px] text-muted-foreground">
                    <span>Auto section dividers</span>
                    <Switch
                      checked={autoSectionDividers}
                      onCheckedChange={(v) => void handleAutoSectionsChange(v)}
                      disabled={importing}
                      aria-label="Automatic section dividers"
                    />
                  </label>

                  {plan.hasPreEventItems && (
                    <label className="flex cursor-pointer items-center justify-between gap-2 text-[11px] text-muted-foreground">
                      <span>Include pre-event items</span>
                      <Switch
                        checked={includePreEvent}
                        onCheckedChange={togglePreEvent}
                        disabled={importing}
                      />
                    </label>
                  )}
                </div>

                {newSongCount > 0 && !songFolder && (
                  <div className="flex items-start gap-1.5 border border-amber-500/40 bg-amber-500/10 p-2 text-[10px] leading-snug text-amber-800 dark:text-amber-200">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      No song folder connected — {newSongCount} new{" "}
                      {newSongCount === 1 ? "song" : "songs"} will stay pinned to this schedule only.
                    </span>
                  </div>
                )}

                {plan.warnings.length > 0 && (
                  <div className="border border-amber-500/40 bg-amber-500/10 p-2 text-[10px] leading-snug text-amber-800 dark:text-amber-200">
                    {plan.warnings.join(" ")}
                  </div>
                )}
              </div>
            </div>

            {importing && progress && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                <span className="truncate">{progress}</span>
              </div>
            )}

            <DialogFooter className="flex items-center justify-between sm:justify-between">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setStep("events")}
                disabled={importing}
                className="gap-1"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> {t("common.back")}
              </Button>
              <div className="flex items-center gap-2">
                <span className="text-[11px] tabular-nums text-muted-foreground">
                  {includedCount + templateEntryCount}{" "}
                  {includedCount + templateEntryCount === 1 ? "item" : "items"} total
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => onOpenChange(false)}
                  disabled={importing}
                >
                  {t("common.cancel")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={importing || (includedCount === 0 && templateEntryCount === 0)}
                  onClick={() => void handleRunImport()}
                  className="gap-1.5"
                >
                  {importing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Check className="h-3.5 w-3.5" />
                  )}
                  Create schedule ({includedCount + templateEntryCount})
                </Button>
              </div>
            </DialogFooter>
          </>
        )}

        {/* STEP 3: Post-import summary & notifications */}
        {step === "done" && summary && (
          <>
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto text-xs">
              <div className="flex items-start gap-2 border border-emerald-500/40 bg-emerald-500/10 p-2.5 text-emerald-800 dark:text-emerald-200">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <div className="font-semibold">Schedule “{summary.scheduleName}” created ({summary.totalEntries} entries)</div>
                  <div className="text-[11px] opacity-90">Everything is saved locally and ready for 100% offline presentation.</div>
                </div>
              </div>

              {summary.createdSongs.length > 0 && (
                <div className="space-y-1.5 border border-sky-500/40 bg-sky-500/5 p-2.5">
                  <div className="flex items-center gap-1.5 font-semibold text-sky-700 dark:text-sky-300">
                    <FilePlus2 className="h-3.5 w-3.5" />
                    Newly created songs ({summary.createdSongs.length}) — please review lyrics & chords
                  </div>
                  <div className="divide-y divide-border/60">
                    {summary.createdSongs.map((s) => (
                      <div key={s.songId} className="flex items-center justify-between gap-2 py-1.5">
                        <div className="min-w-0">
                          <div className="truncate font-medium">{s.title}</div>
                          <div className="truncate text-[11px] text-muted-foreground">
                            From {s.sourceFile} · {s.savedToFolder ? "Saved as .ll in song folder" : "Saved in schedule"}
                          </div>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-6 shrink-0 gap-1 px-2 text-[11px]"
                          onClick={() => {
                            onOpenChange(false);
                            void navigate({ to: "/library/$songId", params: { songId: s.songId } });
                          }}
                        >
                          Edit song <ExternalLink className="h-3 w-3" />
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {summary.createdBibles.length > 0 && (
                <div className="space-y-1 border border-border p-2.5">
                  <div className="flex items-center gap-1.5 font-semibold text-violet-600 dark:text-violet-300">
                    <BookOpen className="h-3.5 w-3.5" /> Bible passages created ({summary.createdBibles.length})
                  </div>
                  <ul className="space-y-0.5 text-[11px] text-muted-foreground">
                    {summary.createdBibles.map((b, i) => (
                      <li key={i}>• {b.title} ({b.slideCount} {b.slideCount === 1 ? "slide" : "slides"})</li>
                    ))}
                  </ul>
                </div>
              )}

              {summary.importedPresentations.length > 0 && (
                <div className="space-y-1 border border-border p-2.5">
                  <div className="flex items-center gap-1.5 font-semibold text-indigo-600 dark:text-indigo-300">
                    <Presentation className="h-3.5 w-3.5" /> Presentations imported ({summary.importedPresentations.length})
                  </div>
                  <ul className="space-y-0.5 text-[11px] text-muted-foreground">
                    {summary.importedPresentations.map((p, i) => (
                      <li key={i}>• {p.title} ({p.pageCount} {p.pageCount === 1 ? "slide" : "slides"} · {p.sourceFile})</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 text-[11px] text-muted-foreground">
                <div className="border border-border p-2">
                  <span className="font-medium text-foreground">{summary.matchedSongs.length}</span> matched library {summary.matchedSongs.length === 1 ? "song" : "songs"}
                </div>
                <div className="border border-border p-2">
                  <span className="font-medium text-foreground">{summary.placeholders.length}</span> named {summary.placeholders.length === 1 ? "placeholder" : "placeholders"}
                </div>
              </div>

              {(summary.missingSongs.length > 0 || summary.warnings.length > 0) && (
                <div className="space-y-1 border border-amber-500/40 bg-amber-500/10 p-2.5 text-[11px] text-amber-800 dark:text-amber-200">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="h-3.5 w-3.5" /> Notes & missing items
                  </div>
                  {summary.missingSongs.length > 0 && (
                    <div>Added as placeholder (song not found): {summary.missingSongs.join(", ")}</div>
                  )}
                  {summary.warnings.map((w, i) => (
                    <div key={i}>• {w}</div>
                  ))}
                </div>
              )}
            </div>

            <DialogFooter>
              <Button type="button" size="sm" onClick={() => onOpenChange(false)}>{t("common.done")}</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
      <TemplateDialog
        open={templateDialogOpen}
        onOpenChange={setTemplateDialogOpen}
        onSaved={(id) => handleTemplateChange(id)}
      />
    </Dialog>
  );
}

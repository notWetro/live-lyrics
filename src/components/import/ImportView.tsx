import { useNavigate } from "@tanstack/react-router";
import {
  CalendarSync,
  ClipboardPaste,
  CloudDownload,
  FileUp,
  FolderOpen,
  Loader2,
  Pencil,
  Save,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { PanelHeader } from "@/components/app/AppShell";
import { SongEditor } from "@/components/editor/SongEditor";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { SongContent } from "@/domain/types";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";
import type { I18nKey } from "@/domain/i18n";
import { useLibrary } from "@/state/library";
import { connectSongFolder, saveSongFile } from "@/state/songFiles";
import { useUi } from "@/state/ui";
import { ChurchToolsSongPane } from "./ChurchToolsSongPane";
import { FileImportPane } from "./FileImportPane";
import { ImportPreviewPane } from "./ImportPreviewPane";
import { PasteImportPane } from "./PasteImportPane";
import type { ImportPreviewState, ImportSource } from "./types";

const SOURCES: {
  id: ImportSource;
  labelKey: I18nKey;
  descKey: I18nKey;
  icon: LucideIcon;
}[] = [
  {
    id: "files",
    labelKey: "import.filesLabel",
    descKey: "import.filesDesc",
    icon: FileUp,
  },
  {
    id: "paste",
    labelKey: "import.pasteLabel",
    descKey: "import.pasteDesc",
    icon: ClipboardPaste,
  },
  {
    id: "churchtools",
    labelKey: "import.ctLabel",
    descKey: "import.ctDesc",
    icon: CloudDownload,
  },
];

function folderShortName(label: string): string {
  const clean = label.replace(/[/\\]+$/, "");
  return clean.split(/[/\\]/).pop() || label;
}

const EMPTY_PREVIEW: ImportPreviewState = { content: null, formatLabel: "" };

export function ImportView({ initialSource }: { initialSource?: string | undefined }) {
  const { t } = useT();
  const navigate = useNavigate();
  const songFolder = useLibrary((s) => s.songFolder);
  const songFolders = useLibrary((s) => s.songFolders);
  const folders = useMemo(
    () => (songFolders.length > 0 ? songFolders : songFolder ? [songFolder] : []),
    [songFolders, songFolder],
  );

  const [source, setSource] = useState<ImportSource>(() =>
    initialSource === "paste" || initialSource === "churchtools" || initialSource === "files"
      ? initialSource
      : "files",
  );
  const [targetFolderId, setTargetFolderId] = useState<string>("");
  const [previews, setPreviews] = useState<Record<ImportSource, ImportPreviewState>>({
    files: EMPTY_PREVIEW,
    paste: EMPTY_PREVIEW,
    churchtools: EMPTY_PREVIEW,
  });
  const [saving, setSaving] = useState(false);
  const [review, setReview] = useState<{
    content: SongContent;
    key: number;
    onDirectSaved?: ((songId: string) => void) | undefined;
  } | null>(null);

  useEffect(() => {
    if (
      initialSource === "paste" ||
      initialSource === "churchtools" ||
      initialSource === "files"
    ) {
      setSource(initialSource);
    }
  }, [initialSource]);

  useEffect(() => {
    if (folders.length === 0) {
      setTargetFolderId("");
    } else if (!targetFolderId || !folders.some((f) => f.id === targetFolderId)) {
      setTargetFolderId(folders[0]?.id ?? "");
    }
  }, [folders, targetFolderId]);

  const setFilesPreview = useCallback(
    (state: ImportPreviewState) => setPreviews((prev) => ({ ...prev, files: state })),
    [],
  );
  const setPastePreview = useCallback(
    (state: ImportPreviewState) => setPreviews((prev) => ({ ...prev, paste: state })),
    [],
  );
  const setChurchToolsPreview = useCallback(
    (state: ImportPreviewState) => setPreviews((prev) => ({ ...prev, churchtools: state })),
    [],
  );

  const activePreview = previews[source];
  const canImport = Boolean(
    activePreview.content &&
      activePreview.content.sections.length > 0 &&
      !activePreview.loading &&
      !activePreview.error,
  );

  const handleSaveDirect = async () => {
    if (!activePreview.content) return;
    setSaving(true);
    try {
      let folderId = targetFolderId || useLibrary.getState().songFolder?.id;
      if (!folderId) {
        await connectSongFolder();
        folderId = useLibrary.getState().songFolder?.id;
      }
      if (!folderId) return;
      const song = await saveSongFile(null, activePreview.content, folderId);
      activePreview.onDirectSaved?.(song.id);
      toast.success(`Saved “${activePreview.content.title}” to your song library`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {review && (
        <SongEditor
          key={review.key}
          songId={null}
          initial={review.content}
          revLabel="import review — not saved yet"
          targetFolderId={targetFolderId || undefined}
          cancelLabel={t("editor.backToImport")}
          onCancel={() => setReview(null)}
          onSaved={(id) => {
            review.onDirectSaved?.(id);
            toast.success("Imported into the library");
            void navigate({ to: "/library/$songId", params: { songId: id } });
          }}
        />
      )}
      <div hidden={Boolean(review)} className={cn("flex h-full flex-col", review && "hidden")}>
      <PanelHeader title={t("import.title")}>
        {folders.length > 1 ? (
          <div className="flex items-center gap-1 pr-1">
            <span className="text-[11px] text-muted-foreground">{t("import.folder")}</span>
            <Select value={targetFolderId || folders[0]?.id || ""} onValueChange={setTargetFolderId}>
              <SelectTrigger className="h-6 w-36 text-[11px]" aria-label="Target song folder">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {folders.map((f) => (
                  <SelectItem key={f.id} value={f.id}>
                    {folderShortName(f.label)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : folders.length === 1 ? (
          <span
            className="hidden items-center gap-1 pr-1.5 text-[11px] text-muted-foreground sm:inline-flex"
            title={`Target folder: ${folders[0]!.label}`}
          >
            <FolderOpen className="h-3 w-3" />
            <span className="max-w-36 truncate">{folderShortName(folders[0]!.label)}</span>
          </span>
        ) : (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-6 gap-1 px-2 text-xs text-amber-600 hover:text-amber-500 dark:text-amber-300"
            onClick={() =>
              void connectSongFolder().catch((e: unknown) =>
                toast.error(e instanceof Error ? e.message : String(e)),
              )
            }
          >
            <FolderOpen className="h-3.5 w-3.5" /> {t("library.connectFolder")}
          </Button>
        )}

        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-6 gap-1 px-2 text-xs"
          disabled={!canImport || saving}
          onClick={() =>
            activePreview.content &&
            setReview({
              content: activePreview.content,
              key: Date.now(),
              onDirectSaved: activePreview.onDirectSaved,
            })
          }
        >
          <Pencil className="h-3.5 w-3.5" /> {t("import.reviewEdit")}
        </Button>

        <Button
          type="button"
          size="sm"
          className="h-6 gap-1 px-2 text-xs"
          disabled={!canImport || saving}
          onClick={() => void handleSaveDirect()}
        >
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          {t("import.saveLibrary")}
        </Button>
      </PanelHeader>

      <div className="grid min-h-0 flex-1 grid-cols-[196px_minmax(0,1fr)_minmax(340px,42%)]">
        {/* Source sidebar */}
        <nav
          aria-label="Import sources"
          className="flex min-h-0 flex-col border-r border-border bg-panel p-1.5"
        >
          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            {t("import.source")}
          </div>
          <div className="space-y-0.5">
            {SOURCES.map((item) => {
              const Icon = item.icon;
              const isActive = source === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => setSource(item.id)}
                  className={cn(
                    "flex w-full items-start gap-2 rounded-sm border px-2 py-2 text-left transition-colors",
                    isActive
                      ? "border-border bg-well text-foreground"
                      : "border-transparent text-muted-foreground hover:bg-accent/60 hover:text-foreground",
                  )}
                >
                  <Icon
                    className={cn(
                      "mt-0.5 h-4 w-4 shrink-0",
                      isActive ? "text-primary" : "text-muted-foreground",
                    )}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-medium leading-tight">{t(item.labelKey)}</div>
                    <div className="mt-0.5 truncate text-[10px] text-muted-foreground">
                      {t(item.descKey)}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="mt-auto space-y-2 border-t border-border pt-2">
            <button
              type="button"
              onClick={() => useUi.getState().set({ churchToolsOpen: true })}
              className="flex w-full items-center gap-2 rounded-sm border border-transparent px-2 py-1.5 text-left text-[11px] text-muted-foreground transition-colors hover:border-border hover:bg-accent/60 hover:text-foreground"
            >
              <CalendarSync className="h-3.5 w-3.5 shrink-0 text-primary" />
              <span className="truncate">{t("import.importEventSchedule")}</span>
            </button>
          </div>
        </nav>

        {/* Active source workspace — keep mounted so switching sources preserves files, pasted text, and loaded ChurchTools songs */}
        <div className="min-h-0 min-w-0 border-r border-border bg-panel">
          <div hidden={source !== "files"} className={cn("h-full", source !== "files" && "hidden")}>
            <FileImportPane
              active={source === "files"}
              targetFolderId={targetFolderId || undefined}
              onPreviewChange={setFilesPreview}
            />
          </div>
          <div hidden={source !== "paste"} className={cn("h-full", source !== "paste" && "hidden")}>
            <PasteImportPane
              active={source === "paste"}
              onPreviewChange={setPastePreview}
            />
          </div>
          <div hidden={source !== "churchtools"} className={cn("h-full", source !== "churchtools" && "hidden")}>
            <ChurchToolsSongPane
              active={source === "churchtools"}
              targetFolderId={targetFolderId || undefined}
              onPreviewChange={setChurchToolsPreview}
            />
          </div>
        </div>

        {/* Live preview pane */}
        <ImportPreviewPane preview={activePreview} activeSource={source} />
      </div>
    </div>
    </>
  );
}

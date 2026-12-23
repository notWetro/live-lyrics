import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  FileUp,
  FolderDown,
  Loader2,
  Music,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { uid } from "@/domain/id";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";
import { services } from "@/services";
import { useLibrary } from "@/state/library";
import { connectSongFolder, saveSongFile } from "@/state/songFiles";
import {
  IMPORT_FILE_EXTENSIONS,
  isSupportedSongFileName,
  parseLoadedSongSource,
  readSongFileBuffer,
  type ImportPreviewState,
  type LoadedFileSource,
} from "./types";

interface QueuedImportFile {
  id: string;
  fileName: string;
  source: LoadedFileSource | null;
  readError?: string | undefined;
  titleOverride: string;
  savedSongId?: string | undefined;
}

export function FileImportPane({
  active,
  targetFolderId,
  onPreviewChange,
}: {
  active: boolean;
  targetFolderId?: string | undefined;
  onPreviewChange: (state: ImportPreviewState) => void;
}) {
  const { t } = useT();
  const [files, setFiles] = useState<QueuedImportFile[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [maxLines, setMaxLines] = useState(4);
  const [reading, setReading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [savingAll, setSavingAll] = useState(false);
  const dragDepth = useRef(0);

  const ingestBuffers = useCallback(async (incoming: { name: string; data: ArrayBuffer }[]) => {
    const supported = incoming.filter((f) => isSupportedSongFileName(f.name));
    const skipped = incoming.length - supported.length;
    if (skipped > 0) {
      toast.warning(
        `Skipped ${skipped} unsupported ${skipped === 1 ? "file" : "files"} (supported: ${IMPORT_FILE_EXTENSIONS.join(", ")})`,
      );
    }
    if (supported.length === 0) return;

    setReading(true);
    try {
      const added: QueuedImportFile[] = [];
      for (const item of supported) {
        try {
          const source = await readSongFileBuffer(item.name, item.data);
          added.push({
            id: uid("imp"),
            fileName: item.name,
            source,
            titleOverride: "",
          });
        } catch (e) {
          added.push({
            id: uid("imp"),
            fileName: item.name,
            source: null,
            readError: e instanceof Error ? e.message : String(e),
            titleOverride: "",
          });
        }
      }
      setFiles((prev) => [...prev, ...added]);
      if (added[0]) setSelectedId(added[0].id);
    } finally {
      setReading(false);
    }
  }, []);

  // Native Tauri OS drag-and-drop when Files source is active
  useEffect(() => {
    if (!active || !services.files.onFileDrop) return;
    return services.files.onFileDrop({
      onHover: setDragging,
      onDrop: (dropped) => {
        void (async () => {
          const buffers = await Promise.all(
            dropped.map(async (f) => ({ name: f.name, data: await f.readBinary() })),
          );
          await ingestBuffers(buffers);
        })();
      },
    });
  }, [active, ingestBuffers]);

  const browseFiles = async () => {
    try {
      const picked = await services.files.pickBinaryFiles(IMPORT_FILE_EXTENSIONS);
      if (picked.length > 0) await ingestBuffers(picked);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not open files");
    }
  };

  const handleDomDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    const list = Array.from(e.dataTransfer.files ?? []);
    if (list.length === 0) return;
    const buffers = await Promise.all(
      list.map(async (f) => ({ name: f.name, data: await f.arrayBuffer() })),
    );
    await ingestBuffers(buffers);
  };

  const evaluated = useMemo(() => {
    return files.map((item) => {
      if (item.readError || !item.source) {
        return {
          item,
          content: null,
          formatLabel: "",
          error: item.readError ?? "Could not read file",
        };
      }
      try {
        const res = parseLoadedSongSource(item.source, {
          maxLinesPerSlide: maxLines,
          titleOverride: item.titleOverride,
        });
        return { item, content: res.content, formatLabel: res.formatLabel, error: undefined };
      } catch (e) {
        return {
          item,
          content: null,
          formatLabel: item.source.kind === "pdf" ? "PDF" : "",
          error: e instanceof Error ? e.message : String(e),
        };
      }
    });
  }, [files, maxLines]);

  const selectedEntry = useMemo(
    () => evaluated.find((e) => e.item.id === selectedId) ?? evaluated[0] ?? null,
    [evaluated, selectedId],
  );

  const markSaved = useCallback((fileId: string, songId: string) => {
    setFiles((prev) => prev.map((f) => (f.id === fileId ? { ...f, savedSongId: songId } : f)));
  }, []);

  useEffect(() => {
    if (!active) return;
    if (reading && !selectedEntry) {
      onPreviewChange({ content: null, formatLabel: "", loading: true, loadingText: "Reading file…" });
      return;
    }
    if (!selectedEntry) {
      onPreviewChange({ content: null, formatLabel: "" });
      return;
    }
    onPreviewChange({
      content: selectedEntry.content,
      formatLabel: selectedEntry.formatLabel,
      sourceLabel: selectedEntry.item.fileName,
      error: selectedEntry.error,
      onDirectSaved: (songId) => markSaved(selectedEntry.item.id, songId),
    });
  }, [active, reading, selectedEntry, onPreviewChange, markSaved]);

  const readyUnsaved = evaluated.filter((e) => e.content && !e.item.savedSongId);

  const saveAllReady = async () => {
    if (readyUnsaved.length === 0) return;
    setSavingAll(true);
    try {
      if (!useLibrary.getState().songFolder) await connectSongFolder();
      if (!useLibrary.getState().songFolder) return;
      let ok = 0;
      const errors: string[] = [];
      for (const entry of readyUnsaved) {
        if (!entry.content) continue;
        try {
          const song = await saveSongFile(null, entry.content, targetFolderId);
          markSaved(entry.item.id, song.id);
          ok += 1;
        } catch (e) {
          errors.push(`${entry.item.fileName}: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
      if (ok > 0) {
        toast.success(`Saved ${ok} ${ok === 1 ? "song" : "songs"} to your library`);
      }
      if (errors.length > 0) {
        toast.error(errors[0]);
      }
    } finally {
      setSavingAll(false);
    }
  };

  const removeFile = (id: string) => {
    setFiles((prev) => {
      const next = prev.filter((f) => f.id !== id);
      if (selectedId === id) {
        setSelectedId(next[0]?.id ?? null);
      }
      return next;
    });
  };

  return (
    <div
      className="flex h-full min-h-0 flex-col gap-3 p-3"
      onDragEnter={(e) => {
        e.preventDefault();
        dragDepth.current += 1;
        setDragging(true);
      }}
      onDragOver={(e) => {
        e.preventDefault();
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setDragging(false);
      }}
      onDrop={(e) => void handleDomDrop(e)}
    >
      {/* Unified Dropzone */}
      <div
        className={cn(
          "flex flex-col items-center justify-center gap-2 border border-dashed px-4 text-center transition-colors",
          files.length === 0 ? "flex-1 py-8" : "shrink-0 py-4",
          dragging
            ? "border-primary bg-primary/10"
            : "border-border bg-well/60 hover:border-primary/50",
        )}
      >
        {reading ? (
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        ) : (
          <FileUp className={cn("h-6 w-6", dragging ? "text-primary" : "text-muted-foreground")} />
        )}
        <div className="space-y-0.5">
          <div className="text-xs font-medium text-foreground">
            {dragging ? t("import.dropFiles") : t("import.dropFiles")}
          </div>
          <p className="text-[11px] text-muted-foreground">
            Chord PDF (<code className="font-mono">.pdf</code>), ChordPro (<code className="font-mono">.cho/.pro</code>), OpenLyrics (<code className="font-mono">.xml</code>), SongBeamer (<code className="font-mono">.sng</code>), Live Lyrics (<code className="font-mono">.ll</code>), Text (<code className="font-mono">.txt</code>)
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="mt-1 h-7 gap-1.5 text-xs"
          disabled={reading}
          onClick={() => void browseFiles()}
        >
          <FileUp className="h-3.5 w-3.5" /> {t("import.browseFiles")}
        </Button>
      </div>

      {/* Loaded file queue */}
      {files.length > 0 && (
        <>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              {t("import.loadedFiles", { count: files.length })}
            </span>
            <div className="flex items-center gap-1.5">
              {readyUnsaved.length > 1 && (
                <Button
                  type="button"
                  size="sm"
                  className="h-6 gap-1 px-2 text-[11px]"
                  disabled={savingAll}
                  onClick={() => void saveAllReady()}
                >
                  {savingAll ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <FolderDown className="h-3 w-3" />
                  )}
                  {t("import.saveAll", { count: readyUnsaved.length })}
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-6 gap-1 px-2 text-[11px] text-muted-foreground"
                onClick={() => {
                  setFiles([]);
                  setSelectedId(null);
                }}
              >
                <Trash2 className="h-3 w-3" /> {t("import.clear")}
              </Button>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto border border-border bg-well/40">
            <div className="divide-y divide-border">
              {evaluated.map(({ item, content, formatLabel, error }) => {
                const isSelected = selectedEntry?.item.id === item.id;
                const isPdf = item.fileName.toLowerCase().endsWith(".pdf");
                const slides = content
                  ? content.sections.reduce((n, sec) => n + sec.slides.length, 0)
                  : 0;
                return (
                  <div
                    key={item.id}
                    className={cn(
                      "flex items-center gap-2 px-2.5 py-2 text-xs transition-colors",
                      isSelected ? "bg-accent/70 border-l-2 border-l-primary" : "hover:bg-accent/30",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      {isPdf ? (
                        <FileText className="h-4 w-4 shrink-0 text-sky-500" />
                      ) : (
                        <Music className="h-4 w-4 shrink-0 text-primary" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium text-foreground">
                          {content?.title || item.fileName}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                          <span className="truncate">{item.fileName}</span>
                          {formatLabel && (
                            <span className="rounded-sm border border-border bg-panel px-1 py-px text-[10px]">
                              {formatLabel}
                            </span>
                          )}
                          {content?.key && (
                            <span className="font-mono text-foreground/80">Key {content.key}</span>
                          )}
                          {slides > 0 && <span>· {slides} slides</span>}
                        </div>
                      </div>
                    </button>
                    {item.savedSongId ? (
                      <span className="flex shrink-0 items-center gap-1 rounded-sm border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" /> Saved
                      </span>
                    ) : error ? (
                      <span
                        title={error}
                        className="flex shrink-0 items-center gap-1 rounded-sm border border-destructive/40 bg-destructive/10 px-1.5 py-0.5 text-[10px] text-destructive"
                      >
                        <AlertTriangle className="h-3 w-3" /> Error
                      </span>
                    ) : null}
                    <button
                      type="button"
                      aria-label={`Remove ${item.fileName}`}
                      onClick={() => removeFile(item.id)}
                      className="rounded-sm p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Live parse options for selected file */}
          {selectedEntry && (
            <div className="grid shrink-0 grid-cols-[minmax(0,1fr)_130px] gap-2 border-t border-border pt-2.5">
              <div className="space-y-1">
                <Label htmlFor="imp-file-title" className="text-xs text-muted-foreground">
                  {t("import.titleOverride")}
                </Label>
                <Input
                  id="imp-file-title"
                  value={selectedEntry.item.titleOverride}
                  placeholder={selectedEntry.content?.title || "Detected from file"}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFiles((prev) =>
                      prev.map((f) =>
                        f.id === selectedEntry.item.id ? { ...f, titleOverride: val } : f,
                      ),
                    );
                  }}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="imp-file-lines" className="text-xs text-muted-foreground">
                  {t("import.maxLinesSlide")}
                </Label>
                <Input
                  id="imp-file-lines"
                  type="number"
                  min={1}
                  max={12}
                  value={maxLines}
                  onChange={(e) =>
                    setMaxLines(Math.min(12, Math.max(1, Number(e.target.value) || 1)))
                  }
                  className="h-8 text-xs"
                />
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

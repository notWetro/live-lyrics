import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, ImagePlus, Repeat, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  AUTO_ADVANCE_PRESETS,
  clampAutoAdvanceSeconds,
  MAX_AUTO_ADVANCE_SECONDS,
  MIN_AUTO_ADVANCE_SECONDS,
  normalizeAutoAdvance,
} from "@/domain/presentations";
import type { PresentationEntry, PresentationPage } from "@/domain/types";
import { isImageFileName } from "@/lib/imagePresentation";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";
import { services } from "@/services";
import {
  createImageSlideshowEntry,
  loadPresentationPage,
  renderImageFiles,
  updateImageSlideshowEntry,
} from "@/state/presentations";

const IMAGE_ACCEPT = [".png", ".jpg", ".jpeg", ".webp"];

export function SlideshowDialog({
  open,
  entry,
  onOpenChange,
}: {
  open: boolean;
  entry?: PresentationEntry | undefined;
  onOpenChange: (o: boolean) => void;
}) {
  const { t } = useT();
  const [title, setTitle] = useState("Slideshow");
  const [pages, setPages] = useState<PresentationPage[]>([]);
  const [autoEnabled, setAutoEnabled] = useState(true);
  const [intervalSeconds, setIntervalSeconds] = useState(5);
  const [intervalInput, setIntervalInput] = useState("5");
  const [loop, setLoop] = useState(true);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDragOver(false);
    setBusy(false);
    if (!entry) {
      setTitle("Slideshow");
      setPages([]);
      setAutoEnabled(true);
      setIntervalSeconds(5);
      setIntervalInput("5");
      setLoop(true);
      setLoading(false);
      return;
    }
    const auto = normalizeAutoAdvance(entry.autoAdvance);
    setTitle(entry.title || "Slideshow");
    setAutoEnabled(auto.enabled);
    setIntervalSeconds(auto.intervalSeconds);
    setIntervalInput(String(auto.intervalSeconds));
    setLoop(auto.loop);
    let cancelled = false;
    setLoading(true);
    setPages([]);
    void (async () => {
      const loaded: PresentationPage[] = [];
      for (let i = 0; i < entry.pageCount; i++) {
        const data = await loadPresentationPage(entry.presentationId, i);
        if (data) loaded.push({ data, width: 1920, height: 1080 });
      }
      if (!cancelled) {
        setPages(loaded);
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, entry]);

  const setSeconds = (sec: number) => {
    const clamped = clampAutoAdvanceSeconds(sec);
    setIntervalSeconds(clamped);
    setIntervalInput(String(clamped));
  };

  const appendImageFiles = async (files: { name: string; data: ArrayBuffer }[]) => {
    const valid = files.filter((f) => isImageFileName(f.name));
    if (valid.length === 0) {
      toast.error("Choose PNG, JPG, or WebP images.");
      return;
    }
    setBusy(true);
    try {
      const rendered = await renderImageFiles(valid);
      setPages((prev) => [...prev, ...rendered]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not read one or more images.");
    } finally {
      setBusy(false);
    }
  };

  const pickImages = async () => {
    const files = await services.files.pickBinaryFiles(IMAGE_ACCEPT);
    if (files.length === 0) return;
    await appendImageFiles(files);
  };

  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
    const list = Array.from(e.dataTransfer.files);
    if (list.length === 0) return;
    const loaded = await Promise.all(list.map(async (f) => ({ name: f.name, data: await f.arrayBuffer() })));
    await appendImageFiles(loaded);
  };

  const movePage = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= pages.length) return;
    setPages((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      if (item) next.splice(target, 0, item);
      return next;
    });
  };

  const removePage = (index: number) => {
    setPages((prev) => prev.filter((_, i) => i !== index));
  };

  const save = async () => {
    if (pages.length === 0 || busy || loading) return;
    const parsed = Number(intervalInput);
    const finalSeconds = Number.isFinite(parsed) && parsed > 0 ? clampAutoAdvanceSeconds(parsed) : intervalSeconds;
    const auto = { enabled: autoEnabled, intervalSeconds: finalSeconds, loop };
    setBusy(true);
    try {
      if (entry) {
        await updateImageSlideshowEntry(entry, title, pages, auto);
        toast.success(`Saved “${title.trim() || "Slideshow"}” · ${pages.length} ${pages.length === 1 ? "image" : "images"}`);
      } else {
        const created = await createImageSlideshowEntry(title, pages, auto);
        toast.success(`Added “${created.title}” · ${created.pageCount} ${created.pageCount === 1 ? "image" : "images"}`);
      }
      onOpenChange(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save slideshow.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] max-w-2xl flex-col gap-3 p-4">
        <DialogHeader>
          <DialogTitle className="text-sm">{entry ? t("dialog.editSlideshow") : t("dialog.addSlideshow")}</DialogTitle>
        </DialogHeader>

        <div className="space-y-1">
          <Label htmlFor="slideshow-title" className="text-xs">{t("editor.title")}</Label>
          <Input
            id="slideshow-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Pre-service photos"
            className="h-8"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label className="text-xs">
              Images ({pages.length})
            </Label>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="h-7 gap-1 text-xs"
              disabled={busy || loading}
              onClick={() => void pickImages()}
            >
              <ImagePlus className="h-3.5 w-3.5" /> Add images…
            </Button>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => void onDrop(e)}
            className={cn(
              "min-h-[160px] max-h-[260px] overflow-y-auto rounded-sm border p-2 transition-colors",
              dragOver ? "border-dashed border-primary bg-primary/5" : "border-border bg-background/40",
            )}
          >
            {loading ? (
              <div className="flex h-36 items-center justify-center text-xs text-muted-foreground">
                Loading slideshow images…
              </div>
            ) : pages.length === 0 ? (
              <button
                type="button"
                onClick={() => void pickImages()}
                disabled={busy}
                className="flex h-36 w-full flex-col items-center justify-center gap-1.5 text-center text-xs text-muted-foreground hover:text-foreground"
              >
                <Upload className="h-5 w-5 opacity-70" />
                <span>Click “Add images…” or drop PNG / JPG / WebP files here</span>
              </button>
            ) : (
              <div className="grid grid-cols-4 gap-2">
                {pages.map((page, i) => (
                  <div key={`${i}-${page.data.slice(-16)}`} className="group relative overflow-hidden border border-border bg-black">
                    <img
                      src={page.data}
                      alt={`Slide ${i + 1}`}
                      className="aspect-video w-full object-contain"
                    />
                    <div className="flex items-center justify-between bg-panel px-1 py-0.5 text-[10px] text-muted-foreground">
                      <span className="tabular-nums font-medium">{i + 1}</span>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          className="rounded-sm p-0.5 hover:bg-accent hover:text-foreground disabled:opacity-30"
                          aria-label={`Move image ${i + 1} left`}
                          disabled={i === 0}
                          onClick={() => movePage(i, -1)}
                        >
                          <ChevronLeft className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          className="rounded-sm p-0.5 hover:bg-accent hover:text-foreground disabled:opacity-30"
                          aria-label={`Move image ${i + 1} right`}
                          disabled={i === pages.length - 1}
                          onClick={() => movePage(i, 1)}
                        >
                          <ChevronRight className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          className="rounded-sm p-0.5 text-destructive/80 hover:bg-accent hover:text-destructive"
                          aria-label={`Remove image ${i + 1}`}
                          onClick={() => removePage(i)}
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="space-y-2 rounded-sm border border-border bg-panel/60 p-2.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="slideshow-auto-enabled" className="text-xs font-medium">
              Auto-advance slides when live
            </Label>
            <Switch
              id="slideshow-auto-enabled"
              checked={autoEnabled}
              onCheckedChange={setAutoEnabled}
              aria-label="Auto-advance slides when live"
            />
          </div>

          <div className={cn("flex flex-wrap items-center gap-2", !autoEnabled && "opacity-50")}>
            <span className="text-xs text-muted-foreground">Interval:</span>
            <div className="flex items-center gap-1">
              {AUTO_ADVANCE_PRESETS.map((sec) => (
                <Button
                  key={sec}
                  type="button"
                  size="sm"
                  variant={intervalSeconds === sec ? "default" : "secondary"}
                  className="h-6 px-2 text-xs tabular-nums"
                  onClick={() => setSeconds(sec)}
                >
                  {sec}s
                </Button>
              ))}
            </div>
            <label className="ml-auto flex items-center gap-1 text-xs text-muted-foreground">
              Custom
              <Input
                type="number"
                min={MIN_AUTO_ADVANCE_SECONDS}
                max={MAX_AUTO_ADVANCE_SECONDS}
                aria-label="Custom interval in seconds"
                className="h-6 w-16 text-xs tabular-nums"
                value={intervalInput}
                onChange={(e) => {
                  const raw = e.target.value;
                  setIntervalInput(raw);
                  const n = Number(raw);
                  if (Number.isFinite(n) && n >= MIN_AUTO_ADVANCE_SECONDS) {
                    setIntervalSeconds(clampAutoAdvanceSeconds(n));
                  }
                }}
                onBlur={() => {
                  const n = Number(intervalInput);
                  setSeconds(Number.isFinite(n) && n > 0 ? n : intervalSeconds);
                }}
              />
              <span>sec</span>
            </label>
          </div>

          <div className={cn("flex items-center justify-between", !autoEnabled && "opacity-50")}>
            <Label htmlFor="slideshow-loop" className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Repeat className="h-3.5 w-3.5" /> Loop back to first slide at the end
            </Label>
            <Switch
              id="slideshow-loop"
              checked={loop}
              onCheckedChange={setLoop}
              aria-label="Loop slideshow"
            />
          </div>
        </div>

        <DialogFooter>
          <Button type="button" size="sm" variant="ghost" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="button" size="sm" onClick={() => void save()} disabled={pages.length === 0 || busy || loading}>
            {busy ? "Working…" : entry ? t("common.save") : "Add slideshow"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

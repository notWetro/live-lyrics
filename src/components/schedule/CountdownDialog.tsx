import { useEffect, useState } from "react";
import { ImagePlus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatTarget, parseTargetTime } from "@/domain/countdown";
import { uid } from "@/domain/id";
import type { CountdownEntry, TimerPosition } from "@/domain/types";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";
import { services } from "@/services";
import { useLibrary } from "@/state/library";
import { useLive } from "@/state/live";

const POSITIONS: TimerPosition[] = ["top-left", "top-center", "top-right", "middle-left", "middle-center", "middle-right", "bottom-left", "bottom-center", "bottom-right"];

export function CountdownDialog({ open, entry, onOpenChange }: { open: boolean; entry?: CountdownEntry | undefined; onOpenChange: (o: boolean) => void }) {
  const { t } = useT();
  const timeFormat = useLibrary((s) => s.settings.general.timeFormat ?? "24h");
  const [title, setTitle] = useState("");
  const [time, setTime] = useState("");
  const [message, setMessage] = useState("");
  const [position, setPosition] = useState<TimerPosition>("middle-center");
  const [background, setBackground] = useState<string | undefined>();
  useEffect(() => {
    if (!open) return;
    setTitle(entry?.title ?? "Countdown");
    setTime(entry ? formatTarget(entry.target, timeFormat) : "");
    setMessage(entry?.message ?? "");
    setPosition(entry?.position ?? "middle-center");
    setBackground(entry?.background);
  }, [open, entry, timeFormat]);
  const target = parseTargetTime(time);

  const pickImage = async () => {
    const file = await services.files.pickBinaryFile([".jpg", ".jpeg", ".png", ".webp"]);
    if (!file) return;
    try {
      const { imageToDataUrl } = await import("@/lib/imageData");
      setBackground(await imageToDataUrl(file.data, file.name));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not read the picture.");
    }
  };

  const save = () => {
    if (!target) return;
    const next: CountdownEntry = { id: entry?.id ?? uid("ent"), type: "countdown", title: title.trim() || "Countdown", target, position };
    if (message.trim()) next.message = message.trim();
    if (background) next.background = background;
    const lib = useLibrary.getState();
    if (entry) lib.updateEntry(next);
    else lib.addEntry(next, useLive.getState().selectedEntryId ?? undefined);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md gap-3 p-4">
        <DialogHeader>
          <DialogTitle className="text-sm">{entry ? t("dialog.editCountdown") : t("dialog.addCountdown")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-1">
          <Label htmlFor="cd-title" className="text-xs">{t("editor.title")}</Label>
          <Input id="cd-title" value={title} onChange={(e) => setTitle(e.target.value)} className="h-8" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="cd-time" className="text-xs">Count down to (time of day)</Label>
          <Input id="cd-time" value={time} onChange={(e) => setTime(e.target.value)} placeholder={timeFormat === "12h" ? "e.g. 10:00 AM" : "e.g. 10:00"} className="h-8" />
          {time && !target && <p className="text-[11px] text-destructive">Enter a time like 10:00 or 9:30 PM.</p>}
          {target && <p className="text-[11px] text-muted-foreground">Ends at {formatTarget(target, timeFormat)}</p>}
        </div>
        <div className="space-y-1">
          <Label htmlFor="cd-msg" className="text-xs">Text above the timer (optional)</Label>
          <Input id="cd-msg" value={message} onChange={(e) => setMessage(e.target.value)} placeholder="e.g. Service starts in" className="h-8" />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Timer position</Label>
          <div className="grid w-36 grid-cols-3 gap-1" role="radiogroup" aria-label="Timer position">
            {POSITIONS.map((p) => (
              <button key={p} type="button" role="radio" aria-checked={position === p} aria-label={p.replace("-", " ")} onClick={() => setPosition(p)}
                className={cn("h-7 border border-border", position === p ? "bg-primary" : "bg-muted hover:bg-accent")} />
            ))}
          </div>
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Background picture</Label>
          <div className="flex items-center gap-2">
            {background && <img src={background} alt="Countdown background" className="h-12 w-20 border border-border object-cover" />}
            <Button size="sm" variant="secondary" className="h-7 gap-1 text-xs" onClick={() => void pickImage()}><ImagePlus className="h-3.5 w-3.5" /> {background ? "Change picture" : "Choose picture"}</Button>
            {background && <Button size="sm" variant="ghost" className="h-7 gap-1 text-xs" onClick={() => setBackground(undefined)}><X className="h-3.5 w-3.5" /> {t("common.remove")}</Button>}
          </div>
        </div>
        <DialogFooter>
          <Button size="sm" variant="ghost" onClick={() => onOpenChange(false)}>{t("common.cancel")}</Button>
          <Button size="sm" onClick={save} disabled={!target}>{entry ? t("common.save") : t("common.add")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

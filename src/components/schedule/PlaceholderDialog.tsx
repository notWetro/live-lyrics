import { useEffect, useState } from "react";
import { Ban, Check, ListMinus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { uid } from "@/domain/id";
import { normalizeSectionColor, SECTION_COLORS } from "@/domain/slides";
import type { PlaceholderEntry } from "@/domain/types";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";
import { useLibrary } from "@/state/library";
import { useLive } from "@/state/live";

export function PlaceholderDialog({
  open,
  entry,
  onOpenChange,
}: {
  open: boolean;
  entry?: PlaceholderEntry | undefined;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useT();
  const [title, setTitle] = useState("");
  const [color, setColor] = useState<string>("");

  useEffect(() => {
    if (!open) return;
    setTitle(entry?.title ?? "");
    setColor(normalizeSectionColor(entry?.color) ?? "");
  }, [open, entry]);

  const normalizedColor = normalizeSectionColor(color);

  const save = () => {
    const label = title.trim();
    if (!label) return;
    const library = useLibrary.getState();
    const next: PlaceholderEntry = {
      id: entry?.id ?? uid("ent"),
      type: "placeholder",
      title: label,
      ...(normalizedColor ? { color: normalizedColor } : {}),
    };
    if (entry) library.updateEntry(next);
    else library.addEntry(next, useLive.getState().selectedEntryId ?? undefined);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm gap-3 p-4">
        <DialogHeader>
          <DialogTitle className="text-sm">{entry ? t("dialog.editSection") : t("dialog.addSection")}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <div className="space-y-1">
            <Label htmlFor="placeholder-title" className="text-xs">Label</Label>
            <Input
              id="placeholder-title"
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Worship, Sermon, Prayer, Announcements"
              className="h-8"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Highlight color</Label>
            <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Section color">
              <button
                type="button"
                role="radio"
                aria-checked={!normalizedColor}
                aria-label="No color"
                title="No highlight color"
                onClick={() => setColor("")}
                className={cn(
                  "flex h-6 w-6 items-center justify-center rounded-full border border-border bg-panel-header text-muted-foreground transition-transform hover:scale-105",
                  !normalizedColor && "ring-2 ring-primary ring-offset-1 ring-offset-background",
                )}
              >
                <Ban className="h-3 w-3" />
              </button>
              {SECTION_COLORS.map((swatch) => {
                const selected = normalizedColor === swatch.value;
                return (
                  <button
                    key={swatch.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    aria-label={swatch.label}
                    title={swatch.label}
                    onClick={() => setColor(swatch.value)}
                    style={{ backgroundColor: swatch.value }}
                    className={cn(
                      "flex h-6 w-6 items-center justify-center rounded-full text-white transition-transform hover:scale-105",
                      selected && "ring-2 ring-foreground ring-offset-1 ring-offset-background",
                    )}
                  >
                    {selected && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                  </button>
                );
              })}
              <label
                className="ml-auto flex cursor-pointer items-center gap-1 text-[11px] text-muted-foreground"
                title="Choose custom color"
              >
                <span>Custom</span>
                <input
                  type="color"
                  aria-label="Custom section color"
                  value={normalizedColor ?? "#3b82f6"}
                  onChange={(e) => setColor(e.target.value)}
                  className="h-6 w-7 cursor-pointer rounded-sm border border-border bg-transparent p-0.5"
                />
              </label>
            </div>
          </div>

          <div
            className="flex h-9 items-center gap-2 overflow-hidden rounded-sm border border-border bg-panel-header pr-2.5"
            style={
              normalizedColor
                ? {
                    backgroundColor: `${normalizedColor}22`,
                    borderColor: `${normalizedColor}66`,
                  }
                : undefined
            }
          >
            <span
              className="h-full w-1.5 shrink-0"
              style={{ backgroundColor: normalizedColor ?? "transparent" }}
            />
            <ListMinus
              className="h-3.5 w-3.5 shrink-0"
              style={normalizedColor ? { color: normalizedColor } : undefined}
            />
            <span className="truncate text-xs font-semibold uppercase tracking-wide">
              {title.trim() || "Section preview"}
            </span>
          </div>

          <DialogFooter>
            <Button type="button" size="sm" variant="ghost" onClick={() => onOpenChange(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" size="sm" disabled={!title.trim()}>
              {entry ? t("common.save") : t("common.add")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

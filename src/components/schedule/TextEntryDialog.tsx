import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { uid } from "@/domain/id";
import { textToSlideTexts } from "@/domain/slides";
import type { ScheduleEntry } from "@/domain/types";
import { useLibrary } from "@/state/library";
import { useT } from "@/lib/i18n";
import { useLive } from "@/state/live";

export function TextEntryDialog({ open, entry, onOpenChange }: { open: boolean; entry?: ScheduleEntry | undefined; onOpenChange: (o: boolean) => void }) {
  const { t } = useT();
  const editing = entry?.type === "text" ? entry : undefined;
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  useEffect(() => {
    if (open) {
      setTitle(editing?.title ?? "");
      setText(editing?.slides.map((s) => s.text).join("\n\n") ?? "");
    }
  }, [open, editing]);

  const save = () => {
    const texts = textToSlideTexts(text);
    const slides = (texts.length > 0 ? texts : [""]).map((t) => ({ id: uid("sl"), text: t }));
    const nextTitle = title.trim() || (texts.length === 0 ? "Blank slide" : "Text");
    const { addEntry, updateEntry } = useLibrary.getState();
    if (editing) updateEntry({ ...editing, title: nextTitle, slides });
    else addEntry({ id: uid("ent"), type: "text", title: nextTitle, slides }, useLive.getState().selectedEntryId ?? undefined);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg gap-3 p-4">
        <DialogHeader>
          <DialogTitle className="text-sm">{editing ? t("dialog.editText") : t("dialog.addText")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-1">
          <Label htmlFor="text-title" className="text-xs">{t("editor.title")}</Label>
          <Input id="text-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Announcements" className="h-8" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="text-body" className="text-xs">Slides — separate slides with an empty line (leave empty for a blank slide)</Label>
          <Textarea id="text-body" value={text} onChange={(e) => setText(e.target.value)} rows={10} placeholder="Leave empty to create a single blank slide" className="font-mono text-xs" />
        </div>
        <DialogFooter>
          <Button size="sm" variant="ghost" onClick={() => onOpenChange(false)}>{t("common.cancel")}</Button>
          <Button size="sm" onClick={save}>{editing ? t("common.save") : t("common.add")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

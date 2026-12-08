import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { uid } from "@/domain/id";
import type { PlaceholderEntry } from "@/domain/types";
import { useLibrary } from "@/state/library";
import { useLive } from "@/state/live";

export function PlaceholderDialog({ open, entry, onOpenChange }: { open: boolean; entry?: PlaceholderEntry | undefined; onOpenChange: (open: boolean) => void }) {
  const [title, setTitle] = useState("");
  useEffect(() => { if (open) setTitle(entry?.title ?? ""); }, [open, entry]);
  const save = () => {
    const label = title.trim();
    if (!label) return;
    const library = useLibrary.getState();
    if (entry) library.updateEntry({ ...entry, title: label });
    else library.addEntry({ id: uid("ent"), type: "placeholder", title: label }, useLive.getState().selectedEntryId ?? undefined);
    onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm gap-3 p-4">
        <DialogHeader><DialogTitle className="text-sm">{entry ? "Rename placeholder" : "Add placeholder"}</DialogTitle></DialogHeader>
        <form onSubmit={(e) => { e.preventDefault(); save(); }}>
          <Label htmlFor="placeholder-title" className="text-xs">Label</Label>
          <Input id="placeholder-title" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Opening worship" className="mt-1 h-8" />
          <DialogFooter className="mt-3">
            <Button type="button" size="sm" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" size="sm" disabled={!title.trim()}>{entry ? "Save" : "Add"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
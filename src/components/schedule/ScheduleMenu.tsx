import { ChevronDown, Copy, Download, FilePlus, FolderOpen, Pencil, Trash2, Upload } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import type { Schedule, SongRevision } from "@/domain/types";
import { services } from "@/services";
import { useActiveSchedule, useLibrary } from "@/state/library";
import { useLive } from "@/state/live";

type Prompt = { mode: "new" | "rename"; value: string } | null;

export function ScheduleMenu() {
  const schedule = useActiveSchedule();
  const schedules = useLibrary((s) => s.schedules);
  const lib = useLibrary.getState;
  const [prompt, setPrompt] = useState<Prompt>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const open = (id: string) => {
    lib().setActiveSchedule(id);
    useLive.getState().selectEntry(null);
  };

  const exportSchedule = async () => {
    if (!schedule) return;
    const { revisions } = lib();
    const used: SongRevision[] = schedule.entries.flatMap((e) => (e.type === "song" && revisions[e.revisionId] ? [revisions[e.revisionId] as SongRevision] : []));
    await services.files.saveTextFile(`${schedule.name}.livelyrics.json`, JSON.stringify({ format: "live-lyrics-schedule", version: 1, schedule, revisions: used }, null, 2));
  };

  const importSchedule = async () => {
    const file = await services.files.pickTextFile([".json"]);
    if (!file) return;
    try {
      const data = JSON.parse(file.text) as { format?: string; schedule?: Schedule; revisions?: SongRevision[] };
      if (data.format !== "live-lyrics-schedule" || !data.schedule) throw new Error("format");
      lib().importSchedule(data.schedule, data.revisions ?? []);
      toast.success(`Opened “${data.schedule.name}”`);
    } catch {
      toast.error("This file is not a Live Lyrics schedule.");
    }
  };

  const submitPrompt = () => {
    if (!prompt) return;
    const name = prompt.value.trim() || "Untitled schedule";
    if (prompt.mode === "new") {
      lib().createSchedule(name);
      useLive.getState().selectEntry(null);
    } else if (schedule) lib().renameSchedule(schedule.id, name);
    setPrompt(null);
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" variant="ghost" className="h-6 max-w-48 gap-1 px-1.5 text-xs">
            <span className="truncate">{schedule?.name ?? "No schedule"}</span>
            <ChevronDown className="h-3 w-3 shrink-0" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuItem onClick={() => setPrompt({ mode: "new", value: "" })}>
            <FilePlus className="h-3.5 w-3.5" /> New schedule
          </DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <FolderOpen className="mr-2 h-3.5 w-3.5" /> Open schedule
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="w-60">
              {Object.values(schedules)
                .sort((a, b) => b.updatedAt - a.updatedAt)
                .map((s) => (
                  <DropdownMenuItem key={s.id} onClick={() => open(s.id)} className={s.id === schedule?.id ? "font-semibold" : ""}>
                    <span className="truncate">{s.name}</span>
                    <span className="ml-auto text-[10px] text-muted-foreground">{s.entries.length}</span>
                  </DropdownMenuItem>
                ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={!schedule} onClick={() => schedule && setPrompt({ mode: "rename", value: schedule.name })}>
            <Pencil className="h-3.5 w-3.5" /> Rename
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!schedule} onClick={() => schedule && lib().duplicateSchedule(schedule.id)}>
            <Copy className="h-3.5 w-3.5" /> Duplicate
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!schedule} onClick={() => setConfirmDelete(true)} className="text-destructive focus:text-destructive">
            <Trash2 className="h-3.5 w-3.5" /> Delete
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={!schedule} onClick={() => void exportSchedule()}>
            <Download className="h-3.5 w-3.5" /> Save to file…
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => void importSchedule()}>
            <Upload className="h-3.5 w-3.5" /> Open from file…
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuLabel className="text-[10px] font-normal text-muted-foreground">Changes are saved automatically on this computer.</DropdownMenuLabel>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={!!prompt} onOpenChange={(o) => !o && setPrompt(null)}>
        <DialogContent className="max-w-sm gap-3 p-4">
          <DialogHeader>
            <DialogTitle className="text-sm">{prompt?.mode === "new" ? "New schedule" : "Rename schedule"}</DialogTitle>
          </DialogHeader>
          <Input
            autoFocus
            aria-label="Schedule name"
            value={prompt?.value ?? ""}
            placeholder="e.g. Sunday Service – 14 Dec"
            onChange={(e) => setPrompt((p) => (p ? { ...p, value: e.target.value } : p))}
            onKeyDown={(e) => e.key === "Enter" && submitPrompt()}
            className="h-8"
          />
          <DialogFooter>
            <Button size="sm" variant="ghost" onClick={() => setPrompt(null)}>Cancel</Button>
            <Button size="sm" onClick={submitPrompt}>{prompt?.mode === "new" ? "Create" : "Rename"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent className="max-w-sm gap-3 p-4">
          <DialogHeader>
            <DialogTitle className="text-sm">Delete “{schedule?.name}”?</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">Songs stay in the library. This cannot be undone.</p>
          <DialogFooter>
            <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>Cancel</Button>
            <Button
              size="sm"
              variant="destructive"
              onClick={() => {
                if (schedule) lib().deleteSchedule(schedule.id);
                useLive.getState().selectEntry(null);
                setConfirmDelete(false);
              }}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

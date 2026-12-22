import { Button } from "@/components/ui/button";
import { ChurchToolsImportDialog } from "@/components/schedule/ChurchToolsImportDialog";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { services } from "@/services";
import { useActiveSchedule, useLibrary } from "@/state/library";
import { useLive } from "@/state/live";
import { removePresentationIfUnused } from "@/state/presentations";
import { useUi } from "@/state/ui";

export const SHORTCUTS: [string, string][] = [
  ["Next slide", "→  /  Page Down  /  Space"],
  ["Previous slide", "←  /  Page Up"],
  ["Send selected slide live", "Enter"],
  ["Clear text / hide QR", "Esc"],
  ["Black audience output", "B"],
  ["Stage alert message", "Ctrl+Shift+A"],
  ["Quick-Jump song sections (when enabled)", "V · C · P · G / ⇧B · I · O · T"],
  ["Show Stage Wi-Fi QR on Stage", "Q"],
  ["Show Stage Wi-Fi QR on Audience", "Shift+Q"],
  ["New schedule", "Ctrl+Shift+N"],
  ["Open schedule file", "Ctrl+O"],
  ["Save schedule to file", "Ctrl+S"],
  ["Settings", "Ctrl+,"],
  ["Full screen", "F11"],
];

export function AppDialogs() {
  const ui = useUi();
  const schedule = useActiveSchedule();
  const lib = useLibrary.getState;
  const prompt = ui.schedulePrompt;

  const submit = () => {
    if (!prompt) return;
    const name = prompt.value.trim() || "Untitled schedule";
    if (prompt.mode === "new") {
      lib().createSchedule(name);
      useLive.getState().selectEntry(null);
    } else if (schedule) lib().renameSchedule(schedule.id, name);
    ui.set({ schedulePrompt: null });
  };

  return (
    <>
      <Dialog open={!!prompt} onOpenChange={(o) => !o && ui.set({ schedulePrompt: null })}>
        <DialogContent className="max-w-sm gap-3 p-4">
          <DialogHeader>
            <DialogTitle className="text-sm">{prompt?.mode === "new" ? "New schedule" : "Rename schedule"}</DialogTitle>
          </DialogHeader>
          <Input
            autoFocus
            aria-label="Schedule name"
            value={prompt?.value ?? ""}
            placeholder="e.g. Sunday Service – 14 Dec"
            onChange={(e) => prompt && ui.set({ schedulePrompt: { ...prompt, value: e.target.value } })}
            onKeyDown={(e) => e.key === "Enter" && submit()}
            className="h-8"
          />
          <DialogFooter>
            <Button size="sm" variant="ghost" onClick={() => ui.set({ schedulePrompt: null })}>Cancel</Button>
            <Button size="sm" onClick={submit}>{prompt?.mode === "new" ? "Create" : "Rename"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={ui.confirmDeleteSchedule} onOpenChange={(o) => ui.set({ confirmDeleteSchedule: o })}>
        <DialogContent className="max-w-sm gap-3 p-4">
          <DialogHeader>
            <DialogTitle className="text-sm">Delete “{schedule?.name}”?</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">Songs stay in the library. This cannot be undone.</p>
          <DialogFooter>
            <Button size="sm" variant="ghost" onClick={() => ui.set({ confirmDeleteSchedule: false })}>Cancel</Button>
            <Button
              size="sm"
              variant="destructive"
              onClick={() => {
                if (schedule) {
                  const presentationIds = schedule.entries.flatMap((entry) => (entry.type === "presentation" ? [entry.presentationId] : []));
                  lib().deleteSchedule(schedule.id);
                  for (const id of presentationIds) void removePresentationIfUnused(id);
                }
                useLive.getState().selectEntry(null);
                ui.set({ confirmDeleteSchedule: false });
              }}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ChurchToolsImportDialog
        open={ui.churchToolsOpen}
        onOpenChange={(o) => ui.set({ churchToolsOpen: o })}
      />

      <Dialog open={ui.shortcutsOpen} onOpenChange={(o) => ui.set({ shortcutsOpen: o })}>
        <DialogContent className="max-w-md gap-3 p-4">
          <DialogHeader>
            <DialogTitle className="text-sm">Keyboard shortcuts</DialogTitle>
          </DialogHeader>
          <table className="w-full text-xs">
            <tbody>
              {SHORTCUTS.map(([what, keys]) => (
                <tr key={what} className="border-b border-border last:border-0">
                  <td className="py-1.5">{what}</td>
                  <td className="py-1.5 text-right font-mono text-muted-foreground">{keys}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-[11px] text-muted-foreground">On macOS use ⌘ instead of Ctrl.</p>
        </DialogContent>
      </Dialog>

      <Dialog open={ui.aboutOpen} onOpenChange={(o) => ui.set({ aboutOpen: o })}>
        <DialogContent className="max-w-sm gap-2 p-4">
          <DialogHeader>
            <DialogTitle className="text-sm">Live Lyrics</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">Version 0.4.0 · Offline lyrics presentation for churches and live music.</p>
          <p className="text-xs text-muted-foreground">Library storage: {services.storage.backend}</p>
        </DialogContent>
      </Dialog>
    </>
  );
}

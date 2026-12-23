import { Button } from "@/components/ui/button";
import { ChurchToolsImportDialog } from "@/components/schedule/ChurchToolsImportDialog";
import { QuickSearchDialog } from "@/components/schedule/QuickSearchDialog";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { APP_VERSION } from "@/domain/appVersion";
import { useT } from "@/lib/i18n";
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
  ["Quick song search", "Ctrl+K"],
  ["Undo / Redo (Schedule & Editor)", "Ctrl+Z  /  Ctrl+Shift+Z"],
  ["Quick-Jump song sections (when enabled)", "V · C · P · G / ⇧B · I · O · T"],
  ["Show Stage Wi-Fi QR on Stage", "Q"],
  ["Show Stage Wi-Fi QR on Audience", "Shift+Q"],
  ["New schedule", "Ctrl+Shift+N"],
  ["Open schedule file", "Ctrl+O"],
  ["Save schedule to file", "Ctrl+S"],
  ["Toggle live panel", "Ctrl+L"],
  ["Settings", "Ctrl+,"],
  ["Full screen", "F11"],
];

const SHORTCUTS_DE: [string, string][] = [
  ["Nächste Folie", "→  /  Bild ↓  /  Leertaste"],
  ["Vorherige Folie", "←  /  Bild ↑"],
  ["Ausgewählte Folie live schalten", "Enter"],
  ["Text leeren / QR ausblenden", "Esc"],
  ["Publikum schwarz", "B"],
  ["Stage-Nachricht (Alert)", "Ctrl+Shift+A"],
  ["Lied-Schnellsuche", "Ctrl+K"],
  ["Rückgängig / Wiederholen (Ablauf & Editor)", "Ctrl+Z  /  Ctrl+Shift+Z"],
  ["Quick-Jump Song-Teile (wenn aktiv)", "V · C · P · G / ⇧B · I · O · T"],
  ["Stage-WLAN-QR auf Stage zeigen", "Q"],
  ["Stage-WLAN-QR auf Publikum zeigen", "Shift+Q"],
  ["Neuer Ablauf", "Ctrl+Shift+N"],
  ["Ablaufdatei öffnen", "Ctrl+O"],
  ["Ablauf in Datei speichern", "Ctrl+S"],
  ["Live-Panel ein-/ausblenden", "Ctrl+L"],
  ["Einstellungen", "Ctrl+,"],
  ["Vollbild", "F11"],
];

export function AppDialogs() {
  const { t, lang } = useT();
  const ui = useUi();
  const schedule = useActiveSchedule();
  const lib = useLibrary.getState;
  const prompt = ui.schedulePrompt;

  const submit = () => {
    if (!prompt) return;
    const name = prompt.value.trim() || (lang === "de" ? "Unbenannter Ablauf" : "Untitled schedule");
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
            <DialogTitle className="text-sm">
              {prompt?.mode === "new" ? t("dialog.newSchedule") : t("dialog.renameSchedule")}
            </DialogTitle>
          </DialogHeader>
          <Input
            autoFocus
            aria-label="Schedule name"
            value={prompt?.value ?? ""}
            placeholder={lang === "de" ? "z. B. Gottesdienst – 14. Dez" : "e.g. Sunday Service – 14 Dec"}
            onChange={(e) => prompt && ui.set({ schedulePrompt: { ...prompt, value: e.target.value } })}
            onKeyDown={(e) => e.key === "Enter" && submit()}
            className="h-8"
          />
          <DialogFooter>
            <Button size="sm" variant="ghost" onClick={() => ui.set({ schedulePrompt: null })}>{t("common.cancel")}</Button>
            <Button size="sm" onClick={submit}>{prompt?.mode === "new" ? t("common.create") : t("common.rename")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={ui.confirmDeleteSchedule} onOpenChange={(o) => ui.set({ confirmDeleteSchedule: o })}>
        <DialogContent className="max-w-sm gap-3 p-4">
          <DialogHeader>
            <DialogTitle className="text-sm">{t("dialog.deleteSchedule", { name: schedule?.name ?? "" })}</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">{t("dialog.deleteScheduleHint")}</p>
          <DialogFooter>
            <Button size="sm" variant="ghost" onClick={() => ui.set({ confirmDeleteSchedule: false })}>{t("common.cancel")}</Button>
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
              {t("common.delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ChurchToolsImportDialog
        open={ui.churchToolsOpen}
        onOpenChange={(o) => ui.set({ churchToolsOpen: o })}
      />

      <QuickSearchDialog
        open={ui.quickSearchOpen}
        onOpenChange={(o) => ui.set({ quickSearchOpen: o })}
      />

      <Dialog open={ui.shortcutsOpen} onOpenChange={(o) => ui.set({ shortcutsOpen: o })}>
        <DialogContent className="max-w-md gap-3 p-4">
          <DialogHeader>
            <DialogTitle className="text-sm">{t("dialog.shortcuts")}</DialogTitle>
          </DialogHeader>
          <table className="w-full text-xs">
            <tbody>
              {(lang === "de" ? SHORTCUTS_DE : SHORTCUTS).map(([what, keys]) => (
                <tr key={what} className="border-b border-border last:border-0">
                  <td className="py-1.5">{what}</td>
                  <td className="py-1.5 text-right font-mono text-muted-foreground">{keys}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-[11px] text-muted-foreground">{t("dialog.shortcutsMac")}</p>
        </DialogContent>
      </Dialog>

      <Dialog open={ui.aboutOpen} onOpenChange={(o) => ui.set({ aboutOpen: o })}>
        <DialogContent className="max-w-sm gap-2 p-4">
          <DialogHeader>
            <DialogTitle className="text-sm">Live Lyrics</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">{t("dialog.aboutTagline", { version: APP_VERSION })}</p>
          <p className="text-xs text-muted-foreground">{t("dialog.aboutStorage", { backend: services.storage.backend })}</p>
        </DialogContent>
      </Dialog>
    </>
  );
}

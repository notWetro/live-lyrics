import { useState } from "react";
import { CalendarSync, ChevronDown, Copy, Download, FilePlus, FolderOpen, LayoutTemplate, Pencil, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { useActiveSchedule, useLibrary } from "@/state/library";
import { useT } from "@/lib/i18n";
import { useLive } from "@/state/live";
import { exportActiveSchedule, importScheduleFile } from "@/state/scheduleFiles";
import { useUi } from "@/state/ui";
import { TemplateDialog } from "./TemplateDialog";

export function ScheduleMenu() {
  const { t } = useT();
  const schedule = useActiveSchedule();
  const schedules = useLibrary((s) => s.schedules);
  const lib = useLibrary.getState;
  const ui = useUi.getState;
  const [templateOpen, setTemplateOpen] = useState(false);

  const open = (id: string) => {
    lib().setActiveSchedule(id);
    useLive.getState().selectEntry(null);
  };

  return (
    <>
    <DropdownMenu>
        <DropdownMenuTrigger asChild>
        <Button size="sm" variant="ghost" className="h-6 max-w-48 gap-1 px-1.5 text-xs">
          <span className="truncate">{schedule?.name ?? t("status.noSchedule")}</span>
          <ChevronDown className="h-3 w-3 shrink-0" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuItem onClick={() => ui().set({ schedulePrompt: { mode: "new", value: "" } })}>
          <FilePlus className="h-3.5 w-3.5" /> {t("menu.newSchedule")}
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <FolderOpen className="mr-2 h-3.5 w-3.5" /> {t("schedule.openSchedule")}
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
        <DropdownMenuItem disabled={!schedule} onClick={() => schedule && ui().set({ schedulePrompt: { mode: "rename", value: schedule.name } })}>
          <Pencil className="h-3.5 w-3.5" /> {t("common.rename")}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={!schedule} onClick={() => schedule && lib().duplicateSchedule(schedule.id)}>
          <Copy className="h-3.5 w-3.5" /> {t("menu.duplicate")}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={!schedule} onClick={() => ui().set({ confirmDeleteSchedule: true })} className="text-destructive focus:text-destructive">
          <Trash2 className="h-3.5 w-3.5" /> {t("common.delete")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={!schedule} onClick={() => void exportActiveSchedule()}>
          <Download className="h-3.5 w-3.5" /> {t("schedule.saveToFile")}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => void importScheduleFile()}>
          <Upload className="h-3.5 w-3.5" /> {t("schedule.openFromFile")}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => ui().set({ churchToolsOpen: true })}>
          <CalendarSync className="h-3.5 w-3.5" /> {t("menu.importFromChurchTools")}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={!schedule} onClick={() => setTemplateOpen(true)}>
          <LayoutTemplate className="h-3.5 w-3.5" /> {t("schedule.saveAsTemplate")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-[10px] font-normal text-muted-foreground">{t("schedule.autoSaved")}</DropdownMenuLabel>
      </DropdownMenuContent>
    </DropdownMenu>
      <TemplateDialog open={templateOpen} onOpenChange={setTemplateOpen} seedFromActive />
    </>

  );
}

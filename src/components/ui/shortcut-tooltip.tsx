import { createContext, useContext, type ReactElement, type ReactNode } from "react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "./tooltip";

const TooltipProviderContext = createContext(false);

export function isMacPlatform(): boolean {
  return typeof navigator !== "undefined" && /Mac/i.test(navigator.platform);
}

/** Formats a modifier shortcut label for the current platform ("⌘" on macOS, "Ctrl+" elsewhere). */
export function modKey(): string {
  return isMacPlatform() ? "⌘" : "Ctrl+";
}

/** App-level tooltip provider with a gentle long-hover delay (~650ms) so tooltips never flash unintentionally. */
export function AppTooltipProvider({ children }: { children: ReactNode }) {
  return (
    <TooltipProviderContext.Provider value={true}>
      <TooltipProvider delayDuration={650} skipDelayDuration={250}>
        {children}
      </TooltipProvider>
    </TooltipProviderContext.Provider>
  );
}

/**
 * Wraps any button/control so hovering for ~0.65s reveals a compact desktop tooltip
 * showing the action label and its keyboard shortcut pill.
 */
export function ShortcutTooltip({
  label,
  shortcut,
  side = "bottom",
  children,
}: {
  label: string;
  shortcut?: string | undefined;
  side?: "top" | "bottom" | "left" | "right";
  children: ReactElement;
}) {
  const hasProvider = useContext(TooltipProviderContext);
  const content = (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent
        side={side}
        className="flex items-center gap-2 border border-border bg-popover px-2 py-1 text-[11px] text-popover-foreground shadow-md"
      >
        <span>{label}</span>
        {shortcut && (
          <kbd className="rounded-sm border border-border bg-panel px-1 py-px font-mono text-[10px] text-muted-foreground">
            {shortcut}
          </kbd>
        )}
      </TooltipContent>
    </Tooltip>
  );
  if (hasProvider) return content;
  return (
    <TooltipProvider delayDuration={650} skipDelayDuration={250}>
      {content}
    </TooltipProvider>
  );
}

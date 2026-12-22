import { useCallback } from "react";
import { translate, type I18nKey } from "@/domain/i18n";
import type { UiLanguage } from "@/domain/settings";
import { useLibrary } from "@/state/library";

export function useLanguage(): UiLanguage {
  return useLibrary((s) => s.settings.general.language ?? "en");
}

export function useT() {
  const lang = useLanguage();
  const t = useCallback(
    (key: I18nKey, vars?: Record<string, string | number>) => translate(lang, key, vars),
    [lang],
  );
  return { t, lang };
}

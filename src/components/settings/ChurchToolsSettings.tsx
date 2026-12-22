import { useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { CalendarSync, CheckCircle2, CloudDownload, Eye, EyeOff, Info, LayoutTemplate, Loader2, PlugZap, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { TemplateDialog } from "@/components/schedule/TemplateDialog";
import { collectLocalArrangementNames } from "@/domain/churchtools";
import { useT } from "@/lib/i18n";
import { services } from "@/services";
import { loadBibleIndex, useBibles } from "@/state/bibles";
import {
  isChurchToolsConfigured,
  loadChurchToolsConfig,
  saveChurchToolsConfig,
  testChurchToolsConnection,
  useChurchTools,
} from "@/state/churchtools";
import { useLibrary } from "@/state/library";
import { useUi } from "@/state/ui";

export function ChurchToolsSettings() {
  const { t } = useT();
  const navigate = useNavigate();
  const saved = useChurchTools();
  const bibles = useBibles((s) => s.metas);
  const songsMap = useLibrary((s) => s.songs);
  const revisions = useLibrary((s) => s.revisions);
  const templatesMap = useLibrary((s) => s.templates);
  const templates = useMemo(
    () => Object.values(templatesMap).sort((a, b) => b.updatedAt - a.updatedAt),
    [templatesMap],
  );
  const [baseUrl, setBaseUrl] = useState(saved.baseUrl);
  const [token, setToken] = useState(saved.token);
  const [bibleId, setBibleId] = useState(saved.bibleId);
  const [preferredVersion, setPreferredVersion] = useState(saved.preferredVersion);
  const [autoSectionDividers, setAutoSectionDividers] = useState(saved.autoSectionDividers);
  const [defaultTemplateId, setDefaultTemplateId] = useState(saved.defaultTemplateId);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [showToken, setShowToken] = useState(false);
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const versionNames = useMemo(
    () => collectLocalArrangementNames(Object.values(songsMap), revisions),
    [songsMap, revisions],
  );

  useEffect(() => {
    void loadBibleIndex();
    void loadChurchToolsConfig().then((cfg) => {
      setBaseUrl(cfg.baseUrl);
      setToken(cfg.token);
      setBibleId(cfg.bibleId);
      setPreferredVersion(cfg.preferredVersion);
      setAutoSectionDividers(cfg.autoSectionDividers);
      setDefaultTemplateId(cfg.defaultTemplateId);
    });
  }, []);

  const dirty =
    baseUrl.trim() !== saved.baseUrl
    || token.trim() !== saved.token
    || bibleId !== saved.bibleId
    || preferredVersion.trim() !== saved.preferredVersion;
  const configured = isChurchToolsConfigured({ baseUrl, token });

  const save = async () => {
    await saveChurchToolsConfig({ baseUrl, token, bibleId, preferredVersion });
    setStatus({ kind: "ok", text: "ChurchTools settings saved locally." });
  };

  const testConnection = async () => {
    setTesting(true);
    setStatus(null);
    try {
      await saveChurchToolsConfig({ baseUrl, token, bibleId, preferredVersion });
      const who = await testChurchToolsConnection(baseUrl, token);
      const displayName = [who.firstName, who.lastName].filter(Boolean).join(" ") || `User #${who.id}`;
      setStatus({ kind: "ok", text: `Connected as ${displayName}.` });
    } catch (e) {
      setStatus({ kind: "error", text: e instanceof Error ? e.message : String(e) });
    } finally {
      setTesting(false);
    }
  };

  const clearCredentials = async () => {
    setBaseUrl("");
    setToken("");
    setBibleId("");
    setPreferredVersion("");
    await saveChurchToolsConfig({ baseUrl: "", token: "", bibleId: "", preferredVersion: "" });
    setStatus(null);
  };

  return (
    <section aria-label="ChurchTools integration" className="max-w-lg space-y-4 text-xs">
      <div className="space-y-1">
        <div className="text-sm font-semibold">ChurchTools</div>
        <p className="text-muted-foreground">
          Optionally import upcoming service agendas, songs, Bible passages, and event presentations from your ChurchTools instance into a local offline schedule.
        </p>
      </div>

      {!services.churchTools.native && (
        <p className="flex gap-2 border border-border bg-muted/40 p-2 text-[11px] text-muted-foreground">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            In browser preview, most ChurchTools servers block direct API requests via CORS. Use the installed desktop app for direct ChurchTools syncing.
          </span>
        </p>
      )}

      <div className="space-y-4">
        <div className="space-y-2.5">
          <div className="border-b border-border pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            {t("settings.ctConnection")}
          </div>
          <div className="grid grid-cols-[180px_minmax(0,1fr)] items-center gap-3">
            <Label htmlFor="ct-url" className="text-xs text-muted-foreground">ChurchTools URL</Label>
            <Input
              id="ct-url"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://mychurch.church.tools"
              className="h-8 text-xs"
            />
          </div>

          <div className="grid grid-cols-[180px_minmax(0,1fr)] items-center gap-3">
            <Label htmlFor="ct-token" className="text-xs text-muted-foreground">Login token</Label>
            <div className="flex gap-1.5">
              <Input
                id="ct-token"
                type={showToken ? "text" : "password"}
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Personal ChurchTools Login Token"
                className="h-8 flex-1 font-mono text-xs"
              />
              <Button
                type="button"
                size="icon"
                variant="outline"
                className="h-8 w-8 shrink-0"
                onClick={() => setShowToken((v) => !v)}
                aria-label={showToken ? "Hide login token" : "Show login token"}
              >
                {showToken ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </Button>
            </div>
          </div>
        </div>

        <div className="space-y-2.5">
          <div className="border-b border-border pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            {t("settings.ctDefaults")}
          </div>
          <div className="grid grid-cols-[180px_minmax(0,1fr)] items-center gap-3">
            <Label className="text-xs text-muted-foreground">Default offline Bible</Label>
            <Select
              value={bibleId || "__auto"}
              onValueChange={(v) => {
                const nextId = v === "__auto" ? "" : v;
                setBibleId(nextId);
                void saveChurchToolsConfig({ bibleId: nextId });
              }}
            >
              <SelectTrigger className="h-8 w-full text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__auto">
                  {bibles[0] ? `Automatic (${bibles[0].name})` : "None installed yet"}
                </SelectItem>
                {bibles.map((b) => (
                  <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-[180px_minmax(0,1fr)] items-center gap-3">
            <Label className="text-xs text-muted-foreground">Preferred song version</Label>
            <Select
              value={preferredVersion || "__default"}
              onValueChange={(v) => {
                const next = v === "__default" ? "" : v;
                setPreferredVersion(next);
                void saveChurchToolsConfig({ preferredVersion: next });
              }}
            >
              <SelectTrigger className="h-8 w-full text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__default">Default (match ChurchTools arrangement)</SelectItem>
                {preferredVersion && !versionNames.some((n) => n.toLowerCase() === preferredVersion.toLowerCase()) && (
                  <SelectItem value={preferredVersion}>{preferredVersion}</SelectItem>
                )}
                {versionNames.map((name) => (
                  <SelectItem key={name} value={name}>{name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-[180px_minmax(0,1fr)] items-center gap-3">
            <Label htmlFor="ct-auto-sections" className="text-xs text-muted-foreground">Auto section dividers</Label>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-muted-foreground">Import ChurchTools agenda headers as colored section dividers</span>
              <Switch
                id="ct-auto-sections"
                checked={autoSectionDividers}
                onCheckedChange={(v) => {
                  setAutoSectionDividers(v);
                  void saveChurchToolsConfig({ autoSectionDividers: v });
                }}
                aria-label="Automatic section dividers on ChurchTools import"
              />
            </div>
          </div>

          <div className="grid grid-cols-[180px_minmax(0,1fr)] items-center gap-3">
            <Label className="text-xs text-muted-foreground">Default template</Label>
            <div className="flex items-center gap-1.5">
              <Select
                value={defaultTemplateId && templatesMap[defaultTemplateId] ? defaultTemplateId : "__none"}
                onValueChange={(v) => {
                  const next = v === "__none" ? "" : v;
                  setDefaultTemplateId(next);
                  void saveChurchToolsConfig({ defaultTemplateId: next });
                }}
              >
                <SelectTrigger className="h-8 flex-1 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none">None (ChurchTools agenda only)</SelectItem>
                  {templates.map((tpl) => (
                    <SelectItem key={tpl.id} value={tpl.id}>{tpl.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 shrink-0 gap-1 px-2 text-xs"
                onClick={() => setTemplatesOpen(true)}
              >
                <LayoutTemplate className="h-3.5 w-3.5" /> Manage…
              </Button>
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Button type="button" size="sm" variant="outline" disabled={!configured || testing} onClick={() => void testConnection()} className="gap-1.5">
          {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PlugZap className="h-3.5 w-3.5" />}
          {t("settings.ctTest")}
        </Button>
        {dirty && (
          <Button type="button" size="sm" onClick={() => void save()}>
            {t("common.save")}
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          disabled={!configured}
          onClick={async () => {
            if (dirty) await saveChurchToolsConfig({ baseUrl, token, bibleId, preferredVersion });
            useUi.getState().set({ churchToolsOpen: true });
          }}
          className="gap-1.5"
        >
          <CalendarSync className="h-3.5 w-3.5" />
          {t("settings.ctImportEvent")}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!configured}
          onClick={async () => {
            if (dirty) await saveChurchToolsConfig({ baseUrl, token, bibleId, preferredVersion });
            void navigate({ to: "/import", search: { source: "churchtools" } });
          }}
          className="gap-1.5"
        >
          <CloudDownload className="h-3.5 w-3.5" />
          {t("settings.ctImportSongs")}
        </Button>
        {(saved.baseUrl || saved.token) && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => void clearCredentials()}
            className="ml-auto gap-1 text-destructive hover:text-destructive"
          >
            <Trash2 className="h-3.5 w-3.5" /> Clear
          </Button>
        )}
      </div>

      {status && (
        <p
          role={status.kind === "error" ? "alert" : "status"}
          className={
            status.kind === "ok"
              ? "flex items-center gap-1.5 border border-emerald-500/40 bg-emerald-500/10 p-2 text-[11px] text-emerald-700 dark:text-emerald-300"
              : "border border-destructive/40 bg-destructive/10 p-2 text-[11px] text-destructive"
          }
        >
          {status.kind === "ok" && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
          <span>{status.text}</span>
        </p>
      )}

      <p className="flex gap-2 border border-border bg-muted/40 p-2 text-[11px] text-muted-foreground">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>
          Create a personal Login Token in ChurchTools under <strong>Profile → Permissions / Login Token</strong>. Your token is stored only on this computer and is never included in schedule exports or Stage Wi-Fi frames. Once imported, the schedule works 100% offline.
        </span>
      </p>
      <TemplateDialog
        open={templatesOpen}
        onOpenChange={setTemplatesOpen}
        onSaved={(id) => {
          setDefaultTemplateId(id);
          void saveChurchToolsConfig({ defaultTemplateId: id });
        }}
      />
    </section>
  );
}

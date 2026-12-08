import { useEffect, useState, type ReactNode } from "react";
import { Info } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PanelHeader } from "@/components/app/AppShell";
import { AudienceSlide } from "@/components/output/AudienceSlide";
import { ScaledCanvas } from "@/components/output/ScaledCanvas";
import { StageView } from "@/components/output/StageView";
import { FONT_OPTIONS, resolveAudienceStyle, type Settings } from "@/domain/settings";
import { services, type DisplayInfo } from "@/services";
import { useLibrary } from "@/state/library";
import { useFrames } from "@/state/presentation";

type Section = keyof Settings;
function useSet() {
  const update = useLibrary((s) => s.updateSettings);
  return <K extends Section>(section: K, patch: Partial<Settings[K]>) => update((s) => ({ ...s, [section]: { ...s[section], ...patch } }));
}

export function SettingsView() {
  const settings = useLibrary((s) => s.settings);
  const set = useSet();
  const frames = useFrames();
  const sampleText = "Amazing grace! How sweet the sound\nThat saved a wretch like me!";
  const { general: g, audience: a, stage: st, displays: d } = settings;

  return (
    <div className="flex h-full flex-col">
      <PanelHeader title="Settings" />
      <Tabs defaultValue="general" className="grid min-h-0 flex-1 grid-cols-[200px_minmax(0,1fr)_480px] gap-0">
        <TabsList className="flex h-full flex-col items-stretch justify-start rounded-none border-r border-border bg-panel p-1">
          {["general", "audience", "stage", "displays"].map((t) => (
            <TabsTrigger key={t} value={t} className="justify-start rounded-sm capitalize">{t === "audience" ? "Audience display" : t === "stage" ? "Stage display" : t}</TabsTrigger>
          ))}
        </TabsList>
        <div className="min-h-0 overflow-y-auto p-4">
          <TabsContent value="general" className="mt-0 max-w-lg space-y-3">
            <Row label="Application theme">
              <Choice value={g.theme} onChange={(v) => set("general", { theme: v as "dark" | "light" })} options={[{ value: "dark", label: "Dark" }, { value: "light", label: "Light" }]} />
            </Row>
            <Row label="Default font"><Choice value={g.fontFamily} onChange={(v) => set("general", { fontFamily: v })} options={FONT_OPTIONS} /></Row>
            <Row label="Default font size"><Num value={g.fontSize} onChange={(v) => set("general", { fontSize: v })} /></Row>
            <Row label="Default slide background"><Color value={g.background} onChange={(v) => set("general", { background: v })} /></Row>
            <Row label="Default text color"><Color value={g.textColor} onChange={(v) => set("general", { textColor: v })} /></Row>
          </TabsContent>
          <TabsContent value="audience" className="mt-0 max-w-lg space-y-3">
            <Row label="Font family">
              <Choice value={a.fontFamily || "__default"} onChange={(v) => set("audience", { fontFamily: v === "__default" ? "" : v })} options={[{ value: "__default", label: "Use default" }, ...FONT_OPTIONS]} />
            </Row>
            <Row label="Font size (max)"><Num value={a.fontSize} onChange={(v) => set("audience", { fontSize: v })} /></Row>
            <Row label="Text alignment">
              <Choice value={a.align} onChange={(v) => set("audience", { align: v as "left" | "center" | "right" })} options={[{ value: "left", label: "Left" }, { value: "center", label: "Center" }, { value: "right", label: "Right" }]} />
            </Row>
            <Row label="Text position">
              <Choice value={a.position ?? "middle"} onChange={(v) => set("audience", { position: v as "top" | "middle" | "bottom" })} options={[{ value: "top", label: "Top" }, { value: "middle", label: "Middle" }, { value: "bottom", label: "Bottom" }]} />
            </Row>
            <Row label="Background color"><Color value={a.background || g.background} onChange={(v) => set("audience", { background: v })} /></Row>
            <Row label="Text color"><Color value={a.textColor || g.textColor} onChange={(v) => set("audience", { textColor: v })} /></Row>
            <Row label="Automatic font scaling"><Switch checked={a.autoScale} onCheckedChange={(v) => set("audience", { autoScale: v })} aria-label="Automatic font scaling" /></Row>
            <Row label="Show chords"><Switch checked={a.showChords} onCheckedChange={(v) => set("audience", { showChords: v })} aria-label="Show chords on audience display" /></Row>
            <Row label="Show key & BPM"><Switch checked={a.showMusicInfo} onCheckedChange={(v) => set("audience", { showMusicInfo: v })} aria-label="Show key and BPM on audience display" /></Row>
            <Row label="Display resolution">
              <Choice value={a.resolution} onChange={(v) => set("audience", { resolution: v })} options={["1920x1080", "1280x720", "3840x2160"].map((r) => ({ value: r, label: r }))} />
            </Row>
            <Hint>Slides are laid out on a 16:9 canvas and scaled to the output; resolution is applied to native output windows in the desktop build.</Hint>
          </TabsContent>
          <TabsContent value="stage" className="mt-0 max-w-lg space-y-3">
            <Row label="Layout">
              <Choice value={st.layout} onChange={(v) => set("stage", { layout: v as "split" | "stacked" })} options={[{ value: "split", label: "Current | Next (side by side)" }, { value: "stacked", label: "Current over next" }]} />
            </Row>
            {([
              ["showCurrent", "Current slide"],
              ["showNext", "Next slide"],
              ["showNextFirstLine", "Next slide first line"],
              ["showChords", "Chords"],
              ["showInfo", "Song title & information"],
              ["showNotes", "Musician notes"],
              ["showMusicInfo", "Key & BPM"],
            ] as const).map(([k, label]) => (
              <Row key={k} label={label}><Switch checked={st[k]} onCheckedChange={(v) => set("stage", { [k]: v })} aria-label={label} /></Row>
            ))}
            <Row label="Background"><Color value={st.background} onChange={(v) => set("stage", { background: v })} /></Row>
            <Row label="Text color"><Color value={st.textColor} onChange={(v) => set("stage", { textColor: v })} /></Row>
            <Row label="Accent color"><Color value={st.accentColor} onChange={(v) => set("stage", { accentColor: v })} /></Row>
          </TabsContent>
          <TabsContent value="displays" className="mt-0 max-w-lg space-y-3">
            <DisplaysTab displays={d} onChange={(p) => set("displays", p)} />
          </TabsContent>
        </div>
        <div className="space-y-3 border-l border-border bg-panel p-3">
          <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Audience preview</div>
          <ScaledCanvas className="aspect-video w-full border border-border">
            <AudienceSlide slide={frames.audience.slide ?? { text: sampleText }} style={resolveAudienceStyle(settings)} music={frames.audience.key ? frames.audience : { key: "G", bpm: 76 }} />
          </ScaledCanvas>
          <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Stage preview</div>
          <ScaledCanvas className="aspect-video w-full border border-border">
            <StageView frame={frames.stage} />
          </ScaledCanvas>
        </div>
      </Tabs>
    </div>
  );
}

function DisplaysTab({ displays, onChange }: { displays: Settings["displays"]; onChange: (p: Partial<Settings["displays"]>) => void }) {
  const [list, setList] = useState<DisplayInfo[]>([]);
  const native = services.displays.native;
  useEffect(() => {
    void services.displays.listDisplays().then(setList).catch(() => setList([]));
  }, []);
  const opts = [{ value: "__none", label: "Not assigned" }, ...list.map((x) => ({ value: x.id, label: `${x.label} — ${x.width}×${x.height}` }))];
  return (
    <>
      {!native && (
        <Hint>
          Running in a browser: only the current screen can be seen and output windows open as normal browser windows you drag to a monitor yourself.
          Real monitor detection and placement come with the desktop build (see docs/TAURI.md).
        </Hint>
      )}
      <div className="border border-border">
        <div className="bg-panel-header px-2 py-1 text-[11px] uppercase tracking-wide text-muted-foreground">Detected monitors</div>
        {list.map((x) => (
          <div key={x.id} className="flex justify-between border-t border-border px-2 py-1.5 text-xs">
            <span>{x.label}{x.primary ? " (primary)" : ""}</span>
            <span className="tabular-nums text-muted-foreground">{x.width}×{x.height}</span>
          </div>
        ))}
      </div>
      <Row label="Audience output"><Choice value={displays.audienceDisplayId || "__none"} onChange={(v) => onChange({ audienceDisplayId: v === "__none" ? "" : v })} options={opts} /></Row>
      <Row label="Stage output"><Choice value={displays.stageDisplayId || "__none"} onChange={(v) => onChange({ stageDisplayId: v === "__none" ? "" : v })} options={opts} /></Row>
      <Row label="Open outputs fullscreen"><Switch checked={displays.fullscreen} onCheckedChange={(v) => onChange({ fullscreen: v })} aria-label="Open outputs fullscreen" /></Row>
      <Hint>Turn individual outputs on or off from the Live panel in the workspace.</Hint>
    </>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[180px_minmax(0,1fr)] items-center gap-3">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <div className="flex justify-start">{children}</div>
    </div>
  );
}
function Choice({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="h-8 w-64 text-xs"><SelectValue /></SelectTrigger>
      <SelectContent>{options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
    </Select>
  );
}
function Num({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return <Input type="number" min={16} max={240} value={value} onChange={(e) => onChange(Math.min(240, Math.max(16, Number(e.target.value) || 16)))} className="h-8 w-24" />;
}
function Color({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center gap-2">
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="h-8 w-10 cursor-pointer border border-border bg-transparent" />
      <span className="font-mono text-[11px] text-muted-foreground">{value}</span>
    </div>
  );
}
function Hint({ children }: { children: ReactNode }) {
  return (
    <p className="flex gap-2 border border-border bg-muted/40 p-2 text-[11px] text-muted-foreground">
      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

import { useEffect, useState } from "react";
import { Check, Copy, QrCode } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { QrSvg } from "@/components/output/QrOverlayView";
import { validStagePort } from "@/domain/stageWifi";
import { services } from "@/services";
import { resolvedStageAddress, stageWifiQrPayload, useStageWifi } from "@/state/stageWifi";

export function StageWifiSettings({ port, onPort }: { port: number; onPort: (port: number) => void }) {
  const { status, token, selectedAddress, projectQr, busy, error, start, stop, refresh, setRemoteControl, setSelectedAddress, toggleProjectQr } = useStageWifi();
  const [portText, setPortText] = useState(String(port));
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setPortText(String(port));
  }, [port]);

  const selected = resolvedStageAddress({ status, selectedAddress });
  const qrPayload = stageWifiQrPayload({ status, token, selectedAddress });
  const parsedPort = Number(portText);
  const portValid = portText.trim() !== "" && validStagePort(parsedPort);

  useEffect(() => {
    if (!services.stageWifi.native) return;
    void refresh();
    const timer = setInterval(() => { void refresh(); }, 2000);
    return () => clearInterval(timer);
  }, [refresh]);

  const copyLink = async () => {
    if (!qrPayload) return;
    try {
      await navigator.clipboard.writeText(qrPayload.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch { /* Clipboard unavailable in restricted contexts. */ }
  };

  return (
    <section aria-label="Stage Wi-Fi server" className="space-y-3 text-xs">
      <div className="border-b border-border pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        Stage over Wi-Fi
      </div>
      <div className="grid grid-cols-[180px_minmax(0,1fr)] items-center gap-3">
        <label htmlFor="stage-wifi-enabled" className="text-xs text-muted-foreground">Enable Stage Wi-Fi server</label>
        <div className="flex justify-start">
          <Switch
            id="stage-wifi-enabled"
            aria-label="Enable Stage Wi-Fi server"
            checked={status.running}
            disabled={!services.stageWifi.native || busy}
            onCheckedChange={(v) => {
              if (v) {
                const targetPort = portValid ? parsedPort : port;
                if (portValid && parsedPort !== port) onPort(parsedPort);
                void start(targetPort);
              } else {
                void stop();
              }
            }}
          />
        </div>
      </div>
      <div className="grid grid-cols-[180px_minmax(0,1fr)] items-center gap-3">
        <label htmlFor="stage-wifi-port" className="text-xs text-muted-foreground">Port</label>
        <div className="flex items-center gap-2">
          <Input
            id="stage-wifi-port"
            type="number"
            min={1024}
            max={65535}
            value={portText}
            disabled={status.running || busy}
            onChange={(e) => {
              const raw = e.target.value;
              setPortText(raw);
              const n = Number(raw);
              if (raw.trim() !== "" && validStagePort(n)) onPort(n);
            }}
            onBlur={() => {
              if (!portValid) setPortText(String(port));
            }}
            className="h-8 w-24"
          />
          {!portValid && <span className="text-[11px] text-destructive">1024–65535</span>}
        </div>
      </div>
      {!services.stageWifi.native && (
        <p className="border border-border bg-muted/40 p-2 text-muted-foreground">
          The Wi-Fi server runs in the installed desktop app, not in this browser preview. You can preview the tablet layout here.
        </p>
      )}
      <Button size="sm" variant="outline" onClick={() => { void services.windows.openStagePreview(); }}>
        Preview tablet view
      </Button>
      {error && <p role="alert" className="text-destructive">{error}</p>}
      {status.running && (
        <>
          <p role="status">Running · {status.clients} {status.clients === 1 ? "device" : "devices"} connected</p>
          <div className="flex items-center justify-between gap-3 border border-border bg-background/60 p-2">
            <div>
              <label htmlFor="stage-wifi-remote-control" className="font-medium">Allow remote slide control</label>
              <p className="text-[11px] text-muted-foreground">
                Lets paired tablets step to the next or previous slide (clicker mode). Turns off when the server stops.
              </p>
            </div>
            <Switch
              id="stage-wifi-remote-control"
              aria-label="Allow remote slide control"
              checked={status.remoteControl}
              disabled={busy}
              onCheckedChange={(v) => { void setRemoteControl(v); }}
            />
          </div>
          {status.addresses.length > 1 && (
            <label className="flex flex-col gap-1">
              Network address
              <select
                aria-label="Network address"
                value={selected}
                onChange={(e) => setSelectedAddress(e.target.value)}
                className="border border-border bg-background p-2"
              >
                {status.addresses.map((ip) => <option key={ip}>{ip}</option>)}
              </select>
            </label>
          )}
          {qrPayload ? (
            <>
              <p className="text-muted-foreground">
                Scan with the iPad camera, or open this pairing link on a device connected to the same network.
              </p>
              <div className="flex items-center gap-1.5">
                <input
                  aria-label="Stage pairing link"
                  readOnly
                  value={qrPayload.url}
                  className="min-w-0 flex-1 select-text border border-border bg-background p-2 font-mono text-[11px]"
                  onFocus={(e) => e.target.select()}
                />
                <Button type="button" size="sm" variant="outline" className="h-8 shrink-0 gap-1 px-2 text-xs" onClick={() => void copyLink()}>
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? "Copied" : "Copy"}
                </Button>
              </div>
              <div className="inline-block border border-border bg-white p-2">
                <QrSvg url={qrPayload.url} size={200} />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={projectQr.stage ? "default" : "outline"}
                  aria-pressed={projectQr.stage}
                  className="gap-1.5"
                  onClick={() => toggleProjectQr("stage")}
                >
                  <QrCode className="h-3.5 w-3.5" />
                  {projectQr.stage ? "Hide QR on Stage" : "Show QR on Stage"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={projectQr.audience ? "default" : "outline"}
                  aria-pressed={projectQr.audience}
                  className="gap-1.5"
                  onClick={() => toggleProjectQr("audience")}
                >
                  <QrCode className="h-3.5 w-3.5" />
                  {projectQr.audience ? "Hide QR on Audience" : "Show QR on Audience"}
                </Button>
              </div>
              <p className="text-muted-foreground">
                Tip: press <kbd className="border border-border px-1 font-mono text-[10px]">Q</kbd> (Stage) or{" "}
                <kbd className="border border-border px-1 font-mono text-[10px]">Shift+Q</kbd> (Audience) to briefly project the QR code, or{" "}
                <kbd className="border border-border px-1 font-mono text-[10px]">Esc</kbd> to hide it.
              </p>
              <p className="text-muted-foreground">
                Anyone with this link can read the current stage content. Use a trusted private network. Turn the server off and on to invalidate old pairing links.
              </p>
            </>
          ) : (
            <p>No local IPv4 address found. Connect this computer to your local network.</p>
          )}
        </>
      )}
      <p className="text-muted-foreground">
        No internet needed. Devices are read-only unless remote slide control is turned on. The stage monitor can stay off; Stage Black and Clear still apply. Allow Live Lyrics through the firewall on your private network. Guest Wi-Fi may block connections between devices.
      </p>
    </section>
  );
}

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { services } from "@/services";
import { stageJoinUrl } from "@/domain/stageWifi";
import { useStageWifi } from "@/state/stageWifi";

export function StageWifiSettings({ port, onPort }: { port: number; onPort: (port: number) => void }) {
  const { status, token, busy, error, start, stop, refresh } = useStageWifi();
  const [address, setAddress] = useState("");
  const [qr, setQr] = useState("");
  const selected = status.addresses.includes(address) ? address : status.addresses[0] ?? "";
  const url = status.running && token && selected ? stageJoinUrl(selected, status.port, token) : "";
  useEffect(() => {
    if (!services.stageWifi.native) return;
    void refresh();
    const timer = setInterval(() => { void refresh(); }, 2000);
    return () => clearInterval(timer);
  }, [refresh]);
  useEffect(() => {
    let active = true;
    setQr("");
    if (url) void QRCode.toDataURL(url, { width: 200, margin: 2 }).then((data) => { if (active) setQr(data); });
    return () => { active = false; };
  }, [url]);
  return (
    <section aria-label="Stage Wi-Fi server" className="space-y-3 border-t border-border pt-4 text-xs">
      <div className="font-semibold">Stage over Wi-Fi</div>
      <div className="flex items-center justify-between gap-3">
        <label htmlFor="stage-wifi-enabled">Enable Stage Wi-Fi server</label>
        <Switch id="stage-wifi-enabled" aria-label="Enable Stage Wi-Fi server" checked={status.running} disabled={!services.stageWifi.native || busy} onCheckedChange={(v) => { void (v ? start(port) : stop()); }} />
      </div>
      <div className="flex items-center gap-3"><label htmlFor="stage-wifi-port">Port</label><Input id="stage-wifi-port" type="number" min={1024} max={65535} value={port} disabled={status.running || busy} onChange={(e) => onPort(Number(e.target.value))} className="h-8 w-24" /></div>
      {!services.stageWifi.native && <p className="border border-border bg-muted/40 p-2 text-muted-foreground">The Wi-Fi server runs in the installed desktop app, not in this browser preview. You can preview the tablet layout here.</p>}
      <Button size="sm" variant="outline" onClick={() => { void services.windows.openStagePreview(); }}>Preview tablet view</Button>
      {error && <p role="alert" className="text-destructive">{error}</p>}
      {status.running && <>
        <p role="status">Running · {status.clients} {status.clients === 1 ? "device" : "devices"} connected</p>
        {status.addresses.length > 1 && <label className="flex flex-col gap-1">Network address<select aria-label="Network address" value={selected} onChange={(e) => setAddress(e.target.value)} className="border border-border bg-background p-2">{status.addresses.map((ip) => <option key={ip}>{ip}</option>)}</select></label>}
        {url ? <>
          <p className="text-muted-foreground">Scan with the iPad camera, or open this pairing link on a device connected to the same network.</p>
          <input aria-label="Stage pairing link" readOnly value={url} className="w-full select-text border border-border bg-background p-2 font-mono text-[11px]" onFocus={(e) => e.target.select()} />
          {qr && <img src={qr} alt="Stage Wi-Fi pairing QR code" width={200} height={200} />}
          <p className="text-muted-foreground">Anyone with this link can read the current stage content. Use a trusted private network. Turn the server off and on to invalidate old pairing links.</p>
        </> : <p>No local IPv4 address found. Connect this computer to your local network.</p>}
      </>}
      <p className="text-muted-foreground">No internet needed. Devices can only watch, not change slides. The stage monitor can stay off; Stage Black and Clear still apply. Allow Live Lyrics through the firewall on your private network. Guest Wi-Fi may block connections between devices.</p>
    </section>
  );
}

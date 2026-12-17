import { createFileRoute } from "@tanstack/react-router";
import { RemoteStage } from "@/components/output/RemoteStage";
import { getOutputBus } from "@/services";
import { remoteStageFrame } from "@/domain/stageWifi";
import type { RemoteConnection } from "@/services/remoteStage";
import { useLibrary } from "@/state/library";
import "@/components/output/remote-stage.css";

export const Route = createFileRoute("/remote/stage")({
  ssr: false,
  head: () => ({ meta: [
    { title: "Stage Wi-Fi preview — Live Lyrics" },
    { name: "description", content: "Read-only stage view for musicians on a local network." },
    { property: "og:title", content: "Stage view — Live Lyrics" },
    { property: "og:description", content: "Read-only stage view for musicians." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  component: StagePreview,
});

function previewConnection(callbacks: RemoteConnection) {
  callbacks.status("Browser preview");
  const bus = getOutputBus();
  const off = bus.subscribe((m) => {
    const timeFormat = useLibrary.getState().settings.general.timeFormat ?? "24h";
    if (m.type === "frame" && m.frame.kind === "stage") callbacks.frame(remoteStageFrame(m.frame, timeFormat, new Date()));
  });
  bus.post({ type: "hello", kind: "stage" });
  // Do not send a closed message: this device is not a physical stage output.
  return off;
}
function StagePreview() { return <RemoteStage connect={previewConnection} />; }

import { createFileRoute, notFound } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { LivestreamSlide } from "@/components/output/LivestreamSlide";
import { DEFAULT_SETTINGS } from "@/domain/settings";
import { AudienceSlide } from "@/components/output/AudienceSlide";
import { ScaledCanvas } from "@/components/output/ScaledCanvas";
import { StageView } from "@/components/output/StageView";
import { livestreamBackground, visibleSlide, type OutputFrame } from "@/domain/output";
import { OUTPUT_KINDS, type OutputKind } from "@/domain/types";
import { getOutputBus, services } from "@/services";
import { preloadPresentation, preloadScheduleDecks } from "@/state/presentations";

export const Route = createFileRoute("/output/$kind")({
  ssr: false,
  beforeLoad: ({ params }) => {
    if (!OUTPUT_KINDS.includes(params.kind as OutputKind)) throw notFound();
  },
  head: ({ params }) => ({
    meta: [
      { title: `${params.kind === "stage" ? "Stage" : params.kind === "livestream" ? "Livestream" : "Audience"} output — Live Lyrics` },
      { name: "description", content: "Live Lyrics presentation output." },
      { property: "og:title", content: "Live Lyrics output" },
      { property: "og:description", content: "Live Lyrics presentation output." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: OutputPage,
});

function OutputPage() {
  const { kind } = Route.useParams();
  const [frame, setFrame] = useState<OutputFrame | null>(null);
  useEffect(() => {
    const bus = getOutputBus();
    const off = bus.subscribe((m) => {
      if (m.type === "frame" && m.frame.kind === kind) setFrame(m.frame);
      else if (m.type === "preload" && kind !== "livestream") void preloadScheduleDecks(m.decks);
    });
    bus.post({ type: "hello", kind: kind as OutputKind });
    const onUnload = () => bus.post({ type: "closed", kind: kind as OutputKind });
    window.addEventListener("beforeunload", onUnload);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      off();
    };
  }, [kind]);

  const slidePres = frame?.slide?.presentation ?? null;
  const nextPres = frame?.next?.presentation ?? null;
  const slideCount = frame?.slideCount ?? 0;
  useEffect(() => {
    if (kind === "livestream") return;
    if (slidePres) {
      void preloadPresentation(slidePres.id, slidePres.page, {
        ...(slideCount > 0 ? { pageCount: slideCount } : {}),
        decode: true,
      });
    }
    if (nextPres && nextPres.id !== slidePres?.id) {
      void preloadPresentation(nextPres.id, nextPres.page, { decode: true });
    }
  }, [kind, slidePres?.id, slidePres?.page, nextPres?.id, nextPres?.page, slideCount]);

  const toggleFullscreen = () => {
    void services.windows.toggleFullscreen();
  };

  return (
    <div data-output-kind={kind} className="h-screen w-screen cursor-none overflow-hidden" style={{ background: kind === "livestream" ? livestreamBackground(frame?.livestream.background ?? "transparent") : "#000" }} onDoubleClick={toggleFullscreen} title="Double-click for fullscreen">
      <ScaledCanvas className="h-full w-full">
        {kind === "livestream" ? (
          <LivestreamSlide
            slide={frame ? visibleSlide(frame) : null}
            title={frame?.title ?? ""}
            style={frame?.livestream ?? DEFAULT_SETTINGS.livestream}
            animate
            fadeEnabled={frame?.audience.fadeEnabled ?? false}
            fadeDurationMs={frame?.audience.fadeDurationMs ?? 200}
          />
        ) : !frame ? (
          <div style={{ width: 1920, height: 1080, background: "#000" }} />
        ) : kind === "stage" ? (
          <StageView frame={frame} />
        ) : (
          <AudienceSlide
            slide={visibleSlide(frame)}
            title={frame.title}
            next={frame.next}
            style={frame.audience}
            black={!frame.enabled || frame.black}
            music={frame}
            qrOverlay={frame.enabled ? frame.qrOverlay : null}
            animate
          />
        )}
      </ScaledCanvas>
    </div>
  );
}

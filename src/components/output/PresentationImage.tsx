import { useEffect, useRef, useState, type CSSProperties } from "react";
import { usePresentationPageUrl } from "@/state/presentations";

interface Layer {
  key: string;
  src: string;
}

const LAYER_STYLE: CSSProperties = {
  position: "absolute",
  inset: 0,
  display: "block",
  width: "100%",
  height: "100%",
  objectFit: "contain",
  background: "#000",
};

/**
 * Shows one locally stored presentation page, letterboxed inside whatever box it is given.
 * Double-buffers slide transitions: holds the current frame on top until the next page is loaded
 * and decoded into its DOM `<img>`, then promotes that exact element to eliminate black flicker.
 */
export function PresentationImage({
  presentation,
  style,
}: {
  presentation: { id: string; page: number };
  style?: CSSProperties;
}) {
  const targetKey = `${presentation.id}:${presentation.page}`;
  const targetSrc = usePresentationPageUrl(presentation);

  const [displayed, setDisplayed] = useState<Layer | null>(() =>
    targetSrc ? { key: targetKey, src: targetSrc } : null,
  );

  const incoming: Layer | null =
    targetSrc && (!displayed || displayed.key !== targetKey || displayed.src !== targetSrc)
      ? { key: targetKey, src: targetSrc }
      : null;

  const incomingRef = useRef<HTMLImageElement | null>(null);
  const incomingKey = incoming?.key ?? null;
  const incomingSrc = incoming?.src ?? null;

  useEffect(() => {
    if (!incomingKey || !incomingSrc) return;
    const nextLayer: Layer = { key: incomingKey, src: incomingSrc };
    const el = incomingRef.current;
    let cancelled = false;
    const commit = () => {
      if (!cancelled) setDisplayed(nextLayer);
    };
    if (!el || typeof el.decode !== "function") {
      commit();
      return () => {
        cancelled = true;
      };
    }
    void el.decode().then(commit, commit);
    return () => {
      cancelled = true;
    };
  }, [incomingKey, incomingSrc]);

  const layers: Array<Layer & { top: boolean }> = [];
  if (displayed) layers.push({ ...displayed, top: true });
  if (incoming) layers.push({ ...incoming, top: false });

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        background: "#000",
        overflow: "hidden",
        ...style,
      }}
    >
      {layers.map((layer) => (
        <img
          key={`${layer.key}|${layer.src}`}
          ref={layer.top ? undefined : incomingRef}
          src={layer.src}
          alt=""
          draggable={false}
          decoding="sync"
          style={{ ...LAYER_STYLE, zIndex: layer.top ? 1 : 0 }}
        />
      ))}
    </div>
  );
}

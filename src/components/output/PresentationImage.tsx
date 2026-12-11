import type { CSSProperties } from "react";
import { usePresentationPage } from "@/state/presentations";

/** Shows one locally stored PDF page, letterboxed inside whatever box it is given. */
export function PresentationImage({
  presentation,
  style,
}: {
  presentation: { id: string; page: number };
  style?: CSSProperties;
}) {
  const data = usePresentationPage(presentation);
  if (!data) {
    return <div style={{ width: "100%", height: "100%", background: "#000", ...style }} />;
  }
  return (
    <img
      src={data}
      alt=""
      draggable={false}
      style={{
        display: "block",
        width: "100%",
        height: "100%",
        objectFit: "contain",
        background: "#000",
        ...style,
      }}
    />
  );
}

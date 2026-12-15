import { fitFontSize } from "@/domain/fit";
import { audienceLabels, livestreamBackground, livestreamContent } from "@/domain/output";
import type { Settings } from "@/domain/settings";
import type { PresentSlide } from "@/domain/types";

/** Text-only overlay. Clear/black removes text, never the configured key/alpha background. */
export function LivestreamSlide({ slide, title = "", style, hidden = false }: {
  slide: PresentSlide | null;
  title?: string;
  style: Settings["livestream"];
  hidden?: boolean;
}) {
  const content = livestreamContent(hidden ? null : slide);
  const labels = audienceLabels(content, title, style);
  const height = Math.min(900, Math.max(120, style.boxHeight));
  const margin = Math.min(200, Math.max(0, style.margin));
  const labelHeight = (labels.title ? 50 : 0) + (labels.section ? 40 : 0);
  const size = content ? fitFontSize(content.text, style.fontSize, 1920 - margin * 2, height - labelHeight) : style.fontSize;
  const top = style.position === "top" ? margin : style.position === "middle" ? (1080 - height) / 2 : 1080 - margin - height;
  return (
    <div data-testid="livestream-canvas" style={{ position: "relative", width: 1920, height: 1080, background: livestreamBackground(style.background), color: style.textColor, fontFamily: `"${style.fontFamily}", system-ui, sans-serif` }}>
      <div data-testid="livestream-text-box" style={{ position: "absolute", left: margin, right: margin, top, height, display: "flex", flexDirection: "column", justifyContent: "center", textAlign: style.align, overflow: "hidden", textShadow: style.shadow ? "0 2px 6px #000, 0 0 3px #000" : "none" }}>
        {labels.title && <div style={{ fontSize: fitFontSize(labels.title, 36, 1920 - margin * 2, 45), lineHeight: 1.25, marginBottom: 5, fontWeight: 600 }}>{labels.title}</div>}
        {labels.section && <div style={{ fontSize: 28, lineHeight: 1.25, marginBottom: 5 }}>{labels.section}</div>}
        {content?.text && <div data-testid="livestream-lyrics" style={{ fontSize: size, lineHeight: 1.25, whiteSpace: "pre-line", fontWeight: 600 }}>{content.text}</div>}
      </div>
    </div>
  );
}
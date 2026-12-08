import { fitFontSize } from "@/domain/fit";
import type { AudienceStyle } from "@/domain/settings";

/** Audience output content on a 1920x1080 canvas. Colors come from user settings, not theme tokens. */
export function AudienceSlide({ text, style, black }: { text: string | null; style: AudienceStyle; black?: boolean }) {
  const size = text ? (style.autoScale ? fitFontSize(text, style.fontSize) : style.fontSize) : style.fontSize;
  const justify = style.align === "left" ? "flex-start" : style.align === "right" ? "flex-end" : "center";
  return (
    <div
      style={{
        width: 1920,
        height: 1080,
        background: black ? "#000" : style.background,
        color: style.textColor,
        fontFamily: `"${style.fontFamily}", system-ui, sans-serif`,
        display: "flex",
        alignItems: "center",
        justifyContent: justify,
        padding: "0 115px",
      }}
    >
      {!black && text ? (
        <div style={{ fontSize: size, lineHeight: 1.25, whiteSpace: "pre-line", textAlign: style.align, fontWeight: 600, textShadow: "0 2px 8px rgba(0,0,0,.5)" }}>
          {text}
        </div>
      ) : null}
    </div>
  );
}

import type { CSSProperties } from "react";
import { parseChordPro } from "@/domain/music/chordpro";

/**
 * Renders ChordPro text with each chord directly above its syllable. Chords are sized in em,
 * so they stay aligned at any font size (auto-fit, print, previews).
 */
export function ChordLyrics({ text, chordColor, chordScale = 0.62, align = "left", style }: { text: string; chordColor?: string; chordScale?: number; align?: CSSProperties["textAlign"]; style?: CSSProperties }) {
  const lines = parseChordPro(text);
  return (
    <div style={{ textAlign: align, ...style }}>
      {lines.map((segs, li) => {
        const withChords = segs.some((s) => s.chord);
        if (!withChords) return <div key={li} style={{ whiteSpace: "pre-wrap", minHeight: "1em" }}>{segs.map((s) => s.text).join("") || "\u00a0"}</div>;
        return (
          <div key={li} style={{ whiteSpace: "pre" }}>
            {segs.map((s, si) => (
              <span key={si} style={{ display: "inline-flex", flexDirection: "column", verticalAlign: "bottom" }}>
                <span style={{ fontSize: `${chordScale}em`, lineHeight: 1.15, color: chordColor, fontWeight: 700, paddingRight: s.chord ? "0.35em" : 0, minHeight: "1.15em" }}>{s.chord ?? ""}</span>
                <span>{s.text || (s.chord ? "\u00a0" : "")}</span>
              </span>
            ))}
          </div>
        );
      })}
    </div>
  );
}

/** Line height factor for a lyric line with a chord row above it (used for auto-fit). */
export const CHORD_LINE_HEIGHT = 1.25 + 0.62 * 1.15;

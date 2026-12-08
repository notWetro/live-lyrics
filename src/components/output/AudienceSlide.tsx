import { fitFontSize } from "@/domain/fit";
import { formatMusicInfo } from "@/domain/music/arrangements";
import { audienceContent, audienceNextLine } from "@/domain/output";
import type { AudienceStyle } from "@/domain/settings";
import type { PresentSlide } from "@/domain/types";
import { CHORD_LINE_HEIGHT, ChordLyrics } from "./ChordLyrics";

type SlideLike = Pick<PresentSlide, "text" | "chordText">;

/** Audience output content on a 1920x1080 canvas. Colors come from user settings, not theme tokens. */
export function AudienceSlide({ slide, next = null, style, black, music }: { slide: SlideLike | null; next?: SlideLike | null; style: AudienceStyle; black?: boolean; music?: { key: string; bpm: number | null } }) {
  const content = audienceContent(slide, style);
  const text = content?.text ?? "";
  const chords = content?.chordText ?? null;
  const nextLine = audienceNextLine(slide, next, style.showNextFirstLine);
  const lineHeight = chords ? CHORD_LINE_HEIGHT : 1.25;
  const size = text ? (style.autoScale ? fitFontSize(text, style.fontSize, undefined, nextLine ? 780 : undefined, lineHeight) : style.fontSize) : style.fontSize;
  const justify = style.align === "left" ? "flex-start" : style.align === "right" ? "flex-end" : "center";
  const info = style.showMusicInfo && music ? formatMusicInfo(music.key, music.bpm) : "";
  return (
    <div
      style={{
        position: "relative",
        width: 1920,
        height: 1080,
        background: black ? "#000" : style.background,
        color: style.textColor,
        fontFamily: `"${style.fontFamily}", system-ui, sans-serif`,
        display: "flex",
        alignItems: "center",
        justifyContent: justify,
        padding: nextLine ? "0 115px 140px" : "0 115px",
      }}
    >
      {!black && content && text ? (
        <div style={{ fontSize: size, lineHeight: 1.25, whiteSpace: "pre-line", textAlign: style.align, fontWeight: 600, textShadow: "0 2px 8px rgba(0,0,0,.5)" }}>
          {chords ? <ChordLyrics text={chords} align={style.align} /> : text}
        </div>
      ) : null}
      {!black && nextLine ? (
        <div data-testid="audience-next-line" style={{ position: "absolute", left: 115, right: 115, bottom: 100, fontSize: fitFontSize(nextLine, 38, 1690, 80), lineHeight: 1.25, textAlign: style.align, opacity: 0.65 }}>{nextLine}</div>
      ) : null}
      {!black && info ? (
        <div data-testid="music-info" style={{ position: "absolute", right: 40, bottom: 28, fontSize: 30, opacity: 0.7, fontWeight: 500 }}>{info}</div>
      ) : null}
    </div>
  );
}

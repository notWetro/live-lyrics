import { useEffect, useRef } from "react";
import { fitFontSize } from "@/domain/fit";
import { formatMusicInfo } from "@/domain/music/arrangements";
import { audienceContent, audienceLabels, audienceNextLine, type QrOverlay } from "@/domain/output";
import type { AudienceStyle } from "@/domain/settings";
import type { PresentSlide } from "@/domain/types";
import { CHORD_LINE_HEIGHT, ChordLyrics } from "./ChordLyrics";
import { CrossfadeLayer } from "./CrossfadeLayer";
import { PresentationImage } from "./PresentationImage";
import { CountdownView } from "./Countdown";
import { QrOverlayView } from "./QrOverlayView";

type SlideLike = Pick<PresentSlide, "text" | "chordText" | "presentation" | "countdown"> &
  Partial<Pick<PresentSlide, "index" | "sectionType" | "sectionLabel" | "reference" | "referencePosition" | "referenceColor" | "align">>;

/** Audience output content on a 1920x1080 canvas. Colors come from user settings, not theme tokens. */
export function AudienceSlide({
  slide,
  next = null,
  title = "",
  style,
  black,
  music,
  qrOverlay = null,
  animate = false,
}: {
  slide: SlideLike | null;
  next?: SlideLike | null;
  title?: string;
  style: AudienceStyle;
  black?: boolean;
  music?: { key: string; bpm: number | null };
  qrOverlay?: QrOverlay | null | undefined;
  /** Enable configured crossfade transitions (on for live output & live preview, off for thumbnails). */
  animate?: boolean;
}) {
  const prevWasMediaRef = useRef(false);
  const media = !qrOverlay && !black ? (slide?.presentation ?? null) : null;
  const isMediaNow = Boolean(media);
  const usePresentationFade = isMediaNow || prevWasMediaRef.current;
  useEffect(() => {
    prevWasMediaRef.current = isMediaNow;
  }, [isMediaNow]);

  if (qrOverlay) return <QrOverlayView qr={qrOverlay} />;
  const content = audienceContent(slide, style);
  const text = content?.text ?? "";
  const chords = content?.chordText ?? null;
  const countdown = !black ? (slide?.countdown ?? null) : null;
  const nextLine = media || countdown ? "" : audienceNextLine(slide, next, style.showNextFirstLine);
  const labels = audienceLabels(black ? null : slide, title, style);
  const refText = !black && !media && !countdown ? (slide?.reference ?? "") : "";
  const refPos = slide?.referencePosition ?? "bottom";
  const refColor = slide?.referenceColor || "#f5b942";
  const align = slide?.align ?? style.align;
  const labelHeight = (labels.title ? 90 : 0) + (labels.section ? 65 : 0) + (refText ? 80 : 0);
  const lineHeight = chords ? CHORD_LINE_HEIGHT : 1.25;
  const size = text ? (style.autoScale ? fitFontSize(text, style.fontSize, undefined, (nextLine ? 780 : 864) - labelHeight, lineHeight) : style.fontSize) : style.fontSize;
  const justify = align === "left" ? "flex-start" : align === "right" ? "flex-end" : "center";
  const vertical = style.position === "top" ? "flex-start" : style.position === "bottom" ? "flex-end" : "center";
  const nextSize = nextLine ? Math.min(size * 0.8, fitFontSize(nextLine, size * 0.8, 1690, 140)) : 0;
  const info = style.showMusicInfo && music ? formatMusicInfo(music.key, music.bpm) : "";
  const showBgImage = Boolean(!black && !media && !countdown && style.backgroundImage);

  // Separate fade settings for Presentations (PPT/PDF/Images) vs Lyrics/Text slides
  const fadeEnabled = animate && (usePresentationFade ? Boolean(style.presentationFadeEnabled) : Boolean(style.fadeEnabled));
  const fadeDurationMs = usePresentationFade
    ? (style.presentationFadeDurationMs ?? 250)
    : (style.fadeDurationMs ?? 200);

  const transitionKey = black
    ? "black"
    : media
      ? `pres:${media.id}:${media.page}`
      : countdown
        ? `cd:${countdown.target}:${countdown.position}:${countdown.message ?? ""}`
        : `txt:${text}|${chords ?? ""}|${refText}|${labels.title}|${labels.section}|${nextLine}`;

  const refNode = refText ? (
    <div
      data-testid="audience-reference"
      style={{
        fontSize: fitFontSize(refText, Math.min(48, Math.max(28, Math.round(size * 0.65))), 1690, 64),
        lineHeight: 1.2,
        fontWeight: 700,
        color: refColor,
        textAlign: align,
        marginBottom: refPos === "top" ? 26 : 0,
        marginTop: refPos === "bottom" ? 28 : 0,
        textShadow: "0 2px 8px rgba(0,0,0,.55)",
      }}
    >
      {refText}
    </div>
  ) : null;

  const foreground = (
    <>
      {!black && media ? (
        <div style={{ position: "absolute", inset: 0 }}>
          <PresentationImage presentation={media} />
        </div>
      ) : null}
      {countdown ? <CountdownView countdown={countdown} fontFamily={`"${style.fontFamily}", system-ui, sans-serif`} color={style.textColor} /> : null}
      {labels.title ? (
        <div data-testid="audience-song-title" style={{ fontSize: fitFontSize(labels.title, 56, 1690, 70), lineHeight: 1.25, marginBottom: 20, textAlign: align, fontWeight: 600, textShadow: "0 2px 8px rgba(0,0,0,.5)" }}>{labels.title}</div>
      ) : null}
      {labels.section ? (
        <div data-testid="audience-section-name" style={{ fontSize: fitFontSize(labels.section, 36, 1690, 45), lineHeight: 1.25, marginBottom: 20, textAlign: align, fontWeight: 500, opacity: 0.7, textShadow: "0 2px 8px rgba(0,0,0,.5)" }}>{labels.section}</div>
      ) : null}
      {refPos === "top" ? refNode : null}
      {!black && !media && !countdown && content && text ? (
        <div style={{ fontSize: size, lineHeight: 1.25, whiteSpace: "pre-line", textAlign: align, fontWeight: 600, textShadow: "0 2px 8px rgba(0,0,0,.5)" }}>
          {chords ? <ChordLyrics text={chords} align={align} /> : text}
        </div>
      ) : null}
      {refPos === "bottom" ? refNode : null}
      {!black && nextLine ? (
        <div data-testid="audience-next-line" style={{ marginTop: nextSize * 0.35, fontSize: nextSize, lineHeight: 1.25, textAlign: align, fontWeight: 500, opacity: 0.6, textShadow: "0 2px 8px rgba(0,0,0,.5)" }}>{nextLine}</div>
      ) : null}
      {!black && info ? (
        <div data-testid="music-info" style={{ position: "absolute", right: 40, bottom: 28, fontSize: 30, opacity: 0.7, fontWeight: 500, textShadow: "0 2px 6px rgba(0,0,0,.5)" }}>{info}</div>
      ) : null}
    </>
  );

  const flexStyle = {
    display: "flex",
    flexDirection: "column" as const,
    alignItems: justify,
    justifyContent: vertical,
    padding: "90px 115px",
  };

  return (
    <div
      style={{
        position: "relative",
        width: 1920,
        height: 1080,
        overflow: "hidden",
        background: black ? "#000" : style.background,
        color: style.textColor,
        fontFamily: `"${style.fontFamily}", system-ui, sans-serif`,
        ...flexStyle,
      }}
    >
      {showBgImage && (
        <>
          <img
            data-testid="audience-bg-image"
            src={style.backgroundImage}
            alt=""
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "cover",
              pointerEvents: "none",
            }}
          />
          {style.backgroundDim > 0 && (
            <div
              data-testid="audience-bg-dim"
              style={{
                position: "absolute",
                inset: 0,
                background: `rgba(0, 0, 0, ${style.backgroundDim / 100})`,
                pointerEvents: "none",
              }}
            />
          )}
        </>
      )}
      {animate ? (
        <CrossfadeLayer
          transitionKey={transitionKey}
          enabled={fadeEnabled}
          durationMs={fadeDurationMs}
          style={flexStyle}
        >
          {foreground}
        </CrossfadeLayer>
      ) : (
        <div style={{ position: "absolute", inset: 0, zIndex: 1, ...flexStyle }}>
          {foreground}
        </div>
      )}
    </div>
  );
}

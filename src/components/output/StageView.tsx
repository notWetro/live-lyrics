import type { OutputFrame } from "@/domain/output";
import { visibleSlide } from "@/domain/output";
import { fitFontSize } from "@/domain/fit";
import { contrastTextColor, resolveStageLayout } from "@/domain/settings";
import { firstLine } from "@/domain/slides";
import { formatMusicInfo } from "@/domain/music/arrangements";
import { CHORD_LINE_HEIGHT, ChordLyrics } from "./ChordLyrics";
import { PresentationImage } from "./PresentationImage";
import { CountdownTime } from "./Countdown";
import { QrOverlayView } from "./QrOverlayView";

/** Stage output on a 1920x1080 canvas: current, next, chords, info and notes per stage settings. */
export function StageView({ frame }: { frame: OutputFrame }) {
  if (frame.enabled && frame.qrOverlay) return <QrOverlayView qr={frame.qrOverlay} />;
  const st = frame.stage;
  const slide = visibleSlide(frame);
  const blackedOut = !frame.enabled || frame.black;
  const next = blackedOut ? null : frame.next;
  const slideMedia = slide?.presentation ?? null;
  const nextMedia = next?.presentation ?? null;
  const isPresentation = slideMedia !== null;
  const resolved = resolveStageLayout(st, isPresentation);
  const split = resolved.layout === "split";
  const compactNext = resolved.nextFlex <= 25;
  const currentRatio = resolved.showNextPanel ? resolved.currentFlex / 100 : 1;
  const textMaxW = split ? Math.round(1780 * currentRatio) : 1800;
  const textMaxH = split ? 600 : Math.round(760 * currentRatio);
  const chordText = st.showChords && slide?.chordText ? slide.chordText : null;
  const music = st.showMusicInfo ? formatMusicInfo(frame.key, frame.bpm) : "";
  const alertBg = st.alertColor || "#f59e0b";
  const alertFg = contrastTextColor(alertBg);
  const stageAlert = !blackedOut ? (frame.stageAlert?.trim() ?? "") : "";
  return (
    <div style={{ width: 1920, height: 1080, background: blackedOut ? "#000" : st.background, color: st.textColor, fontFamily: '"Inter Variable", system-ui, sans-serif', padding: 48, display: "flex", flexDirection: "column", gap: 32 }}>
      {!blackedOut && (st.showSongTitle || st.showInfo || music) && (
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 40, opacity: 0.85, borderBottom: "2px solid #333", paddingBottom: 20 }}>
          {st.showSongTitle && <span style={{ fontWeight: 700 }}>{frame.title}</span>}
          {music && <span data-testid="stage-music-info" style={{ fontWeight: 700, color: st.accentColor }}>{music}</span>}
          {st.showInfo && <span style={{ color: st.accentColor }}>{frame.slideCount ? `${frame.slideNumber} / ${frame.slideCount}` : ""}</span>}
        </div>
      )}
      {!blackedOut && (
        <div
          data-testid="stage-layout-container"
          data-layout={resolved.layout}
          style={{ flex: 1, display: "flex", flexDirection: split ? "row" : "column", gap: compactNext ? 28 : 40, minHeight: 0, minWidth: 0 }}
        >
          {st.showCurrent && (
            <div
              data-testid="stage-current-pane"
              style={{ flex: resolved.currentFlex, display: "flex", flexDirection: "column", justifyContent: "center", minHeight: 0, minWidth: 0 }}
            >
              {slide?.countdown ? (
                <div style={{ textAlign: "center" }}>
                  <div style={{ fontSize: 40, color: st.accentColor, marginBottom: 12 }}>{slide.countdown.message || slide.sectionLabel}</div>
                  <div data-testid="stage-countdown" style={{ fontSize: 240, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}><CountdownTime target={slide.countdown.target} /></div>
                </div>
              ) : slideMedia ? (
                <div style={{ flex: 1, minHeight: 0, minWidth: 0, display: "flex" }}>
                  <PresentationImage presentation={slideMedia} />
                </div>
              ) : (
                <>
                  {slide && <div style={{ fontSize: 28, textTransform: "uppercase", letterSpacing: 2, color: st.accentColor, marginBottom: 12 }}>{slide.sectionLabel}</div>}
                  {slide?.reference && slide.referencePosition === "top" && (
                    <div style={{ fontSize: 36, fontWeight: 700, color: slide.referenceColor || st.accentColor, marginBottom: 12 }}>{slide.reference}</div>
                  )}
                  {st.showChords && slide?.chords && <div style={{ fontSize: 44, color: st.accentColor, fontFamily: "monospace", marginBottom: 12, whiteSpace: "pre-line" }}>{slide.chords}</div>}
                  <div style={{ fontSize: slide ? fitFontSize(slide.text, 96, textMaxW, textMaxH, chordText ? CHORD_LINE_HEIGHT : 1.2) : 60, lineHeight: 1.2, whiteSpace: "pre-line", fontWeight: 600 }}>
                    {slide ? (chordText ? <ChordLyrics text={chordText} chordColor={st.accentColor} /> : slide.text) : <span style={{ opacity: 0.3 }}>—</span>}
                  </div>
                  {slide?.reference && slide.referencePosition !== "top" && (
                    <div style={{ fontSize: 36, fontWeight: 700, color: slide.referenceColor || st.accentColor, marginTop: 16 }}>{slide.reference}</div>
                  )}
                </>
              )}
            </div>
          )}
          {resolved.showNextPanel && (
            <div
              data-testid="stage-next-pane"
              style={{
                flex: resolved.nextFlex,
                minHeight: 0,
                minWidth: 0,
                borderLeft: split ? "2px solid #333" : undefined,
                borderTop: split ? undefined : "2px solid #333",
                paddingLeft: split ? (compactNext ? 24 : 40) : 0,
                paddingTop: split ? 0 : (compactNext ? 16 : 24),
                display: "flex",
                flexDirection: "column",
                justifyContent: "center",
                opacity: 0.7,
              }}
            >
              <div style={{ fontSize: compactNext ? 22 : 28, textTransform: "uppercase", letterSpacing: 2, marginBottom: compactNext ? 8 : 12 }}>Next{next ? ` · ${next.sectionLabel}` : ""}</div>
              {nextMedia ? (
                <div style={{ flex: 1, minHeight: 0, minWidth: 0, display: "flex" }}>
                  <PresentationImage presentation={nextMedia} />
                </div>
              ) : (
                <div style={{ fontSize: st.showNext ? 52 : 64, lineHeight: 1.25, whiteSpace: "pre-line" }}>
                  {next ? (
                    st.showNextChords && next.chordText ? (
                      <ChordLyrics text={st.showNext ? next.chordText : firstLine(next.chordText)} chordColor={st.accentColor} />
                    ) : (
                      <>
                        {st.showNextChords && next.chords && (
                          <div style={{ fontSize: 32, color: st.accentColor, fontFamily: "monospace", marginBottom: 8, whiteSpace: "pre-line" }}>
                            {next.chords}
                          </div>
                        )}
                        {st.showNext ? next.text : firstLine(next.text)}
                      </>
                    )
                  ) : (
                    "—"
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
      {!blackedOut && st.showNotes && slide?.stageNotes && (
        <div style={{ fontSize: 36, color: st.accentColor, borderTop: "2px solid #333", paddingTop: 20 }}>♪ {slide.stageNotes}</div>
      )}
      {!blackedOut && st.showInfo && frame.info && <div style={{ fontSize: 30, opacity: 0.6 }}>{frame.info}</div>}
      {stageAlert && (
        <div
          data-testid="stage-alert-banner"
          role="status"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 20,
            background: alertBg,
            color: alertFg,
            padding: "16px 28px",
            borderRadius: 10,
            fontSize: 38,
            fontWeight: 700,
            lineHeight: 1.2,
            boxShadow: "0 4px 20px rgba(0,0,0,0.45)",
          }}
        >
          <span
            style={{
              fontSize: 24,
              fontWeight: 800,
              textTransform: "uppercase",
              letterSpacing: 2,
              padding: "4px 12px",
              borderRadius: 6,
              background: alertFg === "#0b0b0c" ? "rgba(0,0,0,0.14)" : "rgba(255,255,255,0.2)",
              flexShrink: 0,
            }}
          >
            Alert
          </span>
          <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{stageAlert}</span>
        </div>
      )}
    </div>
  );
}

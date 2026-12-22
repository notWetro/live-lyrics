import { useEffect, useRef, useState } from "react";
import type { RemoteSlideCommand, RemoteStageFrame } from "@/domain/stageWifi";
import { formatClock, formatRemaining } from "@/domain/countdown";
import { formatMusicInfo } from "@/domain/music/arrangements";
import { contrastTextColor } from "@/domain/settings";
import { firstLine } from "@/domain/slides";
import {
  connectRemoteStage,
  devicePreferences,
  keepScreenAwake,
  saveDevicePreferences,
  type DevicePreferences,
  type NextSlideMode,
  type RemoteConnection,
  type RemoteLayout,
} from "@/services/remoteStage";
import { ChordLyrics } from "./ChordLyrics";

const clampFontSize = (size: number) => Math.min(96, Math.max(24, size));

const OVERRIDE_KEYS = ["layout", "nextMode", "nextChords", "showSongTitle", "showMusicInfo", "showNotes", "showInfo"] as const;

/** Also used by the browser preview; the installed app serves a standalone bundle of this view. */
export function RemoteStage({ connect = connectRemoteStage }: { connect?: (callbacks: RemoteConnection) => () => void }) {
  const [frame, setFrame] = useState<RemoteStageFrame | null>(null);
  const [status, setStatus] = useState("Connecting…");
  const [prefs, setPrefs] = useState<DevicePreferences>({ fontSize: 48, chords: true, controlsHidden: false });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const offset = useRef(0);
  const [awake, setAwake] = useState("");
  const release = useRef<(() => void) | null>(null);
  const sendRef = useRef<(command: RemoteSlideCommand) => void>(() => {});
  useEffect(() => {
    setPrefs(devicePreferences());
    const timer = setInterval(() => setNow(Date.now()), 250);
    const off = connect({
      frame: (f) => { offset.current = f.sentAt - Date.now(); setFrame(f); setNow(Date.now()); },
      status: setStatus,
      send: (fn) => { sendRef.current = fn; },
    });
    return () => { clearInterval(timer); off(); sendRef.current = () => {}; release.current?.(); };
  }, [connect]);
  const changePrefs = (patch: Partial<DevicePreferences>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveDevicePreferences(next);
      return next;
    });
  };
  const resetOverrides = () => {
    changePrefs({
      layout: undefined,
      nextMode: undefined,
      nextChords: undefined,
      showSongTitle: undefined,
      showMusicInfo: undefined,
      showNotes: undefined,
      showInfo: undefined,
    });
  };

  const st = frame?.stage;
  const slide = frame?.black ? null : frame?.slide;
  const next = frame?.black ? null : frame?.next;
  const clock = new Date(now + offset.current);
  const connected = status === "Connected" || status === "Browser preview";
  const collapsed = Boolean(prefs.controlsHidden);

  const hostNextMode: NextSlideMode = st?.showNext ? "full" : st?.showNextFirstLine ? "first-line" : "off";
  const layout: RemoteLayout = prefs.layout ?? st?.layout ?? "stacked";
  const nextMode: NextSlideMode = prefs.nextMode ?? hostNextMode;
  const showChords = prefs.chords;
  const showNextChords = prefs.nextChords ?? st?.showNextChords ?? false;
  const showSongTitle = prefs.showSongTitle ?? st?.showSongTitle ?? true;
  const showMusicInfo = prefs.showMusicInfo ?? st?.showMusicInfo ?? true;
  const showNotes = prefs.showNotes ?? st?.showNotes ?? true;
  const showInfo = prefs.showInfo ?? st?.showInfo ?? true;
  const hasOverrides = OVERRIDE_KEYS.some((k) => prefs[k] !== undefined);
  const music = showMusicInfo && frame ? formatMusicInfo(frame.key, frame.bpm) : "";
  const canControl = Boolean(frame?.remoteControl) && connected;
  const showClicker = canControl && prefs.clicker !== false;

  // Support Bluetooth page-turner pedals and keyboards on the iPad when remote clicker is active.
  useEffect(() => {
    if (!showClicker) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      if (e.key === "ArrowRight" || e.key === "PageDown") {
        e.preventDefault();
        sendRef.current("next");
      } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
        e.preventDefault();
        sendRef.current("prev");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showClicker]);

  return (
    <main
      className={`remote-stage ${showClicker ? "remote-has-clicker" : ""}`}
      style={{
        background: frame?.black ? "#000" : st?.background,
        color: st?.textColor,
        "--stage-accent": st?.accentColor,
      } as React.CSSProperties}
    >
      {collapsed ? (
        <div className="remote-controls remote-controls-compact">
          <span role="status" className={connected ? "remote-connected" : "remote-disconnected"}>{status}</span>
          <button type="button" onClick={() => changePrefs({ controlsHidden: false })}>Show controls</button>
        </div>
      ) : (
        <>
          <div className="remote-controls">
            <span role="status" className={connected ? "remote-connected" : "remote-disconnected"}>{status}</span>
            <div className="remote-font-control">
              <button
                type="button"
                aria-label="Decrease text size"
                onClick={() => changePrefs({ fontSize: clampFontSize(prefs.fontSize - 4) })}
              >
                A−
              </button>
              <label>
                Text size
                <input
                  aria-label="Text size"
                  type="range"
                  min="24"
                  max="96"
                  step="2"
                  value={prefs.fontSize}
                  onChange={(e) => changePrefs({ fontSize: clampFontSize(Number(e.target.value)) })}
                />
              </label>
              <button
                type="button"
                aria-label="Increase text size"
                onClick={() => changePrefs({ fontSize: clampFontSize(prefs.fontSize + 4) })}
              >
                A+
              </button>
            </div>
            <label>
              <input type="checkbox" checked={showChords} onChange={(e) => changePrefs({ chords: e.target.checked })} />
              Show chords
            </label>
            <button
              type="button"
              aria-expanded={settingsOpen}
              className={settingsOpen ? "remote-btn-active" : undefined}
              onClick={() => setSettingsOpen((o) => !o)}
            >
              Display settings
            </button>
            <button
              type="button"
              className="remote-collapse-btn"
              onClick={() => { setSettingsOpen(false); changePrefs({ controlsHidden: true }); }}
            >
              Hide controls
            </button>
          </div>
          {settingsOpen && (
            <section aria-label="Device display settings" className="remote-settings-panel">
              <div className="remote-setting-group">
                <span className="remote-setting-label">Layout</span>
                <div className="remote-segment" role="group" aria-label="Layout">
                  <button
                    type="button"
                    aria-pressed={layout === "stacked"}
                    className={layout === "stacked" ? "remote-btn-active" : undefined}
                    onClick={() => changePrefs({ layout: "stacked" })}
                  >
                    Top / Bottom
                  </button>
                  <button
                    type="button"
                    aria-pressed={layout === "split"}
                    className={layout === "split" ? "remote-btn-active" : undefined}
                    onClick={() => changePrefs({ layout: "split" })}
                  >
                    Left / Right
                  </button>
                </div>
              </div>
              <div className="remote-setting-group">
                <span className="remote-setting-label">Next slide</span>
                <div className="remote-segment" role="group" aria-label="Next slide">
                  <button
                    type="button"
                    aria-pressed={nextMode === "full"}
                    className={nextMode === "full" ? "remote-btn-active" : undefined}
                    onClick={() => changePrefs({ nextMode: "full" })}
                  >
                    Full slide
                  </button>
                  <button
                    type="button"
                    aria-pressed={nextMode === "first-line"}
                    className={nextMode === "first-line" ? "remote-btn-active" : undefined}
                    onClick={() => changePrefs({ nextMode: "first-line" })}
                  >
                    First line
                  </button>
                  <button
                    type="button"
                    aria-pressed={nextMode === "off"}
                    className={nextMode === "off" ? "remote-btn-active" : undefined}
                    onClick={() => changePrefs({ nextMode: "off" })}
                  >
                    Off
                  </button>
                </div>
              </div>
              <div className="remote-setting-checks">
                <label>
                  <input
                    type="checkbox"
                    checked={showNextChords}
                    onChange={(e) => changePrefs({ nextChords: e.target.checked })}
                  />
                  Next slide chords
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={showSongTitle}
                    onChange={(e) => changePrefs({ showSongTitle: e.target.checked })}
                  />
                  Song title
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={showMusicInfo}
                    onChange={(e) => changePrefs({ showMusicInfo: e.target.checked })}
                  />
                  Key &amp; BPM
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={showNotes}
                    onChange={(e) => changePrefs({ showNotes: e.target.checked })}
                  />
                  Musician notes
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={showInfo}
                    onChange={(e) => changePrefs({ showInfo: e.target.checked })}
                  />
                  Slide info
                </label>
                {frame?.remoteControl && (
                  <label>
                    <input
                      type="checkbox"
                      checked={prefs.clicker !== false}
                      onChange={(e) => changePrefs({ clicker: e.target.checked })}
                    />
                    Show clicker buttons
                  </label>
                )}
              </div>
              <div className="remote-setting-actions">
                <button
                  type="button"
                  onClick={() => {
                    void keepScreenAwake().then((r) => {
                      release.current?.();
                      release.current = r;
                      setAwake(
                        r
                          ? "Screen awake while this page stays visible."
                          : "Keep-awake unavailable here. Turn off Auto-Lock on your device during use.",
                      );
                    });
                  }}
                >
                  Keep screen awake
                </button>
                {hasOverrides && (
                  <button type="button" onClick={resetOverrides}>
                    Reset to host defaults
                  </button>
                )}
              </div>
              {awake && <p className="remote-help">{awake}</p>}
            </section>
          )}
        </>
      )}
      {!connected && frame && <p className="remote-warning">Not live — the last received slide is shown below.</p>}
      {!frame ? (
        <p className="remote-empty">Waiting for Live Lyrics…</p>
      ) : (
        !frame.black && (
          <>
            <header className="remote-header">
              {showSongTitle && <h1>{frame.title}</h1>}
              {music && <strong>{music}</strong>}
              <div>
                {showInfo && frame.slideCount > 0 && (
                  <span>
                    {frame.slideNumber} / {frame.slideCount} ·{" "}
                  </span>
                )}
                <time>{formatClock(clock.getHours(), clock.getMinutes(), frame.timeFormat, clock.getSeconds())}</time>
              </div>
            </header>
            <div className={`remote-slides ${layout === "split" && nextMode !== "off" ? "remote-split" : ""}`}>
              {st?.showCurrent && (
                <section aria-label="Current slide" className="remote-current">
                  <h2>{slide?.sectionLabel || "Current"}</h2>
                  {slide?.countdown ? (
                    <>
                      <p>{slide.countdown.message}</p>
                      <div className="remote-countdown" data-testid="remote-countdown">
                        {formatRemaining(Math.max(0, Math.ceil(((frame.countdownEnd ?? now) - now - offset.current) / 1000)))}
                      </div>
                    </>
                  ) : (
                    <>
                      {slide?.reference && slide.referencePosition === "top" && (
                        <div style={{ fontSize: Math.max(20, prefs.fontSize * 0.55), fontWeight: 700, color: slide.referenceColor || st.accentColor, marginBottom: 10 }}>
                          {slide.reference}
                        </div>
                      )}
                      <div className="remote-lyrics" style={{ fontSize: prefs.fontSize }}>
                        {slide ? (
                          showChords && slide.chordText ? (
                            <ChordLyrics text={slide.chordText} chordColor={st.accentColor} />
                          ) : (
                            <>
                              {showChords && slide.chords && <div className="remote-chords">{slide.chords}</div>}
                              {slide.text}
                            </>
                          )
                        ) : (
                          "—"
                        )}
                      </div>
                      {slide?.reference && slide.referencePosition !== "top" && (
                        <div style={{ fontSize: Math.max(20, prefs.fontSize * 0.55), fontWeight: 700, color: slide.referenceColor || st.accentColor, marginTop: 12 }}>
                          {slide.reference}
                        </div>
                      )}
                    </>
                  )}
                  {showNotes && slide?.stageNotes && <p className="remote-notes">{slide.stageNotes}</p>}
                </section>
              )}
              {nextMode !== "off" && (
                <section aria-label="Next slide" className="remote-next">
                  <h2>Next{next ? ` · ${next.sectionLabel}` : ""}</h2>
                  <div className="remote-lyrics" style={{ fontSize: Math.max(24, prefs.fontSize * 0.65) }}>
                    {next ? (
                      showNextChords && next.chordText ? (
                        <ChordLyrics
                          text={nextMode === "full" ? next.chordText : firstLine(next.chordText)}
                          chordColor={st?.accentColor ?? "#f5b942"}
                        />
                      ) : (
                        <>
                          {showNextChords && next.chords && <div className="remote-chords">{next.chords}</div>}
                          {nextMode === "full" ? next.text : firstLine(next.text)}
                        </>
                      )
                    ) : (
                      "—"
                    )}
                  </div>
                </section>
              )}
            </div>
            {showInfo && frame.info && <footer>{frame.info}</footer>}
            {frame.stageAlert && (
              <div
                data-testid="remote-stage-alert"
                role="status"
                className="remote-stage-alert"
                style={{
                  background: st?.alertColor || "#f59e0b",
                  color: contrastTextColor(st?.alertColor || "#f59e0b"),
                }}
              >
                <span className="remote-stage-alert-badge">Alert</span>
                <span>{frame.stageAlert}</span>
              </div>
            )}
          </>
        )
      )}
      {showClicker && (
        <nav aria-label="Slide remote control" className="remote-clicker">
          <button
            type="button"
            aria-label="Previous slide"
            className="remote-clicker-btn"
            onClick={() => sendRef.current("prev")}
          >
            ◀ Prev
          </button>
          <button
            type="button"
            aria-label="Next slide"
            className="remote-clicker-btn remote-clicker-next"
            onClick={() => sendRef.current("next")}
          >
            Next ▶
          </button>
        </nav>
      )}
    </main>
  );
}

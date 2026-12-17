import { useEffect, useRef, useState } from "react";
import type { RemoteStageFrame } from "@/domain/stageWifi";
import { formatClock, formatRemaining } from "@/domain/countdown";
import { formatMusicInfo } from "@/domain/music/arrangements";
import { firstLine } from "@/domain/slides";
import { connectRemoteStage, devicePreferences, keepScreenAwake, saveDevicePreferences, type RemoteConnection } from "@/services/remoteStage";
import { ChordLyrics } from "./ChordLyrics";

/** Also used by the browser preview; the installed app serves a standalone bundle of this view. */
export function RemoteStage({ connect = connectRemoteStage }: { connect?: (callbacks: RemoteConnection) => () => void }) {
  const [frame, setFrame] = useState<RemoteStageFrame | null>(null);
  const [status, setStatus] = useState("Connecting…");
  const [prefs, setPrefs] = useState({ fontSize: 48, chords: true });
  const [now, setNow] = useState(0);
  const offset = useRef(0);
  const [awake, setAwake] = useState("");
  const release = useRef<(() => void) | null>(null);
  useEffect(() => {
    setPrefs(devicePreferences());
    const timer = setInterval(() => setNow(Date.now()), 250);
    const off = connect({
      frame: (f) => { offset.current = f.sentAt - Date.now(); setFrame(f); setNow(Date.now()); },
      status: setStatus,
    });
    return () => { clearInterval(timer); off(); release.current?.(); };
  }, [connect]);
  const changePrefs = (p: typeof prefs) => { setPrefs(p); saveDevicePreferences(p); };
  const st = frame?.stage;
  const slide = frame?.black ? null : frame?.slide;
  const next = frame?.black ? null : frame?.next;
  const clock = new Date(now + offset.current);
  const connected = status === "Connected" || status === "Browser preview";
  const music = st?.showMusicInfo && frame ? formatMusicInfo(frame.key, frame.bpm) : "";
  const showChords = prefs.chords && st?.showChords;
  return (
    <main className="remote-stage" style={{ background: frame?.black ? "#000" : st?.background, color: st?.textColor, "--stage-accent": st?.accentColor } as React.CSSProperties}>
      <div className="remote-controls">
        <span role="status" className={connected ? "remote-connected" : "remote-disconnected"}>{status}</span>
        <label>Text size <input aria-label="Text size" type="range" min="24" max="96" step="2" value={prefs.fontSize} onChange={(e) => changePrefs({ ...prefs, fontSize: Number(e.target.value) })} /></label>
        <label><input type="checkbox" checked={prefs.chords} onChange={(e) => changePrefs({ ...prefs, chords: e.target.checked })} /> Show chords</label>
        <button type="button" onClick={() => {
          void keepScreenAwake().then((r) => { release.current?.(); release.current = r; setAwake(r ? "Screen awake while this page stays visible." : "Keep-awake unavailable here. Turn off Auto-Lock on your device during use."); });
        }}>Keep screen awake</button>
      </div>
      {awake && <p className="remote-help">{awake}</p>}
      {!connected && frame && <p className="remote-warning">Not live — the last received slide is shown below.</p>}
      {!frame ? <p className="remote-empty">Waiting for Live Lyrics…</p> : !frame.black && <>
        <header className="remote-header">
          {st?.showSongTitle && <h1>{frame.title}</h1>}
          {music && <strong>{music}</strong>}
          <div>{st?.showInfo && frame.slideCount > 0 && <span>{frame.slideNumber} / {frame.slideCount} · </span>}<time>{formatClock(clock.getHours(), clock.getMinutes(), frame.timeFormat, clock.getSeconds())}</time></div>
        </header>
        <div className={`remote-slides ${st?.layout === "split" ? "remote-split" : ""}`}>
          {st?.showCurrent && <section aria-label="Current slide" className="remote-current">
            <h2>{slide?.sectionLabel || "Current"}</h2>
            {slide?.countdown ? <><p>{slide.countdown.message}</p><div className="remote-countdown" data-testid="remote-countdown">{formatRemaining(Math.max(0, Math.ceil(((frame.countdownEnd ?? now) - now - offset.current) / 1000)))}</div></> :
              <div className="remote-lyrics" style={{ fontSize: prefs.fontSize }}>
                {slide ? showChords && slide.chordText ? <ChordLyrics text={slide.chordText} chordColor={st.accentColor} /> : <>{showChords && slide.chords && <div className="remote-chords">{slide.chords}</div>}{slide.text}</> : "—"}
              </div>}
            {st?.showNotes && slide?.stageNotes && <p className="remote-notes">{slide.stageNotes}</p>}
          </section>}
          {(st?.showNext || st?.showNextFirstLine) && <section aria-label="Next slide" className="remote-next">
            <h2>Next{next ? ` · ${next.sectionLabel}` : ""}</h2>
            <div className="remote-lyrics" style={{ fontSize: Math.max(24, prefs.fontSize * 0.65) }}>{next ? st.showNext ? next.text : firstLine(next.text) : "—"}</div>
          </section>}
        </div>
        {st?.showInfo && frame.info && <footer>{frame.info}</footer>}
      </>}
    </main>
  );
}

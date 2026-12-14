import { useEffect, useState } from "react";
import { formatRemaining, secondsUntil } from "@/domain/countdown";
import type { PresentSlide, TimerPosition } from "@/domain/types";

export function useRemaining(target: string): number {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 250);
    return () => clearInterval(t);
  }, []);
  return secondsUntil(target, now);
}

export function CountdownTime({ target }: { target: string }) {
  return <>{formatRemaining(useRemaining(target))}</>;
}

function place(position: TimerPosition) {
  const [v, h] = position.split("-");
  return {
    justifyContent: v === "top" ? "flex-start" : v === "bottom" ? "flex-end" : "center",
    alignItems: h === "left" ? "flex-start" : h === "right" ? "flex-end" : "center",
    textAlign: (h === "left" ? "left" : h === "right" ? "right" : "center") as "left" | "right" | "center",
  };
}

/** Full-canvas countdown with optional background picture. */
export function CountdownView({ countdown, fontFamily, color }: { countdown: NonNullable<PresentSlide["countdown"]>; fontFamily: string; color: string }) {
  const p = place(countdown.position);
  return (
    <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", justifyContent: p.justifyContent, alignItems: p.alignItems, padding: "90px 115px", fontFamily, color, backgroundImage: countdown.background ? `url(${countdown.background})` : undefined, backgroundSize: "cover", backgroundPosition: "center" }}>
      {countdown.message ? <div style={{ fontSize: 60, fontWeight: 500, textAlign: p.textAlign, textShadow: "0 2px 10px rgba(0,0,0,.6)", marginBottom: 10 }}>{countdown.message}</div> : null}
      <div data-testid="countdown-time" style={{ fontSize: 220, lineHeight: 1, fontWeight: 700, fontVariantNumeric: "tabular-nums", textAlign: p.textAlign, textShadow: "0 4px 16px rgba(0,0,0,.6)" }}>
        <CountdownTime target={countdown.target} />
      </div>
    </div>
  );
}

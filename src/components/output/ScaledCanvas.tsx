import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

/** Renders children on a fixed 1920x1080 canvas scaled to fit, so previews match the real output. */
export function ScaledCanvas({ children, className, style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let rafId: number | null = null;
    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w <= 0 || h <= 0) return;
      const next = Math.round(Math.min(w / 1920, h / 1080) * 10000) / 10000;
      setScale((prev) => (Math.abs(prev - next) < 0.0005 ? prev : next));
    };
    measure();
    const ro = new ResizeObserver(() => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        measure();
      });
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, []);
  return (
    <div
      ref={ref}
      className={`relative overflow-hidden ${className ?? ""}`}
      style={{ contain: "layout paint", isolation: "isolate", ...style }}
    >
      <div
        className="absolute left-1/2 top-1/2"
        style={{ width: 1920, height: 1080, transform: `translate(-50%, -50%) scale(${scale})`, transformOrigin: "center" }}
      >
        {children}
      </div>
    </div>
  );
}

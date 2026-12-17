import QRCode from "qrcode";
import { useMemo } from "react";
import type { QrOverlay } from "@/domain/output";

/** Crisp synchronous vector QR code (works offline, in 1080p/4K outputs, and in tests). */
export function QrSvg({ url, size, label = "Stage Wi-Fi pairing QR code" }: { url: string; size: number; label?: string }) {
  const { modules, count } = useMemo(() => {
    const qr = QRCode.create(url, { errorCorrectionLevel: "M" });
    return { modules: qr.modules.data, count: qr.modules.size };
  }, [url]);
  const margin = 2;
  const viewSize = count + margin * 2;
  let path = "";
  for (let y = 0; y < count; y++) {
    for (let x = 0; x < count; x++) {
      if (modules[y * count + x]) path += `M${x + margin},${y + margin}h1v1h-1z`;
    }
  }
  return (
    <svg
      role="img"
      aria-label={label}
      width={size}
      height={size}
      viewBox={`0 0 ${viewSize} ${viewSize}`}
      shapeRendering="crispEdges"
      style={{ display: "block", background: "#ffffff" }}
    >
      <rect width={viewSize} height={viewSize} fill="#ffffff" />
      <path d={path} fill="#000000" />
    </svg>
  );
}

/** Temporary full-canvas QR overlay projected onto Stage or Audience displays for easy musician pairing. */
export function QrOverlayView({ qr }: { qr: QrOverlay }) {
  return (
    <div
      data-testid="stage-wifi-qr-overlay"
      style={{
        width: 1920,
        height: 1080,
        background: "#0b0b0c",
        color: "#f5f5f5",
        fontFamily: '"Inter Variable", system-ui, sans-serif',
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 32,
        padding: 64,
        boxSizing: "border-box",
      }}
    >
      <div style={{ fontSize: 56, fontWeight: 700, letterSpacing: -0.5 }}>Stage Wi-Fi</div>
      <div
        style={{
          background: "#ffffff",
          padding: 36,
          borderRadius: 24,
          boxShadow: "0 20px 60px rgba(0,0,0,0.45)",
        }}
      >
        <QrSvg url={qr.url} size={520} />
      </div>
      <div style={{ fontSize: 36, color: "#d4d4d8" }}>Scan with iPad or phone camera to join Stage view</div>
      <div style={{ fontSize: 32, fontFamily: "ui-monospace, monospace", color: "#f5b942" }}>{qr.label}</div>
    </div>
  );
}

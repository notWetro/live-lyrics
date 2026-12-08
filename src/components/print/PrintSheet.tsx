import { ChordLyrics } from "@/components/output/ChordLyrics";
import { formatMusicInfo } from "@/domain/music/arrangements";
import { stripChords } from "@/domain/music/chordpro";
import { partIncluded, partPrintsChords, type PrintLayout, type PrintOptions, type PrintPart } from "@/domain/print";

export interface SheetInfo {
  title: string;
  artist: string;
  key: string;
  bpm: number | null;
  notes: string;
  version: string;
}

/** The printed song sheet. Paper colors are fixed (black on white), independent of the app theme. */
export function PrintSheet({ info, parts, options: o, layout }: { info: SheetInfo; parts: PrintPart[]; options: PrintOptions; layout: PrintLayout }) {
  const meta = [o.artist && info.artist, info.version].filter(Boolean).join(" · ");
  const music = formatMusicInfo(o.key ? info.key : "", o.bpm ? info.bpm : null).replace("Key: – | ", "").replace(" | BPM: –", "");
  return (
    <div style={{ color: "#000", background: "#fff", fontFamily: '"Inter Variable", system-ui, sans-serif', fontSize: `${layout.fontPt}pt`, lineHeight: 1.3 }}>
      {(o.title || meta || music) && (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", borderBottom: "1px solid #000", paddingBottom: "2mm", marginBottom: "4mm", gap: "4mm" }}>
          <div>
            {o.title && <div style={{ fontSize: "18pt", fontWeight: 700, lineHeight: 1.15 }}>{info.title}</div>}
            {meta && <div style={{ fontSize: "10pt", color: "#444" }}>{meta}</div>}
          </div>
          {music && <div style={{ fontSize: "11pt", fontWeight: 600, whiteSpace: "nowrap" }}>{music}</div>}
        </div>
      )}
      <div style={{ columnCount: layout.columns, columnGap: "8mm" }}>
        {parts.filter((p) => partIncluded(o, p.key)).map((p) => (
          <div key={p.key} style={{ breakInside: "avoid", marginBottom: "0.9em" }}>
            {o.sectionLabels && <div style={{ fontWeight: 700, fontSize: "0.85em", textTransform: "uppercase", letterSpacing: "0.04em" }}>{p.label}</div>}
            {partPrintsChords(o, p) ? (
              <ChordLyrics text={p.text} chordScale={0.85} />
            ) : (
              <div style={{ whiteSpace: "pre-wrap" }}>{stripChords(p.text)}</div>
            )}
          </div>
        ))}
      </div>
      {o.notes && info.notes && <div style={{ marginTop: "4mm", borderTop: "1px solid #999", paddingTop: "2mm", fontSize: "0.9em", fontStyle: "italic", breakInside: "avoid" }}>{info.notes}</div>}
    </div>
  );
}

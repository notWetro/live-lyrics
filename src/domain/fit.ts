/**
 * Font size (px, on a 1920x1080 canvas) that fits the text.
 * Heuristic based on line count and longest line; avoids DOM measurement so it is testable.
 */
export function fitFontSize(
  text: string,
  maxSize: number,
  width = 1920 * 0.88,
  height = 1080 * 0.8,
  lineHeight = 1.25,
  charWidth = 0.52,
): number {
  const lines = text.split("\n");
  const count = Math.max(1, lines.length);
  const longest = Math.max(1, ...lines.map((l) => l.length));
  const byHeight = height / (count * lineHeight);
  const byWidth = width / (longest * charWidth);
  return Math.max(16, Math.floor(Math.min(maxSize, byHeight, byWidth)));
}

import type { CSSProperties } from "react";

// Keep sources categorical. A higher difficulty describes more work, while a
// higher quality score describes better feedback. Only a histogram ranks bins.
type Swatch = { fill: string; ink: string; soft: string; line: string };
function pair(light: Swatch, dark: Swatch) {
  return { light, dark };
}
function swatch(fill: string, ink: string, soft: string, line = fill) {
  return { fill, ink, soft, line };
}
export const ratingColors = {
  SEI: pair(
    swatch("#1684ff", "#1056bd", "#e8f3ff", "#1276ee"),
    swatch("#4da1ff", "#98caff", "#182f50"),
  ),
  SSLE: pair(
    swatch("#00bf79", "#006d46", "#e1fff1", "#009865"),
    swatch("#17de96", "#62f2bb", "#103e31"),
  ),
  RMP: pair(
    swatch("#8b5bff", "#6033c2", "#f1ebff"),
    swatch("#b184ff", "#d3b7ff", "#392757"),
  ),
  difficulty: pair(
    swatch("#ff7e00", "#a14100", "#fff1df", "#e85d00"),
    swatch("#ff9931", "#ffc173", "#492a10"),
  ),
  again: pair(
    swatch("#00bbcb", "#036776", "#e3fbff", "#008a9b"),
    swatch("#3adceb", "#77efff", "#11373f"),
  ),
  caution: pair(
    swatch("#ff335b", "#b81b41", "#ffeaf0"),
    swatch("#ff536e", "#ffafbc", "#48192b"),
  ),
  star: pair(
    swatch("#ffb800", "#975300", "#fff6d9", "#bf6b00"),
    swatch("#ffd148", "#ffd672", "#493915"),
  ),
  missing: pair(
    swatch("#bdc6d4", "#566071", "#eef1f6", "#6d7583"),
    swatch("#7787a3", "#c6cede", "#2e3240", "#a6b1c4"),
  ),
};
export type RatingKind = keyof typeof ratingColors;

export function ratingPaint(kind: RatingKind, available = true) {
  const { light, dark } = ratingColors[available ? kind : "missing"];
  const color = (key: keyof Swatch) =>
    "light-dark(" + light[key] + ", " + dark[key] + ")";
  return {
    "--rating-fill": color("fill"),
    "--rating-ink": color("ink"),
    "--rating-soft": color("soft"),
    "--rating-line": color("line"),
  } as CSSProperties;
}

export function officialRatingPaint(instrument: string) {
  return ratingPaint(
    instrument === "SEI" || instrument === "SSLE" ? instrument : "missing",
  );
}

// The RMP profile masthead always has a dark background.
export function reviewBand(score: number) {
  if (!Number.isInteger(score) || score < 1 || score > 5) return;
  const kinds = ["caution", "difficulty", "RMP", "SEI", "SSLE"] as const;
  return ratingColors[kinds[score - 1]].dark.fill;
}

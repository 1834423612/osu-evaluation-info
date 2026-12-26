import { gradeBand } from "./grade-signal.ts";

// One accent per band across list, chart, popover and thumbnail. Bright
// fills have a separate, higher-contrast ink on light surfaces.
const palette = {
  A: ["#00bf79", "#007747", "#17de96"],
  B: ["#1684ff", "#005acd", "#4da1ff"],
  C: ["#8b5bff", "#6933ce", "#b184ff"],
  D: ["#ff7e00", "#ab4000", "#ff9931"],
  E: ["#ff335b", "#c00e38", "#ff536e"],
} as const;

export function gradeColor(label: string, ink = false): string {
  const band = gradeBand(label);
  if (!band) return "var(--muted)";
  const [bright, text, dark] = palette[band];
  return "light-dark(" + (ink ? text : bright) + ", " + dark + ")";
}

export function gradeFill(label: string) {
  const band = gradeBand(label);
  // Give the two brightest fills a defined edge against pale tracks.
  return {
    backgroundColor: gradeColor(label),
    boxShadow:
      band === "D" || band === "A"
        ? "inset 0 0 0 1px light-dark(" +
          (band === "D" ? "#e45800" : "#00945a") +
          ", transparent)"
        : undefined,
  };
}

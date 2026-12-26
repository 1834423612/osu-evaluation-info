import { gradeSignal } from "./grade-signal.ts";
import type { GradeSummary } from "./offerings.ts";

const bands = ["A", "B", "C", "D", "E"] as const;
export type GradeMode = "decay" | "pooled";

// Three terms per academic year. Count gaps even when there was no release.
function ordinal(term: string) {
  return Number(term.slice(0, 3)) * 3 + "248".indexOf(term[3]);
}

// Only aggregate already reconciled public rows. Retain the raw denominator
// for disclosure and keep weighted mass out of counts in the interface.
export function overallGrades(series: GradeSummary[], mode: GradeMode) {
  const releases = series.filter((row) =>
    bands.some((key) => (row.bands[key] ?? 0) > 0),
  );
  if (releases.length < 2) return null;
  const totals: GradeSummary["bands"] = {
    A: null,
    B: null,
    C: null,
    D: null,
    E: null,
  };
  const newest = ordinal(releases[0].term);
  let n = 0;
  let other = 0;
  for (const [i, row] of releases.entries()) {
    if (i > 0 && releases[i - 1].term <= row.term) return null;
    const age = newest - ordinal(row.term);
    const weight = mode === "pooled" ? 1 : 2 ** (-age / 9);
    for (const key of bands) {
      const count = row.bands[key];
      if (count === null) continue;
      totals[key] = (totals[key] ?? 0) + count * weight;
      n += count;
    }
    // Capture only the mix of published records. W reporting differs
    // across releases and cannot be used to estimate an overall drop rate.
    other += weight * ((row.withdrawals ?? 0) + (row.other ?? 0));
  }
  const ab = (totals.A ?? 0) + (totals.B ?? 0);
  const de = (totals.D ?? 0) + (totals.E ?? 0);
  const letters = ab + (totals.C ?? 0) + de;
  return {
    bands: totals,
    releases,
    n,
    signal: gradeSignal(totals, letters + other),
  };
}

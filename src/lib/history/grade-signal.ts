import type { GradeSummary } from "./offerings.ts";

type Bands = GradeSummary["bands"];

const bands = new Map<string, keyof GradeSummary["bands"]>([
  ["A", "A"],
  ["A-", "A"],
  ["B+", "B"],
  ["B", "B"],
  ["B-", "B"],
  ["C+", "C"],
  ["C", "C"],
  ["C-", "C"],
  ["D+", "D"],
  ["D", "D"],
  ["E", "E"],
]);

export function gradeBand(label: string) {
  return bands.get(label);
}

export function groupMarks(marks: Record<string, number | null>): Bands {
  const totals: Bands = { A: null, B: null, C: null, D: null, E: null };
  for (const [label, count] of Object.entries(marks)) {
    const key = gradeBand(label);
    if (key && count !== null) totals[key] = (totals[key] ?? 0) + count;
  }
  return totals;
}

export type GradeSignal = {
  kind: "none" | "small" | "low" | "withdrawals" | "mixed" | "high" | "typical";
  count: number | null;
  letters: number;
};

// Descriptive cutoffs for published marks only. Always compare raw counts,
// not rounded shares. A blank band contributes nothing to the known total
// and must not turn into a displayed zero.
export function gradeSignal(
  groups: Bands,
  reported: number | null,
  withdrawals?: number | null,
): GradeSignal {
  const { A, B, C, D, E } = groups;
  const ab = (A ?? 0) + (B ?? 0);
  const de = (D ?? 0) + (E ?? 0);
  const letters = ab + (C ?? 0) + de;
  const cue = (
    kind: GradeSignal["kind"],
    count: number | null = null,
  ): GradeSignal => ({ kind, count, letters });
  if (!letters || !reported || letters + (withdrawals ?? 0) > reported)
    return cue("none");
  if (letters < 30) return cue("small");
  if (100 * de >= 15 * letters) return cue("low", de);
  if (withdrawals && withdrawals * 10 >= reported)
    return cue("withdrawals", withdrawals);
  if (10 * letters <= 9 * reported) return cue("mixed");
  if (A && 4 * A >= 3 * letters && 100 * ab >= 95 * letters)
    return cue("high", A);
  // No published A or B count is different from two published zeros.
  return A === null && B === null ? cue("none") : cue("typical", ab);
}

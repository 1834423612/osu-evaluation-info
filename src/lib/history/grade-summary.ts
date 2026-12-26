import type { GradeSummary } from "./offerings.ts";
import { safeHistoryUrl } from "./source-link.ts";
import { otherGradeLabels } from "./grade-labels.ts";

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

// A publication reports marks, not people or an enrollment denominator. Never
// coerce a missing label or a blank cell to zero, or map EN to an E.
export function summarizeGrades(
  term: string,
  sources: string[],
  bins: [string[], (number | null)[]][],
  reported: number,
): GradeSummary | undefined {
  if (
    !sources.length ||
    sources.some((url) => !safeHistoryUrl("grade", url)) ||
    !bins.length ||
    !Number.isSafeInteger(reported)
  )
    return;
  const result: GradeSummary = {
    term,
    sources,
    sections: bins.length,
    reported,
    bands: { A: null, B: null, C: null, D: null, E: null },
    withdrawals: null,
    includesW: false,
    other: null,
    otherLabels: [],
  };
  const others = new Set<string>();
  let total = 0;
  for (const [labels, counts] of bins) {
    if (
      labels.length !== counts.length ||
      new Set(labels).size !== labels.length
    )
      return;
    let sectionTotal = 0;
    for (const [i, label] of labels.entries()) {
      if (label === "W") result.includesW = true;
      const n = counts[i];
      if (n === null) continue;
      if (!Number.isSafeInteger(n) || n < 0) return;
      sectionTotal += n;
      const group = bands.get(label);
      if (group) result.bands[group] = (result.bands[group] ?? 0) + n;
      else if (label === "W")
        result.withdrawals = (result.withdrawals ?? 0) + n;
      else {
        result.other = (result.other ?? 0) + n;
        if (n > 0) others.add(label);
      }
    }
    if (sectionTotal < 10) return;
    total += sectionTotal;
  }
  result.otherLabels = otherGradeLabels.filter((label) => others.has(label));
  if (total === reported) return result;
}

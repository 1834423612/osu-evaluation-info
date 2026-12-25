import { meetsMinimum, type ReportedGrade } from "./final-grades.ts";
export type Milestone = {
  id: string;
  state: "confirmed" | "projected" | "pending" | "unmet" | "unknown";
  effectiveTerm?: string;
  sourceKind: string;
  verifiedAsOf: string | null;
  action?: string;
  grade?: ReportedGrade;
};
export type Condition =
  | { op: "all" | "any"; args: Condition[] }
  | { op: "milestone"; id: string }
  | {
      op: "course";
      code: string;
      order: "before" | "by" | "together";
      minimum?: string;
    };
export type Eligibility =
  "satisfied" | "unsatisfied" | "conditional" | "unknown";
export function eligibility(
  c: Condition,
  term: string,
  facts: Milestone[],
): Eligibility {
  if ("args" in c) {
    if (!c.args.length) return "unknown";
    const xs = c.args.map((x) => eligibility(x, term, facts));
    const priority: Eligibility[] =
      c.op === "all"
        ? ["unsatisfied", "unknown", "conditional", "satisfied"]
        : ["satisfied", "conditional", "unknown", "unsatisfied"];
    return priority.find((s) => xs.includes(s)) ?? "unknown";
  }
  const rows = facts.filter(
    (m) => m.id === (c.op === "course" ? c.code : c.id),
  );
  if (!rows.length) return c.op === "course" ? "unsatisfied" : "unknown";
  const results = rows.map((m): Eligibility => {
    if (m.state === "unknown") return "unknown";
    if (m.state === "unmet") return "unsatisfied";
    const date = m.effectiveTerm;
    if (!date || !/^\d{4}$/.test(date))
      return m.state === "pending" ? "conditional" : "unknown";
    if (
      c.op === "course"
        ? c.order === "before"
          ? date >= term
          : c.order === "by"
            ? date > term
            : date !== term
        : date > term
    )
      return "unsatisfied";
    if (c.op === "course" && c.minimum) {
      const ok = meetsMinimum(m.grade, c.minimum);
      if (ok === undefined) return "unknown";
      if (!ok) return "unsatisfied";
    }
    return m.state === "confirmed" &&
      m.sourceKind !== "self" &&
      !!m.verifiedAsOf
      ? "satisfied"
      : "conditional";
  });
  // An official contradiction for the same attempt needs review. Do not
  // let it cancel a separate qualifying retake or an independent OR arm.
  const disputedTerms = new Set(
    rows.flatMap((row, i) =>
      results[i] === "unsatisfied" &&
      row.sourceKind !== "self" &&
      row.verifiedAsOf &&
      (row.state === "unmet" || row.state === "confirmed")
        ? [row.effectiveTerm]
        : [],
    ),
  );
  if (
    results.some(
      (answer, i) =>
        answer === "satisfied" && !disputedTerms.has(rows[i].effectiveTerm),
    )
  )
    return "satisfied";
  if (results.includes("satisfied")) return "unknown";
  return results.includes("conditional")
    ? "conditional"
    : results.includes("unknown")
      ? "unknown"
      : "unsatisfied";
}

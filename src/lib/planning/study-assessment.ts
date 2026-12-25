import {
  searchReportSchema,
  type SearchLimit,
  type SearchReport,
} from "./solver-status.ts";
import type { StudyInput, StudyPlan, StudyIssue } from "./reference-solver.ts";
import { studyTerms, type StudyDocument } from "./study-export.ts";
import { buildCreditLedger, type CreditLedger } from "./study-credit-ledger.ts";
import { studyDegreeTarget } from "./degree-targets.ts";
export type Coverage = "covered" | "partial" | "unknown" | "invalid";
export type Certainty =
  "verified_in_scope" | "conditional" | "insufficient" | "blocked";
export type ApplyMode = "ready" | "acknowledge" | "scenario_only" | "blocked";
export type ReviewCode =
  | "forecast_only"
  | "rule_conflict"
  | "rule_incomplete"
  | "degree_unmapped"
  | "entry_pending"
  | "specialization_pending"
  | "standing_unknown"
  | "visit_review"
  | "visit_blocked"
  | "hours_unknown"
  | "load_exceeded"
  | "last_window"
  | "no_alternate_found"
  | "search_incomplete"
  | "section_unverified"
  | "existing_conflict"
  | "transition_review"
  | "prerequisite_unmet"
  | "credit_shortfall"
  | "source_unavailable";
export type Finding = Readonly<{
  id: string;
  code: ReviewCode;
  severity: "block" | "review" | "risk" | "info";
  terms: readonly string[];
  courses: readonly string[];
  sourceIds: readonly string[];
  action: "show_rule" | "compare" | "retry" | "inspect" | "ask_advisor";
}>;
export type StudyAssessment = Readonly<{
  ledger: CreditLedger;
  coverage: Coverage;
  certainty: Certainty;
  apply: ApplyMode;
  targetTerm: string | null;
  witnessEndTerm: string | null;
  search: Pick<
    SearchReport,
    "scope" | "result" | "proof" | "optimal" | "outputTruncated"
  >;
  limits: readonly SearchLimit[];
  findings: readonly Finding[];
  counts: {
    checks: number;
    gaps: number;
    flaggedCourses: number;
    distinctIssues: number;
  };
}>;

const issues: Partial<Record<StudyIssue["kind"], ReviewCode>> = {
  prior: "prerequisite_unmet",
  standing: "standing_unknown",
  unknown_load: "hours_unknown",
  load_conflict: "existing_conflict",
  campus: "visit_review",
  distribution: "degree_unmapped",
  manual: "degree_unmapped",
  limit: "search_incomplete",
  unavailable: "source_unavailable",
  capacity: "load_exceeded",
};

export function assessStudy(
  input: StudyInput,
  p: StudyPlan,
  rows: StudyDocument["terms"] = studyTerms(input, p, "en"),
): StudyAssessment {
  const ledger = buildCreditLedger(input, p, rows);
  const parsed = searchReportSchema.safeParse(p.report);
  const r = parsed.data;
  const limits = [...new Set(r?.limitedBy ?? [])].sort();
  const invalid = !!(
    r?.result === "cancelled" ||
    r?.result === "invalid_input" ||
    (!r && p.report) ||
    p.publication !== input.catalog.publication
  );
  const hard = !!(
    invalid ||
    p.blockedByExisting ||
    r?.evidence.eligibility === "blocked" ||
    p.terms.some(
      (t) => t.load + (t.reservedHours ?? 0) > input.options.limit,
    ) ||
    p.gaps.some((g) => g.kind === "load_conflict")
  );
  const grouped = new Map<string, Finding>();
  function add(
    code: ReviewCode,
    key: string,
    severity: Finding["severity"] = "review",
    action: Finding["action"] = "inspect",
    courses: string[] = [],
    terms: string[] = [],
  ) {
    const id = JSON.stringify([
      code,
      key,
      severity,
      input.tree.version.id,
      p.publication,
      terms,
    ]);
    const prior = grouped.get(id);
    grouped.set(id, {
      id: "r" + (prior ? prior.id.slice(1) : grouped.size + 1),
      code,
      severity,
      action,
      courses: [...new Set([...(prior?.courses ?? []), ...courses])].sort(),
      terms,
      sourceIds: [],
    });
  }
  const all = rows.flatMap((t) =>
    t.courses.map((c) => ({ ...c, term: t.term })),
  );
  if (hard)
    add(
      "existing_conflict",
      "locked",
      "block",
      "inspect",
      [],
      p.terms
        .filter(
          (t) =>
            t.blocked || t.load + (t.reservedHours ?? 0) > input.options.limit,
        )
        .map((t) => t.term),
    );
  for (const g of [...p.gaps, ...p.checks]) {
    const positions = all.filter((c) => c.code === g.title);
    const codes = positions.length
      ? [g.title]
      : input.tree.nodes.flatMap((n) =>
          n.path === g.path ? n.options.filter((o) => o === g.title) : [],
        );
    add(
      issues[g.kind] ?? "rule_incomplete",
      g.kind + "/" + g.path,
      g.kind === "load_conflict" ? "block" : "review",
      "show_rule",
      codes,
      positions.map((c) => c.term),
    );
  }
  for (const t of rows) {
    const forecasts = t.courses.filter(
      (c) => c.credits === null && c.estimatedHours !== null,
    );
    if (forecasts.length)
      add(
        "forecast_only",
        "forecast",
        "review",
        "inspect",
        forecasts.map((c) => c.code),
        [t.term],
      );
    const visiting = t.courses.filter((c) => c.campus !== t.homeCampus);
    if (visiting.length)
      add(
        "visit_review",
        "campus",
        "review",
        "ask_advisor",
        visiting.map((c) => c.code),
        [t.term],
      );
    const conditional = t.courses.filter(
      (c) => c.needsReview && c.credits !== null,
    );
    if (conditional.length)
      add(
        "rule_incomplete",
        "conditional",
        "review",
        "show_rule",
        conditional.map((c) => c.code),
        [t.term],
      );
  }
  const gaps =
    p.degree?.filter((d) =>
      ["partial", "missing", "review"].includes(d.state),
    ) ?? [];
  for (const g of gaps)
    add(
      "degree_unmapped",
      g.key,
      "review",
      "show_rule",
      g.codes.filter((c) => all.some((row) => row.code === c)),
    );
  if (p.budget?.remaining) add("credit_shortfall", "budget");
  if (ledger.unknown)
    add(
      "hours_unknown",
      "hours",
      "review",
      "inspect",
      [],
      ledger.terms.filter((t) => t.unknown).map((t) => t.term),
    );
  const estimatedGoal =
    input.options.degree &&
    !input.options.degree.target &&
    !studyDegreeTarget(input.tree, input.options.degree, input.options.honors)
      .verified;
  const incomplete = !!(
    input.tree.omitted ||
    p.budget?.paused ||
    estimatedGoal ||
    (input.options.degree && (!p.degree || !p.budget))
  );
  if (incomplete) add("degree_unmapped", "tree");
  if (
    limits.some((l) => l !== "missing_evidence" && l !== "catalog_partial") ||
    p.limited ||
    r?.outputTruncated
  )
    add("search_incomplete", "bounded", "info", "retry");
  if (
    !r ||
    limits.includes("catalog_partial") ||
    limits.includes("missing_evidence")
  )
    add("source_unavailable", "evidence", "review", "inspect");
  const findings = [...grouped.values()];
  const witness = !!(
    !hard &&
    r?.result === "feasible" &&
    r.proof === "witness" &&
    rows.length
  );
  const unresolved = p.gaps.length || p.budget?.remaining || gaps.length;
  const coverage = hard
    ? "invalid"
    : unresolved
      ? "partial"
      : !witness || incomplete || ledger.unknown
        ? "unknown"
        : "covered";
  const conditional = !!(
    findings.some((f) => f.severity !== "info") ||
    r?.evidence.eligibility === "conditional" ||
    p.reservations?.length ||
    p.degree?.some((d) => d.conditional) ||
    ledger.unverifiedPrior
  );
  const certainty = hard
    ? "blocked"
    : !witness ||
        ledger.unknown ||
        incomplete ||
        r?.evidence.eligibility === "unknown" ||
        limits.includes("catalog_partial")
      ? "insufficient"
      : conditional
        ? "conditional"
        : "verified_in_scope";
  return {
    coverage,
    certainty,
    apply:
      hard ||
      !r ||
      r.result === "infeasible" ||
      (!witness && !p.picks.length && !p.matches.length)
        ? "blocked"
        : p.scenarioOnly
          ? "scenario_only"
          : certainty === "verified_in_scope" && coverage === "covered"
            ? "ready"
            : "acknowledge",
    targetTerm: input.options.degree?.graduation ?? rows.at(-1)?.term ?? null,
    witnessEndTerm:
      witness && !unresolved
        ? (rows.filter((t) => t.courses.length).at(-1)?.term ?? null)
        : null,
    search: {
      scope: r?.scope ?? "route",
      result: r?.result ?? "unknown",
      proof: r?.proof ?? "none",
      optimal: !!(
        witness &&
        r?.optimal &&
        !limits.length &&
        !r.outputTruncated &&
        !input.options.degree &&
        !conditional
      ),
      outputTruncated: r?.outputTruncated ?? false,
    },
    limits,
    findings,
    ledger,
    counts: {
      checks: p.checks.length,
      gaps: p.gaps.length,
      flaggedCourses: all.filter((c) => c.needsReview).length,
      distinctIssues: findings.length,
    },
  };
}

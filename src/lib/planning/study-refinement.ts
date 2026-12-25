import type {
  StudyPlan,
  StudyInput,
  studyProblems,
  createProblem,
} from "./reference-solver.ts";
import {
  replayAssignment,
  type PlacementProblem,
} from "./reference-optimizer.ts";
import { routeIdentity } from "./study-candidate.ts";
import { replayChoices } from "./study-replay.ts";
import { distributionGaps } from "./degree-distribution.ts";
import { breadthLimit, isBreadth } from "./degree-budget.ts";

type Batch = ReturnType<typeof studyProblems>;
type Choice = Batch["choices"][number];

export function replayPicks(
  batch: Batch,
  problem: PlacementProblem,
  picks: StudyPlan["picks"],
) {
  const terms = batch.profile.periods;
  return replayAssignment(
    problem,
    Object.fromEntries(picks.map((p) => [p.code, terms.indexOf(p.term)])),
    Object.fromEntries(picks.map((p) => [p.code, p.campus])),
  );
}

export function findChoice(
  input: StudyInput,
  batch: Batch,
  compile: typeof createProblem,
  id: string,
  picks: StudyPlan["picks"],
) {
  return replayChoices(
    input,
    batch.profile,
    batch.choices,
    compile,
    id,
    picks,
  ).find((c) => routeIdentity(c.route) === id);
}

// Locking tentative assignments changes which branches survive bounded
// compilation. Use the new route only for the as-yet unassigned needs.
// Restore all original slots and rerun validation *without* those locks.
export function combineChoices(
  input: StudyInput,
  batch: Batch,
  compile: typeof createProblem,
  original: Choice,
  residual: Choice,
  retained: StudyPlan["picks"],
  added: StudyPlan["picks"],
) {
  const placed = new Map(retained.map((p) => [p.code, p.path]));
  const kept = original.route.needs.filter(
    (n) => placed.get(n.code) === n.path,
  );
  if (
    kept.length !== retained.length ||
    residual.route.needs.some(
      (n) => placed.has(n.code) && placed.get(n.code) !== n.path,
    ) ||
    added.some((p) => placed.has(p.code))
  )
    return;
  const other = residual.route.needs.filter((n) => !placed.has(n.code));
  const needs = [
    ...kept,
    ...other.map((n) =>
      isBreadth(n.path)
        ? { ...n, path: "degree/elective/residual/" + n.code }
        : n,
    ),
  ];
  if (
    needs.length > 180 ||
    new Set(needs.map((n) => n.code)).size !== needs.length
  )
    return;
  const checks = new Map(
    [...original.route.checks, ...residual.route.checks].map((c) => [
      JSON.stringify(c),
      c,
    ]),
  );
  const route = { ...residual.route, needs, checks: [...checks.values()] };
  const problem = compile(input, batch.profile, route);
  const solution = replayPicks(batch, problem, [...retained, ...added]);
  if (!solution) return;
  // Each recompilation sees a smaller plan. Verify the cumulative allowance
  // from actual assigned slots, including conditional and estimated hours.
  const breadth = needs.filter(
    (n) => isBreadth(n.path) && solution.selection[n.code],
  );
  if (
    breadth.length > breadthLimit.courses ||
    breadth.reduce((sum, n) => sum + solution.selection[n.code]!.amount, 0) >
      breadthLimit.amount
  )
    return;
  const extra = distributionGaps(batch.profile, route, solution.selection);
  return {
    route: { ...route, gaps: [...route.gaps, ...extra] },
    problem,
    solution,
  };
}

// An unfilled pool may have several alternatives with different missing
// prerequisites. Report the branch still open after fixing the timetable,
// retaining other candidates as choices, not as extra obligations.
export function lockedIssues(
  initial: StudyPlan["gaps"],
  held: StudyPlan["gaps"],
) {
  const pending = held.slice();
  for (const gap of initial) {
    if (
      pending.some(
        (other) =>
          gap.path === other.path &&
          gap.title === other.title &&
          gap.kind === other.kind &&
          gap.distribution?.selector === other.distribution?.selector,
      )
    )
      continue;
    const index = pending.findIndex(
      (other) =>
        gap.kind === "prior" &&
        other.kind === "prior" &&
        gap.path === other.path,
    );
    if (index < 0) {
      pending.push(gap);
      continue;
    }
    const current = pending[index];
    pending[index] = {
      ...current,
      options: [
        ...new Set([
          current.title,
          ...(current.options ?? []),
          gap.title,
          ...(gap.options ?? []),
        ]),
      ],
    };
  }
  return pending;
}

export function timedOutRefinement(plan: StudyPlan) {
  const report = plan.report!;
  plan.limited = true;
  report.optimal = false;
  if (!report.limitedBy.includes("time")) report.limitedBy.push("time");
  if (!report.reasons.some((r) => r.code === "time"))
    report.reasons.push({ code: "time", scope: "route", evidenceRefs: [] });
  return plan;
}

export function accountForRefinement(plan: StudyPlan, residual: StudyPlan) {
  const report = plan.report!,
    next = residual.report!;
  for (const key of ["expanded", "rejected", "pruned"] as const)
    report.counters[key] += next.counters[key];
  report.counters.peakFrontier = Math.max(
    report.counters.peakFrontier,
    next.counters.peakFrontier,
  );
  plan.expanded = report.counters.expanded;
  for (const limit of next.limitedBy) {
    if (!report.limitedBy.includes(limit)) report.limitedBy.push(limit);
    if (!report.reasons.some((r) => r.code === limit))
      report.reasons.push({ code: limit, scope: "route", evidenceRefs: [] });
    if (limit !== "missing_evidence" && limit !== "catalog_partial")
      plan.limited = true;
  }
  report.optimal = false;
  if (plan.search && residual.search)
    for (const key of [
      "generated",
      "discarded",
      "duplicates",
      "routes",
      "evaluated",
      "oversized",
      "unfinished",
      "rounds",
      "finalized",
      "rejectedCandidates",
    ] as const)
      plan.search[key] = (plan.search[key] ?? 0) + (residual.search[key] ?? 0);
}

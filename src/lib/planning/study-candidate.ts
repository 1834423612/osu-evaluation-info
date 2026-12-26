import type { Route } from "./reference-needs.ts";
import type { StudyPlan, Proposal } from "./reference-solver.ts";
import type { Solution } from "./reference-optimizer.ts";

export function routeIdentity(route: Route) {
  return JSON.stringify(
    route.needs
      .map((n) => [
        n.path,
        n.code,
        n.amount ?? null,
        !!n.supplemental,
        !!n.reused,
      ])
      .sort(),
  );
}

export function assignmentKey(picks: Proposal[]) {
  return JSON.stringify(
    picks
      .map((p) => [
        p.path,
        p.code,
        p.term,
        p.campus,
        p.credits,
        p.estimatedHours ?? null,
        p.observedTerm,
        !!p.conditional,
        // Bind bare program identifiers used for conditional admission.
        // Raw catalog wording does not belong in the assignment witness.
        (p.review ?? []).filter((m) => /^[A-Z][A-Z0-9-]{1,29}$/.test(m)).sort(),
        [...p.prerequisites].sort(),
      ])
      .sort(),
  );
}

export type StudyWitness = {
  version: 1;
  route: string;
  width: number;
  assignment: string;
  publication: string;
  policy: string;
  refinement?: {
    original: string;
    retained: string[];
    residual: string;
    width: number;
  }[];
};
export const policyVersion = "4";

// Keep the established placement objective as the last comparison for
// otherwise equivalent routes. Do not add unnecessary classes solely to shrink a shortfall.
export function rankVector(plan: StudyPlan, route: Route, s: Solution) {
  const omissions = new Set(
    plan.gaps.map((g) => JSON.stringify([g.path, g.kind, g.title])),
  ).size;
  const unresolved =
    plan.degree?.filter((d) => d.state === "missing" || d.state === "partial")
      .length ?? 0;
  return [
    Number(!!plan.blockedByExisting),
    s.requiredMissing + route.gaps.length,
    omissions,
    unresolved,
    Number(!!plan.budget?.remaining),
    Number(!!plan.scenarioOnly),
    s.omitted,
    s.caution,
    Number(plan.picks.some((p) => p.conditional || p.credits === null)),
    plan.picks.reduce(
      (n, p) =>
        n +
        (p.history
          ? Math.round(
              1000 * (1 - (p.history.recencySupport ?? 0) * p.history.coverage),
            )
          : 0),
      0,
    ),
    plan.terms.reduce(
      (sum, t) => sum + Math.round((t.abovePreference ?? 0) * 1e6),
      0,
    ),
    route.cost,
    s.score,
  ];
}
export function compareRank(x: number[], y: number[]) {
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

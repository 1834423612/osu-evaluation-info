import {
  solveReference,
  studySnapshot,
  type StudyInput,
  type StudyPlan,
} from "./reference-solver.ts";
import { assignmentKey, policyVersion } from "./study-candidate.ts";
import { scenarioId } from "./study-session.ts";
import { rankRiskWindows } from "./study-risk-graph.ts";
import { counterfactual } from "./study-counterfactual.ts";
import type { Campus } from "./reference-model.ts";
import { probeRisks } from "./study-risk.ts";
import { campusDecisions } from "./campus-feasibility.ts";
export { scenarioId };

type Metrics = {
  visits: number;
  lastWindows: number | null;
  peak: number;
  unknown: number;
  workdays: number | null;
  workTerm?: string;
  missing?: number;
  approvals?: number;
  deviation?: number;
};
export type PortfolioOption = {
  scenarioId: string;
  preview: StudyPlan;
  objectives: ("regional" | "timing" | "work")[];
  declaredChanges: string[];
  metrics: Metrics;
};
type EarlyTrial = {
  code: string;
  from: string;
  term: string;
  campus: Campus;
  status: "found" | "incomplete" | "locked";
};
export type StudyPortfolio = {
  trials?: EarlyTrial[];
  options: PortfolioOption[];
  limited: boolean;
  reason: "distinct" | "same" | "incomplete";
};

export function dominates(a: Metrics, b: Metrics) {
  if (a.workTerm !== b.workTerm) return false;
  let better = false;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)]) as Set<
    keyof Metrics
  >) {
    const x = a[k],
      y = b[k];
    if (x === y) continue;
    if (x == null || y == null || x > y) return false;
    better = true;
  }
  return better;
}
function check(input: StudyInput, p: StudyPlan) {
  if (
    p.key !== studySnapshot(input) ||
    p.publication !== input.catalog.publication ||
    p.witness?.policy !== policyVersion ||
    p.witness.assignment !== assignmentKey(p.picks)
  )
    throw Error("stale_preview");
}
export function selectScenario(
  portfolio: StudyPortfolio,
  id: string,
  input: StudyInput,
) {
  const choice = portfolio.options.find((o) => o.scenarioId === id);
  if (
    !choice ||
    scenarioId(choice.preview) !== id ||
    choice.preview.blockedByExisting
  )
    throw Error("stale_preview");
  check(input, choice.preview);
  return choice;
}

function metrics(input: StudyInput, p: StudyPlan): Metrics {
  const visits = campusDecisions(input, p).filter(
    (d) => d.homeCampus !== "COL" && d.visitCount > 0,
  );
  const loads = p.terms.map((t) => t.load);
  const mean = loads.reduce((a, b) => a + b, 0) / Math.max(1, loads.length);
  return {
    visits: visits.reduce((n, d) => n + d.visitCount, 0),
    approvals: visits.filter((d) => d.decision === "review").length,
    missing:
      p.gaps.length +
      (p.degree?.filter((d) => d.state === "missing" || d.state === "partial")
        .length ?? 0),
    peak: Math.max(0, ...loads),
    deviation: loads.reduce((n, h) => n + (h - mean) ** 2, 0),
    unknown:
      p.checks.length +
      p.picks.filter(
        (x) => x.conditional || x.credits === null || x.review.length,
      ).length,
    workdays: null,
    lastWindows: null,
  };
}
// An explicitly forced placement (including its campus) is a what-if. Never
// mix that result or its additional permission requirements into the shortlist.
function earlier(
  input: StudyInput,
  base: StudyPlan,
  deadline: number,
  nodes?: number,
) {
  if (performance.now() >= deadline || !base.picks.length) return [];
  const graph = rankRiskWindows(input, base);
  const periods = base.terms.map((t) => t.term);
  const roots = graph.filter((r) => r.term > periods[0] && r.chain.length >= 2);
  const chain =
    roots
      .filter((r) => r.conditionalChain && r.chain.length > 2)
      .sort(
        (a, b) =>
          a.candidateTerms.length - b.candidateTerms.length ||
          Number(b.term) - Number(a.term),
      )[0]?.chain ??
    roots.toSorted((a, b) => b.chain.length - a.chain.length)[0]?.chain ??
    [];
  const capstones = graph.filter(
    (r) =>
      !r.affected.length &&
      r.term === periods.at(-1) &&
      r.candidateTerms[0] < r.term,
  );
  const locked = graph.filter((r) =>
    input.options.adjustments?.some((e) => "term" in e && e.code === r.course),
  );
  const candidates = new Set([
    ...locked.map((r) => r.course),
    ...chain.slice(0, -1),
    ...capstones.map((r) => r.course),
    ...roots.map((r) => r.course),
  ]);
  const trials: EarlyTrial[] = [];
  for (const code of candidates) {
    if (trials.length >= 3 || performance.now() >= deadline) break;
    const row = graph.find((r) => r.course === code)!;
    const pick = base.picks.find((p) => p.code === code);
    const prior = periods.filter((t) => t < row.term);
    if (!pick || !prior.length) continue;
    const term =
      row.candidateTerms.filter((t) => t < row.term).at(-1) ??
      (row.conditionalChain && row.course === chain[0]
        ? prior.findLast((t) => t.endsWith(row.term.slice(-1)))
        : undefined) ??
      prior.at(-1)!;
    const campus = pick.campus ?? input.catalog.campus;
    const result = counterfactual(
      input,
      base,
      { kind: "forceTerm", code, term, campus },
      { deadline, nodes },
    );
    trials.push({
      code,
      from: row.term,
      term,
      campus,
      status:
        result.outcome === "witness_on_time"
          ? "found"
          : result.reason === "locked"
            ? "locked"
            : "incomplete",
    });
  }
  return trials;
}
type Options = { deadline?: number; nodes?: number; preferred?: string };
export function compareStudy(
  input: StudyInput,
  base: StudyPlan,
  { deadline = performance.now() + 40000, nodes, preferred }: Options = {},
): StudyPortfolio {
  check(input, base);
  const retained = new Map<string, PortfolioOption>();
  const collect = (preview: StudyPlan) => {
    if (
      preview.blockedByExisting ||
      !!preview.scenarioOnly !== !!base.scenarioOnly ||
      (preview.budget?.remaining ?? 0) > (base.budget?.remaining ?? 0) ||
      preview.gaps.length > base.gaps.length
    )
      return;
    const id = scenarioId(preview);
    if (retained.has(id)) return;
    const m = metrics(input, preview);
    if (
      m.missing! > (retained.values().next().value?.metrics.missing ?? Infinity)
    )
      return;
    retained.set(id, {
      scenarioId: id,
      preview,
      objectives: [],
      declaredChanges: [],
      metrics: m,
    });
  };
  collect(base);
  if (!retained.size || performance.now() >= deadline)
    return {
      options: [...retained.values()],
      limited: true,
      reason: "incomplete",
    };
  const best = solveReference(input, { collect, deadline, nodes, perRoute: 3 });
  collect(best);
  // Selection must not depend on the order of responses or elective lists.
  const [primary, ...alternates] = retained.values();
  const all = [
    primary,
    ...alternates.sort((a, b) => (a.scenarioId < b.scenarioId ? -1 : 1)),
  ].slice(0, 12);
  const probeCandidates = [
    ...new Set([
      primary,
      ...all.filter((o) => o.scenarioId === preferred),
      ...all,
    ]),
  ].slice(0, 3);
  for (const o of probeCandidates) {
    if (performance.now() + 80 >= deadline) break;
    const rows = probeRisks(input, o.preview, { deadline, nodes });
    // Compare only the probed root causes. An unfinished probe must remain
    // unknown, including when an alternate can only be shown in a later term.
    if (
      rows.length &&
      rows.every(
        (r) =>
          r.outcome === "proved_no_in_horizon" ||
          r.outcome === "witness_on_time",
      )
    )
      o.metrics.lastWindows = rows.filter(
        (r) => r.outcome === "proved_no_in_horizon",
      ).length;
  }
  const front = all.filter(
    (o) => !all.some((p) => dominates(p.metrics, o.metrics)),
  );
  const options = [all[0]];
  function add(o?: PortfolioOption) {
    if (o && options.length < 3 && !options.includes(o)) options.push(o);
  }
  add(all.find((o) => o.scenarioId === preferred));
  const balance = (a: PortfolioOption, b: PortfolioOption) =>
    a.metrics.peak - b.metrics.peak ||
    a.metrics.deviation! - b.metrics.deviation!;
  const regional = front.toSorted(
    (a, b) =>
      a.metrics.visits - b.metrics.visits ||
      a.metrics.approvals! - b.metrics.approvals! ||
      balance(a, b),
  )[0];
  const timing = front
    .filter((o) => o.metrics.lastWindows !== null)
    .sort(
      (a, b) =>
        a.metrics.lastWindows! - b.metrics.lastWindows! ||
        a.metrics.unknown - b.metrics.unknown ||
        balance(a, b),
    )[0];
  regional?.objectives.push("regional");
  timing?.objectives.push("timing");
  add(regional);
  add(timing);
  for (const o of front) add(o);
  // Report a materially different fallback without attaching a preference
  // when the Pareto frontier collapses to the original recommendation.
  if (options.length === 1) add(all[1]);
  const trials = earlier(input, base, deadline, nodes);
  const limited =
    !!best.limited || performance.now() >= deadline || retained.size > 12;
  return {
    options,
    trials,
    limited,
    reason:
      options.length > 1
        ? "distinct"
        : limited || all.length > 1
          ? "incomplete"
          : "same",
  };
}

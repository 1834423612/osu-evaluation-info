import { creditBudget, isBreadth } from "./degree-budget.ts";
import { degreeCreditKey } from "./degree-overlap.ts";
import type { Route } from "./reference-needs.ts";
import {
  replayAssignment,
  type PlacementProblem,
  type Slot,
  type Solution,
} from "./reference-optimizer.ts";
import type { prepareStudy, StudyInput } from "./reference-profile.ts";
import type { StudyPlan } from "./reference-solver.ts";
import { createMixCost } from "./study-mix.ts";
import { distributionGaps } from "./degree-distribution.ts";
import { assignmentKey, rankVector, routeIdentity } from "./study-candidate.ts";

type Profile = ReturnType<typeof prepareStudy>;
type Choice = { route: Route; problem: PlacementProblem };
type Candidate = Choice & { solution: Solution };
type Compile = (
  input: StudyInput,
  profile: Profile,
  route: Route,
) => PlacementProblem;
const path = "degree/elective/space/";
const courseKey = (code: string) =>
  degreeCreditKey(code).replace(/\.\d{1,2}$/, "");

// The same deterministic extension is compiled from current catalog evidence
// for both preview and application. Only ordinary breadth candidates qualify.
function extend(
  input: StudyInput,
  profile: Profile,
  choice: Choice,
  compile: Compile,
  planned: StudyPlan["picks"],
  expected?: string,
) {
  const { route, problem } = choice;
  if (
    !input.options.degree?.complete ||
    input.plan.semesters.some((s) => s.courses.length) ||
    !route.needs.some((n) => isBreadth(n.path)) ||
    !creditBudget(input, profile, [], route)?.beyondCapacity
  )
    return;
  const chosen = new Set(planned.map((p) => p.code));
  const vacancies = route.needs.filter(
    (n) =>
      isBreadth(n.path) && !chosen.has(n.code) && profile.breadth.has(n.code),
  );
  if (!vacancies.length) return;
  const used = new Set(
    [...Object.keys(profile.fixed), ...route.needs.map((n) => n.code)].map(
      courseKey,
    ),
  );
  const excluded = new Set(
    problem.variables.flatMap((v) => v.slots.flatMap((s) => s.excludes)),
  );
  const candidates = [...profile.breadth]
    .filter(
      ([code, b]) =>
        b.hours <= 2 &&
        !used.has(courseKey(code)) &&
        !excluded.has(code) &&
        profile.reachable.get(code)?.length,
    )
    .sort(([a, x], [b, y]) => x.rank - y.rank || (a < b ? -1 : a > b ? 1 : 0));
  // Replace only omitted optional choices one-for-one. A substitution may
  // neither grow the route nor increase the credits allocated to breadth.
  const needs = route.needs.slice();
  let replaced = 0;
  for (const [code, item] of candidates) {
    if (replaced >= 2 || !vacancies.length) break;
    if (used.has(courseKey(code))) continue;
    const i = vacancies.findIndex(
      (n) => profile.breadth.get(n.code)!.hours >= item.hours,
    );
    if (i < 0) continue;
    const [vacancy] = vacancies.splice(i, 1);
    needs[needs.indexOf(vacancy)] = { code, path: path + String(++replaced) };
    used.add(courseKey(code));
  }
  if (!replaced) return;
  const augmented = { ...route, needs };
  if (expected !== undefined && routeIdentity(augmented) !== expected) return;
  return { route: augmented, problem: compile(input, profile, augmented) };
}

export function replayChoices(
  input: StudyInput,
  profile: Profile,
  choices: Choice[],
  compile: Compile,
  identity: string,
  planned: StudyPlan["picks"],
) {
  if (typeof identity !== "string" || !identity.includes(path)) return choices;
  return choices.flatMap(
    (c) => extend(input, profile, c, compile, planned, identity) ?? [],
  );
}

type Finalize = (candidate: Candidate) => StudyPlan;

function placements(solution: Solution) {
  const assignment: Record<string, number> = {};
  const campuses: Record<string, Slot["campus"]> = {};
  for (const [code, s] of Object.entries(solution.selection))
    if (s) {
      assignment[code] = s.at;
      campuses[code] = s.campus;
    }
  return { assignment, campuses };
}

// Recompute diagnostics from the verified selection. Replay validates load
// and hard constraints but deliberately leaves timing and mixing unscored.
export function finishReplay(
  candidate: Candidate,
  verified: Exclude<ReturnType<typeof replayAssignment>, false>,
  finalize: Finalize,
) {
  const timing = Object.values(verified.selection).reduce(
    (n, s) => n + (s?.timingCost ?? 0),
    0,
  );
  const mix = createMixCost(candidate.problem)?.(verified.selection) ?? 0;
  const load = verified.score;
  const solution = {
    ...candidate.solution,
    ...verified,
    timing,
    mixCost: mix,
    loadCost: load,
    score: timing + mix + load,
  };
  const result = finalize({ ...candidate, solution });
  if (result.search?.objective) {
    const objective = {
      ...result.search.objective,
      timing,
      load,
      mix,
      requiredMissing: verified.requiredMissing,
      routeCost: candidate.route.cost,
      gaps: candidate.route.gaps.length,
      omitted: verified.omitted,
      caution: verified.caution,
    };
    result.search = {
      ...result.search,
      objective,
      rankVector: rankVector(result, candidate.route, solution),
    };
  }
  return result;
}

// A missing elective can cast a scheduling preference on an already
// assigned course. Once saved, that course is fixed and the preference
// disappears. Break such ties by route identity only when all placements
// and other issues agree, including audit, checks, and workload.
function stableAlternative(
  profile: Profile,
  selected: Candidate,
  choices: Choice[],
  plan: StudyPlan,
  finalize: Finalize,
  deadline: number,
) {
  const pools = new Map(
    profile.projection.tree.nodes
      .filter(
        (n) =>
          n.options.length > 1 &&
          n.rules.some((r) => r.kind === "xfromcourseset"),
      )
      .map((n) => [n.path, n.options]),
  );
  const gaps = plan.gaps.filter(
    (g) => g.kind === "prior" && pools.get(g.path)?.includes(g.title),
  );
  if (!gaps.length) return plan;
  const { assignment, campuses } = placements(selected.solution);
  const identity = routeIdentity(selected.route);
  const alternatives = choices
    .filter(
      (c) =>
        c.route.cost === selected.route.cost &&
        c.route.amount === selected.route.amount &&
        c.route.count === selected.route.count,
    )
    .map((c) => ({ ...c, id: routeIdentity(c.route) }))
    .filter((c) => c.id < identity)
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  let tried = 0;
  for (const { route, problem } of alternatives) {
    if (performance.now() >= deadline || tried >= 3) break;
    const gap = gaps.find(
      (g) => !route.needs.some((n) => n.path === g.path && n.code === g.title),
    );
    if (!gap) continue;
    const replacement = route.needs.find(
      (n) =>
        n.path === gap.path &&
        pools.get(n.path)!.includes(n.code) &&
        !selected.route.needs.some((v) => v.code === n.code),
    );
    if (
      !replacement ||
      routeIdentity({
        ...route,
        needs: route.needs.map((n) =>
          n === replacement ? { ...n, code: gap.title } : n,
        ),
      }) !== identity
    )
      continue;
    tried++;
    const verified = replayAssignment(problem, assignment, campuses);
    if (
      !verified ||
      verified.requiredMissing !== selected.solution.requiredMissing ||
      verified.omitted !== selected.solution.omitted ||
      verified.caution !== selected.solution.caution
    )
      continue;
    const extra = distributionGaps(profile, route, verified.selection);
    const result = finishReplay(
      {
        problem,
        route: { ...route, gaps: [...route.gaps, ...extra] },
        solution: selected.solution,
      },
      verified,
      finalize,
    );
    const next = result.gaps.find(
      (g) =>
        g.kind === "prior" &&
        g.path === gap.path &&
        g.title === replacement.code,
    );
    if (!next || result.blockedByExisting || performance.now() >= deadline)
      continue;
    const same = (a: unknown, b: unknown) =>
      JSON.stringify(a) === JSON.stringify(b);
    if (
      !same(
        plan.gaps.filter((g) => g !== gap),
        result.gaps.filter((g) => g !== next),
      )
    )
      continue;
    if (
      (
        [
          "picks",
          "terms",
          "budget",
          "degree",
          "checks",
          "matched",
          "matches",
          "sequence",
        ] as const
      ).every((k) => same(plan[k], result[k]))
    )
      return result;
  }
  return plan;
}

// Never put these optional variables into the beam. The selected course,
// term, campus and assignment of every original pick must survive unchanged.
export function fillStudySlots(
  input: StudyInput,
  profile: Profile,
  selected: Candidate | undefined,
  compile: Compile,
  plan: StudyPlan,
  finalize: Finalize,
  deadline = Infinity,
  choices: Choice[] = [],
): StudyPlan {
  if (
    !selected ||
    plan.blockedByExisting ||
    !input.options.degree?.complete ||
    input.plan.semesters.some((s) => s.courses.length) ||
    plan.budget?.paused ||
    !plan.picks.length ||
    selected.solution.unfinished ||
    performance.now() >= deadline
  )
    return plan;
  if (!plan.budget?.beyondCapacity)
    return stableAlternative(
      profile,
      selected,
      choices,
      plan,
      finalize,
      deadline,
    );
  const extension = extend(input, profile, selected, compile, plan.picks);
  if (!extension) return plan;
  const { problem } = extension;
  const { assignment, campuses } = placements(selected.solution);
  const free = selected.solution.loads.map((t) =>
    t.blocked
      ? 0
      : Math.min(
          problem.capacity,
          problem.preferredCapacity ?? problem.capacity,
        ) -
        t.amount -
        (t.reserve ?? 0),
  );
  const extras = problem.variables.filter((v) => v.path.startsWith(path));
  const heavy = selected.solution.loads.map((t) => t.heavy);
  let added = 0;
  for (const v of extras) {
    // A named missing course keeps its reserved credits, even if it does not fit today.
    const slot = v.slots
      .filter(
        (s) =>
          !s.practicum &&
          s.amount <= free[s.at] &&
          s.heavy + heavy[s.at] <= problem.heavyLimit,
      )
      .sort((a, b) => free[a.at] - free[b.at] || a.at - b.at)[0];
    if (!slot) continue;
    assignment[v.code] = slot.at;
    campuses[v.code] = slot.campus;
    free[slot.at] -= slot.amount;
    heavy[slot.at] += slot.heavy;
    added++;
  }
  if (!added || performance.now() >= deadline) return plan;
  const verified = replayAssignment(problem, assignment, campuses);
  if (
    !verified ||
    verified.requiredMissing !== selected.solution.requiredMissing ||
    verified.caution > selected.solution.caution
  )
    return plan;
  const result = finishReplay(
    { ...extension, solution: selected.solution },
    verified,
    finalize,
  );
  if (
    performance.now() >= deadline ||
    result.blockedByExisting ||
    !result.budget ||
    result.budget.projected <= plan.budget.projected ||
    JSON.stringify(result.gaps) !== JSON.stringify(plan.gaps) ||
    JSON.stringify(result.degree) !== JSON.stringify(plan.degree) ||
    assignmentKey(result.picks.filter((p) => !p.path.startsWith(path))) !==
      assignmentKey(plan.picks)
  )
    return plan;
  return result;
}

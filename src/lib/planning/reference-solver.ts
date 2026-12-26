import { validatesLocks } from "./study-adjustments.ts";
import { nursingWindow, nursingAutumnBound } from "./nursing-entry.ts";
import { transitionClock } from "./transition-policy.ts";
import {
  seasonPolicy,
  seasonThrough,
  seasonalSwap,
  type SeasonSupport,
} from "./study-season-history.ts";
import { fillStudySlots, finishReplay, replayChoices } from "./study-replay.ts";
import {
  combineChoices,
  findChoice,
  replayPicks,
  accountForRefinement,
  lockedIssues,
  timedOutRefinement,
} from "./study-refinement.ts";
import {
  assignmentKey,
  routeIdentity,
  rankVector,
  compareRank,
  policyVersion,
  type StudyWitness,
} from "./study-candidate.ts";
import { applicationWindow } from "./entry-applicability.ts";
import {
  studyStamp,
  studyPlanStamp,
  studyChoicesStamp,
} from "./study-session.ts";
import { searchReportSchema, type SearchReport } from "./solver-status.ts";
import {
  reviewSequence,
  sequenceEvidence,
  type SequenceReview,
} from "./reference-solver-sequence.ts";
import {
  fullRouteDomains,
  type RouteTiming,
} from "./reference-optimizer-domains.ts";
import { savedIntent } from "./study-intent.ts";
import { guidePathways, selectedPathways } from "./study-pathways.ts";
import { coreBuffer, termPreference } from "./catalog-boundaries.ts";
import { balancePools, distributionGaps } from "./degree-distribution.ts";
import { additionalChecks, poolRisk } from "./degree-advisory.ts";
import {
  withBreadth,
  creditBudget,
  isBreadth,
  type Budget,
} from "./degree-budget.ts";
import { withPrerequisites, stageCost } from "./guided-sequence.ts";
import { checkDegree, type DegreeRow } from "./degree-check.ts";
import { degreeRoutes } from "./degree-supplements.ts";
import { planSchema, type Plan } from "./model.ts";
import { addPlanningCourse, boardCourses } from "./workspace.ts";
import { courseCampus } from "./schedule.ts";
import {
  exactHours,
  homeFor,
  type ForecastReservation,
} from "./study-campus.ts";
import { resolveRules } from "./rule-resolution.ts";
import { visitConflict, visitReview } from "./campus-feasibility.ts";
import {
  refCodeParts,
  assignmentCareer,
  type Campus,
} from "./reference-model.ts";
import { savedStudyGoal } from "./study-settings.ts";
import { projectReference, sameReference } from "./reference-plan.ts";
import {
  confirmedPaths,
  referenceCoverages,
  referenceBranch,
  referenceOption,
} from "./reference-coverage.ts";
import { allocationEvidence } from "./academic-evidence.ts";
import { placedCatalogEvidence } from "./schedule.ts";
import { ruleRoutes, type Route, type StudyIssue } from "./reference-needs.ts";
import {
  prepareStudy,
  periodLabel,
  type StudyInput,
} from "./reference-profile.ts";
import {
  scale,
  units,
  exceedsStudyLimit,
  optimizePlacement,
  reviewMessages,
  plannedPath,
  supportingCourses,
  dependencies,
  validateAssignment,
  replayAssignment,
  placementAt,
  type PlacementProblem,
  type Predicate,
  type Solution,
  type Variable,
} from "./reference-optimizer.ts";

// A rejected grade or placement compiles to false without a course code.
// A reviewable or independently satisfiable OR arm must stay open.
function rejectedRequirement(p: Predicate): boolean {
  if (p.op === "all") return p.args.some(rejectedRequirement);
  if (p.op === "any")
    return p.args.length > 0 && p.args.every(rejectedRequirement);
  return p.op === "false";
}

export {
  planningHorizon,
  periodLabel,
  type StudyInput,
  type StudyOptions,
} from "./reference-profile.ts";
export type { StudyIssue } from "./reference-needs.ts";
export type Proposal = {
  offeringHistory?: SeasonSupport;
  history?: import("./study-offering-evidence.ts").OfferingEvidence;
  conditional?: boolean;
  campus?: Campus;
  estimatedHours?: number;
  code: string;
  path: string;
  term: string;
  observedTerm: string;
  credits: number | null;
  review: string[];
  heavy: boolean;
  demands?: import("./study-preferences.ts").Demand[];
  prerequisites: string[];
  minimumPrior?: number;
  introductory?: boolean;
};
export type ExistingMatch = {
  code: string;
  path: string;
  courseId: string;
  term: string;
  status: "planned" | "in-progress" | "completed";
  linked: boolean;
};
export type StudyPlan = {
  risks?: import("./study-risk.ts").StudyRisk[];
  scenarioOnly?: true;
  witness?: StudyWitness;
  sequence?: SequenceReview;
  report?: SearchReport;
  search?: RouteSearch;
  timing?: RouteTiming[];
  reservations?: ForecastReservation[];
  degree?: DegreeRow[];
  budget?: Budget;
  matches: ExistingMatch[];
  blockedByExisting?: boolean;
  key: string;
  publication: string;
  limited: boolean;
  expanded: number;
  priorCredits: number;
  picks: Proposal[];
  terms: {
    term: string;
    abovePreference?: number;
    load: number;
    reservedHours?: number;
    practicum?: import("./degree-practicum.ts").FieldReserve;
    fixedHeavy?: number;
    knownCredits: number;
    blocked: boolean;
    heavy: number;
    locked: number;
  }[];
  gaps: StudyIssue[];
  checks: StudyIssue[];
  matched: { path: string; code: string }[];
};

// Keep the real instant on the request. These are the two temporal rules
// that can change a result, even if the catalog itself has not changed.
export function studyOptionIdentity(input: StudyInput) {
  const { entryAsOf, ...options } = input.options;
  return studyChoicesStamp([
    options,
    applicationWindow(options.degree?.admission, entryAsOf),
    ...(input.tree.program.code === "NURSING-BS" ||
    input.tree.program.code === "NUR-PRE"
      ? [nursingWindow(entryAsOf), nursingAutumnBound(entryAsOf)]
      : []),
    transitionClock(input),
    seasonThrough(input),
  ]);
}

// UI staleness guard only. This is not an authorization token. The application
// step also validates every selected term against freshly prepared constraints.
export function studySnapshot(input: StudyInput) {
  return studyStamp([
    input.tree.edition,
    input.tree.program,
    input.tree.version,
    input.tree.nodes,
    input.tree.omitted,
    input.catalog,
    input.catalogs,
    studyOptionIdentity(input),
    policyVersion,
    input.experiment,
    input.history,
    ...(input.options.offeringHistory
      ? [seasonPolicy, input.offeringHistory]
      : []),
    ...(input.sequence?.enabled ? [sequenceEvidence(input)] : []),
    studyPlanStamp(input.plan),
  ]);
}

type Prepared = ReturnType<typeof prepareStudy>;
export function createProblem(
  input: StudyInput,
  profile: Prepared,
  route: Route,
): PlacementProblem {
  const source = new Map(
    input.tree.nodes.map((n, i) => [n.path, n.priority ?? i + 1000]),
  );
  const variables: Variable[] = route.needs
    .filter((n) => !Object.hasOwn(profile.fixed, n.code))
    .map((n) => ({
      code: n.code,
      path: n.path,
      ...(n.supplemental && { supplemental: true }),
      slots: (profile.slots.get(n.code) ?? []).filter(
        (s) => n.amount === undefined || s.amount === n.amount,
      ),
      priority: isBreadth(n.path) ? 1e9 : (source.get(n.path) ?? 0),
    }));
  if (input.options.degree) {
    const selected = new Set([
      ...Object.keys(profile.fixed),
      ...variables.map((v) => v.code),
    ]);
    const byTitle = new Map<string, string>();
    const hints = new Map(input.tree.nodes.map((n) => [n.path, n]));
    const entry = input.options.degree.entry;
    const title = (v: Variable) => {
      const s = v.slots[0];
      return s
        ? profile.index.at(v.code, s.observedTerm, s.campus!)?.title?.trim()
        : "";
    };
    for (const v of variables) {
      const label = title(v);
      if (label && /\bI$/.test(label))
        byTitle.set(v.code.split(" ")[0] + " " + label, v.code);
    }
    // A GE language sequence can start later than the first term.
    // Never postpone one that feeds a non-language course in this route.
    const languageCourses = new Set(
      variables.filter((v) => v.path === "degree/F8").map((v) => v.code),
    );
    const delayedLanguage =
      languageCourses.size > 0 &&
      !variables.some(
        (v) =>
          !languageCourses.has(v.code) &&
          v.slots.some((s) =>
            s.depends.some((d) =>
              dependencies(d).some((c) => languageCourses.has(c)),
            ),
          ),
      );
    for (const v of variables) {
      const label = title(v);
      const previous = label?.endsWith(" II")
        ? byTitle.get(v.code.split(" ")[0] + " " + label.slice(0, -1))
        : undefined;
      const breadth = isBreadth(v.path);
      const chain = variables.filter(
        (target) =>
          target.code !== v.code &&
          target.slots.some((s) =>
            s.depends.some((d) => dependencies(d).includes(v.code)),
          ),
      ).length;
      // A standalone GE or CIV course can fill a later gap. Class level
      // alone does not give it the deadline of an early major prerequisite.
      const flexible =
        !chain && /^degree\/(F[3-7]|T[1-8]|CIV|BA)$/.test(v.path);
      const language =
        delayedLanguage && v.path === "degree/F8"
          ? Number(/ 110([123])\b/.exec(v.code)?.[1] ?? 0)
          : 0;
      const advance = chain && !language ? Math.min(5800, 1550 * chain) : 0;
      const buffer = coreBuffer(hints, v.path, label ?? "", v.code);
      v.slots = v.slots.map((s) => {
        const depends = s.depends.map((d) => plannedPath(d, selected));
        // Strong sequencing preference for an explicitly listed prior
        // course when the department titles them Part I and Part II.
        if (previous && depends.flatMap(dependencies).includes(previous))
          depends.push({ op: "course", code: previous, order: "before" });
        const row = profile.index.at(
          v.code,
          s.observedTerm,
          s.campus ?? input.catalog.campus,
        );
        const stage =
          s.timingCost ??
          (language
            ? Math.max(0, s.at - language) ** 2 * 130
            : row
              ? stageCost(input, row, s.at, profile.periods, flexible)
              : 0);
        const timingCost = breadth
          ? Number.parseInt(v.code.split(" ")[1]) >= 3000
            ? Math.max(0, 3 - s.at) ** 2 * 2600
            : 0
          : stage +
            advance * s.at +
            buffer *
              1200 *
              Math.max(0, s.at - profile.periods.length + 3) ** 2 +
            termPreference(hints, v.path, entry, profile.periods[s.at]);
        return {
          ...s,
          depends,
          timingCost,
          ...(s.beforeCreditOf && {
            beforeCreditOf: s.beforeCreditOf.filter((c) => selected.has(c)),
          }),
        };
      });
    }
    guidePathways(variables, profile.fixed, input.options);
  }
  return {
    variables,
    ...(input.options.degree && { existingMix: profile.existingMix }),
    ...(input.options.degree?.complete && {
      guided: true,
      summers: profile.periods.flatMap((p, i) => (p.endsWith("4") ? [i] : [])),
    }),
    locked: profile.locked,
    base: profile.base,
    fixed: profile.fixed,
    ...(input.options.preferredLimit && {
      preferredCapacity: units(input.options.preferredLimit),
    }),
    capacity: units(input.options.limit),
    heavyLimit: input.options.heavyLimit,
    prior: units(profile.priorCredits),
    betweenTerms: profile.betweenTerms,
  };
}

/** Confirmations are private to the selected edition and audit version.
 * Matching a completed course against other degree candidates is independent. */
function reservations(input: StudyInput, profile: Prepared) {
  const { plan, tree } = input;
  const program = plan.programs.find((p) => sameReference(p, tree));
  const pinned = new Map<string, string>();
  const conflicts: StudyIssue[] = [];
  if (!program) return { pinned, conflicts };
  const nodes = new Map(tree.nodes.map((n) => [n.path, n]));
  const rules = new Map(
    plan.requirements
      .filter((r) => r.programId === program.id)
      .map((r) => [r.id, r]),
  );
  const records = allocationEvidence(plan);
  const placed = placedCatalogEvidence(plan);
  for (const [id, ids] of confirmedPaths(plan, rules)) {
    const rule = rules.get(id)!;
    const path = rule.referenceRule?.path ?? "";
    const source = nodes.get(path);
    for (const cid of ids) {
      const record = records.get(cid);
      if (!record?.subject || !record.number || record.kind !== "course")
        continue;
      if (profile.historicalPlans.has(cid)) {
        profile.gaps.push({
          path,
          kind: "locked",
          title: record.subject + " " + record.number,
          detail: rule.title,
        });
        continue;
      }
      const code = record.subject + " " + record.number;
      const estimate = profile.estimates.get(code);
      const proof = placed.get(cid);
      const previous = pinned.get(code);
      if (
        !source?.options.includes(code) ||
        !referenceBranch(rules, rule).length ||
        !referenceOption(rule, record) ||
        (previous && previous !== path)
      ) {
        conflicts.push({
          path,
          kind: "duplicate",
          title: code,
          detail: rule.title,
        });
      } else if (
        !estimate?.fixed ||
        (record.status === "planned" &&
          (!proof ||
            proof.career !== assignmentCareer(program) ||
            proof.hours !== estimate.hours ||
            proof.campus !== courseCampus(plan, record, proof.term)))
      ) {
        conflicts.push({
          path,
          kind: "locked",
          title: code,
          detail: rule.title,
        });
      } else pinned.set(code, path);
    }
  }
  return { pinned, conflicts };
}
export function studyProblems(
  input: StudyInput,
  { width = 12 }: { width?: number } = {},
) {
  if (!Number.isInteger(width) || width < 1 || width > 256)
    throw Error("invalid_route_width");
  const profile = prepareStudy(input);
  const { pinned, conflicts } = reservations(input, profile);
  for (const [code, path] of pinned) {
    if (!profile.projection.tree.nodes.some((n) => n.path === path))
      conflicts.push({ title: code, path, kind: "locked" });
  }
  if (conflicts.length || profile.invalidCampus) {
    profile.gaps.push(...conflicts);
    // Expose a blocked preview, never a contradictory set of new placements.
    return {
      profile,
      pinned,
      limited: false,
      counts: { generated: 0, discarded: 0, duplicates: 0 },
      blockedByExisting: true,
      choices: [],
    };
  }
  const reserved = new Map(pinned);
  for (const r of profile.reservations)
    if (r.path && ![...reserved.values()].includes(r.path))
      reserved.set(r.code, r.path);
  for (const [code, path] of profile.intent.required)
    if (!reserved.has(code)) reserved.set(code, path);
  const survey = profile.possibleSurvey;
  // Count a proven institutional survey once without forging a major-specific
  // course or permitting an allocation to a rule that does not list it.
  if (
    input.options.degree &&
    survey?.confirmed &&
    profile.surveyPaths.length === 1 &&
    profile.estimates.get(survey.code)?.fixed &&
    !reserved.has(survey.code)
  ) {
    const node = profile.surveyPaths[0];
    if (
      !node.options.includes(survey.code) &&
      ![...reserved.values()].includes(node.path)
    )
      reserved.set(survey.code, node.path);
  }
  const selections = new Map<string, Set<string>>();
  for (const edit of input.options.adjustments ?? []) {
    if (edit.kind !== "pool" || edit.path.startsWith("degree/")) continue;
    const codes = new Set(edit.codes);
    for (const n of profile.projection.tree.nodes)
      if (n.path === edit.path || n.parent === edit.path)
        selections.set(n.path, codes);
  }
  const compiled = ruleRoutes(
    profile.projection.tree,
    profile.estimates,
    width,
    reserved,
    !!input.options.degree,
    poolRisk(profile),
    selections,
  );
  // The compiler groups an exhausted OR under its parent. When its last
  // remaining course conflicts with a saved placement, preserve the specific
  // leaf and evidence as on the initial preview. Never waive an overlap.
  for (const route of compiled.routes) {
    route.gaps = route.gaps.map((gap) => {
      if (gap.kind !== "unavailable" || gap.options?.length !== 1) return gap;
      const code = gap.options[0];
      const conflicts = profile.locked
        .filter(({ slot }) => slot.excludes.includes(code))
        .map(({ code }) => code);
      if (!conflicts.length) return gap;
      const leaves = profile.projection.tree.nodes.filter(
        (n) =>
          n.parent === gap.path &&
          n.options.length === 1 &&
          n.options[0] === code,
      );
      if (leaves.length !== 1) return gap;
      return {
        kind: "duplicate",
        path: leaves[0].path,
        title: code,
        detail: conflicts.join(", "),
      };
    });
  }
  const prior = compiled.routes.map((r) =>
    withPrerequisites(
      input,
      profile,
      input.options.degree
        ? balancePools(profile, additionalChecks(input, profile, r))
        : r,
    ),
  );
  const routes = withBreadth(
    input,
    profile,
    degreeRoutes(input, profile, prior),
  );
  return {
    profile,
    pinned,
    limited: compiled.limited,
    counts: compiled.counts,
    blockedByExisting: false,
    choices: routes.map((route) => ({
      route,
      problem: createProblem(input, profile, route),
    })),
  };
}

function existingMatches(
  route: Route,
  profile: Prepared,
  pinned: Map<string, string>,
): ExistingMatch[] {
  const matches: ExistingMatch[] = [];
  for (const { code, path } of route.needs) {
    const row = profile.observationsByCode.get(code);
    if (
      profile.projection.provisional.has(path) ||
      row?.course.studySuggestion ||
      !row?.course.id ||
      row.course.repeated ||
      profile.surveyPaths.some(
        (n) => n.path === path && !n.options.includes(code),
      )
    )
      continue;
    const { id: courseId, status } = row.course;
    if (
      status !== "completed" &&
      status !== "planned" &&
      status !== "in-progress"
    )
      continue;
    matches.push({
      code,
      path,
      courseId,
      status,
      term: row.term,
      linked: pinned.has(code),
    });
  }
  return matches;
}
type Ranked = { route: Route; problem: PlacementProblem; solution: Solution };
function score(a: Ranked, b: Ranked) {
  const x = a.solution,
    y = b.solution;
  return (
    Number(!!x.conflicts) - Number(!!y.conflicts) ||
    x.requiredMissing +
      a.route.gaps.length -
      (y.requiredMissing + b.route.gaps.length) ||
    x.omitted - y.omitted ||
    x.caution - y.caution ||
    a.route.cost - b.route.cost ||
    x.score - y.score
  );
}
/** Compute the transitive closure afresh for a proposed assignment and
 * again when committing. A mutable preview cannot establish its own proof.
 * Include co-requisites, provisional standing and saved tentative courses. */
function tentativeCodes(
  profile: Prepared,
  problem: PlacementProblem,
  selection: Solution["selection"],
  pending: ReadonlySet<string> = new Set(),
) {
  const uncertain = new Set(
    profile.reservations
      .filter((r) => !profile.observationsByCode.has(r.code))
      .map((r) => r.code),
  );
  const campuses = profile.projection.tree.program.campuses;
  const target = profile.projection.tree.program.code;
  for (const code of pending) uncertain.add(code);
  const items = problem.variables.flatMap((v) => {
    const s = selection[v.code];
    if (!s) return [];
    if (
      profile.index.awaitingTransfer(profile.periods[s.at]) ||
      s.review.includes(target) ||
      s.practicum ||
      s.projected ||
      v.supplemental ||
      isBreadth(v.path) ||
      profile.projection.provisional.has(v.path) ||
      (!!campuses.length && s.campus && !campuses.includes(s.campus))
    )
      uncertain.add(v.code);
    return [
      {
        code: v.code,
        slot: s,
        before: supportingCourses(s, selection, problem),
      },
    ];
  });
  // Manual plans are dependency links too. Their credit is already in base.
  // Walk these links in both preview and replay so the status of an arbitrary
  // chain cannot be laundered through a saved intermediate.
  const locked = (problem.locked ?? []).filter(
    (l) => profile.observationsByCode.get(l.code)?.course.status === "planned",
  );
  for (const { code, slot } of locked)
    if (slot.review.includes(target)) uncertain.add(code);
  const chain = [
    ...items,
    ...locked.map(({ code, slot }) => ({
      code,
      slot,
      before: supportingCourses(slot, selection, problem),
    })),
  ];
  const prior = profile.base.map(
    (_, i) =>
      units(profile.priorCredits) +
      profile.betweenTerms[i] +
      profile.base
        .slice(0, i)
        .reduce((n, b) => n + b.amount - (b.unverified ?? 0), 0),
  );
  for (let step = 0; step < chain.length; step++) {
    let changed = false;
    for (const { code, slot, before } of chain) {
      if (uncertain.has(code)) continue;
      const dependentCredit = locked.reduce(
        (sum, l) =>
          sum +
          (l.slot.at < slot.at && uncertain.has(l.code) ? l.slot.amount : 0),
        0,
      );
      const standing =
        !slot.minPrior ||
        slot.minPrior <=
          prior[slot.at] -
            dependentCredit +
            items.reduce(
              (sum, q) =>
                sum +
                (!uncertain.has(q.code) && q.slot.at < slot.at
                  ? q.slot.amount
                  : 0),
              0,
            );
      if (!standing || before.some((c) => uncertain.has(c))) {
        uncertain.add(code);
        changed = true;
      }
    }
    if (!changed) break;
  }
  return uncertain;
}
type RouteBudget = {
  perRoute?: number;
  collect?: (p: StudyPlan) => void;
  nodes?: number;
  maxWidth?: number;
  deadline?: number;
  frontier?: number;
};
type RouteSearch = {
  finalized?: number;
  rejectedCandidates?: number;
  rankVector?: number[];
  generated: number;
  discarded: number;
  duplicates: number;
  routes: number;
  evaluated: number;
  oversized: number;
  unfinished: number;
  width: number;
  rounds: number;
  objective?: {
    locked: number;
    requiredMissing: number;
    gaps: number;
    omitted: number;
    caution: number;
    routeCost: number;
    timing: number;
    load: number;
    mix: number;
  };
};

export function placementWidth(n: number) {
  return n <= 7 ? 4096 : n < 18 ? 128 : n < 55 ? 48 : n < 85 ? 20 : 8;
}

const defaultRouteNodes = 200000;
function searchRoutes(
  input: StudyInput,
  {
    nodes = defaultRouteNodes,
    maxWidth = 48,
    deadline = Infinity,
    frontier,
    perRoute = 3,
    collect,
  }: RouteBudget,
) {
  if (
    !Number.isInteger(perRoute) ||
    perRoute < 1 ||
    perRoute > 3 ||
    !Number.isSafeInteger(nodes) ||
    nodes < 0 ||
    nodes > defaultRouteNodes ||
    !Number.isInteger(maxWidth) ||
    maxWidth < 1 ||
    maxWidth > 48 ||
    Number.isNaN(deadline)
  )
    throw Error("invalid_route_budget");
  const counters = { expanded: 0, rejected: 0, pruned: 0, peakFrontier: 0 };
  const limited = new Set<SearchReport["limitedBy"][number]>();
  let width = Math.min(12, maxWidth);
  let batch = studyProblems(input, { width }),
    selectedBatch = batch;
  // Reserve part of the same budget, only if even all terms at their
  // hard caps cannot reach the goal. Never trade away a user lock.
  if (
    input.options.degree?.complete &&
    nodes >= 512 &&
    !input.plan.semesters.some((s) => s.courses.length) &&
    creditBudget(input, batch.profile, [])?.beyondCapacity
  )
    nodes -= Math.floor(nodes / 8);
  let selected: Ranked | undefined;
  let incumbent: StudyPlan | undefined;
  const tied: {
    candidate: Ranked;
    batch: typeof batch;
    plan: StudyPlan;
    width: number;
    identity: string;
  }[] = [];
  let tie = "";
  const retained = new Map<string, { plan: StudyPlan; rank: number[] }>();
  const snapshot = studySnapshot(input);
  const seen = new Set<string>();
  const search: RouteSearch = {
    generated: 0,
    discarded: 0,
    duplicates: 0,
    routes: 0,
    evaluated: 0,
    oversized: 0,
    unfinished: 0,
    width,
    rounds: 0,
    finalized: 0,
    rejectedCandidates: 0,
  };
  const full = (x?: Ranked) =>
    !!x &&
    !incumbent?.blockedByExisting &&
    !x.solution.conflicts &&
    !x.solution.requiredMissing &&
    !x.route.gaps.length;
  for (;;) {
    search.rounds++;
    search.generated += batch.counts.generated;
    search.discarded += batch.counts.discarded;
    search.duplicates += batch.counts.duplicates;
    // Recompilation may change intermediate pruning. Retain the validated
    // incumbent and its exact replay width, even if its route drops out.
    const queued = batch.choices.filter(({ route }) => {
      const key = JSON.stringify(route);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    search.routes += queued.length;
    const runnable = queued.filter((c) => c.problem.variables.length <= 180);
    search.oversized += queued.length - runnable.length;
    if (search.oversized) limited.add("route");
    for (const [i, choice] of runnable.entries()) {
      const left = nodes - counters.expanded;
      const expired = deadline !== Infinity && performance.now() >= deadline;
      if (left <= 0 || expired) {
        limited.add(expired ? "time" : "nodes");
        search.unfinished += runnable.length - i;
        break;
      }
      const n = choice.problem.variables.length;
      // Leave each remaining route a non-zero first pass. Smaller trees
      // return unused nodes, which the next route can immediately borrow.
      const reserve = Math.min(512, Math.floor(left / (runnable.length - i)));
      const allowance = left - (runnable.length - i - 1) * reserve;
      const others: Solution[] = [];
      const solution = optimizePlacement(choice.problem, placementWidth(n), {
        alternatives:
          perRoute === 1
            ? undefined
            : (other) => {
                others.push(other);
                return others.length < perRoute - 1;
              },
        nodes: allowance,
        deadline,
        frontier,
      });
      counters.expanded += solution.expanded;
      counters.rejected += solution.rejected ?? 0;
      counters.pruned += solution.pruned ?? 0;
      counters.peakFrontier = Math.max(
        counters.peakFrontier,
        solution.peakFrontier ?? 0,
      );
      for (const limit of solution.limits ?? []) limited.add(limit);
      if (solution.unfinished) {
        search.unfinished++;
        continue;
      }
      search.evaluated++;
      const signatures = new Set<string>();
      for (const attempt of [solution, ...others]) {
        if (signatures.size && performance.now() >= deadline) {
          limited.add("time");
          break;
        }
        const solution = attempt;
        const extra =
          input.options.degree && !solution.conflicts
            ? distributionGaps(batch.profile, choice.route, solution.selection)
            : [];
        const candidate: Ranked = {
          ...choice,
          solution,
          ...(extra.length && {
            route: { ...choice.route, gaps: [...choice.route.gaps, ...extra] },
          }),
        };

        const report: SearchReport = {
          scope: "route",
          result: "feasible",
          proof: "witness",
          optimal: false,
          limitedBy: [],
          outputTruncated: false,
          evidence: {
            eligibility: "confirmed",
            meeting: "unknown",
            linkage: "unknown",
            seat: "unknown",
          },
          counters,
          reasons: [],
        };
        const plan = finalizeCandidate(
          input,
          batch,
          candidate,
          { ...search, width },
          report,
          snapshot,
          !!collect,
        );
        const identity =
          routeIdentity(choice.route) + assignmentKey(plan.picks);
        if (signatures.has(identity)) continue;
        signatures.add(identity);
        search.finalized!++;
        if (plan.blockedByExisting) {
          search.rejectedCandidates!++;
          if (signatures.size >= perRoute) limited.add("candidate");
        }
        const vector = rankVector(plan, candidate.route, solution);
        const order = search.rankVector
          ? compareRank(vector, search.rankVector)
          : -1;
        if (batch.profile.index.seasonal && order <= 0) {
          if (order < 0) tied.length = 0;
          if (
            !plan.blockedByExisting &&
            !plan.gaps.length &&
            plan.picks.some((p) => p.offeringHistory)
          )
            tied.push({ candidate, batch, plan, width, identity });
        }
        if (
          !selected ||
          order < 0 ||
          (order === 0 &&
            (score(candidate, selected) < 0 ||
              (score(candidate, selected) === 0 &&
                routeIdentity(candidate.route) !==
                  routeIdentity(selected.route) &&
                identity < tie)))
        ) {
          selected = candidate;
          incumbent = plan;
          selectedBatch = batch;
          search.width = width;
          search.rankVector = vector;
          tie = identity;
        }
        if (collect && !plan.blockedByExisting) {
          retained.set(identity, { plan, rank: vector });
          if (retained.size > 12) {
            const last = [...retained.entries()]
              .sort((a, b) => compareRank(a[1].rank, b[1].rank))
              .at(-1)!;
            retained.delete(last[0]);
            limited.add("candidate");
          }
        }
      }
    }
    if (
      !batch.limited ||
      width >= maxWidth ||
      (full(selected) &&
        !(incumbent?.budget?.remaining && input.options.degree?.target) &&
        !collect) ||
      counters.expanded >= nodes ||
      (deadline !== Infinity && performance.now() >= deadline)
    )
      break;
    width = maxWidth;
    batch = studyProblems(input, { width });
  }
  // Rank only finalized proposals at the original optimum. No evidence
  // changes the frontier, its budget, or the set of admissible slots.
  let decision: ReturnType<typeof seasonalSwap>;
  if (selected && incumbent && tied.length) {
    const original = selected;
    for (const candidate of tied.sort((a, b) =>
      a.identity < b.identity ? -1 : a.identity > b.identity ? 1 : 0,
    )) {
      if (score(candidate.candidate, original) !== 0) continue;
      const change = seasonalSwap(incumbent, candidate.plan);
      if (!change || (decision && decision.improvement >= change.improvement))
        continue;
      decision = change;
      selected = candidate.candidate;
      selectedBatch = candidate.batch;
      search.width = candidate.width;
    }
  }
  if (batch.limited) limited.add("route");
  if (batch.blockedByExisting || !full(selected))
    limited.add("missing_evidence");
  if (selected) {
    const { route, solution: s } = selected;
    search.objective = {
      locked: s.conflicts?.length ?? 0,
      requiredMissing: s.requiredMissing,
      gaps: route.gaps.length,
      omitted: s.omitted,
      caution: s.caution,
      routeCost: route.cost,
      timing: s.timing ?? 0,
      load: s.loadCost ?? s.score - (s.timing ?? 0),
      mix: s.mixCost ?? 0,
    };
  }
  // This scope is the compiled route only. A missing prerequisite or
  // publication cannot establish a global negative about the degree.
  const report: SearchReport = {
    scope: "route",
    result: full(selected) ? "feasible" : "unknown",
    proof: full(selected) ? "witness" : "none",
    optimal: full(selected) && !limited.size && !input.options.degree,
    limitedBy: [...limited],
    outputTruncated: false,
    evidence: {
      eligibility: full(selected) ? "confirmed" : "unknown",
      meeting: "unknown",
      linkage: "unknown",
      seat: "unknown",
    },
    counters,
    reasons: [...limited].map((code) => ({
      code,
      scope: "route",
      evidenceRefs: [],
    })),
  };
  if (collect)
    for (const { plan } of retained.values()) {
      const proof =
        plan.gaps.length || plan.blockedByExisting ? "none" : "witness";
      const limitedBy = [
        ...new Set([...report.limitedBy, ...(plan.report?.limitedBy ?? [])]),
      ];
      collect({
        ...plan,
        limited: limitedBy.some(
          (k) => k !== "missing_evidence" && k !== "catalog_partial",
        ),
        report: {
          ...report,
          limitedBy,
          optimal: false,
          result: proof === "none" ? "unknown" : "feasible",
          proof,
          evidence: plan.report!.evidence,
        },
      });
    }
  return { selected, batch: selectedBatch, search, report, snapshot, decision };
}
export function solveReference(
  input: StudyInput,
  options: RouteBudget = {},
): StudyPlan {
  const { batch, selected, search, report, snapshot, decision } = searchRoutes(
    input,
    options,
  );
  const plan = finalizeCandidate(
    input,
    batch,
    selected,
    search,
    report,
    snapshot,
    true,
  );
  const filled = fillStudySlots(
    input,
    batch.profile,
    selected,
    createProblem,
    plan,
    (candidate) =>
      finalizeCandidate(
        input,
        batch,
        candidate,
        search,
        structuredClone(report),
        snapshot,
        true,
      ),
    options.deadline,
    batch.choices,
  );
  const result = refineSchedule(input, batch, filled, options);
  for (const change of decision?.changes ?? []) {
    const pick = result.picks.find(
      (p) =>
        p.code === change.code &&
        p.term === change.term &&
        p.campus === change.campus,
    );
    if (pick?.offeringHistory)
      pick.offeringHistory = {
        ...pick.offeringHistory,
        alternative: change.alternative,
      };
  }
  return result;
}
// Save only into a new in-memory plan, never into the user's active copy.
function projectedInput(input: StudyInput, plan: StudyPlan, profile: Prepared) {
  let serial = 0;
  try {
    return {
      ...input,
      plan: materialize(
        input,
        profile,
        plan.picks,
        [],
        true,
        () => "projection-" + ++serial,
      ),
    };
  } catch (error) {
    if (
      error instanceof Error &&
      [
        "invalid_placement",
        "changed_requirement",
        "existing_placement",
        "confirm_conditions",
      ].includes(error.message)
    )
      return;
    throw error;
  }
}

type Batch = ReturnType<typeof studyProblems>;

// Application and risk analysis rebuild both compilations. No nested search,
// copied slots, or trusted solver assertions are needed on the UI thread.
export function witnessChoices(
  input: StudyInput,
  batch: Batch,
  plan: StudyPlan,
  w: StudyWitness,
): Batch["choices"] {
  const steps = w.refinement;
  if (steps === undefined)
    return replayChoices(
      input,
      batch.profile,
      batch.choices,
      createProblem,
      w.route,
      plan.picks,
    );
  if (
    !Array.isArray(steps) ||
    steps.length < 1 ||
    steps.length > 2 ||
    steps.some(
      (r) =>
        !r ||
        !Array.isArray(r.retained) ||
        !Number.isInteger(r.width) ||
        r.width < 1 ||
        r.width > 48,
    ) ||
    !plan.search ||
    !plan.report ||
    !input.options.degree?.complete ||
    input.plan.semesters.some((s) => s.courses.length)
  )
    return [];
  let current: Batch["choices"][number] | undefined;
  for (const [index, step] of steps.entries()) {
    const codes = new Set(step.retained);
    const target = new Set(
      steps[index + 1]?.retained ?? plan.picks.map((p) => p.code),
    );
    const retained = plan.picks.filter((p) => codes.has(p.code));
    const added = plan.picks.filter(
      (p) => target.has(p.code) && !codes.has(p.code),
    );
    if (
      !retained.length ||
      !added.length ||
      retained.length !== step.retained.length ||
      retained.some((p) => !target.has(p.code))
    )
      return [];
    current ??= findChoice(
      input,
      batch,
      createProblem,
      step.original,
      retained,
    );
    if (!current || routeIdentity(current.route) !== step.original) return [];
    const solution = replayPicks(batch, current.problem, retained);
    if (!solution) return [];
    const seed = finalizeCandidate(
      input,
      batch,
      { ...current, solution },
      plan.search,
      structuredClone(plan.report),
      plan.key,
      false,
    );
    if (
      seed.blockedByExisting ||
      seed.scenarioOnly ||
      assignmentKey(seed.picks) !== assignmentKey(retained) ||
      !seed.budget?.beyondCapacity ||
      seed.budget.paused
    )
      return [];
    const fixed = projectedInput(input, seed, batch.profile);
    if (!fixed) return [];
    const locked = studyProblems(fixed, { width: step.width });
    const residual = findChoice(
      fixed,
      locked,
      createProblem,
      step.residual,
      added,
    );
    if (!residual || !replayPicks(locked, residual.problem, added)) return [];
    current = combineChoices(
      input,
      batch,
      createProblem,
      current,
      residual,
      retained,
      added,
    );
    if (!current) return [];
  }
  return current ? [current] : [];
}

function refineSchedule(
  input: StudyInput,
  batch: Batch,
  plan: StudyPlan,
  options: RouteBudget,
) {
  const deadline = options.deadline ?? Infinity;
  const nodes = (options.nodes ?? defaultRouteNodes) - plan.expanded;
  const w = plan.witness;
  if (
    !w ||
    nodes <= 0 ||
    !input.options.degree?.complete ||
    input.plan.semesters.some((s) => s.courses.length) ||
    !plan.picks.length ||
    (!plan.gaps.length &&
      plan.terms.every((t) => t.load >= input.options.limit)) ||
    !plan.budget?.beyondCapacity ||
    plan.budget.paused ||
    plan.blockedByExisting ||
    plan.scenarioOnly ||
    input.experiment ||
    (w.refinement?.length ?? 0) >= 2
  )
    return plan;

  if (performance.now() >= deadline) return timedOutRefinement(plan);
  const fixed = projectedInput(input, plan, batch.profile);
  if (performance.now() >= deadline) return timedOutRefinement(plan);
  if (!fixed) return plan;
  const pass = searchRoutes(fixed, { ...options, collect: undefined, nodes });
  const remaining = finalizeCandidate(
    fixed,
    pass.batch,
    pass.selected,
    pass.search,
    pass.report,
    pass.snapshot,
    false,
  );
  accountForRefinement(plan, remaining);
  if (performance.now() >= deadline) return timedOutRefinement(plan);
  if (
    remaining.blockedByExisting ||
    remaining.scenarioOnly ||
    !remaining.witness ||
    !pass.selected
  )
    return plan;
  if (!remaining.picks.length) {
    if (remaining.gaps.length && plan.gaps.length)
      plan.gaps = lockedIssues(plan.gaps, remaining.gaps);
    return plan;
  }
  const original = witnessChoices(input, batch, plan, w).find(
    (c) => routeIdentity(c.route) === w.route,
  );
  const residual = findChoice(
    fixed,
    pass.batch,
    createProblem,
    remaining.witness.route,
    remaining.picks,
  );
  if (!original || !residual) return plan;
  const combined = combineChoices(
    input,
    batch,
    createProblem,
    original,
    residual,
    plan.picks,
    remaining.picks,
  );
  if (performance.now() >= deadline) return timedOutRefinement(plan);
  if (!combined) return plan;
  const next = finishReplay(combined, combined.solution, (candidate) =>
    finalizeCandidate(
      input,
      batch,
      candidate,
      structuredClone(plan.search!),
      structuredClone(plan.report!),
      plan.key,
      true,
    ),
  );
  const retained = plan.picks.map((p) => p.code);
  if (performance.now() >= deadline) return timedOutRefinement(plan);
  if (
    !next.witness ||
    !next.budget ||
    next.blockedByExisting ||
    next.scenarioOnly ||
    next.budget.paused ||
    next.budget.projected <= plan.budget.projected ||
    next.gaps.length > plan.gaps.length ||
    assignmentKey(next.picks.filter((p) => retained.includes(p.code))) !==
      w.assignment ||
    plan.degree?.some(
      (d) =>
        !["missing", "partial", "review"].includes(d.state) &&
        !next.degree?.some(
          (n) =>
            d.key === n.key &&
            !["missing", "partial", "review"].includes(n.state),
        ),
    )
  )
    return plan;
  next.witness.refinement = [
    ...(w.refinement ?? []),
    {
      original: w.route,
      retained,
      residual: remaining.witness.route,
      width: pass.search.width,
    },
  ];
  const projected = projectedInput(input, next, batch.profile);
  if (performance.now() >= deadline) return timedOutRefinement(plan);
  if (!projected) return plan;
  return refineSchedule(input, batch, next, options);
}

function finalizeCandidate(
  input: StudyInput,
  batch: ReturnType<typeof studyProblems>,
  selected: Ranked | undefined,
  search: RouteSearch,
  report: SearchReport,
  snapshot: string,
  includeTiming: boolean,
): StudyPlan {
  const { profile, pinned, blockedByExisting } = batch;
  const { expanded } = report.counters;
  const bounded = report.limitedBy.some(
    (r) => r !== "missing_evidence" && r !== "catalog_partial",
  );
  if (!selected)
    return {
      key: snapshot,
      publication: input.catalog.publication!,
      limited: bounded,
      expanded,
      report,
      search,
      ...(blockedByExisting && { blockedByExisting: true }),
      degree: checkDegree(input, [], [], profile.index),
      priorCredits: profile.priorCredits,
      picks: [],
      terms: [],
      matched: [],
      matches: [],
      checks: profile.checks,
      gaps: blockedByExisting
        ? profile.gaps
        : [
            ...profile.gaps,
            { kind: "limit", path: "0", title: input.tree.program.title },
          ],
    };
  const { route, problem } = selected;
  const solution = {
    ...selected.solution,
    selection: { ...selected.solution.selection },
  };
  const sequence = reviewSequence(
    input,
    problem,
    solution.selection,
    profile.periods,
    (s) => tentativeCodes(profile, problem, s),
  );
  const checks = profile.checks.concat(route.checks);
  for (const course of sequence?.conflicts ?? [])
    checks.push({ kind: "condition", path: "", title: course });
  const gaps = profile.gaps.concat(route.gaps).map((g) => ({ ...g }));
  const picks: Proposal[] = [];
  const matched = route.needs.filter((n) =>
    Object.hasOwn(profile.fixed, n.code),
  );
  const projectionLoad = [...profile.projectedBase];
  const practice = new Map(profile.practice);
  const paths = selectedPathways(problem, solution.selection, input.options);
  for (const { code, slot } of profile.locked) {
    for (const detail of reviewMessages(slot, solution.selection, problem))
      checks.push({ path: "", title: code, kind: "condition", detail });
  }
  for (const { code, kind, detail } of solution.conflicts ?? []) {
    gaps.push({ path: "", title: code, kind, detail });
  }
  // If no assignment supports the locked courses, report those conflicts
  // directly. Unrelated variables were never independently ruled out.
  for (const { code, path, slots } of solution.conflicts
    ? []
    : problem.variables) {
    const picked = solution.selection[code];
    if (!picked) {
      if (isBreadth(path)) continue;
      const all = [
        ...new Set(slots.flatMap((s) => s.depends.flatMap(dependencies))),
      ];
      const unavailable = all.filter(
        (c) => !Object.hasOwn(profile.fixed, c) && !solution.selection[c],
      );
      const excluded = slots
        .flatMap((s) => s.excludes)
        .filter((c) => !!solution.selection[c]);
      const rejected =
        slots.length > 0 &&
        slots.every((s) => s.depends.some(rejectedRequirement));
      const standing =
        slots.length > 0 &&
        slots.every(
          (slot) =>
            !!slot.minPrior &&
            (problem.prior ?? 0) +
              (problem.betweenTerms?.[slot.at] ?? 0) +
              (problem.base[slot.at].tentativePrior ?? 0) +
              solution.loads
                .slice(0, slot.at)
                .reduce(
                  (sum, load) => sum + load.amount - (load.unverified ?? 0),
                  0,
                ) <
              slot.minPrior,
        );
      gaps.push({
        path,
        title: code,
        kind: excluded.length
          ? "duplicate"
          : unavailable.length || rejected
            ? "prior"
            : standing
              ? "standing"
              : "capacity",
        detail:
          standing && !rejected && !unavailable.length && !excluded.length
            ? String(Math.min(...slots.map((s) => s.minPrior!)) / scale)
            : [...new Set([...unavailable, ...excluded])].join(", "),
      });
      continue;
    }
    const { prerequisites, demands } = paths(code);
    if (picked.practicum) practice.set(picked.at, picked.practicum);
    if (picked.projected) projectionLoad[picked.at] += picked.amount;
    const term = profile.periods[picked.at];
    const campus = picked.campus ?? input.catalog.campus;
    const history =
      picked.projected && input.history?.state === "ready"
        ? profile.index.history.summary(code, term, campus)
        : undefined;
    const offeringHistory =
      picked.projected &&
      profile.index.seasonal?.(
        profile.index.at(code, picked.observedTerm, campus),
        term,
        history,
      );
    picks.push({
      code,
      path,
      term,
      observedTerm: picked.observedTerm,
      ...(input.history?.state === "ready" && picked.projected && { history }),
      ...(offeringHistory && { offeringHistory }),
      credits: picked.projected ? null : picked.amount / scale,
      campus: picked.campus,
      ...((picked.practicum ||
        picked.review.includes(input.tree.program.code) ||
        isBreadth(path) ||
        profile.projection.provisional.has(path)) && { conditional: true }),
      ...(picked.projected && { estimatedHours: picked.amount / scale }),
      heavy: picked.practicum
        ? !!picked.demands?.some((d) => d !== "related")
        : !!picked.heavy,
      ...(input.options.degree && { demands }),
      prerequisites,
      ...(picked.minPrior ? { minimumPrior: picked.minPrior / scale } : {}),
      ...(picked.introductory ? { introductory: true } : {}),
      review: reviewMessages(picked, solution.selection, problem),
    });
  }
  let evidenceBlocked = false;
  const rules = input.options.ruleEvidence;
  const pending = new Set(
    picks.filter((p) => p.review.includes("rule_unknown")).map((p) => p.code),
  );
  for (const check of checks)
    if (check.detail === "rule_unknown") pending.add(check.title);
  if (rules?.length) {
    const facts = [
      ...profile.ruleFacts,
      ...picks.map((p) => ({
        id: p.code,
        state: "projected" as const,
        effectiveTerm: p.term,
        sourceKind: "plan",
        verifiedAsOf: null,
      })),
    ];
    for (const p of [
      ...picks,
      ...profile.locked.map(({ code, slot }) => ({
        code,
        campus: slot.campus,
        observedTerm: slot.observedTerm,
        term: profile.periods[slot.at],
        review: [] as string[],
      })),
    ]) {
      const row = profile.index.at(
        p.code,
        p.observedTerm,
        p.campus ?? input.catalog.campus,
      );
      const query = {
        courseId: row?.courseId,
        offering: row?.offering,
        term: p.term,
        code: p.code,
        campus: p.campus ?? input.catalog.campus,
        career: input.tree.program.career,
      };
      for (const question of ["registration", "degree"] as const) {
        if (
          !rules.some(
            (r) =>
              r.code === p.code &&
              (r.sourceKind === "audit") === (question === "degree") &&
              !["self", "sample"].includes(r.sourceKind),
          )
        )
          continue;
        const result = resolveRules(
          {
            ...query,
            question,
            version: input.tree.version.label,
            entry: input.options.degree?.entry,
          },
          rules,
          facts,
        );
        if (result.state === "satisfied") continue;
        const detail =
          result.reason ??
          (result.state === "conditional" ? "rule_conditional" : "rule_unmet");
        if (!p.review.includes(detail)) p.review.push(detail);
        pending.add(p.code);
        if (result.state === "unsatisfied") evidenceBlocked = true;
        checks.push({ path: "", kind: "condition", title: p.code, detail });
      }
    }
  }
  const uncertain = tentativeCodes(
    profile,
    problem,
    solution.selection,
    pending,
  );
  for (const p of picks)
    if (uncertain.has(p.code) && p.credits !== null) p.conditional = true;
  picks.sort(
    (a, b) =>
      a.term.localeCompare(b.term) || a.code.localeCompare(b.code, "en"),
  );
  for (const [at, field] of practice) {
    const item = gaps.find(
      (g) => g.path === field.path && g.kind === "unavailable",
    );
    const note: StudyIssue = {
      path: field.path,
      title: field.code,
      kind: "practicum",
      detail: periodLabel(profile.periods[at]),
    };
    if (item) Object.assign(item, note);
    else gaps.push(note);
  }
  const terms = solution.loads.map((t, i) => ({
    term: profile.periods[i],
    ...(input.options.preferredLimit !== undefined && {
      abovePreference:
        Math.max(
          0,
          t.amount + (t.reserve ?? 0) - units(input.options.preferredLimit),
        ) / scale,
    }),
    load: t.amount / scale,
    ...(t.reserve && {
      reservedHours: t.reserve / scale,
      practicum: practice.get(i),
    }),
    knownCredits: (t.amount - projectionLoad[i]) / scale,
    blocked: t.blocked,
    heavy: t.heavy,
    ...(profile.base[i].heavy > 0 && { fixedHeavy: profile.base[i].heavy }),
    locked: profile.base[i].amount / scale,
  }));
  const budget = creditBudget(input, profile, picks, route);
  const visit = visitReview(input, {
    picks,
    reservations: profile.reservations,
  });
  const conflict =
    visit?.decision === "block" ? { code: visit.courses[0] } : null;
  if (conflict)
    gaps.push({
      kind: "campus",
      path: "",
      title: conflict.code,
      detail: "columbus-visit",
    });
  const provisional =
    picks.some((p) => p.conditional || p.credits === null || p.review.length) ||
    checks.length > 0 ||
    gaps.length > 0 ||
    input.tree.omitted > 0 ||
    !!budget?.remaining;
  if (provisional) {
    report.evidence.eligibility = "conditional";
    report.optimal = false;
    if (!report.limitedBy.includes("missing_evidence"))
      report.limitedBy.push("missing_evidence");
  }
  return {
    report,
    search,
    ...(includeTiming && {
      timing: fullRouteDomains(problem).timing(profile.periods),
    }),
    witness: {
      version: 1,
      route: routeIdentity(route),
      width: search.width,
      assignment: assignmentKey(picks),
      publication: input.catalog.publication!,
      policy: policyVersion,
    },
    ...(sequence && { sequence }),
    ...((visit?.decision === "review" ||
      input.experiment ||
      picks.some((p) => p.history?.simulationOnly) ||
      profile.reservations.some(
        (r) =>
          profile.index.history.summary(r.code, r.term, r.campus)
            ?.simulationOnly,
      )) && {
      scenarioOnly: true,
    }),
    ...((solution.conflicts ||
      conflict ||
      evidenceBlocked ||
      !validatesLocks(input, { picks, gaps })) && {
      blockedByExisting: true,
    }),
    priorCredits: profile.priorCredits,
    picks,
    terms,
    gaps,
    checks,
    limited: bounded,
    key: snapshot,
    publication: input.catalog.publication!,
    expanded,
    degree: checkDegree(input, picks, matched, profile.index),
    budget,
    reservations: profile.reservations,
    matched: matched.filter((m) => !uncertain.has(m.code)),
    matches: solution.conflicts
      ? []
      : existingMatches(route, profile, pinned).filter(
          (m) => !uncertain.has(m.code),
        ),
  };
}

// The compiler can omit an entire elective before producing a route. Check
// the original alternatives too, including ambiguous same-term offerings.
export function closedTimingCatalog(f: StudyInput, periods: readonly string[]) {
  const terms = new Set(periods);
  if (
    f.options.campusPlan ||
    f.options.regional?.length ||
    f.catalogs?.length ||
    f.options.ruleEvidence?.length ||
    f.tree.nodes.some((n) => n.unresolved.length) ||
    [...terms].some(
      (t) => !f.catalog.terms.includes(t) || homeFor(f, t) !== f.catalog.campus,
    )
  )
    return false;
  const codes = new Set(f.tree.nodes.flatMap((n) => n.options));
  const seen = new Set<string>();
  for (const row of f.catalog.offerings) {
    if (!terms.has(row.term) || !codes.has(row.code)) continue;
    const key = row.term + "|" + row.code;
    if (
      seen.has(key) ||
      row.campus !== f.catalog.campus ||
      !row.verifiedRules ||
      exactHours(row) === null ||
      row.rules.some((r) => r.parse !== "exact_expression")
    )
      return false;
    seen.add(key);
  }
  return true;
}

export type CompletionImpact = ReturnType<typeof completionImpact>;
/** Re-run all compiled alternatives twice. Filter actual slot identities,
 * never the evidence used by the compiler. A proof covers the supplied
 * planning horizon only, not admission, enrollment or graduation. */
export function completionImpact(
  input: StudyInput,
  code: string,
  at: number,
  {
    nodes = 100000,
    deadline = Infinity,
  }: Pick<RouteBudget, "nodes" | "deadline"> = {},
) {
  if (
    !Number.isInteger(at) ||
    at < 0 ||
    at >= input.options.count ||
    !Number.isSafeInteger(nodes) ||
    nodes < 0 ||
    nodes > 100000
  )
    throw Error("invalid_timing_request");
  const { profile, choices, limited, blockedByExisting } = studyProblems(
    input,
    { width: 48 },
  );
  if (!choices.some((c) => c.problem.variables.some((v) => v.code === code)))
    throw Error("invalid_timing_request");
  const { periods } = profile;
  const closed = closedTimingCatalog(input, periods);
  function run(defer: boolean) {
    let proven =
      closed &&
      !limited &&
      !blockedByExisting &&
      !profile.gaps.length &&
      !profile.checks.length &&
      !input.tree.omitted &&
      !input.options.degree &&
      !profile.reservations.length;
    let expanded = 0;
    const compiled = choices.flatMap(({ problem, route }) => {
      if (problem.variables.length > 180 || route.gaps.length) {
        proven = false;
        return [];
      }
      if (route.checks.length) proven = false;
      const filtered = {
        ...problem,
        variables: problem.variables.map((v) =>
          defer && v.code === code
            ? { ...v, slots: v.slots.filter((s) => s.at !== at) }
            : v,
        ),
      };
      const { domains } = fullRouteDomains(filtered);
      return [
        {
          ...filtered,
          variables: filtered.variables.map((v) => ({
            ...v,
            slots: domains.get(v.code)!,
          })),
        },
      ];
    });
    const placement: Record<string, string> = {};
    for (let end = 0; end < periods.length; end++) {
      for (const model of compiled) {
        if (model.locked?.some((l) => l.slot.at > end)) continue;
        const variables = model.variables.map((v) => ({
          ...v,
          slots: v.slots.filter((s) => s.at <= end),
        }));
        if (variables.some((v) => !v.slots.length && !isBreadth(v.path)))
          continue;
        if (
          expanded >= nodes ||
          (deadline !== Infinity && performance.now() >= deadline)
        )
          return { term: null, proven: false, expanded, placement };
        const problem = { ...model, variables };
        const result = optimizePlacement(
          problem,
          placementWidth(variables.length),
          { nodes: nodes - expanded, deadline },
        );
        expanded += result.expanded;
        if (result.requiredMissing || result.conflicts || result.unfinished) {
          if (result.limited) proven = false;
          continue;
        }
        // A faster elective route that omits a mandatory course is not a
        // witness for this request. Do not claim it or infer a delay from it.
        const selected = (name: string, term?: string, campus?: Campus) => {
          const s = result.selection[name];
          return (
            !!s &&
            (!term || term === periods[s.at]) &&
            (!campus || (s.campus ?? input.catalog.campus) === campus)
          );
        };
        if (
          input.options.adjustments?.some(
            (pin) =>
              pin.kind === "pool" ||
              pin.kind === "draft" ||
              !selected(
                pin.code,
                "term" in pin ? pin.term : undefined,
                "campus" in pin ? pin.campus : undefined,
              ),
          ) ||
          input.experiment?.prefix.some(
            (x) => !selected(x.code, x.term, x.campus),
          )
        )
          return { term: null, proven: false, expanded, placement };
        for (const [name, s] of Object.entries(result.selection))
          if (s) {
            placement[name] = periods[s.at];
            if (
              s.projected ||
              s.practicum ||
              profile.index.awaitingTransfer(periods[s.at])
            )
              proven = false;
          }
        if (
          result.caution ||
          tentativeCodes(profile, problem, result.selection).size
        )
          proven = false;
        return { term: periods[end], proven, expanded, placement };
      }
    }
    return { term: null, proven: false, expanded, placement };
  }
  const current = run(false),
    later = run(true);
  return {
    code,
    at,
    current,
    later,
    delay:
      current.proven && later.proven && current.term && later.term
        ? periods.indexOf(later.term) - periods.indexOf(current.term)
        : null,
    changed:
      current.term && later.term
        ? [
            ...new Set([
              ...Object.keys(current.placement),
              ...Object.keys(later.placement),
            ]),
          ].filter((c) => current.placement[c] !== later.placement[c])
        : [],
  };
}
/** This only tells the UI which entries can be saved without also
 * keeping provisional courses. It is never used as enrollment evidence. */
export const readyProposal = (p: Proposal) =>
  p.credits !== null && !p.conditional;

/** Only published, supported placements may carry proof. When requested,
 * tentative courses are independent, unlinked drafts without credit. */
export function applyReferenceSchedule(
  input: StudyInput,
  preview: StudyPlan,
  makeId: () => string,
  {
    acknowledge = false,
    links = [],
    drafts = false,
  }: { acknowledge?: boolean; links?: ExistingMatch[]; drafts?: boolean } = {},
): Plan {
  if (
    studySnapshot(input) !== preview.key ||
    input.catalog.publication !== preview.publication
  )
    throw Error("stale_preview");
  const report = searchReportSchema.safeParse(preview.report);
  if (
    input.experiment ||
    preview.scenarioOnly ||
    !Array.isArray(preview.picks) ||
    !Array.isArray(preview.gaps) ||
    !Array.isArray(preview.matches) ||
    preview.picks.some(
      (p) => !p || !Array.isArray(p.prerequisites) || !Array.isArray(p.review),
    ) ||
    !validatesLocks(input, preview) ||
    preview.blockedByExisting ||
    !report.success ||
    !["feasible", "unknown"].includes(report.data.result) ||
    report.data.evidence.eligibility === "blocked"
  )
    throw Error("invalid_placement");
  if (
    drafts &&
    (!acknowledge ||
      !(
        input.options.degree ||
        (input.options.campusPlan && input.tree.program.career === "UGRD")
      ))
  )
    throw Error("confirm_conditions");
  const chosen = drafts ? preview.picks : preview.picks.filter(readyProposal);
  if (
    (!chosen.length && !links.length) ||
    new Set(chosen.map((p) => p.code)).size !== chosen.length
  )
    throw Error("no_exact_placements");
  if (links.length && !acknowledge) throw Error("confirm_conditions");
  if (new Set(links.map((l) => l.code)).size !== links.length)
    throw Error("invalid_match");
  // Replay the same compiler width, never the preview's own course rules,
  // score, counters or claims of feasibility.
  const width = preview.search?.width ?? 12;
  if (!Number.isInteger(width) || width < 1 || width > 48)
    throw Error("invalid_placement");
  const batch = studyProblems(input, { width });
  const { profile, pinned, blockedByExisting } = batch;
  if (blockedByExisting) throw Error("invalid_placement");
  if (
    visitConflict(input, preview) ||
    visitConflict(input, { picks: chosen, reservations: profile.reservations })
  )
    throw Error("invalid_placement");
  const assignment = Object.fromEntries(
    chosen.map((p) => [p.code, profile.periods.indexOf(p.term)]),
  );
  const campuses = Object.fromEntries(
    chosen.map((p) => [p.code, p.campus ?? input.catalog.campus]),
  );
  const same = (a: ExistingMatch, b: ExistingMatch) =>
    a.code === b.code &&
    a.path === b.path &&
    a.term === b.term &&
    a.courseId === b.courseId &&
    a.status === b.status &&
    !a.linked &&
    !b.linked;
  if (links.some((l) => !preview.matches.some((m) => same(l, m))))
    throw Error("invalid_match");
  const w = preview.witness;
  if (
    !w ||
    w.version !== 1 ||
    w.policy !== policyVersion ||
    w.publication !== input.catalog.publication ||
    w.width !== width ||
    w.assignment !== assignmentKey(preview.picks)
  )
    throw Error("invalid_placement");
  const verified = witnessChoices(input, batch, preview, w).find(
    ({ problem, route }) =>
      routeIdentity(route) === w.route &&
      links.every((l) =>
        existingMatches(route, profile, pinned).some((m) => same(l, m)),
      ) &&
      chosen.every((p) => {
        const variable = problem.variables.find(
          (v) => v.code === p.code && v.path === p.path,
        );
        const slot =
          variable &&
          placementAt(variable, assignment[p.code], campuses[p.code]);
        return (
          slot &&
          (!slot.practicum || (drafts && p.conditional)) &&
          slot.observedTerm === p.observedTerm &&
          slot.campus === (p.campus ?? input.catalog.campus) &&
          ((!profile.projection.provisional.has(p.path) &&
            !isBreadth(p.path)) ||
            (drafts && p.conditional)) &&
          (slot.projected
            ? drafts &&
              p.credits === null &&
              p.estimatedHours === slot.amount / scale
            : slot.observedTerm === p.term && p.credits === slot.amount / scale)
        );
      }) &&
      validateAssignment(problem, assignment, campuses),
  );
  if (!verified) throw Error("invalid_placement");
  const fullAssignment = Object.fromEntries(
    preview.picks.map((p) => [p.code, profile.periods.indexOf(p.term)]),
  );
  const fullCampuses = Object.fromEntries(
    preview.picks.map((p) => [p.code, p.campus ?? input.catalog.campus]),
  );
  const replay = replayAssignment(
    verified.problem,
    fullAssignment,
    fullCampuses,
  );
  if (!replay || !preview.report || !preview.search)
    throw Error("invalid_placement");
  const rebuilt = finalizeCandidate(
    input,
    batch,
    { ...verified, solution: replay },
    preview.search,
    report.data,
    preview.key,
    false,
  );
  if (
    rebuilt.scenarioOnly ||
    rebuilt.blockedByExisting ||
    rebuilt.terms.some((t) => exceedsStudyLimit(t, input.options)) ||
    links.some((l) => !rebuilt.matches.some((m) => same(l, m))) ||
    assignmentKey(rebuilt.picks) !== w.assignment ||
    JSON.stringify(rebuilt.budget) !== JSON.stringify(preview.budget) ||
    JSON.stringify(rebuilt.degree) !== JSON.stringify(preview.degree) ||
    JSON.stringify(rebuilt.terms) !== JSON.stringify(preview.terms)
  )
    throw Error("invalid_placement");
  const selection = Object.fromEntries(
    verified.problem.variables.map((v) => [
      v.code,
      placementAt(v, assignment[v.code], campuses[v.code]) ?? null,
    ]),
  );
  {
    const uncertain = tentativeCodes(profile, verified.problem, selection);
    if (links.some((l) => uncertain.has(l.code))) throw Error("invalid_match");
    if (
      chosen.some(
        (p) => p.credits !== null && uncertain.has(p.code) && !p.conditional,
      )
    )
      throw Error("invalid_placement");
  }
  if (
    !acknowledge &&
    (verified.route.checks.length ||
      profile.checks.length ||
      Object.values(selection).some(
        (s) => s && reviewMessages(s, selection, verified.problem).length,
      ))
  )
    throw Error("confirm_conditions");
  return materialize(input, profile, chosen, links, drafts, makeId);
}

function materialize(
  input: StudyInput,
  profile: Prepared,
  chosen: Proposal[],
  links: ExistingMatch[],
  drafts: boolean,
  makeId: () => string,
): Plan {
  // projectReference returns its input for an existing version. Never edit
  // observations or allocations on that input, even when no new class is added.
  let plan = projectReference(planSchema.parse(input.plan), input.tree);
  const program = plan.programs.find((p) => sameReference(p, input.tree))!;
  const goal = savedStudyGoal(input);
  if (goal) program.studyGoal = goal;
  const allIds = new Set(
    plan.semesters.flatMap((s) => s.courses.map((c) => c.id)),
  );
  const confirmed: { courseId: string; requirementId: string }[] = [];
  const observations = links.length ? allocationEvidence(plan) : undefined;
  for (const link of links) {
    const rule = plan.requirements.find(
      (r) => r.programId === program.id && r.referenceRule?.path === link.path,
    );
    const record = plan.semesters
      .flatMap((s) => s.courses)
      .find((c) => c.id === link.courseId);
    if (
      !rule ||
      !record ||
      !referenceOption(rule, record) ||
      observations?.get(link.courseId)?.status !== link.status
    )
      throw Error("invalid_match");
    if (link.status === "planned") {
      const offer = profile.locked.find((l) => l.code === link.code);
      if (!offer || link.term !== periodLabel(offer.slot.observedTerm))
        throw Error("invalid_match");
      record.catalogPlacement = {
        term: link.term,
        campus: offer.slot.campus ?? input.catalog.campus,
        ...(offer.slot.campus &&
          offer.slot.campus !== homeFor(input, offer.slot.observedTerm) && {
            homeCampus: homeFor(input, offer.slot.observedTerm),
          }),
        career: assignmentCareer(program),
        hours: offer.slot.amount / scale,
      };
    }
    const pair = { courseId: link.courseId, requirementId: rule.id };
    plan.allocations = plan.allocations.filter(
      (a) =>
        a.courseId !== pair.courseId || a.requirementId !== pair.requirementId,
    );
    plan.allocations.push({ ...pair, confirmed: true });
    confirmed.push(pair);
  }
  for (const pick of chosen) {
    const parsed = refCodeParts(pick.code);
    const term = periodLabel(pick.term);
    if (!parsed) throw Error("invalid_course");
    const next = addPlanningCourse(plan, parsed, term, makeId);
    const row = boardCourses(next).find(
      (r) =>
        r.course.subject === parsed.subject &&
        r.course.number === parsed.number &&
        r.course.status === "planned" &&
        r.term === term &&
        !allIds.has(r.course.id),
    );
    if (!row?.course.id) throw Error("existing_placement");
    const id = row.course.id;
    allIds.add(id);
    const rule = next.requirements.find(
      (r) => r.programId === program.id && r.referenceRule?.path === pick.path,
    );
    const supplemental =
      !!input.options.degree && pick.path.startsWith("degree/");
    const tentative = drafts && (pick.conditional || pick.credits === null);
    if (
      !tentative &&
      !supplemental &&
      (!rule ||
        !rule.alternatives.some(
          (a) => a.subject === parsed.subject && a.number === parsed.number,
        ))
    )
      throw Error("changed_requirement");
    const record = next.semesters
      .flatMap((s) => s.courses)
      .find((c) => c.id === id)!;
    const home = homeFor(input, pick.term);
    const campus = pick.campus ?? home;
    const title = profile.index.at(pick.code, pick.observedTerm, campus)?.title;
    if (title) record.title = title.slice(0, 180);
    record.credits = tentative ? null : pick.credits;
    if (tentative) {
      record.studySuggestion = {
        kind: isBreadth(pick.path)
          ? "elective"
          : pick.credits === null
            ? "season"
            : "choice",
        term,
        observedTerm: pick.observedTerm,
        intent: savedIntent(input.tree, pick.path),
      };
      if (campus !== home)
        record.draftCampus = { term, campus, homeCampus: home };
    } else
      record.catalogPlacement = {
        term,
        campus: pick.campus ?? input.catalog.campus,
        ...(pick.campus && pick.campus !== home && { homeCampus: home }),
        career: assignmentCareer(program),
        hours: pick.credits!,
      };
    next.schedule.campuses = {
      ...next.schedule.campuses,
      [term]: home,
    };
    if (rule && !supplemental && !tentative) {
      next.allocations.push({
        courseId: id,
        requirementId: rule.id,
        confirmed: true,
      });
      confirmed.push({ courseId: id, requirementId: rule.id });
    }
    plan = next;
  }
  const coverage = referenceCoverages(plan, program.id);
  if (
    [...coverage.values()].some((c) => c.exceeds) ||
    confirmed.some(
      (a) =>
        !coverage
          .get(a.requirementId)
          ?.courses.some((c) => c.id === a.courseId),
    )
  )
    throw Error("invalid_placement");
  return planSchema.parse(plan);
}

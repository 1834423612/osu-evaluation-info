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
import { homeFor, type ForecastReservation } from "./study-campus.ts";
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
  optimizePlacement,
  reviewMessages,
  plannedPath,
  supportingCourses,
  dependencies,
  validateAssignment,
  placementAt,
  type PlacementProblem,
  type Solution,
  type Variable,
} from "./reference-optimizer.ts";

export {
  planningHorizon,
  periodLabel,
  type StudyInput,
  type StudyOptions,
} from "./reference-profile.ts";
export type { StudyIssue } from "./reference-needs.ts";
export type Proposal = {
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

// UI staleness guard only. This is not an authorization token. The application
// step also validates every selected term against freshly prepared constraints.
function snapshot(input: StudyInput) {
  let a = 2166136261,
    b = 0;
  const data = JSON.stringify([
    input.tree.program.id,
    input.tree.version.treeId,
    input.catalog.publication,
    input.catalog.campus,
    input.catalog.terms,
    input.catalog.offerings,
    input.catalogs,
    input.options,
    input.plan,
  ]);
  for (let i = 0; i < data.length; i++) {
    const n = data.charCodeAt(i);
    a = Math.imul(a ^ n, 16777619);
    b = (Math.imul(b, 31) + n) | 0;
  }
  return [a, b, data.length].join("-");
}

type Prepared = ReturnType<typeof prepareStudy>;
function createProblem(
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
export function studyProblems(input: StudyInput) {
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
  const compiled = ruleRoutes(
    profile.projection.tree,
    profile.estimates,
    12,
    reserved,
    !!input.options.degree,
    poolRisk(profile),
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
) {
  const uncertain = new Set(
    profile.reservations
      .filter((r) => !profile.observationsByCode.has(r.code))
      .map((r) => r.code),
  );
  const campuses = profile.projection.tree.program.campuses;
  const items = problem.variables.flatMap((v) => {
    const s = selection[v.code];
    if (!s) return [];
    if (
      profile.index.awaitingTransfer(profile.periods[s.at]) ||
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
export function solveReference(input: StudyInput): StudyPlan {
  const { profile, pinned, choices, limited, blockedByExisting } =
    studyProblems(input);
  if (blockedByExisting)
    return {
      key: snapshot(input),
      publication: input.catalog.publication!,
      limited,
      expanded: 0,
      blockedByExisting: true,
      degree: checkDegree(input, [], [], profile.index),
      priorCredits: profile.priorCredits,
      picks: [],
      terms: [],
      matched: [],
      matches: [],
      checks: profile.checks,
      gaps: profile.gaps,
    };
  const solved: Ranked[] = [];
  let expanded = 0;
  let bounded = limited;
  for (const choice of choices) {
    const n = choice.problem.variables.length;
    // Bound memory and CPU even for very large concentration trees. Do not
    // silently truncate a degree and present it as a solved schedule.
    if (n > 180) {
      if (solved.length) {
        bounded = true;
        continue;
      }
      return {
        key: snapshot(input),
        publication: input.catalog.publication!,
        limited: true,
        degree: checkDegree(input, [], [], profile.index),
        expanded,
        priorCredits: profile.priorCredits,
        picks: [],
        terms: [],
        matched: [],
        matches: [],
        checks: profile.checks,
        gaps: [
          ...profile.gaps,
          { kind: "limit", path: "0", title: input.tree.program.title },
        ],
      };
    }
    const width = n <= 7 ? 4096 : n < 18 ? 128 : n < 55 ? 48 : n < 85 ? 20 : 8;
    const solution = optimizePlacement(choice.problem, width);
    expanded += solution.expanded;
    if (solution.limited) bounded = true;
    const checks =
      input.options.degree && !solution.conflicts
        ? distributionGaps(profile, choice.route, solution.selection)
        : [];
    solved.push({
      ...choice,
      solution,
      ...(checks.length && {
        route: { ...choice.route, gaps: [...choice.route.gaps, ...checks] },
      }),
    });
    if (expanded >= 200000 && solved.length < choices.length) {
      bounded = true;
      break;
    }
  }
  if (!solved.length) throw Error("empty_search");
  const { route, problem, solution } = solved.sort(score)[0];
  const checks = profile.checks.concat(route.checks);
  const gaps = profile.gaps.concat(route.gaps);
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
      const standing =
        slots.length > 0 &&
        slots.every(
          (slot) =>
            !!slot.minPrior &&
            (problem.prior ?? 0) +
              (problem.betweenTerms?.[slot.at] ?? 0) +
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
          : unavailable.length
            ? "prior"
            : standing
              ? "standing"
              : "capacity",
        detail:
          standing && !unavailable.length && !excluded.length
            ? String(Math.min(...slots.map((s) => s.minPrior!)) / scale)
            : [...new Set([...unavailable, ...excluded])].join(", "),
      });
      continue;
    }
    const { prerequisites, demands } = paths(code);
    if (picked.practicum) practice.set(picked.at, picked.practicum);
    if (picked.projected) projectionLoad[picked.at] += picked.amount;
    picks.push({
      code,
      path,
      term: profile.periods[picked.at],
      observedTerm: picked.observedTerm,
      credits: picked.projected ? null : picked.amount / scale,
      campus: picked.campus,
      ...((picked.practicum ||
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
  const uncertain = tentativeCodes(profile, problem, solution.selection);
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
  return {
    ...(solution.conflicts && { blockedByExisting: true }),
    priorCredits: profile.priorCredits,
    picks,
    terms,
    gaps,
    checks,
    limited: bounded,
    key: snapshot(input),
    publication: input.catalog.publication!,
    expanded,
    degree: checkDegree(input, picks, matched, profile.index),
    budget: creditBudget(input, profile, picks, route),
    reservations: profile.reservations,
    matched: matched.filter((m) => !uncertain.has(m.code)),
    matches: solution.conflicts
      ? []
      : existingMatches(route, profile, pinned).filter(
          (m) => !uncertain.has(m.code),
        ),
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
    snapshot(input) !== preview.key ||
    input.catalog.publication !== preview.publication
  )
    throw Error("stale_preview");
  if (preview.blockedByExisting) throw Error("invalid_placement");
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
  const { profile, choices, pinned, blockedByExisting } = studyProblems(input);
  if (blockedByExisting) throw Error("invalid_placement");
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
  const verified = choices.find(
    ({ problem, route }) =>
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
      if (campus !== home && home === "COL" && campus !== "COL")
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

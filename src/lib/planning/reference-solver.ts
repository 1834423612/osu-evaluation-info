import { planSchema, type Plan } from "./model.ts";
import { addPlanningCourse, boardCourses } from "./workspace.ts";
import { refCodeParts, assignmentCareer } from "./reference-model.ts";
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
  dependencies,
  validateAssignment,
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
  code: string;
  path: string;
  term: string;
  observedTerm: string;
  credits: number | null;
  review: string[];
  heavy: boolean;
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
      slots: (profile.slots.get(n.code) ?? []).filter(
        (s) => n.amount === undefined || s.amount === n.amount,
      ),
      priority: source.get(n.path) ?? 0,
    }));
  return {
    variables,
    locked: profile.locked,
    base: profile.base,
    fixed: profile.fixed,
    capacity: units(input.options.limit),
    heavyLimit: input.options.heavyLimit,
    prior: units(profile.priorCredits),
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
            proof.campus !== input.catalog.campus))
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
  const compiled = ruleRoutes(input.tree, profile.estimates, 12, pinned);
  return {
    profile,
    pinned,
    limited: compiled.limited,
    blockedByExisting: false,
    choices: compiled.routes.map((route) => ({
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
    if (!row?.course.id || row.course.repeated) continue;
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
    x.omitted + a.route.gaps.length - (y.omitted + b.route.gaps.length) ||
    x.caution - y.caution ||
    a.route.cost - b.route.cost ||
    x.score - y.score
  );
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
    solved.push({ ...choice, solution });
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
  const projectionLoad = profile.periods.map(() => 0);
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
    const prerequisites = [
      ...new Set(
        picked.depends
          .flatMap(dependencies)
          .filter(
            (c) =>
              (solution.selection[c]?.at ?? profile.fixed[c] ?? Infinity) <=
              picked.at,
          ),
      ),
    ];
    if (picked.projected) projectionLoad[picked.at] += picked.amount;
    picks.push({
      code,
      path,
      term: profile.periods[picked.at],
      observedTerm: picked.observedTerm,
      credits: picked.projected ? null : picked.amount / scale,
      heavy: !!picked.heavy,
      prerequisites,
      ...(picked.minPrior ? { minimumPrior: picked.minPrior / scale } : {}),
      ...(picked.timingCost !== undefined ? { introductory: true } : {}),
      review: reviewMessages(picked, solution.selection, problem),
    });
  }
  picks.sort(
    (a, b) =>
      a.term.localeCompare(b.term) || a.code.localeCompare(b.code, "en"),
  );
  const terms = solution.loads.map((t, i) => ({
    term: profile.periods[i],
    load: t.amount / scale,
    knownCredits: (t.amount - projectionLoad[i]) / scale,
    blocked: t.blocked,
    heavy: t.heavy,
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
    matched,
    matches: existingMatches(route, profile, pinned),
  };
}

/**
 * Only add exact, published terms. Withhold any subset missing a concurrent
 * requirement, a changed plan or publication, or an unacknowledged condition.
 * Never promote a provisional term, move an existing course or report a pass.
 */
export function applyReferenceSchedule(
  input: StudyInput,
  preview: StudyPlan,
  makeId: () => string,
  {
    acknowledge = false,
    links = [],
  }: { acknowledge?: boolean; links?: ExistingMatch[] } = {},
): Plan {
  if (
    snapshot(input) !== preview.key ||
    input.catalog.publication !== preview.publication
  )
    throw Error("stale_preview");
  if (preview.blockedByExisting) throw Error("invalid_placement");
  const chosen = preview.picks.filter((p) => p.credits !== null);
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
        const slot = variable?.slots.find((s) => s.at === assignment[p.code]);
        return (
          slot &&
          !slot.projected &&
          slot.observedTerm === p.term &&
          p.observedTerm === p.term &&
          p.credits === slot.amount / scale
        );
      }) &&
      validateAssignment(problem, assignment),
  );
  if (!verified) throw Error("invalid_placement");
  const selection = Object.fromEntries(
    verified.problem.variables.map((v) => [
      v.code,
      v.slots.find((s) => s.at === assignment[v.code]) ?? null,
    ]),
  );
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
  const allIds = new Set(
    plan.semesters.flatMap((s) => s.courses.map((c) => c.id)),
  );
  const confirmed: { courseId: string; requirementId: string }[] = [];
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
      record.status !== link.status
    )
      throw Error("invalid_match");
    if (link.status === "planned") {
      const offer = profile.locked.find((l) => l.code === link.code);
      if (!offer || link.term !== periodLabel(offer.slot.observedTerm))
        throw Error("invalid_match");
      record.catalogPlacement = {
        term: link.term,
        campus: input.catalog.campus,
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
    if (
      !rule ||
      !rule.alternatives.some(
        (a) => a.subject === parsed.subject && a.number === parsed.number,
      )
    )
      throw Error("changed_requirement");
    const record = next.semesters
      .flatMap((s) => s.courses)
      .find((c) => c.id === id)!;
    record.credits = pick.credits;
    record.catalogPlacement = {
      term,
      campus: input.catalog.campus,
      career: assignmentCareer(program),
      hours: pick.credits!,
    };
    next.schedule.campuses = {
      ...next.schedule.campuses,
      [term]: input.catalog.campus,
    };
    next.allocations.push({
      courseId: id,
      requirementId: rule.id,
      confirmed: true,
    });
    confirmed.push({ courseId: id, requirementId: rule.id });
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

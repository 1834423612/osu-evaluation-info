import type { Plan } from "./model.ts";
import { minimums, sameReference } from "./reference-plan.ts";
import { studyProblems } from "./reference-solver.ts";
import {
  validateAssignment,
  optimizePlacement,
  reviewMessages,
  units,
  type PlacementProblem,
  type Slot,
  type Selection,
  dependencies,
} from "./reference-optimizer.ts";
import { semesterCampus, semesterCampusInfo } from "./schedule.ts";
import { academicRows } from "./academic-evidence.ts";
import { semesterCatalogCode } from "./simulation.ts";
import {
  referenceCareer,
  type ProgramCatalog,
  type RefTree,
  type TermOffering,
} from "./reference-model.ts";
import type { Eligibility } from "./eligibility.ts";

export type NextTermSource = { tree: RefTree; catalog: ProgramCatalog };
export type Program = Plan["programs"][number];
export type OptionsByRule = Map<string, Set<string>>;

/** Named options must exist in both the current published tree and its local projection. */
function allowedCodes(plan: Plan, program: Program, tree: RefTree) {
  const paths = new Map(tree.nodes.map((n) => [n.path, n]));
  const allowed: OptionsByRule = new Map();
  const singleChoice = new Set<string>();
  for (const rule of plan.requirements) {
    if (rule.programId !== program.id || rule.documentId !== program.documentId)
      continue;
    const ref = rule.referenceRule;
    if (!ref || ref.check || ref.restricted || ref.optional) continue;
    const node = paths.get(ref.path);
    if (!node || minimums(node).review || node.unresolved.length) continue;
    const pool = new Set(node.options);
    const seen = new Set<string>();
    for (
      let at: typeof node | undefined = node;
      at;
      at = at.parent ? paths.get(at.parent) : undefined
    ) {
      if (
        at.check ||
        at.review ||
        minimums(at).optional ||
        seen.has(at.path) ||
        (at.parent && !paths.has(at.parent)) ||
        at.rules.some((r) => r.manual || r.variable)
      ) {
        pool.clear();
        break;
      }
      seen.add(at.path);
      for (const code of at.excluded) pool.delete(code);
    }
    if (!seen.has("0")) continue;
    const exact = rule.alternatives.flatMap((c) => {
      const key = c.subject + " " + c.number;
      return c.evidenceRole === "option" && pool.has(key) ? [key] : [];
    });
    if (exact.length) {
      allowed.set(rule.id, new Set(exact));
      const { courses, credits } = minimums(node);
      if (courses === 1 && !credits) singleChoice.add(rule.id);
    }
  }
  return { allowed, singleChoice };
}

/** A Columbus timetable only establishes that classes can fit. A campus
 * switch and admission to the receiving program require separate evidence.
 * An approval belongs to the saved program, origin and effective date. */
export function termCampusReview(
  plan: Plan,
  program: Program | undefined,
  current: string,
  target: string,
  career: string | undefined,
) {
  if (career !== "UGRD" || semesterCampus(plan, target) !== "COL") return [];
  const location = semesterCampusInfo(plan, current);
  const goal = program?.studyGoal;
  const home =
    location.source === "default" && goal ? goal.campus : location.campus;
  // A conflicting profile falls back to COL for browsing only.
  if (home === "COL" && location.source !== "conflict") return [];
  const approved =
    location.source !== "conflict" &&
    goal?.campus === home &&
    goal.campusApproved &&
    goal.move &&
    goal.move <= semesterCatalogCode(target);
  return [
    ...(!approved ? ["campus_transfer"] : []),
    ...(goal?.admission !== "admitted" ? ["program_admission"] : []),
  ];
}

/** A single-term draft never forecasts offerings or inherits an earlier printed credit value. */
export function nextTermEvidence(
  plan: Plan,
  program: Program,
  target: string,
  { tree, catalog }: NextTermSource,
  limits: {
    currentTerm: string;
    maxCredits: number;
    maxQuantitative: number;
    quantitativeSubjects: string[];
  },
) {
  const campus = semesterCampus(plan, target),
    term = semesterCatalogCode(target);
  if (
    !sameReference(program, tree) ||
    program.reference?.state === "hold" ||
    program.reference?.state === "metadata_only" ||
    program.reference?.state !== tree.version.state ||
    program.code !== tree.program.code ||
    catalog.campus !== campus ||
    !catalog.terms.includes(term) ||
    (tree.program.campuses.length && !tree.program.campuses.includes(campus))
  )
    throw Error("reference_mismatch");
  const {
    profile: study,
    choices,
    limited,
    pinned,
  } = studyProblems(
    {
      tree,
      catalog,
      plan,
      options: {
        start: term,
        count: 1,
        summer: false,
        forecast: false,
        limit: limits.maxCredits,
        heavyLimit: limits.maxQuantitative,
        sensitive: limits.quantitativeSubjects,
      },
    },
    { width: 120 },
  );
  const career = referenceCareer(tree.program);
  if (!career) throw Error("unknown_career");
  const offerings = new Map<string, TermOffering | null>();
  for (const row of catalog.offerings) {
    if (row.term !== term || row.campus !== campus || row.career !== career)
      continue;
    offerings.set(row.code, offerings.has(row.code) ? null : row);
  }
  const fixed: Record<string, { min: number; max: number; title: string }> = {};
  for (const [key, row] of offerings) {
    if (
      row?.status !== "fixed" ||
      row.credits === null ||
      !Number.isFinite(row.credits) ||
      row.credits < 0 ||
      row.credits > 99 ||
      row.min !== row.credits ||
      row.max !== row.credits
    )
      continue;
    fixed[key] = { min: row.credits, max: row.credits, title: row.title };
  }
  const { allowed, singleChoice } = allowedCodes(plan, program, tree);
  const campusReview = termCampusReview(
    plan,
    program,
    limits.currentTerm,
    target,
    tree.program.career,
  );

  const inProgress = new Set<string>();
  const required = new Set<string>();
  for (const { course, term: at } of academicRows(plan)) {
    if (course.kind !== "course" || course.evidenceRole !== "observation")
      continue;
    const code = course.subject + " " + course.number;
    if (at === target && course.status === "planned") required.add(code);
    if (course.status === "in-progress" && study.fixed[code] < 0)
      inProgress.add(code);
  }
  // No constraints in the live catalog is different from no verified evidence.
  const missingLock = [...required].find(
    (code) => !study.locked.some((lock) => lock.code === code),
  );
  const confirmed = Object.fromEntries(
    Object.entries(study.fixed).filter(([code]) => !inProgress.has(code)),
  );
  const exclusions = new Map<string, string[]>();
  const slots = new Map<string, Slot>();
  for (const [code, options] of study.slots) {
    const slot = options.find(
      (s) => s.at === 0 && !s.projected && s.observedTerm === term,
    );
    if (slot && fixed[code]) {
      slots.set(code, slot);
      exclusions.set(code, slot.excludes);
    }
  }

  // A named, confirmed assignment constrains the route. Subject and
  // example preferences only sort choices. Preserve existing enrollment
  // where an alternative would consume that same single-choice slot.
  const paths = new Map(
    plan.requirements
      .filter((r) => r.programId === program.id)
      .map((r) => [r.referenceRule?.path, r.id]),
  );
  const routes = choices.map(
    ({ route }) =>
      new Map(
        route.needs.flatMap((n) => {
          const id = paths.get(n.path);
          return id && allowed.get(id)?.has(n.code)
            ? [[n.code, id] as const]
            : [];
        }),
      ),
  );
  const commitments = new Set([...pinned.keys(), ...required]);
  const applicable = [...commitments].filter((code) =>
    routes.some((r) => r.has(code)),
  );
  const retained = routes.filter((route) =>
    applicable.every((code) => route.has(code)),
  );
  const routeFor = (codes: string[]) =>
    retained.find((r) => codes.every((code) => r.has(code)));
  const fitsRoute = (codes: string[]) => !!routeFor(codes);
  const depends = new Map(
    [...slots].map(([code, slot]) => [
      code,
      slot.depends.flatMap(dependencies),
    ]),
  );
  const lockDependencies = new Set(
    study.locked.flatMap(({ slot }) => slot.depends.flatMap(dependencies)),
  );
  const baseProblem: PlacementProblem = {
    variables: [],
    base: study.base,
    locked: study.locked,
    fixed: study.fixed,
    prior: units(study.priorCredits),
    capacity: units(limits.maxCredits),
    heavyLimit: limits.maxQuantitative,
  };
  function needsReview(
    code: string,
    slot: Slot,
    selection: Selection,
    problem: PlacementProblem,
  ) {
    // A standalone standing threshold was already checked against credit
    // earned before the term. Never waive a grade, admission or permission.
    return reviewMessages(slot, selection, problem)
      .map((message) => message ?? "")
      .find((message) => {
        if (
          !message ||
          !slot.minPrior ||
          slot.review.includes(message) ||
          !/^(?:Prereq(?:uisite)?:\s*)?(?:soph(?:omore)?|jr|junior|sr|senior)\.?\s+standing\.?$/i.test(
            message.trim(),
          )
        )
          return true;
        return !offerings
          .get(code)
          ?.rules.some(
            (rule) =>
              rule.kind === "prerequisite" &&
              rule.expression?.op === "standing" &&
              rule.text === message,
          );
      });
  }
  function verified(problem: PlacementProblem, selection: Selection) {
    const assignment = Object.fromEntries(
      Object.keys(selection).map((code) => [code, 0]),
    );
    if (!validateAssignment(problem, assignment)) return false;
    function checked(code: string, slot: Slot | null) {
      return (
        !!slot && needsReview(code, slot, selection, problem) === undefined
      );
    }
    return (
      Object.entries(selection).every(([code, slot]) => checked(code, slot)) &&
      (problem.locked ?? []).every(({ code, slot }) => checked(code, slot))
    );
  }
  function evaluate(codes: string[]): Eligibility | undefined {
    if (missingLock || study.base[0].blocked || !fitsRoute(codes)) return;
    const selection: Selection = {};
    const problem = {
      ...baseProblem,
      variables: [] as PlacementProblem["variables"],
    };
    for (const code of codes) {
      const slot = slots.get(code);
      if (!slot || selection[code]) return;
      selection[code] = slot;
      problem.variables.push({ code, slots: [slot], path: "", priority: 0 });
    }
    if (!verified(problem, selection)) return;
    if (campusReview.length) return "conditional";
    return !inProgress.size ||
      verified({ ...problem, fixed: confirmed }, selection)
      ? "eligible"
      : "conditional";
  }
  // Optimistic screen only. A corequisite may be added later in the beam.
  // It is never accepted as evidence in evaluate(), even for an individual add.
  const eligible = new Set<string>();
  const related = new Set(
    study.locked.flatMap((l) => l.slot.depends.flatMap(dependencies)),
  );
  for (const [code, slot] of slots) {
    if (!fitsRoute([code])) continue;
    const deps = slot.depends.flatMap(dependencies);
    for (const dep of deps) related.add(dep);
    if (deps.length || slot.excludes.length) related.add(code);
    const pending = Object.fromEntries(
      deps.filter((d) => d !== code && slots.has(d)).map((d) => [d, 0]),
    );
    if (
      verified(
        {
          ...baseProblem,
          locked: [],
          fixed: { ...study.fixed, ...pending },
          variables: [{ code, slots: [slot], path: "", priority: 0 }],
        },
        { [code]: slot },
      )
    )
      eligible.add(code);
  }
  return {
    allowed,
    campusReview,
    limited,
    routeFor,
    depends,
    lockDependencies,
    singleChoice,
    fixed,
    eligible,
    exclusions,
    evaluate,
    related,
    fitsRoute,
    locked: [...required],
    // Report conflicts on the existing semester only after the bounded search
    // failed to find an addition that could satisfy concurrent enrollment.
    conflict() {
      const issue = optimizePlacement(baseProblem).conflicts?.[0];
      if (!issue) {
        if (missingLock)
          return {
            kind: "missing" as const,
            code: missingLock,
            detail: "",
            strict: false,
          };
        for (const { code, slot } of study.locked) {
          const detail = needsReview(code, slot, {}, baseProblem);
          if (detail !== undefined)
            return {
              kind: detail ? ("review" as const) : ("missing" as const),
              code,
              detail,
              strict: false,
            };
        }
        return;
      }
      const strict =
        issue.kind === "prior" &&
        study.locked
          .find((l) => l.code === issue.code)
          ?.slot.depends.some(
            (p) =>
              p.op === "course" &&
              p.code === issue.detail &&
              p.order === "before",
          );
      return { ...issue, strict };
    },
  };
}

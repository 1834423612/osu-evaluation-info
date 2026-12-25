import {
  solveReference,
  studyProblems,
  completionImpact,
  closedTimingCatalog,
  studySnapshot,
  type StudyInput,
  type StudyPlan,
} from "./reference-solver.ts";
import { planningHorizon, periodLabel } from "./degree-policy.ts";
import { homeFor } from "./study-campus.ts";
import type { Campus } from "./reference-model.ts";
import { academicRows } from "./academic-evidence.ts";
import { semesterCatalogCode } from "./simulation.ts";
import { replayAssignment } from "./reference-optimizer.ts";
import { allowsExperiment } from "./study-event.ts";
export type StudyEvent = {
  kind:
    | "missed"
    | "excludeTerm"
    | "forceTerm"
    | "lostOffering"
    | "admissionDelayed"
    | "removePin";
  code: string;
  term: string;
  campus?: Campus;
  to?: string;
  milestone?: "specialization" | "admission";
  cause?: "failed" | "withdrawn" | "cancelled";
};
export type Experiment = {
  event: StudyEvent;
  prefix: { code: string; term: string; campus: Campus }[];
  attempt?: { state: "failed" | "withdrawn"; earned: 0 };
};
export type Outcome =
  | "witness_on_time"
  | "witness_later"
  | "proved_no_in_horizon"
  | "incomplete"
  | "not_applicable";
type Trial = {
  input: StudyInput;
  preview: StudyPlan;
  outcome: Outcome;
  lastTerm: string | null;
  reason?: string;
  provenDelayTerms: number | null;
};
type Probe = { deadline?: number; nodes?: number; extend?: boolean };
const horizon = ({ options: o }: StudyInput) =>
  planningHorizon(o.start, o.count, o.summer);

function extendWindow(input: StudyInput) {
  const terms = horizon(input);
  const last = terms.at(-1)!;
  const o = input.options;
  let n = 0;
  while (n < 2 && terms.length < 12) {
    const next = planningHorizon(o.start, terms.length + 1, o.summer).at(-1)!;
    terms.push(next);
    if (!next.endsWith("4")) n++;
  }
  if (n !== 2) return;
  const campuses = { ...o.campuses };
  for (const term of terms.slice(o.count))
    campuses[term] ??= homeFor(input, last);
  const graduation = terms.at(-1)!;
  return {
    ...input,
    options: {
      ...o,
      campuses,
      count: terms.length,
      ...(o.degree && { degree: { ...o.degree, graduation } }),
      ...(o.campusPlan && { campusPlan: { ...o.campusPlan, graduation } }),
    },
  };
}
function change(
  input: StudyInput,
  base: StudyPlan,
  e: StudyEvent,
): StudyInput | string {
  const o = input.options;
  if (input.experiment || !horizon(input).includes(e.term))
    return "outside_horizon";
  const prefix: Experiment["prefix"] = [];
  if (e.kind === "missed") {
    const group = new Set([
      e.code,
      ...(base.timing?.find((x) => x.code === e.code)?.sameTerm ?? []),
    ]);
    // A dropped corequisite cannot leave its unearned partner frozen in the prefix.
    let more = true;
    while (more) {
      more = false;
      for (const p of base.picks)
        if (
          p.term === e.term &&
          !group.has(p.code) &&
          p.prerequisites.some((x) => group.has(x))
        ) {
          group.add(p.code);
          more = true;
        }
    }
    for (const p of base.picks)
      if (p.term <= e.term && !group.has(p.code))
        prefix.push({
          code: p.code,
          term: p.term,
          campus: p.campus ?? homeFor(input, p.term),
        });
  }
  const experiment: Experiment = {
    event: e,
    prefix,
    ...(e.kind === "missed" &&
      e.cause &&
      e.cause !== "cancelled" && { attempt: { state: e.cause, earned: 0 } }),
  };
  const next: StudyInput = { ...input, options: { ...o }, experiment };
  if (e.kind === "admissionDelayed") {
    if (!e.to || !/^1\d{2}[248]$/.test(e.to) || e.to <= e.term || !e.milestone)
      return "invalid_date";
    if (e.milestone === "specialization") next.options.specialization = e.to;
    else if (o.degree) next.options.degree = { ...o.degree, admission: e.to };
    else return "missing_program";
    if (o.milestones)
      next.options.milestones = o.milestones.map((m) =>
        m.id === e.milestone
          ? { ...m, effectiveTerm: e.to, state: "projected" }
          : m,
      );
    return next;
  }
  const pins =
    o.adjustments?.filter((p) => p.kind !== "pool" && p.code === e.code) ?? [];
  const rows = academicRows(input.plan, undefined, "workload").filter(
    ({ course: c, term }) =>
      c.subject + " " + c.number === e.code &&
      term !== "credit" &&
      term !== "unassigned" &&
      semesterCatalogCode(term) === e.term &&
      !["failed", "withdrawn", "dropped"].includes(c.status),
  );
  const label = periodLabel(e.term);
  if (e.kind === "removePin") {
    if (rows.length === 0) {
      const pin = pins.find((p) => "term" in p && p.term === e.term);
      if (!pin) return "not_pinned";
      next.options.adjustments = o.adjustments?.filter((p) => p !== pin);
      return next;
    }
    const row = rows[0];
    if (
      rows.length !== 1 ||
      row.protectedRecord ||
      row.course.status !== "planned" ||
      row.course.userStatus === "registered" ||
      !row.course.id ||
      input.plan.schedule.sectionChoices?.[label]?.[e.code]?.length
    )
      return "protected";
    const plan = structuredClone(input.plan);
    const instances = plan.semesters
      .flatMap((s) => s.courses)
      .filter((c) => c.id === row.course.id);
    if (instances.length !== 1) return "ambiguous_pin";
    for (const s of plan.semesters)
      s.courses = s.courses.filter((c) => c.id !== row.course.id);
    next.plan = plan;
    next.options.adjustments = o.adjustments?.filter(
      (p) => !("term" in p) || p.code !== e.code || p.term !== e.term,
    );
    return next;
  }
  if (e.kind === "lostOffering" && !e.campus) return "unknown_campus";
  if (
    rows.length ||
    pins.some(
      (p) =>
        p.kind === "draft" ||
        (p.kind === "term" &&
          ((e.kind === "forceTerm" && p.term !== e.term) ||
            ((e.kind === "missed" || e.kind === "excludeTerm") &&
              p.term === e.term))) ||
        (p.kind === "campus" &&
          e.kind === "forceTerm" &&
          !!e.campus &&
          p.campus !== e.campus) ||
        (p.kind === "place" &&
          !allowsExperiment(experiment, p.code, p.term, p.campus)),
    )
  )
    return "locked";
  if (!base.picks.some((p) => p.code === e.code)) return "not_selected";
  if (e.kind === "forceTerm" && !e.campus && !pins.some((p) => "term" in p)) {
    // Filtering slots alone still lets another elective replace the target.
    next.options.adjustments = [
      ...(o.adjustments ?? []),
      { kind: "term", code: e.code, term: e.term },
    ];
  }
  if (e.kind === "forceTerm" && e.campus) {
    next.options.adjustments = [
      ...(o.adjustments ?? []).filter(
        (p) =>
          p.kind === "pool" ||
          p.code !== e.code ||
          (p.kind !== "term" && p.kind !== "campus"),
      ),
      ...(!pins.some((p) => p.kind === "place")
        ? [
            {
              kind: "place" as const,
              term: e.term,
              code: e.code,
              campus: e.campus,
              from: base.picks.find((p) => p.code === e.code)!.term,
            },
          ]
        : []),
    ];
  }
  return next;
}
function complete(p: StudyPlan) {
  return (
    !!p.witness &&
    p.report?.proof === "witness" &&
    !p.blockedByExisting &&
    !p.gaps.length &&
    !p.budget?.remaining &&
    !p.degree?.some((d) => d.state === "missing" || d.state === "partial")
  );
}
function last(p: StudyPlan) {
  return (
    p.terms.filter((t) => t.load || (t.reservedHours ?? 0) > 0).at(-1)?.term ??
    null
  );
}

// Exact earliest-end comparison is intentionally separate from the preference-ranked witness.
function exactEnd(f: StudyInput, p: StudyPlan, deadline: number) {
  if (
    !complete(p) ||
    p.limited ||
    f.options.degree ||
    f.options.forecast ||
    f.tree.omitted ||
    p.checks.length ||
    p.reservations?.length ||
    p.picks.length > 7 ||
    !p.picks.length ||
    p.picks.some((x) => x.conditional || x.review.length) ||
    performance.now() >= deadline ||
    !closedTimingCatalog(f, horizon(f))
  )
    return;
  const pins = f.options.adjustments ?? [];
  // A validated witness ending at a mandatory placement attains that
  // placement's lower bound, even if another route omits the elective.
  const end = last(p);
  if (
    end &&
    pins.some(
      (pin) =>
        (pin.kind === "term" || pin.kind === "place") &&
        pin.term === end &&
        p.picks.some((pick) => pick.code === pin.code && pick.term === end),
    )
  )
    return end;
  const first = p.picks[0];
  const result = completionImpact(
    f,
    first.code,
    horizon(f).indexOf(first.term),
    { deadline },
  ).current;
  if (!result.proven || !result.term) return;
  return result.term;
}
// Only a complete, small, single-campus model supports a negative proof.
// Start with the original unpruned compiler. A failed filtered compile by
// itself cannot prove anything about the remaining routes.
function closedNegative(
  f: StudyInput,
  base: StudyPlan,
  trial: StudyInput,
  deadline: number,
  budget: number,
) {
  const x = trial.experiment;
  if (
    !x ||
    !["missed", "forceTerm", "excludeTerm", "lostOffering"].includes(
      x.event.kind,
    ) ||
    !complete(base) ||
    base.limited ||
    base.picks.length > 7 ||
    base.checks.length ||
    base.picks.some((p) => p.conditional || p.review.length) ||
    f.options.degree ||
    f.options.forecast ||
    f.tree.omitted ||
    f.options.adjustments?.length ||
    f.plan.semesters.length ||
    performance.now() >= deadline ||
    !closedTimingCatalog(f, horizon(f))
  )
    return false;
  const { choices, profile, limited, blockedByExisting } = studyProblems(f, {
    width: 48,
  });
  if (
    limited ||
    blockedByExisting ||
    profile.checks.length ||
    profile.gaps.length ||
    choices.length !== 1
  )
    return false;
  const { problem, route } = choices[0];
  if (
    route.gaps.length ||
    route.checks.length ||
    problem.variables.length !== base.picks.length ||
    !problem.variables.every((v) => !v.supplemental && v.slots.length)
  )
    return false;
  const assignment: Record<string, number> = {};
  let left = Math.min(budget, 12000);
  function impossible(i: number): boolean {
    if (left-- <= 0 || performance.now() >= deadline) return false;
    if (i === problem.variables.length)
      return replayAssignment(problem, assignment) === false;
    const v = problem.variables[i];
    for (const s of v.slots) {
      if (
        !allowsExperiment(
          x!,
          v.code,
          profile.periods[s.at],
          s.campus ?? f.catalog.campus,
        )
      )
        continue;
      assignment[v.code] = s.at;
      if (!impossible(i + 1)) return false;
    }
    return true;
  }
  return impossible(0);
}
export function counterfactual(
  input: StudyInput,
  base: StudyPlan,
  event: StudyEvent,
  { nodes = 60000, deadline = Infinity, extend = false }: Probe = {},
): Trial {
  if (
    studySnapshot(input) !== base.key ||
    input.catalog.publication !== base.publication
  )
    throw Error("stale_preview");
  const missing = (reason: string, outcome: Outcome = "incomplete"): Trial => ({
    input,
    preview: base,
    outcome,
    reason,
    lastTerm: null,
    provenDelayTerms: null,
  });
  if (!nodes || performance.now() >= deadline) return missing("budget");
  const trial = change(input, base, event);
  if (typeof trial === "string") return missing(trial, "not_applicable");
  const originalEnd = horizon(input).at(-1)!;
  let current = trial;
  for (let round = 0; round < 2; round++) {
    if (round) {
      const grown = extendWindow(trial);
      if (!grown) return missing("horizon_limit");
      current = grown;
    }
    if (performance.now() >= deadline) return missing("budget");
    const preview = solveReference(current, { nodes, deadline });
    const prefix = current.experiment!.prefix;
    const fixed = prefix.every((x) =>
      preview.picks.some(
        (p) =>
          p.code === x.code &&
          p.term === x.term &&
          (p.campus ?? homeFor(current, p.term)) === x.campus,
      ),
    );
    const forced =
      event.kind !== "forceTerm" ||
      preview.picks.some(
        (p) =>
          p.code === event.code &&
          p.term === event.term &&
          (!event.campus || p.campus === event.campus),
      );
    const end = last(preview);
    if (fixed && forced && complete(preview) && end) {
      const before = exactEnd(input, base, deadline);
      const after = before && exactEnd(current, preview, deadline);
      const order = horizon(current);
      const delta =
        before && after ? order.indexOf(after) - order.indexOf(before) : null;
      return {
        input: current,
        preview,
        lastTerm: end,
        outcome: end > originalEnd ? "witness_later" : "witness_on_time",
        provenDelayTerms: delta !== null && delta >= 0 ? delta : null,
        ...(preview.report?.evidence.eligibility !== "confirmed" && {
          reason: "conditional",
        }),
      };
    }
    if (
      !extend ||
      round ||
      event.kind === "forceTerm" ||
      performance.now() >= deadline
    )
      return {
        input: current,
        preview,
        lastTerm: null,
        outcome:
          !round &&
          !preview.limited &&
          closedNegative(
            input,
            base,
            current,
            deadline,
            nodes - preview.expanded,
          )
            ? "proved_no_in_horizon"
            : "incomplete",
        reason: !fixed
          ? "prefix_conflict"
          : preview.limited
            ? "budget"
            : !forced
              ? "force_unavailable"
              : "uncovered",
        provenDelayTerms: null,
      };
  }
  return missing("budget");
}

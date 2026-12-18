import type { Plan, PlanCourse } from "./model.ts";
import { effectiveGrade } from "./final-grades.ts";
import { gradeIssue } from "./reference-grades.ts";
import { allocationEvidence } from "./academic-evidence.ts";
import { assignmentCareer, referenceEdition } from "./reference-model.ts";
import { placedCatalogEvidence } from "./schedule.ts";
import { units, scale } from "./reference-optimizer.ts";

type Rule = Plan["requirements"][number];
type Program = Plan["programs"][number];
const states = new Set([
  "tree_observed",
  "check_projection",
  "review_conditional_or_manual",
]);

export function activeReference(program: Program) {
  const ref = program.reference;
  return (
    !!ref &&
    ref.edition === referenceEdition &&
    states.has(ref.state) &&
    ref.treeId.split(".")[0] === String(ref.versionId)
  );
}

export function referenceBranch(rules: Map<string, Rule>, rule: Rule) {
  const seen = new Set<string>();
  const chain: Rule[] = [];
  for (
    let at: Rule | undefined = rule;
    at;
    at = at.parentId ? rules.get(at.parentId) : undefined
  ) {
    const ref = at.referenceRule;
    if (
      !ref ||
      ref.check ||
      ref.optional ||
      ref.restricted ||
      seen.has(at.id) ||
      at.programId !== rule.programId ||
      at.documentId !== rule.documentId
    )
      return [];
    chain.push(at);
    seen.add(at.id);
    if (!at.parentId) return ref.path === "0" ? chain : [];
  }
  return [];
}

export function referenceOption(
  rule: Rule,
  code: Pick<PlanCourse, "subject" | "number">,
) {
  return rule.alternatives.some(
    (a) =>
      a.evidenceRole === "option" &&
      a.subject === code.subject &&
      a.number === code.number,
  );
}
export function mayAllocate(
  plan: Plan,
  rule: Rule,
  code?: Pick<PlanCourse, "subject" | "number">,
) {
  const program = plan.programs.find((p) => p.id === rule.programId);
  if (!rule.referenceRule) return !program?.reference;
  if (!program || !activeReference(program) || !rule.alternatives.length)
    return false;
  if (code && !referenceOption(rule, code)) return false;
  return (
    referenceBranch(new Map(plan.requirements.map((r) => [r.id, r])), rule)
      .length > 0
  );
}

export function confirmedPaths(plan: Plan, byId: Map<string, Rule>) {
  const assigned = new Map<string, Set<string>>();
  const add = (ruleId: string, courseId: string) => {
    if (!byId.has(ruleId)) return;
    const ids = assigned.get(ruleId) ?? new Set<string>();
    ids.add(courseId);
    assigned.set(ruleId, ids);
  };
  for (const a of plan.allocations)
    if (a.confirmed) add(a.requirementId, a.courseId);
  for (const g of plan.schedule.groups ?? []) {
    if (g.requirementId) for (const id of g.courseIds) add(g.requirementId, id);
  }
  return assigned;
}
type Assigned = { course: PlanCourse; amount: number | null };
export type ReferenceCoverage = {
  count: number;
  credits: number;
  minimumCourses: number;
  minimumCredits: number;
  fulfilled: boolean;
  courses: PlanCourse[];
  exceeds: boolean;
  unresolved: boolean;
};

/** Local coverage is a placement estimate only. No pass, grade or institutional
 * decision is produced. Only an explicit link to a positive option is counted. */
export function referenceCoverages(plan: Plan, programId: string) {
  const program = plan.programs.find((p) => p.id === programId);
  const valid = !!program && activeReference(program);
  const rows = plan.requirements.filter((r) => r.programId === programId);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const children = new Map<string, Rule[]>();
  for (const r of rows) {
    if (!r.parentId || r.referenceRule?.check || r.referenceRule?.optional)
      continue;
    const values = children.get(r.parentId) ?? [];
    values.push(r);
    children.set(r.parentId, values);
  }
  const assigned = confirmedPaths(plan, byId);
  const courses = allocationEvidence(plan);
  const estimates = placedCatalogEvidence(plan);
  const career = assignmentCareer(program);
  const campuses = program?.reference?.campuses;
  const results = new Map<string, ReferenceCoverage>();
  const branches = new Map<string, Map<string, Assigned>>();
  // Paths are structural identifiers, so depth sorting avoids deep recursion.
  for (const rule of rows.sort(
    (a, b) =>
      (b.referenceRule?.path.length ?? 0) - (a.referenceRule?.path.length ?? 0),
  )) {
    const ref = rule.referenceRule;
    if (!ref) continue;
    const pool = new Map<string, Assigned>();
    const group = children.get(rule.id) ?? [];
    const path = referenceBranch(byId, rule);
    const disabled = !valid || !path.length;
    let pending = false;
    if (!disabled)
      for (const id of assigned.get(rule.id) ?? []) {
        const course = courses.get(id);
        if (
          !course ||
          course.kind !== "course" ||
          course.evidenceRole !== "observation" ||
          !["planned", "in-progress", "completed"].includes(course.status) ||
          !referenceOption(rule, course)
        )
          continue;
        if (
          course.status === "completed" &&
          path.some((r) =>
            gradeIssue(effectiveGrade(course), r.referenceRule?.grade),
          )
        )
          continue;
        const estimate = estimates.get(id);
        if (
          course.status === "planned" &&
          (!estimate ||
            !career ||
            estimate.career !== career ||
            (campuses?.length && !campuses.includes(estimate.campus)))
        ) {
          pending = true;
          continue;
        }
        const amount =
          course.status === "planned" ? estimate!.hours : course.credits;
        pool.set(course.subject + " " + course.number, { course, amount });
      }
    let covered = 0,
      conflict = false;
    for (const child of group) {
      if (results.get(child.id)?.fulfilled) covered++;
      for (const [key, value] of branches.get(child.id) ?? []) {
        if (pool.has(key)) conflict = true;
        else pool.set(key, value);
      }
    }
    const entries = [...pool.values()];
    const total = entries.reduce((n, v) => n + units(v.amount ?? 0), 0);
    const count =
      rule.minimumCourses ?? (rule.minimumCredits || group.length ? 0 : 1);
    const minimum = units(rule.minimumCredits ?? 0);
    const required =
      rule.kind === "all"
        ? group.length
        : (ref.children ??
          (group.length && !minimum && !rule.minimumCourses
            ? group.length
            : 0));
    const exceeds = !!(
      (ref.exactChildren && covered > required) ||
      (ref.exactCredits && total > minimum) ||
      (ref.exactCourses && pool.size > count)
    );
    const unresolved =
      pending ||
      disabled ||
      conflict ||
      (!group.length && !rule.alternatives.length);
    const fulfilled =
      !unresolved &&
      !exceeds &&
      pool.size > 0 &&
      covered >= required &&
      pool.size >= count &&
      total >= minimum &&
      (!ref.exactCredits || entries.every((v) => v.amount !== null));
    branches.set(rule.id, pool);
    results.set(rule.id, {
      count: pool.size,
      credits: total / scale,
      minimumCourses: count,
      minimumCredits: rule.minimumCredits ?? 0,
      fulfilled,
      courses: entries.map((e) => e.course),
      exceeds,
      unresolved,
    });
  }
  return results;
}

export function referenceProgress(coverage: ReferenceCoverage | undefined) {
  return {
    state:
      !coverage || coverage.unresolved
        ? ("unresolved" as const)
        : coverage.fulfilled
          ? ("planned" as const)
          : ("insufficient" as const),
    knownCredits: coverage?.credits ?? 0,
    distinctCourses: coverage?.count ?? 0,
  };
}

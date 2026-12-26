import {
  eligibility,
  type Milestone,
  type Condition,
  type Eligibility,
} from "./study-eligibility.ts";
import type { Predicate } from "./reference-optimizer.ts";
import type { Campus } from "./reference-model.ts";
export type RuleEvidence = {
  sourceId: string;
  courseId?: string;
  offering?: string;
  sourceKind:
    "registrar" | "department" | "catalog" | "sample" | "self" | "audit";
  code: string;
  career: string;
  campuses: Campus[];
  version: string;
  validFrom: string;
  validThrough: string;
  published: string;
  collected: string;
  locator: string;
  parseStatus: "structured" | "literal" | "partial";
  condition?: Condition;
  supersedes?: string[];
};
export function unverifiedCourse(
  course: Extract<Predicate, { op: "course" }>,
): Predicate {
  return {
    op: "all",
    args: [course, { op: "review", message: "rule_unknown" }],
  };
}

export function rulePredicate(
  c: Condition,
  term: string,
  facts: Milestone[],
): Predicate | null {
  // null means independently satisfied. Empty input groups have no such
  // evidence, and an empty predicate is not a tautology in the optimizer.
  if ("args" in c) {
    if (!c.args.length) return { op: "review", message: "rule_unknown" };
    const args: Predicate[] = [];
    for (const child of c.args) {
      const predicate = rulePredicate(child, term, facts);
      if (predicate) args.push(predicate);
      else if (c.op === "any") return null;
    }
    return args.length ? { op: c.op, args } : null;
  }
  const state = eligibility(c, term, facts);
  if (state === "satisfied") return null;
  if (c.op === "milestone")
    return state === "unsatisfied"
      ? { op: "false" }
      : { op: "review", message: c.id };
  const course: Predicate = { op: "course", code: c.code, order: c.order };
  if (facts.some((m) => m.id === c.code) && state === "unsatisfied")
    return { op: "false" };
  return c.minimum || state === "unknown" || state === "conditional"
    ? unverifiedCourse(course)
    : course;
}
type Query = {
  code: string;
  courseId?: string;
  offering?: string;
  career: string;
  campus: Campus;
  term: string;
  question: "degree" | "registration";
  version?: string;
  entry?: string;
};
export function applicableRules(q: Query, rules: RuleEvidence[]) {
  const degree = q.question === "degree",
    at = degree ? q.entry : q.term;
  const scoped = rules.filter(
    (r) =>
      r.code === q.code &&
      (r.courseId === undefined ||
        (!!r.courseId && r.courseId === q.courseId)) &&
      (r.offering === undefined ||
        (!!r.offering && r.offering === q.offering)) &&
      r.career === q.career &&
      r.campuses.includes(q.campus) &&
      at &&
      r.validFrom <= at &&
      at <= r.validThrough &&
      (degree
        ? r.sourceKind === "audit" && q.version === r.version
        : ["department", "registrar", "catalog"].includes(r.sourceKind)),
  );
  return scoped.filter(
    (r) =>
      !scoped.some(
        (x) =>
          x !== r &&
          x.supersedes?.includes(r.sourceId) &&
          x.published >= r.published &&
          x.parseStatus === "structured" &&
          x.condition,
      ),
  );
}
export function resolveRules(
  q: Query,
  rules: RuleEvidence[],
  facts: Milestone[],
) {
  const scoped = applicableRules(q, rules);
  const paths = scoped.map((r) => ({
    sourceId: r.sourceId,
    locator: r.locator,
    state:
      r.parseStatus === "structured" && r.condition
        ? eligibility(r.condition, q.term, facts)
        : ("unknown" as const),
  }));
  const answers = new Set(paths.map((x) => x.state));
  const conflict = answers.size > 1;
  const state: Eligibility = answers.size === 1 ? paths[0].state : "unknown";
  return {
    sources: paths.map((x) => x.sourceId),
    paths,
    state,
    conflict,
    reason: conflict
      ? "rule_conflict"
      : state === "unknown"
        ? "rule_unknown"
        : null,
  };
}

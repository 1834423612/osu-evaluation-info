import {
  referenceCareer,
  referenceCareers,
} from "../planning/reference-model.ts";
import type { Plan } from "../planning/model.ts";
import { academicRows } from "../planning/academic-evidence.ts";
import { requirementProgress } from "../planning/snapshots.ts";
import {
  activeReference,
  referenceBranch,
  referenceCoverages,
  referenceProgress,
} from "../planning/reference-coverage.ts";
import { requirementCoverage } from "../planning/groups.ts";
import { requirementCatalogFilter } from "../planning/requirement-search.ts";
import {
  courseEligibility,
  hasRegistrationRestriction,
  type Eligibility,
} from "../planning/eligibility.ts";
import { prerequisiteHeading } from "./prerequisite-heading.ts";
import {
  createLocalTextIndex,
  isLocalCourseCodeQuery,
} from "../search/local-text.ts";
import {
  expand,
  order,
  priors,
  weight,
  type Candidate,
  type Index,
  type Difficulty,
} from "./recommendation-score.ts";
import type { PopularKind } from "../user-data/statistics.ts";
const knownCareers = new Set<string>(Object.values(referenceCareers));
type Rule = Plan["requirements"][number];
export type Options = {
  mode: "all" | "first" | "requirements";
  program: string;
  rule: string;
  subject: string;
  query: string;
  score: "any" | "4" | "4.5" | "reliable" | "unrated" | "none";
  difficulty: Difficulty;
  hideTaken: boolean;
};
export const initialOptions: Options = {
  mode: "all",
  program: "",
  rule: "",
  subject: "",
  query: "",
  score: "any",
  difficulty: "any",
  hideTaken: true,
};
export function programs(plan: Plan | null) {
  return (
    plan?.programs.filter(
      (p) =>
        (!p.reference || activeReference(p)) &&
        !plan.hiddenPrograms?.includes(p.code ?? "") &&
        plan.requirements.some(
          (r) => r.programId === p.id && r.documentId === p.documentId,
        ),
    ) ?? []
  );
}
function explicitCodes(rule: Rule) {
  return rule.alternatives
    .filter((a) => a.evidenceRole === "option")
    .map((a) => a.subject + " " + a.number);
}
export function openRequirements(plan: Plan | null, programId: string) {
  const program = programs(plan).find((p) => p.id === programId);
  if (!plan || !program) return [];
  const rules = plan.requirements.filter(
    (r) => r.programId === program.id && r.documentId === program.documentId,
  );
  const byId = new Map(rules.map((r) => [r.id, r]));
  const placements = program.reference
    ? referenceCoverages(plan, program.id)
    : null;
  const closed = new Set<string>();
  for (const rule of rules) {
    if (placements) {
      if (placements.get(rule.id)?.fulfilled) closed.add(rule.id);
      continue;
    }
    const progress = requirementProgress(plan, rule.id).state;
    if (
      progress === "satisfied" ||
      progress === "planned" ||
      requirementCoverage(plan, rule.id).fulfilled
    )
      closed.add(rule.id);
  }
  return rules.flatMap((rule) => {
    if (
      program.reference &&
      (!rule.referenceRule ||
        rule.referenceRule.review ||
        !referenceBranch(byId, rule).length)
    )
      return [];
    const codes = explicitCodes(rule);
    const attribute =
      !program.reference && !rule.alternatives.length
        ? requirementCatalogFilter(rule.title ?? "")?.value
        : undefined;
    if (!codes.length && !attribute) return [];
    const visited = new Set<string>();
    for (
      let node: Rule | undefined = rule;
      node;
      node = node.parentId ? byId.get(node.parentId) : undefined
    ) {
      if (
        visited.has(node.id) ||
        closed.has(node.id) ||
        (node.parentId && !byId.has(node.parentId))
      )
        return [];
      visited.add(node.id);
    }
    return [
      {
        id: rule.id,
        title: rule.title || codes.join(" / "),
        codes,
        attribute,
        remaining:
          (placements
            ? referenceProgress(placements.get(rule.id))
            : requirementProgress(plan, rule.id)
          ).state === "insufficient",
      },
    ];
  });
}
export type Match = {
  taken: boolean;
  status: Eligibility;
  rule?: ReturnType<typeof openRequirements>[number];
  starter: boolean;
};
export function localEvidence(
  index: Index,
  plan: Plan | null,
  program: string,
  ruleId: string,
) {
  const selected = plan?.programs.find((p) => p.id === program);
  const ref = selected?.reference;
  const career = ref?.career
    ? referenceCareer({
        id: ref.programId,
        code: selected?.code ?? "",
        career: ref.career,
      })
    : undefined;
  const rules = openRequirements(plan, program).filter(
    (r) => !ruleId || r.id === ruleId,
  );
  const taken = new Set<string>();
  const observations = plan ? academicRows(plan) : [];
  for (const { course, term } of observations) {
    if (
      course.kind === "course" &&
      course.subject &&
      course.number &&
      (course.status === "completed" ||
        course.status === "in-progress" ||
        (course.status === "planned" && term !== "unassigned"))
    )
      taken.add(course.subject + " " + course.number);
  }
  const target = index.terms.find((t) => t.code === index.term)?.label;
  const matches = new Map<Candidate, Match>();
  const hasRecord = observations.some(({ course }) =>
    ["completed", "in-progress"].includes(course.status),
  );
  for (const c of index.candidates) {
    const { subject, catalogNumber, attributes, description, academicCareer } =
      c.course;
    const key = subject + " " + catalogNumber;
    // Discovery groups all sections of a course number on one campus.
    // Keep ambiguous courses browsable without claiming degree applicability.
    const inScope = ref
      ? !!career &&
        career === academicCareer &&
        !!ref.campuses?.includes(index.campus)
      : knownCareers.has(academicCareer);
    const rule = !inScope
      ? undefined
      : (rules.find((r) => r.codes.includes(key)) ??
        rules.find((r) => r.attribute && attributes.includes(r.attribute)));
    const condition = hasRegistrationRestriction(description);
    let status: Eligibility =
      condition || !description ? "unknown" : "eligible";
    if (
      plan &&
      hasRecord &&
      condition &&
      target &&
      /^(?:Spring|Summer|Autumn) ?20\d\d$/.test(target)
    ) {
      // Restrict the parser's dynamic alias expression to names actually in this text.
      const lower = description.toLowerCase();
      const subjects = index.subjects.filter(
        (s) =>
          lower.includes(s.code.toLowerCase()) ||
          lower.includes(s.title.toLowerCase()),
      );
      status = courseEligibility(
        plan,
        target,
        description,
        subject,
        subjects,
        observations,
      );
      if (status === "eligible" && !prerequisiteHeading(description))
        status = "unknown";
    }
    matches.set(c, {
      taken: taken.has(key),
      status: !inScope && status !== "blocked" ? "unknown" : status,
      rule,
      starter:
        !condition &&
        !!description &&
        /^[12]\d{3}/.test(catalogNumber) &&
        inScope &&
        academicCareer === "Undergraduate",
    });
  }
  return matches;
}
function ratingFilter(c: Candidate, score: Options["score"]) {
  if (score === "any") return true;
  if (score === "none") return !c.rating && !c.peer;
  if (score === "unrated") return !c.rating;
  if (score === "reliable")
    return !!c.rating && c.rating.confidence !== "limited";
  return !!c.rating && c.rating.score >= Number(score);
}

// Keep only public catalog text, scoped to the immutable term/campus response.
// A course code in a description can refer to a prerequisite of this course.
type CandidateIndex = ReturnType<typeof createLocalTextIndex<Candidate>>;
const candidateIndexes = new WeakMap<
  Index,
  {
    subjects: ReadonlySet<string>;
    code?: CandidateIndex;
    text?: CandidateIndex;
  }
>();
function searchCandidates(index: Index, query: string) {
  if (!query.trim()) return index.candidates;
  const indexes = candidateIndexes.get(index) ?? {
    subjects: new Set(index.subjects.map(({ code }) => code.toUpperCase())),
  };
  const scope = isLocalCourseCodeQuery(query, indexes.subjects)
    ? "code"
    : "text";
  indexes[scope] ??= createLocalTextIndex(index.candidates, ({ course }) => {
    const code = course.subject + course.catalogNumber;
    return scope === "code"
      ? [code]
      : [code, course.title, ...course.attributes, course.description];
  });
  candidateIndexes.set(index, indexes);
  return indexes[scope].filter(query);
}

export function recommend(
  index: Index,
  kind: PopularKind,
  options: Options,
  matches: Map<Candidate, Match>,
) {
  const baseline = priors(index.candidates);
  const candidates = searchCandidates(index, options.query).filter((c) => {
    const evidence = matches.get(c)!;
    if ((options.hideTaken && evidence.taken) || evidence.status === "blocked")
      return false;
    if (options.mode === "first" && !evidence.starter) return false;
    if (options.mode === "requirements" && !evidence.rule) return false;
    if (options.subject && c.course.subject !== options.subject) return false;
    if (options.score === "none" && index.missing.length) return false;
    if (options.score === "unrated" && index.missing.includes("SSLE / SEI"))
      return false;
    return ratingFilter(c, options.score);
  });
  const rows = expand(
    index,
    kind,
    (c) => {
      const m = matches.get(c)!;
      return (
        weight(c, baseline, options.difficulty) +
        (m.rule ? (m.rule.remaining ? 0.5 : 0.22) : 0) +
        (m.status === "eligible" ? 0.04 : 0)
      );
    },
    candidates,
  );
  return order(rows);
}

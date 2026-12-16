import type { Plan } from "./model.ts";
type Program = Plan["programs"][number];
export function programKey(plan: Plan, program: Program) {
  if (program.reference) {
    const r = program.reference;
    return ["reference", r.edition, r.programId, r.versionId, r.treeId].join(
      "|",
    );
  }
  return [
    program.code ?? program.title ?? program.id,
    program.appliedVersion ?? "",
    plan.documents.find((d) => d.id === program.documentId)?.auditMode ??
      "unknown",
  ].join("|");
}
export function programRequirements(plan: Plan, programId: string) {
  const program = plan.programs.find((p) => p.id === programId);
  if (!program)
    return plan.requirements.filter((r) => r.programId === programId);
  const ids = new Set(
    plan.programs
      .filter((p) => programKey(plan, p) === programKey(plan, program))
      .map((p) => p.id),
  );
  return plan.requirements.filter((r) => ids.has(r.programId));
}
export function planningPrograms(plan: Plan) {
  const groups = new Map<string, Program>();
  const score = (program: Program) =>
    plan.requirements
      .filter((r) => r.programId === program.id)
      .reduce((n, r) => n + 1 + r.alternatives.length, 0);
  for (const program of plan.programs) {
    if (
      plan.hiddenPrograms?.includes(program.code ?? "") ||
      !plan.requirements.some((r) => r.programId === program.id)
    )
      continue;
    const key = programKey(plan, program),
      previous = groups.get(key);
    if (!previous || score(program) > score(previous)) groups.set(key, program);
  }
  return [...groups.values()];
}

type Requirement = Plan["requirements"][number];

/** Match the initially visible report and the “plan remaining” action. */
export function progressProgram(plan: Plan, id?: string) {
  const choices = planningPrograms(plan);
  const selected = choices.find((p) => p.id === id);
  if (selected) return selected;
  const docs = new Map(plan.documents.map((d) => [d.id, d.auditMode]));
  return (
    choices.find((p) => p.reference && p.studyGoal) ??
    choices.find((p) => docs.get(p.documentId) === "planned") ??
    choices.find((p) => docs.get(p.documentId) === "official") ??
    choices[0]
  );
}
function headingCodes(rule: Requirement): Requirement["alternatives"] {
  const match =
    /^(?:Placeholder:\s*)?([A-Z][A-Z&]{1,11})\s+(\d{4}(?:\.\d{1,2})?[A-Z]?)(?:\s+or\s+(\d{4}(?:\.\d{1,2})?[A-Z]?))?\b/.exec(
      rule.title ?? "",
    );
  return match
    ? [match[2], match[3]]
        .filter(Boolean)
        .map((number) => ({ subject: match[1], number }))
    : [];
}

/** Older compact exports flattened headings and the actual "through" attempt
 * into one list of options. Reconcile on read as well as on import.
 * A family prefix is never a substitute for an allocation or another suffix. */
export function auditRequirement(plan: Plan, rule: Requirement): Requirement {
  if (!rule.hierarchyReviewed || rule.referenceRule) return rule;
  const source = plan.documents.find((d) => d.id === rule.documentId)?.source;
  if (source !== "standard-audit" && source !== "compact-audit") return rule;
  const headings = headingCodes(rule);
  const heading = headings[0];
  const children = plan.requirements.filter(
    (r) => r.parentId === rule.id && r.programId === rule.programId,
  );
  const reportedGroup =
    children.length &&
    rule.reportedStatus &&
    !/\b(?:at least|minimum(?: of)?)\s+\d+\s+courses?\b/i.test(
      rule.title ?? "",
    );
  let minimumCourses = reportedGroup ? null : rule.minimumCourses;
  let kind = rule.kind;
  let alternatives = rule.alternatives;
  if (headings.length === 2) {
    // A title such as "MATH 1131 or 1151" shares its subject.
    alternatives = [...alternatives];
    for (const candidate of headings) {
      if (
        !alternatives.some(
          (a) =>
            a.subject === candidate.subject && a.number === candidate.number,
        )
      )
        alternatives.push({ ...candidate, evidenceRole: "option" });
    }
  } else if (heading && /^\d{4}$/.test(heading.number)) {
    const prefix = (c: { subject: string | null; number: string | null }) =>
      c.subject === heading.subject &&
      c.number?.startsWith(heading.number + ".");
    const direct = plan.allocations.filter(
      (a) => a.confirmed && a.requirementId === rule.id,
    );
    const attempts = new Set(direct.map((a) => a.courseId));
    const exact = plan.semesters
      .flatMap((s) => s.courses)
      .filter(
        (c) =>
          c.id &&
          attempts.has(c.id) &&
          c.documentId === rule.documentId &&
          c.kind === "course" &&
          c.evidenceRole === "observation",
      );
    const specific =
      exact.length === 1 &&
      prefix(exact[0]) &&
      alternatives.some(
        (a) => a.subject === exact[0].subject && a.number === exact[0].number,
      );
    const repeatedHeading = children.some((child) =>
      [...headingCodes(child), ...child.alternatives].some(
        (a) =>
          a.subject === heading.subject &&
          (a.number === heading.number || prefix(a)),
      ),
    );
    if (
      (specific || repeatedHeading) &&
      !exact.some(
        (c) => c.subject === heading.subject && c.number === heading.number,
      )
    ) {
      alternatives = alternatives.filter(
        (a) => a.subject !== heading.subject || a.number !== heading.number,
      );
      if (
        specific &&
        !children.length &&
        !minimumCourses &&
        rule.minimumCredits === null &&
        kind === "unknown" &&
        direct.length === 1 &&
        !/\b(?:choose|select|except|excluding|gpa|grade|hours?|credits?)\b/i.test(
          rule.title ?? "",
        )
      ) {
        minimumCourses = 1;
        kind = "courses";
      }
    }
  }
  return alternatives === rule.alternatives &&
    minimumCourses === rule.minimumCourses &&
    kind === rule.kind
    ? rule
    : { ...rule, alternatives, minimumCourses, kind };
}

export function requirementCodes(rule: Requirement, plan?: Plan) {
  const visible = plan ? auditRequirement(plan, rule) : rule;
  if (
    visible.alternatives.length ||
    rule.referenceRule ||
    (plan &&
      plan.requirements.some(
        (r) => r.parentId === rule.id && r.programId === rule.programId,
      ))
  )
    return visible.alternatives;
  return headingCodes(rule);
}

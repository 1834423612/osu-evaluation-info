import {
  auditPrograms,
  programCatalog,
  programRole,
  isAuditSupplement,
} from "./audit-groups.ts";
import type { Plan } from "./model.ts";
import { programStage } from "./program-stage.ts";
type Program = Plan["programs"][number];
export function programKey(plan: Plan, program: Program, byMode = true) {
  if (program.reference) {
    const r = program.reference;
    return ["reference", r.edition, r.programId, r.versionId, r.treeId].join(
      "|",
    );
  }
  const doc = plan.documents.find((d) => d.id === program.documentId);
  const role = programRole(plan, program);
  let version = program.appliedVersion ?? "",
    catalog = programCatalog(plan, program);
  // Compact often omits both dates. Collapse copies only if the entire set of
  // compatible reports agrees. Do not fill the printed dates in the source.
  if (
    doc?.source.endsWith("-audit") &&
    program.code &&
    role !== "supplement" &&
    (!version || !catalog)
  ) {
    const versions = new Set<string>(),
      terms = new Set<string>();
    for (const peer of plan.programs) {
      if (
        peer.code !== program.code ||
        peer.id === program.id ||
        peer.reference
      )
        continue;
      const other = plan.documents.find((d) => d.id === peer.documentId);
      if (
        !other?.source.endsWith("-audit") ||
        (byMode && other.auditMode !== doc.auditMode)
      )
        continue;
      const term = programCatalog(plan, peer);
      if (
        (catalog && term && catalog !== term) ||
        (version && peer.appliedVersion && version !== peer.appliedVersion) ||
        programRole(plan, peer) !== role
      )
        continue;
      if (peer.appliedVersion) versions.add(peer.appliedVersion);
      if (term) terms.add(term);
    }
    if (versions.size <= 1 && terms.size <= 1) {
      version ||= [...versions][0] ?? "";
      catalog ||= [...terms][0] ?? "";
    }
  }
  return [
    isAuditSupplement(program)
      ? (program.title ?? program.code ?? program.id)
      : (program.code ?? program.title ?? program.id),
    doc?.source.endsWith("-audit") ? "audit" : doc?.source,
    version,
    catalog,
    role,
    byMode ? (doc?.auditMode ?? "unknown") : "",
  ].join("|");
}
/** The visible tree and discovery filters use the selected document only.
 * Next-term recommendations also consider course options from other layouts
 * of this exact degree, never their GE, language or other attachments. */
export function programRequirements(
  plan: Plan,
  programId: string,
  scope: "report" | "options" = "options",
) {
  const program = plan.programs.find((p) => p.id === programId);
  if (!program)
    return plan.requirements.filter((r) => r.programId === programId);
  const owners = new Map(
    auditPrograms(plan, program).map((p) => [p.id, p.documentId]),
  );
  if (
    scope === "options" &&
    program.code &&
    !program.reference &&
    !isAuditSupplement(program)
  ) {
    const key = programKey(plan, program);
    for (const p of plan.programs)
      if (p.code === program.code && programKey(plan, p) === key)
        owners.set(p.id, p.documentId);
  }
  return plan.requirements.filter(
    (r) => owners.get(r.programId) === r.documentId,
  );
}

export function planningPrograms(plan: Plan) {
  const groups = new Map<string, Program>();
  const scores = new Map<string, number>();
  for (const r of plan.requirements) {
    if (/^unmatched courses$/i.test(r.title ?? "")) continue;
    scores.set(
      r.programId,
      (scores.get(r.programId) ?? 0) + 1 + r.alternatives.length,
    );
  }
  // Every degree sees all common sections in its report, even if a legacy
  // workspace hid GE separately. Keep an export containing only sections
  // readable as one incomplete audit; never promote a Planned-only notice.
  const partial = new Map<string, Program>();
  for (const p of plan.programs)
    if (isAuditSupplement(p) && scores.has(p.id) && !partial.has(p.documentId))
      partial.set(p.documentId, p);
  const complete = plan.programs.filter(
    (p) =>
      !isAuditSupplement(p) &&
      (scores.has(p.id) ||
        (partial.has(p.documentId) && programRole(plan, p) === "declared")),
  );
  for (const p of complete) partial.delete(p.documentId);
  const weight = (program: Program) => {
    const parts = auditPrograms(plan, program).filter((p) => scores.has(p.id));
    return {
      sections: parts.length,
      dates:
        Number(!!program.appliedVersion) +
        Number(!!programCatalog(plan, program)),
      detail: parts.reduce((sum, p) => sum + scores.get(p.id)!, 0),
    };
  };
  for (const program of [...complete, ...partial.values()]) {
    if (
      !isAuditSupplement(program) &&
      plan.hiddenPrograms?.includes(program.code ?? "")
    )
      continue;
    const key = programKey(plan, program),
      previous = groups.get(key);
    if (!previous) {
      groups.set(key, program);
      continue;
    }
    const a = weight(program),
      b = weight(previous);
    if (
      a.sections > b.sections ||
      (a.sections === b.sections &&
        (a.detail > b.detail || (a.detail === b.detail && a.dates > b.dates)))
    )
      groups.set(key, program);
  }
  const modes = new Map(plan.documents.map((d) => [d.id, d.auditMode]));
  const rank = {
    declared: 0,
    unknown: 1,
    intended: 2,
    supplement: 3,
    reference: 4,
  };
  // Keep document modes together and preserve report order within each role.
  const choices = [...groups.values()];
  const modeOrder = [...new Set(choices.map((p) => modes.get(p.documentId)))];
  return choices
    .map((p) => ({
      program: p,
      mode: modeOrder.indexOf(modes.get(p.documentId)),
      rank: rank[programRole(plan, p)],
    }))
    .sort((a, b) => a.mode - b.mode || a.rank - b.rank)
    .map(({ program }) => program);
}

type Requirement = Plan["requirements"][number];

/** Match the initially visible report and the “plan remaining” action. */
export function progressProgram(
  plan: Plan,
  id?: string,
  choices: readonly Program[] = planningPrograms(plan),
) {
  const selected = choices.find((p) => p.id === id);
  if (selected) return selected;
  const docs = new Map(plan.documents.map((d) => [d.id, d.auditMode]));
  const preferred = (rows: readonly Program[]) =>
    rows.find((p) => docs.get(p.documentId) === "planned") ??
    rows.find((p) => docs.get(p.documentId) === "official") ??
    rows[0];
  const saved = choices.find((p) => p.reference && p.studyGoal);
  const declared = choices.filter((p) => programRole(plan, p) === "declared");
  // A current pre-major remains a real audit. The working target can be a
  // separate what-if degree, without moving rules or asserting admission.
  if (choices.some((p) => programStage(p) !== "other")) {
    // BDP also prints truncated Information Systems and CIS headings.
    const degree = (p: Program) =>
      programStage(p) === "other" &&
      /^(?:IS|CIS|[A-Z0-9&]+-B[A-Z]{1,8})$/.test(p.code ?? "");
    const goal = choices.find((p) => p.reference && p.studyGoal && degree(p));
    const major = preferred(declared.filter(degree));
    if (goal || major) return goal ?? major;
    const targets = choices.filter(
      (p) =>
        docs.get(p.documentId) === "planned" &&
        degree(p) &&
        programRole(plan, p) === "intended",
    );
    if (targets.length === 1) return targets[0];
  }
  return saved ?? preferred(declared) ?? preferred(choices);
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

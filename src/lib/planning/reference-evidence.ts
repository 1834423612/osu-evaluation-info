import type { Plan, PlanCourse } from "./model.ts";
import { effectiveGrade } from "./final-grades.ts";
import { resultPlan } from "./course-results.ts";
import { gradeIssue } from "./reference-grades.ts";
import type { BoardCourse } from "./workspace.ts";
import { allocationEvidence } from "./academic-evidence.ts";
import { scheduledTerm } from "./schedule.ts";
import {
  activeReference,
  confirmedPaths,
  referenceBranch,
  type ReferenceCoverage,
} from "./reference-coverage.ts";

type Rule = Plan["requirements"][number];
type Program = Plan["programs"][number];
type Report = {
  status: "completed" | "in-progress";
  page: number | null;
  mode: Plan["auditMode"];
  version: string;
};

export type ReferenceRecord = {
  kind: "report" | "unlinked" | "linked" | "conflict";
  issue?:
    | "attempt"
    | "assignment"
    | "report"
    | "limit"
    | "placement"
    | NonNullable<ReturnType<typeof gradeIssue>>;
  codes: string[];
  single: boolean;
  grade?: string;
  report?: Report;
};

function key(c: Pick<PlanCourse, "subject" | "number">) {
  return c.subject + " " + c.number;
}

function groupBy<T, K>(items: T[], select: (item: T) => K) {
  const result = new Map<K, T[]>();
  for (const item of items) {
    const id = select(item);
    const list = result.get(id) ?? [];
    list.push(item);
    result.set(id, list);
  }
  return result;
}

// academicRows selects one row for display. Retain disagreements between the
// underlying observations, including two plans for different semesters.
function conflictingAttempts(plan: Plan, attempts: Map<string, PlanCourse>) {
  const conflicts = new Set<string>();
  const history = new Map<
    string,
    { status: string; credits: number | null; term?: string; origin?: string }
  >();
  for (const semester of resultPlan(plan).semesters)
    for (const c of semester.courses) {
      if (!c.id || !attempts.has(c.id)) continue;
      const code = key(c);
      const previous = history.get(code);
      const origin =
        semester.creditOrigin === "unknown" ? undefined : semester.creditOrigin;
      const term = (
        c.status === "planned"
          ? scheduledTerm(plan, c.id, semester.term ?? c.term ?? null)
          : (semester.term ?? c.term)
      )?.replaceAll(" ", "");
      if (
        (semester.documentId &&
          c.documentId &&
          semester.documentId !== c.documentId) ||
        (previous &&
          (previous.status !== c.status ||
            (previous.term && term && previous.term !== term) ||
            (previous.origin && origin && previous.origin !== origin) ||
            (c.status !== "planned" &&
              previous.credits !== null &&
              c.credits !== null &&
              previous.credits !== c.credits)))
      )
        conflicts.add(code);
      history.set(code, {
        status: c.status,
        credits: c.credits ?? previous?.credits ?? null,
        term: term ?? previous?.term,
        origin: origin ?? previous?.origin,
      });
    }
  return conflicts;
}

/** The public tree has no personal results. This index belongs to the private
 * view only. It supplies labels, never allocations, earned units or solver input. */
export function referenceEvidence(
  plan: Plan,
  program: Program,
  coverage: Map<string, ReferenceCoverage>,
  roster: Map<string, BoardCourse>,
) {
  const records = new Map<string, ReferenceRecord>();
  const eligible = new Set<string>();
  const occupied = new Map<string, Set<string>>();
  const result = { records, eligible, occupied };
  if (!program.reference || !activeReference(program)) return result;

  const own = plan.requirements.filter((r) => r.programId === program.id);
  const byId = new Map(plan.requirements.map((r) => [r.id, r]));
  const children = groupBy(own, (r) => r.parentId);
  const titles = groupBy(own, (r) => r.title);
  const attempts = allocationEvidence(plan);
  const conflicts = conflictingAttempts(plan, attempts);
  const links = confirmedPaths(plan, new Map(own.map((r) => [r.id, r])));
  for (const [id, ids] of links) {
    for (const recordId of ids) {
      const course = attempts.get(recordId);
      if (!course) continue;
      const code = key(course);
      if (!occupied.has(code)) occupied.set(code, new Set());
      occupied.get(code)!.add(id);
    }
  }

  // Version labels in private exports are per program. A matching plan-wide
  // term, course prefix, bare title, or public example is never enough.
  const version = program.appliedVersion;
  const documents = new Map(plan.documents.map((d) => [d.id, d]));
  const sources = new Map(
    plan.programs
      .filter(
        (p) =>
          !p.reference &&
          program.code &&
          p.code === program.code &&
          version &&
          version === program.reference?.label &&
          p.appliedVersion === version &&
          ["standard-audit", "compact-audit", "expanded-audit"].includes(
            documents.get(p.documentId)?.source ?? "",
          ),
      )
      .map((p) => [p.id, p.documentId]),
  );
  const audit = groupBy(
    plan.requirements.filter(
      (r) =>
        r.hierarchyReviewed &&
        sources.get(r.programId) === r.documentId &&
        !r.referenceRule &&
        !!r.title,
    ),
    (r) => r.title,
  );
  const confirmed = groupBy(
    plan.allocations.filter((a) => a.confirmed),
    (a) => a.requirementId,
  );
  const reported = new Map<string, Rule>();
  const owners = new Map<string, Set<string>>();
  const order = own.sort(
    (a, b) => b.referenceRule!.path.length - a.referenceRule!.path.length,
  );

  for (const rule of order) {
    const path = referenceBranch(byId, rule);
    if (!path.length) continue;
    if (rule.alternatives.length) eligible.add(rule.id);
    const codes = new Set<string>();
    for (const option of rule.alternatives) {
      if (option.evidenceRole !== "option") continue;
      const code = key(option);
      const row = roster.get(code);
      if (
        row &&
        ["completed", "in-progress", "planned"].includes(row.course.status)
      )
        codes.add(code);
    }
    if (!codes.size) continue;
    const current = coverage.get(rule.id)!;
    // A linked choice takes precedence over unrelated alternatives that
    // happen to be used elsewhere in the same program.
    if (current.fulfilled) {
      const assigned = new Set(current.courses.map(key));
      for (const code of codes) if (!assigned.has(code)) codes.delete(code);
      if (!codes.size) continue;
    }
    const grade =
      path.find((r) => r.referenceRule?.grade)?.referenceRule?.grade ??
      undefined;
    const single =
      !children.has(rule.id) &&
      rule.minimumCourses === 1 &&
      !rule.minimumCredits;
    const linked = [...codes].some((code) => occupied.get(code)?.has(rule.id));
    const entry: ReferenceRecord = {
      codes: [...codes],
      single,
      grade,
      kind: linked ? "linked" : "unlinked",
    };
    records.set(rule.id, entry);
    // Only flag an entire choice when every observed option is ineligible.
    // A lower grade on one unrelated alternative must not invalidate another.
    const blocked = entry.codes.map((code) => {
      const course = roster.get(code)!.course;
      if (course.status !== "completed") return;
      for (const branch of path) {
        const grade = branch.referenceRule?.grade;
        if (!grade) continue;
        const issue = gradeIssue(effectiveGrade(course), grade);
        if (issue) return { issue, grade } as const;
      }
    });
    if (entry.codes.some((code) => conflicts.has(code)))
      entry.issue = "attempt";
    else if (blocked[0] && blocked.every((item) => !!item)) {
      entry.grade = blocked[0].grade;
      entry.issue = blocked[0].issue;
    } else if (
      entry.codes.some((code) =>
        [...(occupied.get(code) ?? [])].some((id) => id !== rule.id),
      )
    )
      entry.issue = "assignment";
    else if (
      current.exceeds ||
      (rule.referenceRule?.exactCourses && codes.size > current.minimumCourses)
    )
      entry.issue = "limit";
    else if (current.unresolved) entry.issue = "placement";
    if (entry.issue) {
      entry.kind = "conflict";
      continue;
    }
    if (!single || !version || !rule.title || codes.size !== 1) continue;
    const [code] = entry.codes;
    const status = roster.get(code)!.course.status;
    if (status !== "completed" && status !== "in-progress") continue;
    const matches = audit.get(rule.title) ?? [];
    if (!matches.length) continue;
    if (
      titles.get(rule.title)?.length !== 1 ||
      new Set(matches.map((r) => r.programId)).size !== matches.length ||
      matches.some((r) => r.reportedStatus && r.reportedStatus !== status)
    ) {
      entry.kind = "conflict";
      entry.issue = "report";
      continue;
    }
    const source = matches.find((r) => {
      if (r.reportedStatus !== status) return false;
      const direct = confirmed.get(r.id) ?? [];
      if (direct.length !== 1) return false;
      const attempt = attempts.get(direct[0].courseId);
      return (
        attempt &&
        attempt.documentId === r.documentId &&
        attempt.status === status &&
        key(attempt) === code &&
        r.alternatives.some((a) => key(a) === code)
      );
    });
    if (!source) continue;
    entry.kind = "report";
    entry.report = {
      status,
      version,
      page: source.page,
      mode: documents.get(source.documentId)!.auditMode,
    };
    reported.set(rule.id, source);
    if (!owners.has(code)) owners.set(code, new Set());
    owners.get(code)!.add(rule.id);
  }

  // Two matching report headings must never count one attempt twice.
  for (const [id, entry] of records) {
    if (
      entry.codes.some((code) =>
        [...(owners.get(code) ?? [])].some((owner) => owner !== id),
      )
    ) {
      entry.kind = "conflict";
      entry.issue ??= "assignment";
      delete entry.report;
      reported.delete(id);
    }
  }

  // Only follow a one-child wrapper when the private report explicitly gives
  // that very parent the same status. Never infer a larger group's progress.
  for (const rule of order) {
    const nested = children.get(rule.id);
    if (
      nested?.length !== 1 ||
      records.has(rule.id) ||
      rule.alternatives.length ||
      rule.minimumCourses ||
      rule.minimumCredits ||
      (rule.kind !== "all" && rule.referenceRule?.children !== 1)
    )
      continue;
    const [child] = nested;
    const record = records.get(child.id);
    if (!record || !record.single) continue;
    const source = reported.get(child.id);
    const parent = source?.parentId ? byId.get(source.parentId) : undefined;
    const item: ReferenceRecord = {
      codes: record.codes,
      single: true,
      kind: record.kind === "report" ? "unlinked" : record.kind,
      grade: record.grade,
      issue: record.issue,
    };
    if (
      record.report &&
      parent &&
      source &&
      parent.title &&
      parent.title === rule.title &&
      parent.programId === source.programId &&
      parent.documentId === source.documentId &&
      parent.hierarchyReviewed &&
      parent.reportedStatus === record.report.status &&
      !audit
        .get(rule.title)
        ?.some(
          (r) => r.reportedStatus && r.reportedStatus !== parent.reportedStatus,
        )
    ) {
      item.kind = "report";
      item.report = { ...record.report, page: parent.page };
      reported.set(rule.id, parent);
    }
    records.set(rule.id, item);
  }
  return result;
}

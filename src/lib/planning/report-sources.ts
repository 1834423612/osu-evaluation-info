import { academicTitle } from "./academic-text.ts";
import { reportKind } from "./import-profile.ts";
import { emptyPlan, planSchema, type Plan, type PlanCourse } from "./model.ts";
import { keepLocalResults } from "./reimport.ts";
import { privateReportLabel } from "./report-grades.ts";
import { termOrder } from "./schedule.ts";
import { removeSnapshot } from "./snapshots.ts";

export type ReportSource = {
  id: string;
  index: number;
  kind: ReturnType<typeof reportKind> | "reference";
  source: Plan["source"];
  catalogTerm: string | null;
  courses: number;
  requirements: number;
  programs: string[];
  terms: string[];
  notes: number;
  links: number;
  removable: boolean;
};

// A legacy title may contain an entire row of a student's report. Prefer
// institutional codes and copy only recognized headings for code-less rules.
function programLabel(p: Plan["programs"][number]) {
  const code = p.code && academicTitle(p.code);
  const title =
    code ??
    p.title?.match(
      /^(?:General World Language Requirement|Civic Literacy|Additional GE|Non-ASC|Courses Listed|General Graduation Requirements|(?:New |Legacy )?General Education Requirements)\b/i,
    )?.[0];
  if (!title || privateReportLabel(title)) return [];
  const version =
    p.appliedVersion ?? p.reference?.label.match(/^(?:AU|SP|SU)20\d{2}$/)?.[0];
  return [version ? title + " · " + version : title];
}

function canKeepNotes(plan: Plan, id: string, notes: PlanCourse[]) {
  if (!notes.length) return true;
  const local = plan.documents.find(
    (d) =>
      d.source === "manual" &&
      !plan.programs.some((p) => p.documentId === d.id && p.reference),
  );
  const retained = plan.semesters.filter((s) => s.documentId !== id);
  // keepLocalResults groups notes by semester and campus. A single report
  // bucket may need multiple local semesters when it is removed.
  const slots = new Map<string, number>();
  for (const s of retained) {
    if (!local || s.documentId !== local.id) continue;
    const key = [s.term, s.campus].join("|");
    slots.set(key, (slots.get(key) ?? 0) + 100 - s.courses.length);
  }
  let count = retained.length;
  for (const course of notes) {
    if (
      course.kind !== "course" ||
      !course.subject ||
      !course.number ||
      course.evidenceRole === "option"
    )
      return false;
    const { term, campus } = course.personalResult!;
    const key = [term, campus].join("|");
    const remaining = slots.get(key) ?? 0;
    if (!remaining && ++count > 40) return false;
    slots.set(key, (remaining || 100) - 1);
  }
  return true;
}

/** Inspect original source rows. The board coalesces observations across
 * reports, and the document index is a display number, not a timestamp. */
export function reportSources(plan: Plan): ReportSource[] {
  const rows = plan.semesters.flatMap((s) =>
    s.courses.map((c) => ({ s, c, owner: c.documentId ?? s.documentId })),
  );
  return plan.documents.map((doc, i) => {
    const { id, source, catalogTerm } = doc;
    const programs = plan.programs.filter((p) => p.documentId === id);
    const references = programs.filter((p) => p.reference);
    const kind =
      source === "manual" && references.length ? "reference" : reportKind(doc);
    const rules = new Set(
      plan.requirements.filter((r) => r.documentId === id).map((r) => r.id),
    );
    const owned = rows.filter((row) => row.owner === id);
    const courses = new Set(owned.map(({ c }) => c.id));
    const notes = owned.flatMap(({ c }) => (c.personalResult ? [c] : []));
    const terms = new Set<string>();
    let actual = 0;
    for (const { s, c } of owned) {
      if (c.evidenceRole === "option") continue;
      if (c.kind === "course") actual++;
      const term = s.term ?? c.term;
      if (term && s.creditOrigin !== "transfer" && s.creditOrigin !== "exam")
        terms.add(term.replaceAll(" ", ""));
    }
    // Snapshot deletion acts on whole semester buckets. Refuse mixed or
    // legacy ownership rather than deleting another source's records.
    const mixed = rows.some(
      ({ s, owner }) => (s.documentId === id) !== (owner === id),
    );
    const removable =
      !mixed &&
      (kind === "reference"
        ? references.length === programs.length && !owned.length
        : kind !== "manual" &&
          !references.length &&
          canKeepNotes(plan, id, notes));
    return {
      id,
      index: i + 1,
      kind,
      source,
      catalogTerm,
      courses: actual,
      requirements: rules.size,
      programs: [...new Set(programs.flatMap(programLabel))],
      terms: [...terms].sort(termOrder),
      notes: notes.length,
      links: plan.allocations.filter(
        (a) => courses.has(a.courseId) || rules.has(a.requirementId),
      ).length,
      removable,
    };
  });
}

// Choices are keyed by term and code. A hidden alternative, a moved course or
// a repeated attempt can still use a selection even when absent from the board.
function sectionKeys(plan: Plan, documentId?: string) {
  const keys = new Set<string>();
  const codes = new Map<string, string>();
  function add(term?: string | null, code?: string) {
    if (term && code) keys.add(term.replaceAll(" ", "") + "|" + code);
  }
  for (const semester of plan.semesters) {
    for (const c of semester.courses) {
      if (
        (documentId && (c.documentId ?? semester.documentId) !== documentId) ||
        c.kind !== "course" ||
        c.evidenceRole === "option" ||
        !c.subject ||
        !c.number
      )
        continue;
      const code = c.subject + " " + c.number;
      if (c.id) codes.set(c.id, code);
      add(semester.term ?? c.term, code);
    }
  }
  for (const p of plan.schedule.placements) add(p.term, codes.get(p.courseId));
  for (const g of plan.schedule.groups ?? [])
    for (const courseId of g.courseIds) add(g.term, codes.get(courseId));
  return keys;
}

/** Explicit removal only. PDF refresh separately remaps placements and notes
 * by attempt, and must never use this destructive user action. */
export function removeReportSource(plan: Plan, id: string): Plan {
  const source = reportSources(plan).find((row) => row.id === id);
  if (!source?.removable) return plan;
  const removed = plan.semesters
    .filter((s) => s.documentId === id)
    .flatMap((s) => s.courses);
  const next = removeSnapshot(plan, id);
  keepLocalResults(
    next,
    removed.filter((c) => c.personalResult),
  );
  const removedIds = new Set(removed.map((c) => c.id));
  for (const group of next.schedule.groups ?? []) {
    if (group.credits)
      for (const key of Object.keys(group.credits))
        if (removedIds.has(key)) delete group.credits[key];
  }
  const choices = next.schedule.sectionChoices;
  if (choices && removed.length) {
    const kept = sectionKeys(next);
    for (const key of sectionKeys(plan, id)) {
      if (kept.has(key)) continue;
      const [term, code] = key.split("|");
      if (choices[term]) delete choices[term][code];
    }
  }
  if (source.kind !== "reference") {
    const reports = next.documents.filter((d) => d.source !== "manual");
    const first = reports[0];
    next.source = first?.source ?? "manual";
    next.pdfOrigin = first?.pdfOrigin ?? "export";
    next.auditMode =
      first && reports.every((d) => d.auditMode === first.auditMode)
        ? first.auditMode
        : "unknown";
    if (!reports.some((d) => d.catalogTerm === next.catalogTerm))
      next.catalogTerm = null;
    if (
      !next.programs.some(
        (p) => !p.reference && p.appliedVersion === next.appliedVersion,
      )
    )
      next.appliedVersion = null;
  }
  const checked = planSchema.safeParse(next);
  return checked.success ? checked.data : plan;
}

/** Shared calendars belong to the workspace, even when its primary board is
 * active. Independent plans must survive clearing that board. */
export function clearActivePlan(plan: Plan): Plan {
  const next = emptyPlan();
  const { calendars, officialCalendarPresentation } = plan.schedule;
  if (calendars) next.schedule.calendars = calendars;
  if (officialCalendarPresentation)
    next.schedule.officialCalendarPresentation = officialCalendarPresentation;
  if (plan.scenarios) next.scenarios = plan.scenarios;
  return planSchema.parse(next);
}

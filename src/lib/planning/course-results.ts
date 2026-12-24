import type { Plan, PlanCourse } from "./model.ts";
import { gradeOutcome } from "./final-grades.ts";
import { courseCampus } from "./schedule.ts";
import { separateCredits } from "./credit-origin.ts";

type Semester = Plan["semesters"][number];
type Attempt = {
  c: PlanCourse;
  s: Semester;
  term: string;
  campus?: Semester["campus"];
};
export type ResultInfo = {
  recorded?: PlanCourse["status"];
  owner?: string;
  conflict?: boolean;
  partition?: string;
};
const projected = new WeakSet<Plan>();
const code = (c: PlanCourse) => c.subject + " " + c.number;

function reported(c: PlanCourse): PlanCourse["status"] | undefined {
  if (c.bdpGrade) {
    switch (gradeOutcome(c.bdpGrade)) {
      case "earned":
        return "completed";
      case "withdrawn":
        return "withdrawn";
      case "failed":
        return "failed";
      case "audit":
      case "pending":
        return "unknown";
    }
  }
  if (["completed", "dropped", "withdrawn", "failed"].includes(c.status))
    return c.status;
}
function distinct(items: (string | undefined)[]) {
  return new Set(items.filter(Boolean)).size > 1;
}

// A read-only view. Never attach an inferred outcome to the private source or
// rewrite a PDF's placement. A dated attempt is the boundary for comparison.
export function projectResults(
  plan: Plan,
  viewMode: "display" | "evidence" = "display",
) {
  plan = separateCredits(plan);
  const info = new Map<PlanCourse, ResultInfo>();
  const scoped = new Set<string>();
  const sources = new Set(
    plan.documents
      .filter((doc) => doc.source !== "manual" && !doc.transferTranscript)
      .map((doc) => doc.id),
  );
  const first = new Map<string, string>();
  for (const s of plan.semesters)
    for (const c of s.courses) {
      if (c.personalResult || c.bdpGrade) scoped.add(code(c));
      if (
        viewMode !== "display" ||
        sources.size < 2 ||
        s.creditOrigin === "exam" ||
        s.creditOrigin === "transfer" ||
        !(s.term || c.term) ||
        c.kind !== "course" ||
        c.evidenceRole !== "observation" ||
        !c.subject ||
        !c.number
      )
        continue;
      const source = c.documentId ?? s.documentId;
      if (!source || !sources.has(source)) continue;
      const prior = first.get(code(c));
      if (prior && prior !== source) scoped.add(code(c));
      else first.set(code(c), source);
    }
  if (!scoped.size || projected.has(plan)) return { view: plan, info, scoped };
  const placements = new Map(
    plan.schedule.placements.map((p) => [p.courseId, p.term]),
  );
  const omitted = new Set<string>();
  for (const group of plan.schedule.groups ?? []) {
    if (group.kind !== "alternatives") continue;
    for (const id of group.courseIds) {
      if (id !== group.selectedCourseId) omitted.add(id);
      else placements.set(id, group.term);
    }
  }
  const buckets = new Map<string, Attempt[]>();
  for (const s of plan.semesters) {
    if (s.creditOrigin === "transfer" || s.creditOrigin === "exam") continue;
    for (const c of s.courses) {
      if (
        !scoped.has(code(c)) ||
        c.kind !== "course" ||
        c.evidenceRole !== "observation" ||
        !c.subject ||
        !c.number ||
        c.studySuggestion ||
        c.userStatus === "withdrawn-w" ||
        c.userStatus === "dropped-no-w" ||
        (c.status === "planned" && c.id && omitted.has(c.id))
      )
        continue;
      const draft = c.status === "planned";
      const term = (
        draft && c.id && placements.has(c.id)
          ? placements.get(c.id)
          : (s.term ?? c.term)
      )?.replaceAll(" ", "");
      if (!term) continue;
      const key = code(c) + "|" + term;
      const rows = buckets.get(key) ?? [];
      rows.push({
        c,
        s,
        term,
        campus:
          c.personalResult?.campus ??
          (draft ? courseCampus(plan, c, term) : s.campus),
      });
      buckets.set(key, rows);
    }
  }
  const replacement = new Map<PlanCourse, Attempt>();
  function resolve(rows: Attempt[], partition?: string) {
    const manual = rows.find(({ c, term }) => c.personalResult?.term === term);
    const note = manual?.c.personalResult;
    const reports = rows.filter(({ c }) => reported(c) !== undefined);
    if (!manual && !reports.some((x) => x.c.bdpGrade)) {
      // An audit can report "taken" before a letter grade is available.
      // Reconcile that registration in the read-only view. Do not promote a
      // manual draft, a moved choice or a different attempt by code alone.
      const observed =
        viewMode === "display"
          ? rows.filter(
              ({ s, c, term }) =>
                sources.has(c.documentId ?? s.documentId ?? "") &&
                (s.term ?? c.term)?.replaceAll(" ", "") === term &&
                !c.personalResult,
            )
          : [];
      const ids = new Set(
        observed.map(({ s, c }) => c.documentId ?? s.documentId),
      );
      const outcomes = new Set(
        observed.map(({ c }) => reported(c)).filter(Boolean),
      );
      const status =
        outcomes.size === 1
          ? [...outcomes][0]
          : !outcomes.size &&
              observed.some(({ c }) => c.status === "in-progress")
            ? "in-progress"
            : undefined;
      if (status && ids.size > 1 && ids.size === observed.length) {
        for (const item of observed) {
          if (
            item.c.status === status ||
            !["planned", "in-progress"].includes(item.c.status)
          )
            continue;
          const course = { ...item.c, status };
          replacement.set(item.c, { ...item, c: course });
          if (partition) info.set(course, { partition });
        }
      }
      for (const row of rows) {
        if (partition) info.set(row.c, { partition });
      }
      return;
    }
    // Explicit final evidence outranks a private estimate. Two contradictory
    // final reports require review, never a choice by import order.
    const final = reports.find((x) => x.c.bdpGrade) ?? reports[0];
    const disagreement =
      distinct(reports.map((x) => reported(x.c))) ||
      distinct(reports.map((x) => x.c.bdpGrade));
    const recorded = disagreement ? "unknown" : final && reported(final.c);
    const bdpGrade = disagreement ? undefined : final?.c.bdpGrade;
    const requested =
      note?.grade && gradeOutcome(note.grade) === "failed"
        ? "failed"
        : "completed";
    const status = recorded ?? requested;
    const conflict =
      disagreement ||
      (!!note &&
        ((recorded !== undefined && recorded !== requested) ||
          (!!note.grade && !!bdpGrade && bdpGrade !== note.grade)));
    for (const { s, c, term, campus } of rows) {
      // Do not use an estimate that predates a move. Conflicting posted
      // amounts must still reach the lower-bound and dispute checks.
      const moved =
        c.status === "planned" &&
        (s.term ?? c.term)?.replaceAll(" ", "") !== term;
      const credits = disagreement
        ? null
        : reported(c) && c.credits !== null
          ? c.credits
          : (final?.c.credits ?? note?.hours ?? (moved ? null : c.credits));
      const course = {
        ...c,
        status,
        credits,
        term,
        personalResult: note,
        bdpGrade,
      };
      info.set(course, { recorded, owner: manual?.c.id, conflict, partition });
      replacement.set(c, {
        c: course,
        s,
        term,
        campus: final?.s.campus ?? note?.campus ?? campus,
      });
    }
  }
  for (const rows of buckets.values()) {
    if (
      rows.length > 1 &&
      (distinct(rows.map((r) => r.campus)) ||
        distinct(rows.map((r) => r.c.section)) ||
        distinct(rows.map((r) => r.c.session)) ||
        rows.filter((r) => r.c.personalResult).length > 1)
    ) {
      // Keep section identities visible to the board even when it normally
      // folds repeated audit rows into one course.
      const parts = new Map<string, Attempt[]>();
      const duplicateNotes = rows.filter((r) => r.c.personalResult).length > 1;
      for (const row of rows) {
        const key = JSON.stringify([
          row.campus,
          row.c.section,
          row.c.session,
          duplicateNotes ? row.c.id : undefined,
        ]);
        const part = parts.get(key) ?? [];
        part.push(row);
        parts.set(key, part);
      }
      for (const [key, part] of parts) resolve(part, key);
    } else resolve(rows);
  }
  if (!replacement.size) return { view: plan, info, scoped };
  const semesters = plan.semesters.flatMap((s) => {
    if (!s.courses.some((c) => replacement.has(c))) return [s];
    return s.courses.map((c) => {
      const item = replacement.get(c);
      return item
        ? { ...s, term: item.term, campus: item.campus, courses: [item.c] }
        : { ...s, courses: [c] };
    });
  });
  const view = { ...plan, semesters };
  projected.add(view);
  return { view, info, scoped };
}

// A corroborating report can close a registration on the board or calendar.
// It cannot retroactively confirm another audit's requirement assignment.
export const displayResultPlan = (plan: Plan) => projectResults(plan).view;
export const resultPlan = (plan: Plan) => projectResults(plan, "evidence").view;

export function hasGroupResult(plan: Plan, group: { courseIds: string[] }) {
  return resultPlan(plan).semesters.some((s) =>
    s.courses.some(
      (c) =>
        !!c.id &&
        group.courseIds.includes(c.id) &&
        !!(c.personalResult || c.bdpGrade),
    ),
  );
}

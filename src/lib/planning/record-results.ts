import { planSchema, type Plan } from "./model.ts";
import { type FinalGrade, gradeOutcome } from "./final-grades.ts";
import { academicCampus, placedCatalogEvidence } from "./schedule.ts";
import { boardCourses, type BoardCourse } from "./workspace.ts";

export type ResultChange = {
  id: string;
  clear?: boolean;
  finishOnly?: boolean;
  grade?: FinalGrade;
  hours?: number;
};
export function canFinish({ term, course: c, result }: BoardCourse) {
  return (
    !!c.id &&
    term !== "credit" &&
    term !== "unassigned" &&
    c.kind === "course" &&
    !!c.subject &&
    !!c.number &&
    c.evidenceRole === "observation" &&
    !c.studySuggestion &&
    !c.personalResult &&
    !c.bdpGrade &&
    !result?.recorded &&
    c.userStatus !== "withdrawn-w" &&
    c.userStatus !== "dropped-no-w" &&
    (c.status === "planned" || c.status === "in-progress")
  );
}

export function canAnnotate({ term, course: c }: BoardCourse) {
  return (
    !!c.id &&
    term !== "unassigned" &&
    term !== "credit" &&
    c.kind === "course" &&
    c.evidenceRole === "observation" &&
    !c.bdpGrade &&
    !c.studySuggestion &&
    c.userStatus !== "withdrawn-w" &&
    c.userStatus !== "dropped-no-w" &&
    (c.status === "completed" || c.status === "failed")
  );
}

// Validate the current board again, including a change made while a batch was open.
export function setCourseResults(
  plan: Plan,
  term: string,
  changes: ResultChange[],
) {
  if (!changes.length) return plan;
  const rows = new Map(
    boardCourses(plan)
      .filter((r) => r.term === term)
      .map((r) => [r.course.id, r]),
  );
  const estimates = placedCatalogEvidence(plan);
  const patches = new Map<string, BoardCourse["course"]["personalResult"]>();
  for (const change of changes) {
    const row = rows.get(change.id);
    if (!row) throw Error("result_attempt_changed");
    const { course: c, semester, result } = row;
    const id = result?.owner ?? change.id;
    if (change.clear) {
      if (!c.personalResult) throw Error("result_attempt_changed");
      patches.set(id, undefined);
    } else {
      if (
        !canFinish(row) &&
        (change.finishOnly || !("grade" in change) || !canAnnotate(row))
      )
        throw Error("result_attempt_changed");
      const recorded =
        result?.recorded ?? (c.personalResult ? undefined : c.status);
      if (
        (recorded === "completed" || recorded === "failed") &&
        (!change.grade ||
          (gradeOutcome(change.grade) === "failed") !== (recorded === "failed"))
      )
        throw Error("result_attempt_changed");
      const moved =
        c.status === "planned" &&
        (semester.term ?? c.term)?.replaceAll(" ", "") !== term;
      const hours =
        c.personalResult?.hours ??
        change.hours ??
        estimates.get(change.id)?.hours ??
        (!moved ? c.credits : null) ??
        undefined;
      patches.set(id, {
        term,
        grade: change.grade,
        campus:
          c.personalResult?.campus ?? academicCampus(plan, c, term, semester),
        hours,
      });
    }
  }
  return planSchema.parse({
    ...plan,
    reviewed: false,
    semesters: plan.semesters.map((s) => ({
      ...s,
      courses: s.courses.map((c) => {
        if (!c.id || !patches.has(c.id)) return c;
        const next = { ...c };
        const result = patches.get(c.id);
        if (result) next.personalResult = result;
        else delete next.personalResult;
        return next;
      }),
    })),
  });
}
// A quick finish can beat the catalog request. Fill only an unchanged,
// still-pending annotation for exactly the same offering.
export function fillResultHours(
  plan: Plan,
  values: ReadonlyMap<string, { term: string; campus: string; hours: number }>,
) {
  let changed = false;
  const semesters = plan.semesters.map((s) => ({
    ...s,
    courses: s.courses.map((c) => {
      const value = c.id && values.get(c.id),
        note = c.personalResult;
      if (
        !value ||
        !note ||
        note.hours !== undefined ||
        note.term !== value.term ||
        value.campus !== note.campus ||
        c.bdpGrade ||
        (c.status !== "planned" && c.status !== "in-progress")
      )
        return c;
      changed = true;
      return { ...c, personalResult: { ...note, hours: value.hours } };
    }),
  }));
  return changed ? planSchema.parse({ ...plan, semesters }) : plan;
}
export function finishTerm(
  plan: Plan,
  term: string,
  known?: ReadonlyMap<string, number>,
) {
  const changes = boardCourses(plan)
    .filter((r) => r.term === term && canFinish(r))
    .map((r) => ({ id: r.course.id!, hours: known?.get(r.course.id!) }));
  return setCourseResults(plan, term, changes);
}

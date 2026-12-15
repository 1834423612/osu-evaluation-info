import type { Plan } from "./model.ts";
import { referenceCampuses, type Campus } from "./reference-model.ts";
import { courseCampus } from "./schedule.ts";
import { semesterCatalogCode } from "./simulation.ts";
import {
  addPlanningCourse,
  boardCourses,
  plannedPlacement,
  semesterCampus,
} from "./workspace.ts";

export type Destination = { term: string; campus: Campus };
type Code = { subject: string; number: string };

export function parseCampus(value: string): Campus {
  const campus = referenceCampuses.find((c) => c === value);
  if (!campus) throw Error("invalid_campus");
  return campus;
}

/** A term with evidence, user settings or courses owns its campus. */
export function pinnedCampus(plan: Plan, term: string): Campus | undefined {
  if (
    plan.schedule.campuses?.[term] ||
    plan.semesters.some(
      (s) => s.term?.replace(/ /g, "") === term && s.campus,
    ) ||
    boardCourses(plan).some((r) => r.term === term) ||
    plan.schedule.groups?.some((g) => g.term === term)
  )
    return semesterCampus(plan, term);
}

export function referenceDestination(
  plan: Plan,
  code: Code,
  target: Destination,
) {
  const existing = boardCourses(plan).filter(
    ({ course: c }) =>
      c.kind === "course" &&
      c.subject === code.subject &&
      c.number === code.number &&
      !["withdrawn", "dropped", "failed"].includes(c.status),
  );
  const recorded = existing.find(
    (r) => r.protectedRecord || r.course.status !== "planned",
  );
  const row = recorded ?? existing[0];
  if (row)
    return {
      term: row.term,
      campus: courseCampus(plan, row.course, row.term),
      blocked: recorded ? ("recorded" as const) : ("planned" as const),
    };
  const campus = pinnedCampus(plan, target.term);
  return {
    term: target.term,
    campus: campus ?? target.campus,
    blocked: campus && target.campus !== campus ? ("campus" as const) : null,
  };
}

/** A rule may bind an already-planned course. Keep its original semester and campus. */
export function prepareAssignment(
  plan: Plan,
  code: Code,
  target: Destination,
): Plan {
  if (plannedPlacement(plan, code)) return plan;
  const dest = referenceDestination(plan, code, target);
  if (dest.blocked) throw Error(dest.blocked);
  const campus = parseCampus(target.campus);
  return {
    ...plan,
    schedule: {
      ...plan.schedule,
      campuses: { ...plan.schedule.campuses, [target.term]: campus },
    },
  };
}

/** Shared by GE and examples. Academic/audit data from a source never becomes a student's record. */
export function insertReferenceCourse(
  plan: Plan,
  code: Code,
  target: Destination,
  id: () => string,
) {
  semesterCatalogCode(target.term);
  const campus = parseCampus(target.campus);
  const dest = referenceDestination(plan, code, target);
  if (dest.blocked) throw Error(dest.blocked);
  const updated = addPlanningCourse(
    {
      ...plan,
      schedule: {
        ...plan.schedule,
        campuses: { ...plan.schedule.campuses, [target.term]: campus },
      },
    },
    { subject: code.subject, number: code.number },
    target.term,
    id,
    { keepPlannedPlacement: true },
  );
  return updated;
}

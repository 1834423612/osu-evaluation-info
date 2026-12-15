import type { Plan, PlanCourse } from "./model.ts";
import { termOrder } from "./schedule.ts";
import type { BoardCourse } from "./workspace.ts";

type Semester = Plan["semesters"][number];

function creditBucket(semester: Semester) {
  return (
    semester.creditOrigin === "exam" || semester.creditOrigin === "transfer"
  );
}

/** A source records an attempt. Neither its display bucket nor a private
 * registration label can establish earned credit. Keep original data intact. */
export function academicStatus(
  course: PlanCourse,
  semester: Semester,
): PlanCourse["status"] {
  if (
    course.status === "failed" ||
    course.status === "withdrawn" ||
    course.status === "dropped"
  )
    return course.status;
  if (
    course.kind !== "course" ||
    !course.subject ||
    !course.number ||
    course.evidenceRole !== "observation"
  )
    return "unknown";
  if (
    course.userStatus === "withdrawn-w" ||
    course.userStatus === "dropped-no-w"
  )
    return "unknown";
  if (creditBucket(semester) && course.status !== "completed") return "unknown";
  return course.status;
}

export function activeObservation(course: PlanCourse, semester: Semester) {
  const status = academicStatus(course, semester);
  return (
    status === "completed" || status === "in-progress" || status === "planned"
  );
}

/** Match allocation ids to their own observations, including duplicates across
 * reports. Only the selected course in an alternatives group is scheduled. */
export function allocationEvidence(plan: Plan) {
  const unselected = new Set(
    (plan.schedule.groups ?? []).flatMap((g) =>
      g.kind === "alternatives"
        ? g.courseIds.filter((id) => id !== g.selectedCourseId)
        : [],
    ),
  );
  const eligible = new Map<string, PlanCourse>();
  for (const s of plan.semesters)
    for (const c of s.courses) {
      if (
        c.id &&
        activeObservation(c, s) &&
        !(c.status === "planned" && unselected.has(c.id))
      )
        eligible.set(c.id, c);
    }
  return eligible;
}

/** Board rows intentionally coalesce statuses for display. For prerequisite
 * timing, the status, identity and term must come from the same attempt. */
export function academicRows(
  plan: Plan,
  conflicts?: Set<string>,
): BoardCourse[] {
  const sources = new Map(plan.documents.map((d) => [d.id, d]));
  const placements = new Map(
    plan.schedule.placements.map((p) => [p.courseId, p.term]),
  );
  const alternatives = new Map(
    (plan.schedule.groups ?? []).flatMap((g) =>
      g.kind === "alternatives"
        ? g.courseIds.map((id) => [id, g] as const)
        : [],
    ),
  );
  const rank = {
    completed: 4,
    "in-progress": 3,
    planned: 2,
    unknown: 1,
    failed: 0,
    withdrawn: 0,
    dropped: 0,
  };
  const rows = new Map<string, BoardCourse>();
  // Prefer one complete piece of evidence, never copy a date from an
  // unrelated attempt. A dated board entry outranks an undated audit row.
  function strength(row: BoardCourse) {
    return (
      rank[row.course.status] * 64 +
      (row.term === "credit" ? 32 : row.term !== "unassigned" ? 16 : 0) +
      (row.course.userStatus === "registered" ? 8 : 0) +
      (row.source?.source === "student-plan" || row.source?.source === "manual"
        ? 4
        : 0) +
      (row.course.catalogPlacement ? 2 : 0) +
      Number(row.course.credits !== null)
    );
  }
  const possibleDates = new Map<string, Set<string>>();
  for (const semester of plan.semesters)
    for (const original of semester.courses) {
      // A BDP placeholder belongs on the board, never in enrollment or load.
      if (original.evidenceRole === "option" || original.kind === "placeholder")
        continue;
      const { id, subject, number } = original;
      const group =
        id && original.status === "planned" ? alternatives.get(id) : undefined;
      if (group && group.selectedCourseId !== id) continue;
      const status = academicStatus(original, semester);
      const originalTerm = semester.term ?? original.term;
      const scheduled = group
        ? group.term
        : id && original.status === "planned" && placements.has(id)
          ? placements.get(id)
          : originalTerm;
      const credit = creditBucket(semester);
      const term = credit
        ? "credit"
        : (scheduled?.replaceAll(" ", "") ?? "unassigned");
      const key =
        subject && number && original.kind === "course"
          ? subject + " " + number + (original.repeated ? "|" + term : "")
          : "#" + rows.size;
      const previous = rows.get(key);
      const next: BoardCourse = {
        semester,
        term,
        course: { ...original, status },
        source: sources.get(original.documentId ?? semester.documentId ?? ""),
        protectedRecord:
          credit || status === "completed" || status === "in-progress",
      };
      const delta = previous ? strength(next) - strength(previous) : 1;
      if (delta < 0) continue;
      if (
        conflicts &&
        term !== "unassigned" &&
        term !== "credit" &&
        rank[status] > 1
      ) {
        const dates =
          delta === 0
            ? (possibleDates.get(key) ?? new Set<string>())
            : new Set<string>();
        dates.add(term);
        possibleDates.set(key, dates);
      } else if (delta > 0) possibleDates.delete(key);
      if (previous && !delta && termOrder(term, previous.term) <= 0) continue;
      rows.set(key, next);
    }
  if (conflicts)
    for (const [key, dates] of possibleDates) {
      if (dates.size > 1)
        for (const term of dates) conflicts.add(key + "|" + term);
    }
  return [...rows.values()];
}

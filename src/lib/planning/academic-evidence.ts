import { resultPlan } from "./course-results.ts";
import type { Plan, PlanCourse } from "./model.ts";
import {
  recordedSemesterCampus,
  semesterCampus,
  termOrder,
} from "./schedule.ts";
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
  plan = resultPlan(plan);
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

// The board chooses one observation for display. Keep the lower bound from
// all reports of that dated attempt, without mixing statuses or retakes.
export function postedAttempts(plan: Plan) {
  plan = resultPlan(plan);
  const attempts = new Map<
    string,
    {
      hours: number | null;
      disputed: boolean;
      campus?: Semester["campus"] | null;
      unknownOrigin: boolean;
    }
  >();
  for (const semester of plan.semesters) {
    if (
      semester.creditOrigin === "exam" ||
      semester.creditOrigin === "transfer"
    )
      continue;
    for (const course of semester.courses) {
      const status = academicStatus(course, semester);
      const term = (semester.term ?? course.term)?.replaceAll(" ", "");
      if (!term || (status !== "completed" && status !== "in-progress"))
        continue;
      const key =
        course.subject + " " + course.number + "|" + term + "|" + status;
      const prior = attempts.get(key);
      const { credits } = course;
      const { campus } = semester;
      if (!prior) {
        attempts.set(key, {
          hours: credits,
          disputed: false,
          campus,
          unknownOrigin: semester.creditOrigin === "unknown",
        });
        continue;
      }
      if (prior.hours !== credits) {
        prior.disputed = true;
        prior.hours = Math.min(prior.hours ?? 0, credits ?? 0);
      }
      if (campus && prior.campus !== campus)
        prior.campus = prior.campus === undefined ? campus : null;
      if (semester.creditOrigin === "unknown") prior.unknownOrigin = true;
    }
  }
  return attempts;
}

/** Planning may retain the lower bound for standing, while a disputed
 * attempt cannot confer an exact GE, Survey or prerequisite placement. */
export function disputedAttempts(plan: Plan) {
  const conflicts = new Set<string>();
  for (const [key, attempt] of postedAttempts(plan)) {
    if (attempt.disputed || attempt.campus === null)
      conflicts.add(key.slice(0, key.lastIndexOf("|")));
  }
  return conflicts;
}

/** Board rows intentionally coalesce statuses for display. For prerequisite
 * timing, the status, identity and term must come from the same attempt. */
export function academicRows(
  plan: Plan,
  conflicts?: Set<string>,
  purpose: "progress" | "workload" = "progress",
): BoardCourse[] {
  plan = resultPlan(plan);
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
  // Progress keeps a single best observation. A registered seat or current
  // attempt can still consume time independently of an earlier award.
  const seats = new Map<string, BoardCourse>();
  const seatKey = (r: BoardCourse) =>
    r.course.subject + " " + r.course.number + "|" + r.term;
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
      if (
        purpose === "workload" &&
        term !== "credit" &&
        term !== "unassigned" &&
        (status === "in-progress" || status === "planned")
      ) {
        const seat = seatKey(next);
        const known = seats.get(seat);
        if (!known || strength(known) < strength(next)) seats.set(seat, next);
      }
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
  if (seats.size) {
    for (const row of rows.values())
      if (["completed", "planned", "in-progress"].includes(row.course.status))
        seats.delete(seatKey(row));
    for (const [key, row] of seats) rows.set("seat|" + key, row);
  }
  // An otherwise identical transcript observation may supply the campus
  // omitted by another report. Use only the same code, term and status. An
  // actual disagreement remains a conflict, never a preferred campus.
  const attempts = postedAttempts(plan);
  for (const row of rows.values()) {
    const c = row.course;
    if (
      row.semester.campus ||
      row.term === "credit" ||
      row.term === "unassigned" ||
      (c.status !== "completed" && c.status !== "in-progress")
    )
      continue;
    const campus = attempts.get(
      c.subject + " " + c.number + "|" + row.term + "|" + c.status,
    )?.campus;
    if (campus) row.semester = { ...row.semester, campus };
  }
  const observations = [...rows.values()];
  if (purpose !== "workload") return observations;
  // Repeat is often reported in only one of two documents. An exact match
  // on the actual seat (including session) is still a single load.
  const sections = new Set<string>();
  return observations.filter((row) => {
    const c = row.course;
    if (
      !c.section ||
      !c.session ||
      !row.semester.campus ||
      !["in-progress", "planned"].includes(c.status)
    )
      return true;
    const id = JSON.stringify([
      seatKey(row),
      c.section,
      c.session,
      c.status,
      c.credits,
      row.semester.campus,
    ]);
    if (sections.has(id)) return false;
    sections.add(id);
    return true;
  });
}

/** Unoccupied semesters without an explicit campus are free for the route
 * to set. An occupied term defaults to the same home as the semester board.
 * The campus of an individual visiting class does not change this rule. */
export function pinnedCampuses(
  plan: Plan,
  rows = academicRows(plan, undefined, "workload"),
) {
  const occupied = new Set(
    rows
      .filter(
        (r) => !["failed", "dropped", "withdrawn"].includes(r.course.status),
      )
      .map((r) => r.term),
  );
  return (term: string) =>
    recordedSemesterCampus(plan, term) ??
    (occupied.has(term) ? semesterCampus(plan, term) : undefined);
}

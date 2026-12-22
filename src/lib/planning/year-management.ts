import { academicYear, type Plan } from "./model.ts";
import { placeCourse, revealYear, termOrder } from "./schedule.ts";
import {
  boardCourses,
  currentSemester,
  type BoardCourse,
} from "./workspace.ts";

function regularTerms(year: number) {
  return [`Autumn${year}`, `Spring${year + 1}`].filter((term) =>
    /20\d{2}$/.test(term),
  );
}

export function boardTerms(plan: Plan, rows: BoardCourse[], now = new Date()) {
  const dated = rows
    .map((r) => r.term)
    .filter((t) => t !== "credit" && t !== "unassigned");
  const start = Math.min(now.getFullYear(), ...dated.map(academicYear));
  const { groups, terms, removedYears } = plan.schedule;
  return [
    ...new Set([
      ...Array.from({ length: 4 }, (_, i) => regularTerms(start + i)).flat(),
      currentSemester(now),
      ...terms,
      ...(groups ?? []).flatMap((g) =>
        g.term ? [g.term.replace(/ /g, "")] : [],
      ),
      ...dated,
    ]),
  ]
    .filter((term) => !removedYears?.[academicYear(term)])
    .sort(termOrder);
}

export function yearPreview(plan: Plan, year: number) {
  const all = boardCourses(plan);
  const rows = all.filter((r) => academicYear(r.term) === year);
  const linked = new Set([
    ...(plan.schedule.groups ?? []).flatMap((group) => group.courseIds),
    ...plan.allocations.map((a) => a.courseId),
  ]);
  const drafts = rows.filter(
    ({ course: c, protectedRecord, source }) =>
      source?.source === "manual" &&
      !protectedRecord &&
      !!c.id &&
      !linked.has(c.id) &&
      c.kind === "course" &&
      c.status === "planned" &&
      c.evidenceRole === "observation" &&
      !c.personalResult &&
      !c.bdpGrade &&
      !c.userStatus &&
      !c.studySuggestion,
  );
  return {
    rows,
    drafts,
    terms: boardTerms(plan, all).filter((t) => academicYear(t) === year),
  };
}

/** Recheck the visible selection against current evidence at confirmation time. */
export function removeAcademicYear(
  plan: Plan,
  year: number,
  moveIds: string[] = [],
): Plan {
  const { drafts, terms } = yearPreview(plan, year);
  if (!terms.length) return plan;
  const selected = new Set(moveIds);
  let next = plan;
  for (const { course } of drafts) {
    if (course.id && selected.has(course.id))
      next = placeCourse(next, course.id, null);
  }
  const { schedule } = next;
  const placed = new Set(
    schedule.placements.map((p) => p.term?.replace(/ /g, "")),
  );
  const archived = schedule.terms.filter(
    (term) => academicYear(term) === year && !placed.has(term),
  );
  return {
    ...next,
    schedule: {
      ...schedule,
      terms: schedule.terms.filter((term) => !archived.includes(term)),
      removedYears: { ...schedule.removedYears, [year]: archived },
    },
  };
}

export function restoreAcademicYear(plan: Plan, year: number): Plan {
  const archived = plan.schedule.removedYears?.[year];
  if (!archived) return plan;
  const schedule = revealYear(plan.schedule, year);
  const visible = boardTerms({ ...plan, schedule }, boardCourses(plan));
  // The generated four-year window can advance between removal and recovery.
  const required =
    archived.length || visible.some((t) => academicYear(t) === year)
      ? archived
      : regularTerms(year);
  let terms = [...new Set([...schedule.terms, ...required])].sort(termOrder);
  // At the term cap, generated semesters need no additional explicit slots.
  if (terms.length > 24)
    terms = terms.filter(
      (t) => schedule.terms.includes(t) || !visible.includes(t),
    );
  if (terms.length > 24) return plan;
  return { ...plan, schedule: { ...schedule, terms } };
}

export function addAcademicYear(plan: Plan, year: number): Plan {
  if (plan.schedule.removedYears?.[year])
    return restoreAcademicYear(plan, year);
  if (!Number.isInteger(year) || year < 1999 || year > 2099) return plan;
  const terms = [
    ...new Set([...plan.schedule.terms, ...regularTerms(year)]),
  ].sort(termOrder);
  if (terms.length > 24) return plan;
  return { ...plan, schedule: { ...plan.schedule, terms } };
}

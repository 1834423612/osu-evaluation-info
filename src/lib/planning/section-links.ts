import {
  registrations,
  saveTimetableSections,
  semesterPattern,
  timetableSelection,
  timetableOptionsForSeat,
  type Registration,
} from "../calendar/timetable.ts";
import type { CatalogCourse } from "../catalog/types.ts";
import { timetablePath } from "../timetable/source.ts";
import type { Plan } from "./model.ts";
import type { SimulationChoice } from "./simulation.ts";

export type SectionPlan = { id: string; title: string };
export type SectionChoices = Record<string, string[]>;
export function timetableUrl(
  term: string,
  source: SectionPlan | undefined,
  preview: boolean,
  seat?: Registration,
) {
  const path = timetablePath(source?.id ?? null, term, preview);
  if (!seat) return path;
  return (
    path + "&" + new URLSearchParams({ course: seat.code, campus: seat.campus })
  );
}

export function sectionRosters(plan: Plan) {
  const terms = new Map<string, Map<string, Registration | null>>();
  // The persisted key is term + code, so two campuses cannot be edited as one.
  for (const seat of registrations(plan, true)) {
    const roster =
      terms.get(seat.term) ?? new Map<string, Registration | null>();
    roster.set(seat.code, roster.has(seat.code) ? null : seat);
    terms.set(seat.term, roster);
  }
  return terms;
}
export function sectionRoster(plan: Plan, term: string) {
  if (!semesterPattern.test(term))
    return new Map<string, Registration | null>();
  return (
    sectionRosters(plan).get(term) ?? new Map<string, Registration | null>()
  );
}
function code(course: CatalogCourse) {
  return course.subject + " " + course.catalogNumber;
}
function same(a: string[], b: string[]) {
  return a.length === b.length && a.every((n) => b.includes(n));
}
export function sectionOptions(seat: Registration, course?: CatalogCourse) {
  if (!course || course.archive || !semesterPattern.test(seat.term))
    return null;
  return timetableOptionsForSeat(seat, course);
}

/** Explicit timetable picks can be released for a trial. Imported registration
 * components remain fixed, even when a trial replaces another component. */
export function simulationSections(
  plan: Plan,
  term: string,
  courses: CatalogCourse[],
  trial: SectionChoices,
) {
  const roster = sectionRoster(plan, term);
  const fixed: SectionChoices = {};
  const locked: SectionChoices = {};
  const blocked = new Set<string>();
  for (const course of courses) {
    const key = code(course);
    const seat = roster.get(key);
    const requested =
      trial[key] ?? plan.schedule.sectionChoices?.[term]?.[key] ?? [];
    if (seat === undefined) {
      fixed[key] = requested;
      continue;
    }
    const options =
      seat && sectionOptions({ ...seat, choices: requested }, course);
    if (!seat || !options) {
      blocked.add(key);
      continue;
    }
    const recorded = [...options.locked].map((s) => s.classNumber);
    locked[key] = recorded;
    const selected = [...options.selected].map((s) => s.classNumber);
    // A missing lab is an open component. A missing saved class is a
    // broken constraint and cannot silently become a different class.
    if (
      requested.some((n) => !selected.includes(n)) ||
      (seat.sections.length && !recorded.length && !requested.length) ||
      recorded.some(
        (n) =>
          options.available.filter((s) => s.classNumber === n).length !== 1,
      )
    )
      blocked.add(key);
    fixed[key] = [...new Set([...recorded, ...requested])];
  }
  return { fixed, locked, blocked };
}

type Change = Pick<Registration, "code" | "campus" | "registered"> & {
  before: string[];
  after: string[];
};
export type SectionChanges = {
  term: string;
  selection: string;
  changes: Change[];
};
export function previewSectionChanges(
  plan: Plan,
  term: string,
  courses: CatalogCourse[],
  choices: SimulationChoice[],
): SectionChanges {
  const roster = sectionRoster(plan, term);
  const changes: Change[] = [];
  const seen = new Set<string>();
  for (const choice of choices) {
    const seat = roster.get(choice.key);
    // Historical completions are never turned into registrations.
    if (seat === undefined) continue;
    const course = courses.find((c) => code(c) === choice.key);
    const options = seat && sectionOptions(seat, course);
    if (!seat || !options || seen.has(choice.key))
      throw Error("Ambiguous course");
    seen.add(choice.key);
    const ids = choice.sections.map((s) => s.classNumber);
    const locked = [...options.locked].map((s) => s.classNumber);
    const after = ids.filter((n) => !locked.includes(n));
    const next = sectionOptions({ ...seat, choices: after }, course);
    if (
      !next ||
      next.unresolved ||
      new Set(ids).size !== ids.length ||
      after.length > 12 ||
      !same(
        [...next.selected].map((s) => s.classNumber),
        ids,
      )
    )
      throw Error("Unconfirmed sections");
    if (!same(seat.choices, after)) {
      changes.push({
        code: seat.code,
        campus: seat.campus,
        registered: seat.registered,
        before: seat.choices,
        after,
      });
    }
  }
  return {
    term,
    selection: timetableSelection(plan, term, true),
    changes,
  };
}

/** Apply the reviewed batch atomically to the active scenario only. Every
 * change goes through the same guarded writer as a timetable picker. */
export function applySectionChanges(plan: Plan, review: SectionChanges) {
  const { term, selection, changes } = review;
  if (timetableSelection(plan, term, true) !== selection)
    throw Error("Timetable changed");
  let current = plan;
  for (const change of changes) {
    current = saveTimetableSections(
      current,
      term,
      timetableSelection(current, term, true),
      change.code,
      change.campus,
      change.after,
      true,
    );
  }
  return current;
}

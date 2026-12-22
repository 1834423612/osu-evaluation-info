import type { Plan } from "./model.ts";
import { programKey } from "./programs.ts";

type Semester = Plan["semesters"][number];
type Course = Semester["courses"][number];
type Located = Pick<
  Semester,
  "term" | "campus" | "creditOrigin" | "documentId"
> & { course: Course };
export const sameValue = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

// These fields describe one decision or one piece of evidence. For example,
// an approval on a later route cannot certify an earlier move on another device.
export const indivisible = (key: string) =>
  key === "personalResult" ||
  key === "studyGoal" ||
  key === "catalogPlacement" ||
  key === "pathwayEstimate" ||
  key === "draftCampus" ||
  key === "studySuggestion";

function identity(value: unknown, field: string) {
  if (!value || typeof value !== "object") return JSON.stringify(value);
  const row = value as Record<string, unknown>;
  if (field === "semesters")
    return JSON.stringify([
      row.documentId,
      row.term,
      row.creditOrigin,
      row.campus,
    ]);
  if (field === "allocations") return `${row.courseId}|${row.requirementId}`;
  return String(row.id ?? row.courseId ?? JSON.stringify(value));
}

function index(values: unknown[], field: string) {
  const rows = new Map<string, unknown>();
  for (const value of values) {
    const key = identity(value, field);
    const previous = rows.get(key);
    if (field === "semesters" && previous) {
      const current = value as Semester;
      rows.set(key, {
        ...current,
        courses: [...(previous as Semester).courses, ...current.courses],
      });
    } else rows.set(key, value);
  }
  return rows;
}

function locations(rows: Map<string, unknown>) {
  const courses = new Map<string, Located>();
  for (const item of rows.values()) {
    const {
      documentId,
      term,
      campus,
      creditOrigin,
      courses: entries,
    } = item as Semester;
    for (const course of entries)
      if (course.id)
        courses.set(course.id, {
          documentId,
          term,
          campus,
          creditOrigin,
          course,
        });
  }
  return courses;
}

/** A location change moves a course across array buckets. Check its id
 * across the whole plan before merging individual semesters. Otherwise
 * two moves could create two copies, or revive a deleted course. */
export function syncRows(
  field: string,
  base: unknown,
  local: unknown[],
  remote: unknown[],
) {
  const before = index(Array.isArray(base) ? base : [], field),
    left = index(local, field),
    right = index(remote, field);
  const moves = new Map<
    string,
    { local: Located | undefined; cloud: Located | undefined }
  >();
  if (field === "semesters") {
    const previous = locations(before),
      device = locations(left),
      cloud = locations(right);
    for (const id of new Set([...device.keys(), ...cloud.keys()])) {
      const a = device.get(id),
        b = cloud.get(id),
        original = previous.get(id);
      if (
        identity(a, field) === identity(b, field) ||
        sameValue(a, original) ||
        sameValue(b, original)
      )
        continue;
      // A delete and a competing edit in the original location are
      // already covered by the normal row comparison.
      if (
        original &&
        (!a || !b) &&
        identity(a ?? b, field) === identity(original, field)
      )
        continue;
      moves.set(id, { local: a, cloud: b });
    }
    // Resolution puts the user's preferred version on the left. Represent
    // each competing move once there, retaining unrelated course edits.
    if (moves.size)
      for (const rows of [before, right])
        for (const [key, item] of rows) {
          const semester = item as Semester;
          const courses = semester.courses.filter(
            (c) => !c.id || !moves.has(c.id),
          );
          if (courses.length === semester.courses.length) continue;
          if (!courses.length && semester.reportedCredits === null)
            rows.delete(key);
          else rows.set(key, { ...semester, courses });
        }
  }
  return {
    before,
    left,
    right,
    moves,
    keys: [...new Set([...left.keys(), ...right.keys()])],
  };
}

export function sharedReferences(local: Plan | null, remote: Plan | null) {
  if (!local?.programs?.length || !remote?.programs?.length) return [];
  const peers = new Map(
    remote.programs
      .filter((p) => p.reference)
      .map((p) => [programKey(remote, p), p]),
  );
  return local.programs.flatMap((p) => {
    if (!p.reference) return [];
    const key = programKey(local, p),
      other = peers.get(key);
    return other ? [{ key, device: p, cloud: other }] : [];
  });
}

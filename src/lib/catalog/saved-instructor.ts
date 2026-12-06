import { nameDotNumberFromEmail } from "../evaluations/scoring.ts";
import type { SavedInstructor } from "../../hooks/use-preferences";
import type { CatalogInstructor } from "./types";
export function instructorKey(identity: string) {
  return nameDotNumberFromEmail(identity) ?? identity.trim().toLowerCase();
}

export function isInstructorSavedForCourse(
  items: readonly SavedInstructor[],
  courseId: string,
  person: CatalogInstructor,
) {
  const key = instructorKey(person.email || person.name);
  return items.some(
    (item) =>
      instructorKey(item.id || item.email || item.name) === key &&
      item.courses.some((course) => course.id === courseId),
  );
}

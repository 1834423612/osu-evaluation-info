import type { CatalogCourse } from "../catalog/types.ts";
import type { RmpInstructor } from "./types.ts";
import { nameDotNumberFromEmail } from "../evaluations/scoring.ts";

export function courseRmpRoster(course: Pick<CatalogCourse, "sections">) {
  const roster = new Map<string, { name: string; username: string | null }>();
  for (const section of course.sections) {
    for (const person of section.instructors) {
      const username = nameDotNumberFromEmail(person.email);
      const name = person.name.trim() || username;
      if (!name) continue;
      const key = username ?? `name:${name.toLowerCase()}`;
      if (!roster.has(key)) roster.set(key, { name, username });
    }
  }
  return [...roster.values()];
}

/** Only a confirmed account on this term's roster can establish the current-instructor group. */
export function groupCourseRmp(
  instructors: RmpInstructor[],
  course: Pick<CatalogCourse, "sections">,
) {
  const usernames = new Set(
    courseRmpRoster(course).map((person) => person.username),
  );
  const current: RmpInstructor[] = [],
    history: RmpInstructor[] = [];
  for (const instructor of instructors) {
    if (instructor.reviewCount <= 0) continue;
    (instructor.association === "verified" &&
    instructor.nameDotNumber &&
    usernames.has(instructor.nameDotNumber)
      ? current
      : history
    ).push(instructor);
  }
  return { current, history };
}

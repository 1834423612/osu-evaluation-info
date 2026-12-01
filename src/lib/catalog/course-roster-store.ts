import { cacheBypassed } from "../debug/flags.ts";
import { browserStorage } from "../preferences/browser-storage.ts";
import { withoutCourseAvailability } from "./availability.ts";
import { createRequestPool } from "./request-pool.ts";
import type { CatalogCourse } from "./types";

export const COURSE_ROSTER_TTL = 15 * 60_000;
const KEY = "course-atlas:course-roster:v1";
const MAX_COURSES = 40;
const MAX_CHARACTERS = 1_000_000;

type Source = { mode: "official" | "mirror"; snapshotAt?: string };
export type CourseRoster = { course: CatalogCourse; source: Source };
type Entry = CourseRoster & { fetchedAt: string };
type StorageLike = Pick<Storage, "getItem" | "setItem">;

export function courseRosterUrl({
  subject,
  catalogNumber,
  termCode,
  campusCode,
}: Pick<
  CatalogCourse,
  "subject" | "catalogNumber" | "termCode" | "campusCode"
>) {
  const query = new URLSearchParams({
    subject: subject.toUpperCase(),
    catalog: catalogNumber.toUpperCase(),
    term: termCode,
    campus: campusCode.toLowerCase(),
  });
  return "/api/catalog/course?" + query;
}

export async function fetchCourseRoster(
  fetcher: typeof fetch,
  url: string,
  signal: AbortSignal,
): Promise<CourseRoster> {
  const response = await fetcher(url, { cache: "no-store", signal });
  if (!response.ok) throw new Error("Course details unavailable");
  const data = await response.json();
  if (!data.course) throw new Error("Course no longer listed");
  return {
    course: withoutCourseAvailability(data.course),
    source: {
      mode: data.sourceMode === "mirror" ? "mirror" : "official",
      snapshotAt: data.snapshotAt,
    },
  };
}

/** This cache retains course metadata only. Seat verification and scores have separate lifetimes. */
export function createCourseRosterStore(
  fetcher: typeof fetch,
  storage: () => StorageLike = browserStorage,
  now = Date.now,
) {
  const pool = createRequestPool<CourseRoster>({
    concurrency: 3,
    minStartIntervalMs: 0,
  });
  let records = new Map<string, Entry>();
  let previous: string | null = null;
  function fresh(entry: Entry) {
    const age = now() - Date.parse(entry?.fetchedAt);
    return age >= 0 && age < COURSE_ROSTER_TTL;
  }
  function sync() {
    try {
      const raw = storage().getItem(KEY);
      if (raw === previous) return;
      const entries: Record<string, Entry> =
        raw && raw.length <= MAX_CHARACTERS ? JSON.parse(raw) : {};
      records = new Map(
        Object.entries(entries)
          .filter(([, entry]) => fresh(entry))
          .slice(-MAX_COURSES),
      );
      previous = raw;
    } catch {
      // Restricted storage still permits shared in-memory reads.
    }
  }
  function save(url: string, { course, source }: CourseRoster) {
    if (cacheBypassed() || courseRosterUrl(course) !== url) return;
    sync();
    const complete = records.get(url);
    if (
      course.sectionsPartial &&
      complete &&
      fresh(complete) &&
      complete.course?.sectionsPartial === false
    )
      return;
    const metadata = { ...course };
    delete metadata.evaluation;
    delete metadata.searchMatch;
    const entry: Entry = {
      course: metadata,
      source,
      fetchedAt: new Date(now()).toISOString(),
    };
    if (JSON.stringify({ [url]: entry }).length > MAX_CHARACTERS) return;
    records.delete(url);
    for (const [key, old] of records) if (!fresh(old)) records.delete(key);
    records.set(url, entry);
    while (records.size > MAX_COURSES)
      records.delete(records.keys().next().value!);
    let raw = JSON.stringify(Object.fromEntries(records));
    while (raw.length > MAX_CHARACTERS) {
      records.delete(records.keys().next().value!);
      raw = JSON.stringify(Object.fromEntries(records));
    }
    try {
      storage().setItem(KEY, raw);
      previous = raw;
    } catch {
      // Leave the in-memory copy available when the storage quota is full.
    }
  }
  return {
    get(url: string): CourseRoster | null {
      if (cacheBypassed()) return null;
      sync();
      const entry = records.get(url);
      if (!entry || !fresh(entry)) return null;
      try {
        const { course, source } = entry;
        if (
          courseRosterUrl(course) !== url ||
          typeof course.sectionsPartial !== "boolean" ||
          !["official", "mirror"].includes(source.mode) ||
          typeof course.title !== "string" ||
          !Array.isArray(course.attributes) ||
          !Array.isArray(course.sections) ||
          !course.sections.every(
            (section) =>
              typeof section.id === "string" &&
              Array.isArray(section.instructors) &&
              Array.isArray(section.meetings) &&
              section.meetings.every((meeting) => Array.isArray(meeting.days)),
          )
        )
          return null;
        return { course, source };
      } catch {
        return null;
      }
    },
    read(url: string, signal: AbortSignal, priority = 0) {
      return pool.read(
        url,
        async (shared) => {
          const roster = await fetchCourseRoster(fetcher, url, shared);
          shared.throwIfAborted();
          save(url, roster);
          return roster;
        },
        { signal, priority },
      );
    },
  };
}

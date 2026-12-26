import { studyViewChoices } from "../planning/study-view-keys.ts";

// View controls only. Never copy search text, term switches, instructor IDs or
// section selections into device preferences or shared links.
const choices = {
  ...studyViewChoices,
  detailTab: ["sections", "ratings", "syllabus", "history"],
  ratingSource: ["official", "rmp"],
  historyView: ["list", "bars"],
  gradeMode: ["decay", "pooled"],
  historyGlossary: ["open", "closed"],
  sectionFilters: ["closed", "open"],
  courseSurvey: ["SEI", "SSLE"],
  instructorSurvey: ["SEI", "SSLE"],
  syllabusLayout: ["official", "reading"],
  syllabusCompare: ["document", "lines"],
  syllabusContext: ["changes", "all"],
  syllabusTranslation: ["bilingual", "replace"],
  syllabusZoom: ["75", "100", "125", "150", "175"],
  listLayout: ["covers", "rows"],
  listReader: ["sections", "plan"],
  listOrder: ["author", "rated", "code"],
  listNotes: ["hidden", "visible"],
} as const;

export type CourseViewKey = keyof typeof choices;
export type CourseView<K extends CourseViewKey> = (typeof choices)[K][number];

export const DETAIL_VIEWS_BY_TAB = {
  sections: ["sectionFilters"],
  ratings: ["courseSurvey", "instructorSurvey"],
  syllabus: [
    "syllabusCompare",
    "syllabusContext",
    "syllabusLayout",
    "syllabusTranslation",
    "syllabusZoom",
  ],
} as const satisfies Record<string, readonly CourseViewKey[]>;
export const COURSE_DETAIL_VIEW_PARAMS = [
  ...Object.values(DETAIL_VIEWS_BY_TAB).flat(),
  "gradeMode",
] as const;

function storageKey(key: CourseViewKey) {
  return `course-atlas:view:${key}:v1`;
}

export function parseCourseView<K extends CourseViewKey>(
  key: K,
  value: unknown,
) {
  if (
    Object.hasOwn(choices, key) &&
    (choices[key] as readonly unknown[]).includes(value)
  )
    return value as CourseView<K>;
}

export function preferredCourseView<K extends CourseViewKey>(
  key: K,
  params: Pick<URLSearchParams, "getAll"> | null,
  storage: () => Pick<Storage, "getItem">,
) {
  const values = params?.getAll(key);
  const explicit =
    values?.length === 1 ? parseCourseView(key, values[0]) : undefined;
  if (explicit) return explicit;
  try {
    return parseCourseView(key, storage().getItem(storageKey(key)));
  } catch {
    return undefined;
  }
}

export function saveCourseView<K extends CourseViewKey>(
  key: K,
  value: string,
  storage: () => Pick<Storage, "setItem">,
) {
  const valid = parseCourseView(key, value);
  if (!valid) return;
  try {
    storage().setItem(storageKey(key), valid);
  } catch {
    // The control and its URL must still work with local storage disabled.
  }
  return valid;
}

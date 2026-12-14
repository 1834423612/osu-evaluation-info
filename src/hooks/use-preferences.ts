"use client";

import { debugFlag } from "@/lib/debug/flags";
import { savedScope } from "@/lib/saved/scope";
import {
  runFavoriteToggle,
  runSavedAction,
  withSavedMutation,
} from "@/lib/saved/mutations";
import { browserStorage } from "@/lib/preferences/browser-storage";
import { notifySaveFailure } from "@/lib/saved/capacity";
import {
  rmpFavorite,
  type SavedRmpProfile,
  type RmpBookmarkInput,
} from "@/lib/saved/rmp-profile";
import { useEffect, useSyncExternalStore } from "react";
import type { CatalogCourse } from "@/lib/catalog/types";
import type { CatalogSection } from "@/lib/catalog/types";
import type { Locale } from "@/lib/i18n";
import { instructorKey } from "@/lib/catalog/saved-instructor";

import {
  withoutCourseAvailability,
  withoutSectionAvailability,
} from "@/lib/catalog/availability";
import { migrateSavedAvailability } from "@/lib/catalog/saved-storage";
import {
  createLocalePreferenceStore,
  detectLocale,
  LOCALE_KEY,
  PREFERENCES_EVENT as EVENT,
} from "@/lib/preferences/locale";
let storageMigrated = false;

const ENROLLMENT_WATCH_KEY = "course-atlas:enrollment-watch:v1";
const ENROLLMENT_WATCH_INTERVAL_KEY =
  "course-atlas:enrollment-watch-interval:v1";
const SAVED_KEY = "course-atlas:saved:v1";
const SAVED_SECTIONS_KEY = "course-atlas:saved-sections:v1";
const SAVED_INSTRUCTORS_KEY = "course-atlas:saved-instructors:v1";
const TOAST_EVENT = "course-atlas:toast";
const EMPTY: CatalogCourse[] = [];
const EMPTY_SECTIONS: SavedSection[] = [];
const EMPTY_INSTRUCTORS: SavedInstructor[] = [];
const localePreference = createLocalePreferenceStore({
  read: () => browserStorage().getItem(LOCALE_KEY),
  replayNotice: () => debugFlag("replayLanguage"),
  write: (locale) => browserStorage().setItem(LOCALE_KEY, locale),
  detect: () =>
    detectLocale({
      languages: [...(navigator.languages ?? []), navigator.language],
      systemLocale: Intl.DateTimeFormat().resolvedOptions().locale,
      userAgent: navigator.userAgent,
    }),
  changed: () => window.dispatchEvent(new Event(EVENT)),
  apply: (locale) => {
    document.documentElement.lang = locale === "zh" ? "zh-CN" : "en";
  },
});
export const ENROLLMENT_WATCH_INTERVALS = [30, 20, 15, 10] as const;
export type EnrollmentWatchInterval =
  (typeof ENROLLMENT_WATCH_INTERVALS)[number];
export type SavedSection = {
  id: string;
  courseId: string;
  courseLabel: string;
  courseTitle: string;
  term: string;
  campus: string;
  termCode?: string;
  campusCode?: string;
  officialCourseId?: string;
  creditsMin?: number;
  creditsMax?: number;
  section: CatalogSection;
};
export type SavedInstructor = {
  id: string;
  name: string;
  email: string | null;
  rmp?: SavedRmpProfile;
  courses: {
    id: string;
    label: string;
    title: string;
    term: string;
    termCode?: string;
    campusCode?: string;
    officialCourseId?: string;
    courseIds?: string[];
    creditsMin?: number;
    creditsMax?: number;
  }[];
};
let savedRaw: string | null = null;
let savedCache: CatalogCourse[] = EMPTY;
let savedSectionsRaw: string | null = null;
let savedSectionsCache: SavedSection[] = [];
let savedInstructorsRaw: string | null = null;
let savedInstructorsCache: SavedInstructor[] = [];
function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(EVENT, callback);
  };
}
function getLocale(): Locale {
  return localePreference.getLocale();
}
function getEnrollmentWatch() {
  try {
    return browserStorage().getItem(ENROLLMENT_WATCH_KEY) === "true";
  } catch {
    return false;
  }
}
function getEnrollmentWatchInterval(): EnrollmentWatchInterval {
  try {
    const stored = Number(
      browserStorage().getItem(ENROLLMENT_WATCH_INTERVAL_KEY),
    );
    return ENROLLMENT_WATCH_INTERVALS.includes(
      stored as EnrollmentWatchInterval,
    )
      ? (stored as EnrollmentWatchInterval)
      : 30;
  } catch {
    return 30;
  }
}
function getSaved() {
  try {
    const raw = browserStorage().getItem(SAVED_KEY);
    if (raw === savedRaw) return savedCache;
    savedRaw = raw;
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    savedCache = Array.isArray(parsed)
      ? parsed
          .filter(
            (v): v is CatalogCourse =>
              v && typeof v.id === "string" && Array.isArray(v.sections),
          )
          .map(withoutCourseAvailability)
      : EMPTY;
  } catch {
    savedCache = EMPTY;
  }
  return savedCache;
}
function getSavedDetails<T>(key: string, type: "sections" | "instructors") {
  let raw: string | null;
  try {
    raw = browserStorage().getItem(key);
  } catch {
    return (type === "sections" ? EMPTY_SECTIONS : EMPTY_INSTRUCTORS) as T[];
  }
  const previous = type === "sections" ? savedSectionsRaw : savedInstructorsRaw;
  if (raw === previous)
    return (
      type === "sections" ? savedSectionsCache : savedInstructorsCache
    ) as T[];
  let parsed: T[] = [];
  try {
    const value: unknown = raw ? JSON.parse(raw) : [];
    if (Array.isArray(value)) parsed = value as T[];
  } catch {
    parsed = [];
  }
  if (type === "sections") {
    savedSectionsRaw = raw;
    savedSectionsCache = (parsed as SavedSection[])
      .filter(
        (item) => item && item.section && typeof item.section === "object",
      )
      .map((item) => ({
        ...item,
        section: withoutSectionAvailability(item.section),
      }));
    return savedSectionsCache as T[];
  }
  savedInstructorsRaw = raw;
  savedInstructorsCache = parsed as SavedInstructor[];
  return savedInstructorsCache as T[];
}
function writeArray(key: string, value: unknown[]) {
  try {
    browserStorage().setItem(key, JSON.stringify(value));
    window.dispatchEvent(new Event(EVENT));
    return true;
  } catch (error) {
    notifySaveFailure(error);
    return false;
  }
}
function notifySaved(added: boolean, label: string, undo: () => void) {
  const scope = savedScope();
  window.dispatchEvent(
    new CustomEvent(TOAST_EVENT, {
      detail: {
        added,
        label,
        undo: () =>
          runSavedAction(() => {
            if (savedScope() !== scope) throw Error("account_changed");
            undo();
            return true;
          }),
      },
    }),
  );
}
export function usePreferences() {
  useEffect(() => {
    localePreference.initialize();
    if (storageMigrated) return;
    storageMigrated = true;
    void withSavedMutation(() => migrateSavedAvailability(browserStorage()))
      .then(() => window.dispatchEvent(new Event(EVENT)))
      .catch(() => {
        /* Read-only or changed workspaces keep their original data. */
      });
  }, []);
  const locale = useSyncExternalStore(
    subscribe,
    getLocale,
    () => "en" as Locale,
  );
  const enrollmentWatch = useSyncExternalStore(
    subscribe,
    getEnrollmentWatch,
    () => false,
  );
  const enrollmentWatchInterval = useSyncExternalStore(
    subscribe,
    getEnrollmentWatchInterval,
    () => 30 as EnrollmentWatchInterval,
  );
  const saved = useSyncExternalStore(subscribe, getSaved, () => EMPTY);
  const savedSections = useSyncExternalStore(
    subscribe,
    () => getSavedDetails<SavedSection>(SAVED_SECTIONS_KEY, "sections"),
    () => EMPTY_SECTIONS,
  );
  const savedInstructors = useSyncExternalStore(
    subscribe,
    () =>
      getSavedDetails<SavedInstructor>(SAVED_INSTRUCTORS_KEY, "instructors"),
    () => EMPTY_INSTRUCTORS,
  );
  function setLocale(value: Locale) {
    localePreference.setLocale(value);
  }
  function setEnrollmentWatch(value: boolean) {
    try {
      browserStorage().setItem(ENROLLMENT_WATCH_KEY, String(value));
    } catch {
      return;
    }
    window.dispatchEvent(new Event(EVENT));
  }
  function setEnrollmentWatchInterval(value: EnrollmentWatchInterval) {
    if (!ENROLLMENT_WATCH_INTERVALS.includes(value)) return;
    try {
      browserStorage().setItem(ENROLLMENT_WATCH_INTERVAL_KEY, String(value));
    } catch {
      return;
    }
    window.dispatchEvent(new Event(EVENT));
  }
  function toggleSaved(value: CatalogCourse) {
    return runFavoriteToggle(["course", value.id], () => {
      const course = withoutCourseAvailability(value);
      const current = getSaved();
      // Preserve the button's original intent while waiting on another tab.
      const exists = current.some((item) => item.id === course.id);
      if (exists !== saved.some((item) => item.id === course.id)) return true;
      const next = exists
        ? current.filter((item) => item.id !== course.id)
        : [...current, course];
      try {
        browserStorage().setItem(SAVED_KEY, JSON.stringify(next));
      } catch (error) {
        notifySaveFailure(error);
        return false;
      }
      window.dispatchEvent(new Event(EVENT));
      const added = next.some((item) => item.id === course.id);
      return () =>
        notifySaved(added, `${course.subject} ${course.catalogNumber}`, () => {
          const latest = getSaved();
          const undone = added
            ? latest.filter((item) => item.id !== course.id)
            : latest.some((item) => item.id === course.id)
              ? latest
              : [...latest, course];
          try {
            browserStorage().setItem(SAVED_KEY, JSON.stringify(undone));
            window.dispatchEvent(new Event(EVENT));
          } catch (error) {
            notifySaveFailure(error);
          }
        });
    });
  }
  function toggleSection(course: CatalogCourse, value: CatalogSection) {
    return runFavoriteToggle(["section", course.id, value.classNumber], () => {
      const section = withoutSectionAvailability(value);
      const current = getSavedDetails<SavedSection>(
        SAVED_SECTIONS_KEY,
        "sections",
      );
      const id = `${course.id}:${section.classNumber}`;
      const previous = current.find((item) => item.id === id);
      const exists = Boolean(previous);
      if (exists !== savedSections.some((item) => item.id === id)) return true;
      const next = exists
        ? current.filter((item) => item.id !== id)
        : [
            ...current,
            {
              id,
              courseId: course.id,
              courseLabel: `${course.subject} ${course.catalogNumber}`,
              courseTitle: course.title,
              term: course.term,
              campus: course.campus,
              termCode: course.termCode,
              campusCode: course.campusCode,
              officialCourseId: value.courseId || course.courseId,
              creditsMin: course.creditsMin,
              creditsMax: course.creditsMax,
              section,
            },
          ];
      if (!writeArray(SAVED_SECTIONS_KEY, next)) return false;
      const added = !exists;
      return () =>
        notifySaved(
          added,
          `${course.subject} ${course.catalogNumber} · ${section.section}`,
          () => {
            const latest = getSavedDetails<SavedSection>(
              SAVED_SECTIONS_KEY,
              "sections",
            );
            const undone = added
              ? latest.filter((item) => item.id !== id)
              : latest.some((item) => item.id === id)
                ? latest
                : [
                    ...latest,
                    previous ?? {
                      id,
                      courseId: course.id,
                      courseLabel: `${course.subject} ${course.catalogNumber}`,
                      courseTitle: course.title,
                      term: course.term,
                      campus: course.campus,
                      termCode: course.termCode,
                      campusCode: course.campusCode,
                      officialCourseId: value.courseId || course.courseId,
                      creditsMin: course.creditsMin,
                      creditsMax: course.creditsMax,
                      section,
                    },
                  ];
            writeArray(SAVED_SECTIONS_KEY, undone);
          },
        );
    });
  }
  function toggleInstructor(
    course: CatalogCourse,
    instructor: { name: string; email?: string | null },
  ) {
    return runFavoriteToggle(
      [
        "instructor",
        instructorKey(instructor.email || instructor.name),
        course.id,
      ],
      () => {
        const identity = instructorKey(instructor.email || instructor.name);
        const current = getSavedDetails<SavedInstructor>(
          SAVED_INSTRUCTORS_KEY,
          "instructors",
        );
        const existing = current.find(
          (item) =>
            instructorKey(item.id || item.email || item.name) === identity,
        );
        const alreadySaved = savedInstructors.some(
          (item) =>
            instructorKey(item.id || item.email || item.name) === identity &&
            item.courses.some((related) => related.id === course.id),
        );
        if (
          alreadySaved !== !!existing?.courses.some((x) => x.id === course.id)
        )
          return true;
        const relatedCourse = {
          id: course.id,
          label: `${course.subject} ${course.catalogNumber}`,
          title: course.title,
          term: course.term,
          termCode: course.termCode,
          campusCode: course.campusCode,
          officialCourseId: course.courseId,
          courseIds: course.courseIds,
          creditsMin: course.creditsMin,
          creditsMax: course.creditsMax,
        };
        const next = existing
          ? existing.courses.some((item) => item.id === course.id)
            ? current
                .map((item) =>
                  item === existing
                    ? {
                        ...item,
                        courses: item.courses.filter(
                          (related) => related.id !== course.id,
                        ),
                      }
                    : item,
                )
                .filter((item) => item.courses.length > 0)
            : current.map((item) =>
                item === existing
                  ? {
                      ...item,
                      courses: [...item.courses, relatedCourse],
                    }
                  : item,
              )
          : [
              ...current,
              {
                id: identity,
                name: instructor.name,
                email: instructor.email ?? null,
                courses: [relatedCourse],
              },
            ];
        if (!writeArray(SAVED_INSTRUCTORS_KEY, next)) return false;
        const added =
          !existing || !existing.courses.some((item) => item.id === course.id);
        return () =>
          notifySaved(added, instructor.name, () => {
            const latest = getSavedDetails<SavedInstructor>(
              SAVED_INSTRUCTORS_KEY,
              "instructors",
            );
            const currentInstructor = latest.find(
              (item) =>
                instructorKey(item.id || item.email || item.name) === identity,
            );
            if (added) {
              if (!currentInstructor) return;
              const courses = currentInstructor.courses.filter(
                (item) => item.id !== course.id,
              );
              writeArray(
                SAVED_INSTRUCTORS_KEY,
                courses.length
                  ? latest.map((item) =>
                      item === currentInstructor ? { ...item, courses } : item,
                    )
                  : latest.filter((item) => item !== currentInstructor),
              );
              return;
            }
            if (currentInstructor) {
              if (
                currentInstructor.courses.some((item) => item.id === course.id)
              )
                return;
              writeArray(
                SAVED_INSTRUCTORS_KEY,
                latest.map((item) =>
                  item === currentInstructor
                    ? {
                        ...item,
                        courses: [...item.courses, relatedCourse],
                      }
                    : item,
                ),
              );
              return;
            }
            if (!existing) return;
            writeArray(SAVED_INSTRUCTORS_KEY, [
              ...latest,
              {
                ...existing,
                id: identity,
                courses: existing.courses,
              },
            ]);
          });
      },
    );
  }
  function toggleRmpProfile(profile: RmpBookmarkInput) {
    return runFavoriteToggle(["rmp", profile.id], () => {
      const entry = rmpFavorite(profile),
        current = getSavedDetails<SavedInstructor>(
          SAVED_INSTRUCTORS_KEY,
          "instructors",
        ),
        previous = current.find((x) => x.id === entry.id),
        added = !previous?.rmp;
      if (added === savedInstructors.some((x) => x.id === entry.id && !!x.rmp))
        return true;
      const without = (item: SavedInstructor) => {
        const copy = { ...item };
        delete copy.rmp;
        return copy;
      };
      const next = added
        ? previous
          ? current.map((x) =>
              x.id === entry.id ? { ...x, rmp: entry.rmp } : x,
            )
          : [...current, entry]
        : current.flatMap((x) =>
            x.id !== entry.id ? [x] : x.courses.length ? [without(x)] : [],
          );
      if (!writeArray(SAVED_INSTRUCTORS_KEY, next)) return false;
      return () =>
        notifySaved(added, profile.name, () => {
          const live = getSavedDetails<SavedInstructor>(
              SAVED_INSTRUCTORS_KEY,
              "instructors",
            ),
            found = live.find((x) => x.id === entry.id);
          if (added)
            writeArray(
              SAVED_INSTRUCTORS_KEY,
              live.flatMap((x) =>
                x.id !== entry.id ? [x] : x.courses.length ? [without(x)] : [],
              ),
            );
          else if (previous)
            writeArray(
              SAVED_INSTRUCTORS_KEY,
              found
                ? live.map((x) =>
                    x.id === entry.id ? { ...x, rmp: previous.rmp } : x,
                  )
                : [...live, previous],
            );
        });
    });
  }
  return {
    locale,
    enrollmentWatch,
    enrollmentWatchInterval,
    setEnrollmentWatch,
    setEnrollmentWatchInterval,
    setLocale,
    saved,
    savedSections,
    savedInstructors,
    toggleSaved,
    toggleSection,
    toggleInstructor,
    toggleRmpProfile,
  };
}

export function useLocaleNotice() {
  useEffect(() => localePreference.initialize(), []);
  const notice = useSyncExternalStore(
    subscribe,
    localePreference.getNotice,
    () => null,
  );
  return {
    notice,
    dismiss: localePreference.dismissNotice,
    switchTo: localePreference.setLocale,
  };
}

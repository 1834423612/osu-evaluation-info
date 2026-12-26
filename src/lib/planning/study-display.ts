import { browserStorage } from "../preferences/browser-storage.ts";
import {
  preferredCourseView,
  parseCourseView,
  saveCourseView,
  type CourseView,
} from "../preferences/course-views.ts";
import { replaceDetailParams } from "../preferences/detail-route.ts";
import type { studyViewChoices } from "./study-view-keys.ts";

type Field = keyof typeof studyViewChoices;

export function supportedView<K extends Field>(
  name: K,
  value: string,
): value is CourseView<K> {
  return parseCourseView(name, value) !== undefined;
}

export function readStudyView<K extends Field>(
  name: K,
  fallback: CourseView<K>,
): CourseView<K> {
  if (typeof window === "undefined") return fallback;
  return (
    preferredCourseView(
      name,
      new URLSearchParams(window.location.search),
      browserStorage,
    ) ?? fallback
  );
}

export function rememberStudyView<K extends Field>(
  name: K,
  value: CourseView<K>,
) {
  const stored = saveCourseView(name, value, browserStorage);
  if (!stored) return;
  try {
    const params = new URLSearchParams(window.location.search);
    params.set(name, stored);
    replaceDetailParams(params);
  } catch {
    // In embedded browsers the History API may be restricted independently.
  }
}

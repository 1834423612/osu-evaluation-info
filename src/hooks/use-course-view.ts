"use client";

import { useState, useSyncExternalStore } from "react";
import { browserStorage } from "@/lib/preferences/browser-storage";
import { replaceDetailParams } from "@/lib/preferences/detail-route";
import {
  type CourseView,
  type CourseViewKey,
  preferredCourseView,
  saveCourseView,
} from "@/lib/preferences/course-views";

const changed = "course-atlas:view-change";

function subscribe(listener: () => void) {
  window.addEventListener(changed, listener);
  window.addEventListener("storage", listener);
  window.addEventListener("popstate", listener);
  return () => {
    window.removeEventListener(changed, listener);
    window.removeEventListener("storage", listener);
    window.removeEventListener("popstate", listener);
  };
}

/** Restore without writing during hydration. Only deliberate choices change the URL. */
export function useCourseView<K extends CourseViewKey>(key: K) {
  const [localOnly, setLocalOnly] = useState<CourseView<K>>();
  const selected = useSyncExternalStore(
    subscribe,
    () =>
      preferredCourseView(
        key,
        new URLSearchParams(window.location.search),
        browserStorage,
      ),
    () => undefined,
  );
  function select(value: string) {
    const next = saveCourseView(key, value, browserStorage);
    if (!next) return;
    const params = new URLSearchParams(window.location.search);
    params.set(key, next);
    try {
      replaceDetailParams(params);
      setLocalOnly(undefined);
      window.dispatchEvent(new Event(changed));
    } catch {
      // A sandboxed document may also restrict the History API.
      setLocalOnly(next);
    }
  }
  return [localOnly ?? selected, select] as const;
}

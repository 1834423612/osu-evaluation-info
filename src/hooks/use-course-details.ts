"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  createDetailRefresh,
  type CourseDetailState,
} from "@/lib/catalog/detail-refresh";
import {
  courseRosterUrl,
  createCourseRosterStore,
} from "@/lib/catalog/course-roster-store";
import type { CatalogCourse } from "@/lib/catalog/types";
import {
  catalogTransport,
  fetchCatalogResource,
} from "@/lib/catalog/browser-transport";

const store = createCourseRosterStore(fetchCatalogResource);
const empty: CourseDetailState = {
  course: null,
  source: null,
  loading: false,
  error: false,
};
export function useCourseDetails(
  course: CatalogCourse,
  mode: "idle" | "preview" | "detail",
) {
  const [result, setResult] = useState<{
    url: string;
    state: CourseDetailState;
  } | null>(null);
  const refreshRef = useRef<(() => Promise<void>) | null>(null);
  const courseRef = useRef(course);
  const url = courseRosterUrl(course);
  useEffect(() => {
    courseRef.current = course;
  }, [course]);
  useEffect(() => {
    if (mode === "idle") return;
    const updater = createDetailRefresh({
      store,
      course: courseRef.current,
      url,
      preview: mode === "preview",
      enrichCached: catalogTransport.enrich,
      onUpdate: (state) => setResult({ url, state }),
    });
    refreshRef.current = updater.refresh;
    updater.start();
    return () => {
      refreshRef.current = null;
      updater.stop();
    };
  }, [mode, url]);
  const refresh = useCallback(() => refreshRef.current?.(), []);
  return { ...(result?.url === url ? result.state : empty), refresh };
}

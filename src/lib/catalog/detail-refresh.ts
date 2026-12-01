import { withoutCourseAvailability } from "./availability.ts";
import {
  fetchCourseRoster,
  type createCourseRosterStore,
  type CourseRoster,
} from "./course-roster-store.ts";
import type { CatalogCourse } from "./types";

export type CourseDetailState = {
  course: CatalogCourse | null;
  source: CourseRoster["source"] | null;
  loading: boolean;
  error: boolean;
};

/** Each dialog entry revalidates metadata. A visible preview may reuse its recently read roster. */
export function createDetailRefresh(options: {
  course: CatalogCourse;
  url: string;
  preview?: boolean;
  store?: ReturnType<typeof createCourseRosterStore>;
  enrichCached?: (
    courses: CatalogCourse[],
    signal: AbortSignal,
  ) => Promise<void>;
  onUpdate: (state: CourseDetailState) => void;
  fetcher?: typeof fetch;
}) {
  let disposed = false;
  let started = false;
  let controller: AbortController | null = null;
  let current = withoutCourseAvailability(options.course);
  let source: CourseDetailState["source"] = null;
  async function load(preview: boolean) {
    if (disposed || controller) return;
    const request = new AbortController();
    controller = request;
    const signal = AbortSignal.any([
      request.signal,
      AbortSignal.timeout(30_000),
    ]);
    const cached = options.store?.get(options.url);
    if (cached) {
      current = { ...cached.course, evaluation: current.evaluation };
      source = cached.source;
    }
    options.onUpdate({
      course: current,
      source,
      loading: !(preview && cached),
      error: false,
    });
    try {
      if (preview && cached) {
        if (!options.enrichCached) return;
        const enriched = { ...current };
        await options.enrichCached([enriched], signal);
        current = enriched;
      } else {
        const fresh = options.store
          ? await options.store.read(options.url, signal, preview ? 1 : 0)
          : await fetchCourseRoster(
              options.fetcher ?? fetch,
              options.url,
              signal,
            );
        current = fresh.course;
        source = fresh.source;
      }
      if (!disposed)
        options.onUpdate({
          course: current,
          source,
          loading: false,
          error: false,
        });
    } catch {
      if (!disposed)
        options.onUpdate({
          course: current,
          source,
          loading: false,
          error: true,
        });
    } finally {
      controller = null;
    }
  }
  return {
    refresh: () => load(false),
    start() {
      if (!started && !disposed) {
        started = true;
        queueMicrotask(() => {
          void load(options.preview ?? false);
        });
      }
    },
    stop() {
      disposed = true;
      controller?.abort();
    },
  };
}

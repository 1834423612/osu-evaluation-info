"use client";
import {
  createContext,
  useContext,
  useMemo,
  useState,
  useEffect,
  type ReactNode,
} from "react";
import { usePreviewClock } from "./preview";
import { newYorkDate } from "@/lib/calendar/dates";
import { usePreferences } from "@/hooks/use-preferences";
import { ssleTermLabel } from "@/lib/calendar/ssle";
import type { AcademicDay } from "@/lib/calendar/academic";
import type { RosterRow, RosterSnapshot } from "@/lib/calendar/ssle-roster";
import type { CatalogCourse } from "@/lib/catalog/types";
import { SSLEEnglish } from "./primitives";
import { SSLEGlobalBanner } from "./global-banner";
import { useSSLEClock } from "./use-ssle-clock";
import {
  adaptSSLECourses,
  buildSSLEWindows,
  getSSLECatalogTermCode,
  getSSLEGlobalNotice,
  SSLE_ROSTER_SOURCE,
  type SSLELifecycleInput,
  type SSLEDataStatus,
  type SSLECourse,
  type SSLECatalogCourse,
} from "@/lib/calendar/ssle-lifecycle";
import { useSSLERead } from "./use-ssle";

const noDays: AcademicDay[] = [];
const noCatalog: SSLECatalogCourse[] = [];
const emptyCycle: SSLELifecycleInput = {
  cycle: {
    termCode: "",
    termLabel: "",
    windows: [],
    reportsAt: null,
    reportsSourceUrl: null,
  },
  calendarFreshness: "unavailable",
};
function useSchedule() {
  const { locale } = usePreferences();
  const controls = usePreviewClock();
  const { preview } = controls;
  const calendar = useSSLERead<{ days: AcademicDay[] }>(
    "/api/calendar/academic?scope=ssle",
  );
  const days = calendar.data?.days ?? noDays;
  const cycles = useMemo(() => {
    const windows = buildSSLEWindows(days);
    return Array.from(
      new Set(days.flatMap((day) => (day.ssle ? [day.ssle.term] : []))),
    ).map((term) => {
      const termCode = getSSLECatalogTermCode(term)!;
      const reports = days.filter(
        (day) => day.ssle?.term === term && day.ssle.action === "reports",
      );
      const report = reports.length === 1 ? reports[0] : undefined;
      return {
        cycle: {
          locale,
          termCode,
          termLabel: ssleTermLabel(term, locale),
          windows: windows.filter((w) => w.term === term),
          reportsAt: report?.ssle
            ? {
                date: report.date,
                time: report.ssle.time,
                timeZoneLabel: report.ssle.timeZoneLabel,
              }
            : null,
          reportsSourceUrl: report?.ssle?.sourceUrl ?? null,
        },
        publications:
          preview?.term === termCode && preview.course
            ? [
                {
                  termCode,
                  revision: "dev-preview",
                  publishedAt: new Date(preview.stamp).toISOString(),
                  courseIds: [preview.course],
                  coverage: "listed-courses",
                  sourceUrl: SSLE_ROSTER_SOURCE,
                  freshness: "current",
                },
              ]
            : [],
        calendarFreshness: calendar.error ? "stale" : "current",
      } satisfies SSLELifecycleInput;
    });
  }, [days, locale, calendar.error, preview]);
  const clock = useSSLEClock(emptyCycle, {
    controlledNow: preview ? new Date(preview.stamp) : undefined,
  });
  return {
    locale,
    cycles,
    days,
    ...clock,
    ...controls,
    retryCalendar: calendar.retry,
  };
}
const Schedule = createContext<ReturnType<typeof useSchedule> | null>(null);
export function useSSLESchedule() {
  const state = useContext(Schedule);
  if (!state) throw Error("Missing SSLE schedule provider");
  return state;
}
export function SSLEProvider({ children }: { children: ReactNode }) {
  const state = useSchedule();
  const [dismissed, setDismissed] = useState<string[]>([]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const keys: unknown = JSON.parse(
          sessionStorage.getItem("ssle:dismissed") ?? "[]",
        );
        if (Array.isArray(keys))
          setDismissed(keys.filter((k) => typeof k === "string"));
      } catch {}
    }, 0);
    return () => clearTimeout(timer);
  }, []);
  const active =
    state.now &&
    state.cycles
      .map((input) => ({
        input,
        notice: getSSLEGlobalNotice(input, state.now!),
      }))
      .find(
        ({ notice }) =>
          notice.visible &&
          (state.preview || !dismissed.includes(notice.dismissKey)),
      );
  return (
    <SSLEEnglish.Provider value={state.locale === "en"}>
      <Schedule.Provider value={state}>
        {state.preview && state.now && (
          <div
            className="flex flex-wrap items-center justify-center gap-x-4 border-b border-border bg-muted px-3 py-1 text-meta"
            role="status"
          >
            <a className="underline" href="/ssle">
              {state.locale === "en" ? "SSLE preview" : "SSLE 状态预览"} ·{" "}
              {newYorkDate(state.now)} ET
            </a>
            <button
              type="button"
              className="underline"
              onClick={() => state.setPreview(null)}
            >
              {state.locale === "en" ? "Restore live time" : "恢复真实时间"}
            </button>
          </div>
        )}
        {active && state.now && (
          <SSLEGlobalBanner
            notice={active.notice}
            now={state.now}
            onBoundary={state.refresh}
            scheduleHref={"/ssle?term=" + active.input.cycle.termCode}
            frozen={!!state.preview}
            onDismiss={
              state.preview
                ? undefined
                : (key) => {
                    const next = [...dismissed, key].slice(-64);
                    setDismissed(next);
                    try {
                      sessionStorage.setItem(
                        "ssle:dismissed",
                        JSON.stringify(next),
                      );
                    } catch {}
                  }
            }
          />
        )}
        {children}
      </Schedule.Provider>
    </SSLEEnglish.Provider>
  );
}

function useDirectory(
  requestedTerm?: string,
  currentCatalog?: readonly CatalogCourse[],
) {
  const { cycles, days, now, retryCalendar } = useSSLESchedule();
  const { locale } = usePreferences();
  const heads = useSSLERead<RosterSnapshot[]>("/api/ssle/roster");
  const terms = useMemo(
    () =>
      Array.from(
        new Set([
          ...days.flatMap((d) => (d.ssle ? [d.ssle.term] : [])),
          ...(heads.data ?? []).map((h) => h.term),
        ]),
      ).sort((a, b) =>
        getSSLECatalogTermCode(b)!.localeCompare(getSSLECatalogTermCode(a)!),
      ),
    [days, heads.data],
  );
  const term = requestedTerm
    ? (terms.find(
        (t) =>
          t === requestedTerm || getSSLECatalogTermCode(t) === requestedTerm,
      ) ?? "")
    : (heads.data?.[0]?.term ?? terms[0] ?? "");
  const termCode = term ? (getSSLECatalogTermCode(term) ?? "") : "";
  const lifecycle = useMemo(
    () =>
      cycles.find((input) => input.cycle.termCode === termCode) ?? {
        ...emptyCycle,
        cycle: {
          ...emptyCycle.cycle,
          termCode,
          termLabel: ssleTermLabel(term, locale),
        },
      },
    [cycles, termCode, term, locale],
  );
  const snapshot = heads.data?.find((h) => h.term === term);
  const url = snapshot ? "/api/ssle/roster?snapshot=" + snapshot.id : null;
  const rows = useSSLERead<RosterRow[]>(url);
  const archive = useSSLERead<SSLECatalogCourse[]>(
    url ? url + "&view=catalog" : null,
  );
  // The source date changes only when the Registrar publishes a different roster.
  const status: SSLEDataStatus =
    heads.error || rows.error
      ? rows.data
        ? "stale"
        : "error"
      : !heads.data || (snapshot && !rows.data)
        ? "loading"
        : "ready";
  const courses = useMemo(() => {
    if (!snapshot || !rows.data) return [];
    const catalog = new Map(
      (archive.error ? noCatalog : (archive.data ?? noCatalog)).map(
        (course) => [course.id, course],
      ),
    );
    for (const course of currentCatalog ?? [])
      if (!catalog.has(course.id) || !course.sectionsPartial)
        catalog.set(course.id, course);
    return adaptSSLECourses({
      roster: {
        ...snapshot,
        sourceUrl: SSLE_ROSTER_SOURCE,
        rows: rows.data.map((row) => ({
          ...row,
          department: null,
          accurateAsOf: snapshot.accurateAsOf,
        })),
      },
      days,
      catalog: [...catalog.values()],
      locale,
      calendarFreshness: lifecycle.calendarFreshness,
      rosterFreshness: status === "ready" ? "current" : "stale",
    });
  }, [
    snapshot,
    rows.data,
    archive.data,
    archive.error,
    currentCatalog,
    days,
    locale,
    lifecycle.calendarFreshness,
    status,
  ]);
  const byId = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses]);
  return {
    courses,
    byId,
    lifecycle,
    status,
    snapshot,
    term,
    terms,
    now,
    retry: () => {
      heads.retry();
      rows.retry();
      archive.retry();
      retryCalendar();
    },
  };
}
const Directory = createContext<ReturnType<typeof useDirectory> | null>(null);
export function SSLEDirectoryProvider({
  term,
  catalog,
  children,
}: {
  term?: string;
  catalog?: readonly CatalogCourse[];
  children: ReactNode;
}) {
  const state = useDirectory(term, catalog);
  return <Directory.Provider value={state}>{children}</Directory.Provider>;
}
export const useSSLEDirectory = () => useContext(Directory);
export function useSSLECourse(
  id: string,
): { course: SSLECourse; now: Date; lifecycle: SSLELifecycleInput } | null {
  const directory = useSSLEDirectory(),
    course = directory?.byId.get(id);
  return course && directory?.now
    ? { course, lifecycle: directory.lifecycle, now: directory.now }
    : null;
}

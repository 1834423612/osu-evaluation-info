"use client";
import { cn } from "@/lib/utils";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { Iconify } from "@/components/ui/icons";
import type { Plan } from "@/lib/planning/model";
import type { CatalogCourse } from "@/lib/catalog/types";
import {
  boardCourses,
  semesterCampus,
  semesterLabel,
} from "@/lib/planning/workspace";
import {
  defaultSimulationPreferences,
  sectionGroups,
  semesterCatalogCode,
  type simulateSchedule,
} from "@/lib/planning/simulation";
import { text, type Locale } from "@/lib/i18n";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { usePlanningCatalog } from "./course-catalog";
import { SimulationTimetable } from "./simulation-timetable";
import { meetingDelivery } from "@/lib/planning/timetable";
import {
  calendarFromSimulation,
  semesterFingerprint,
} from "@/lib/calendar/schedules";
import { CalendarPreview } from "@/components/calendar/calendar-preview";
import { CalendarWeek } from "@/components/calendar/calendar-week";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import type { UserCalendar } from "@/lib/calendar/model";
import type { AcademicDay } from "@/lib/calendar/academic";
import { browserUuid } from "@/lib/uuid";
import { simulationCourseColors } from "@/lib/planning/simulation-colors";
import { calendarTimeBounds } from "@/lib/calendar/week";
import { availabilityStore } from "@/lib/catalog/availability-store";
import { withoutCourseAvailability } from "@/lib/catalog/availability";
import {
  refreshSimulationAvailability,
  simulationAvailability,
  simulationAvailabilityLabel,
  type SimulationFetchProgress,
} from "@/lib/planning/simulation-availability";
type Result = ReturnType<typeof simulateSchedule>;
const timeLabel = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
const times = Array.from({ length: 97 }, (_, i) => i * 15);
type NavigationEvent = Pick<
  ReactKeyboardEvent,
  "altKey" | "ctrlKey" | "metaKey" | "shiftKey" | "defaultPrevented" | "key"
> & {
  target: EventTarget | null;
};
function navigationStep(event: NavigationEvent) {
  if (
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    event.defaultPrevented
  )
    return 0;
  const target = event.target instanceof Element ? event.target : null;
  if (
    target?.closest(
      'input, textarea, select, [role="combobox"], [role="textbox"], [role="spinbutton"], [role="listbox"], [role="option"], [contenteditable]:not([contenteditable="false"])',
    )
  )
    return 0;
  return event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
}
export function SemesterSimulation({
  plan,
  term,
  locale,
  update,
  persist,
}: {
  plan: Plan;
  term: string;
  locale: Locale;
  update: (fn: (p: Plan) => Plan) => void;
  persist: () => Promise<boolean>;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const context = usePlanningCatalog();
  const campus = semesterCampus(plan, term),
    catalogTerm = semesterCatalogCode(term);
  const codes = [
    ...new Set(
      boardCourses(plan)
        .filter(
          (r) =>
            r.term === term &&
            r.course.kind === "course" &&
            !["withdrawn", "dropped", "failed"].includes(r.course.status),
        )
        .map((r) => `${r.course.subject} ${r.course.number}`),
    ),
  ];
  const scope = [term, campus, ...codes].join("|");
  const colors = simulationCourseColors(codes);
  const [loaded, setLoaded] = useState<{
    scope: string;
    courses: CatalogCourse[];
    failed: string[];
  } | null>(null);
  const [view, setView] = useState("settings");
  const [replaceId, setReplaceId] = useState("");
  const [preview, setPreview] = useState<UserCalendar | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const navigation = useRef<HTMLElement>(null);
  const previewNavigation = useRef<HTMLElement>(null);
  const savedGroups = useMemo(
    () =>
      (plan.schedule.calendars ?? []).filter(
        (calendar) => calendar.kind === "simulation" && calendar.term === term,
      ),
    [plan.schedule.calendars, term],
  );
  const previewIndex = savedGroups.findIndex(
    (calendar) => calendar.id === preview?.id,
  );
  const savedBounds = useMemo(
    () =>
      calendarTimeBounds(savedGroups.flatMap((calendar) => calendar.events)),
    [savedGroups],
  );
  useEffect(() => {
    if (!preview) return;
    const navigate = (event: KeyboardEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const dialog = previewNavigation.current?.closest('[role="dialog"]');
      if (
        !target ||
        !dialog ||
        target.closest('[role="dialog"], [role="alertdialog"]') !== dialog ||
        dialog.closest('[aria-hidden="true"], [inert]') ||
        target.closest('[role="menu"], [role="menubar"]')
      )
        return;
      const step = navigationStep(event);
      if (!step) return;
      event.preventDefault();
      event.stopPropagation();
      const current = savedGroups.findIndex(
        (calendar) => calendar.id === preview.id,
      );
      const next =
        savedGroups[
          Math.max(0, Math.min(savedGroups.length - 1, current + step))
        ];
      if (next) setPreview(next);
      previewNavigation.current?.focus({ preventScroll: true });
    };
    window.addEventListener("keydown", navigate, true);
    return () => window.removeEventListener("keydown", navigate, true);
  }, [preview, savedGroups]);
  const [academicDays, setAcademicDays] = useState<AcademicDay[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/calendar/academic", { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((data) => {
        if (!controller.signal.aborted) setAcademicDays(data.days);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);
  const [phase, setPhase] = useState<"courses" | "availability" | "simulation">(
    "courses",
  );
  const [progress, setProgress] = useState<SimulationFetchProgress>({
    completed: 0,
    total: 0,
    failed: 0,
  });
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const [result, setResult] = useState<{
    fingerprint: string;
    value: Result;
  } | null>(null);
  const [optionIndex, setOptionIndex] = useState(0);
  const worker = useRef<Worker | null>(null);
  const request = useRef<AbortController | null>(null);
  const [day, setDay] = useState("0"),
    [start, setStart] = useState("720"),
    [end, setEnd] = useState("780");
  const preferences =
    plan.schedule.simulationPreferences?.[term] ?? defaultSimulationPreferences;
  // A row's imported section is evidence, not an explicit simulation constraint.
  const fixed = { ...plan.schedule.sectionChoices?.[term] };
  const fingerprint = JSON.stringify([scope, preferences, fixed]);
  const simulation = result?.fingerprint === fingerprint ? result.value : null;
  const activeIndex = simulation
    ? Math.min(optionIndex, Math.max(0, simulation.alternatives.length - 1))
    : 0;
  const output = simulation
    ? { ...simulation, ...simulation.alternatives[activeIndex] }
    : null;
  useEffect(() => {
    if (preview || !simulation || simulation.alternatives.length < 2) return;
    const navigate = (event: KeyboardEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const dialog = root.current?.closest('[role="dialog"]');
      if (
        !target ||
        !dialog ||
        target.closest('[role="dialog"], [role="alertdialog"]') !== dialog ||
        dialog.closest('[aria-hidden="true"], [inert]') ||
        target.closest('[role="menu"], [role="menubar"]')
      )
        return;
      const step = navigationStep(event);
      if (!step) return;
      event.preventDefault();
      event.stopPropagation();
      setOptionIndex(
        Math.max(
          0,
          Math.min(simulation.alternatives.length - 1, activeIndex + step),
        ),
      );
      navigation.current?.focus({ preventScroll: true });
    };
    // The dialog's default Close focus is a sibling of this component, not its descendant.
    window.addEventListener("keydown", navigate, true);
    return () => window.removeEventListener("keydown", navigate, true);
  }, [preview, simulation, activeIndex]);
  useEffect(
    () => () => {
      request.current?.abort();
      worker.current?.terminate();
    },
    [],
  );
  function preference(next: typeof preferences) {
    update((p) => ({
      ...p,
      schedule: {
        ...p.schedule,
        simulationPreferences: {
          ...p.schedule.simulationPreferences,
          [term]: next,
        },
      },
    }));
  }
  function choose(key: string, component: string, value: string) {
    const course = loaded?.courses.find(
      (c) => `${c.subject} ${c.catalogNumber}` === key,
    );
    const group = course
      ? (sectionGroups(course).find((group) => group.component === component)
          ?.sections ?? [])
      : [];
    update((p) => ({
      ...p,
      schedule: {
        ...p.schedule,
        sectionChoices: {
          ...p.schedule.sectionChoices,
          [term]: {
            ...p.schedule.sectionChoices?.[term],
            [key]: [
              ...(p.schedule.sectionChoices?.[term]?.[key] ?? []).filter(
                (id) => !group.some((s) => s.classNumber === id),
              ),
              ...(value ? [value] : []),
            ],
          },
        },
      },
    }));
  }
  async function run() {
    request.current?.abort();
    worker.current?.terminate();
    setBusy(true);
    setPhase("courses");
    setProgress({ completed: 0, total: codes.length, failed: 0 });
    setMessage("");
    setResult(null);
    const controller = new AbortController();
    request.current = controller;
    let data = loaded;
    if (data?.scope === scope) {
      data = { ...data, courses: data.courses.map(withoutCourseAvailability) };
      setLoaded(data);
    }
    if (data?.scope !== scope || data.failed.length) {
      const responses = await Promise.allSettled(
        codes.map(async (code) => {
          try {
            const split = code.lastIndexOf(" ");
            const response = await context.reader.read(
              {
                subject: code.slice(0, split),
                number: code.slice(split + 1),
                campus,
                term: catalogTerm,
              },
              controller.signal,
            );
            if (
              response.course.termCode !== catalogTerm ||
              response.course.campusCode.toUpperCase() !== campus
            )
              throw Error();
            return response.course;
          } finally {
            if (!controller.signal.aborted)
              setProgress((p) => ({ ...p, completed: p.completed + 1 }));
          }
        }),
      );
      if (controller.signal.aborted) return;
      data = {
        scope,
        courses: responses.flatMap((r) =>
          r.status === "fulfilled" ? [withoutCourseAvailability(r.value)] : [],
        ),
        failed: codes.filter((_, i) => responses[i].status === "rejected"),
      };
      setLoaded(data);
    }
    if (controller.signal.aborted) return;
    setPhase("availability");
    setProgress({
      completed: 0,
      total: data.courses.reduce((n, c) => n + c.sections.length, 0),
      failed: 0,
    });
    try {
      data = {
        ...data,
        courses: await refreshSimulationAvailability(
          data.courses,
          controller.signal,
          availabilityStore,
          (value) => {
            if (!controller.signal.aborted) setProgress(value);
          },
        ),
      };
    } catch {
      if (controller.signal.aborted) return;
      setBusy(false);
      setMessage(
        t("Could not refresh sections. Try again.", "班次刷新失败，请重试。"),
      );
      return;
    }
    if (controller.signal.aborted) return;
    setLoaded(data);
    setPhase("simulation");
    const selected = fixed;
    const runFingerprint = JSON.stringify([scope, preferences, selected]);
    try {
      const active = new Worker(
        new URL("../../lib/planning/simulation.worker.ts", import.meta.url),
        { type: "module" },
      );
      worker.current = active;
      active.onmessage = (event) => {
        if (worker.current !== active) return;
        active.terminate();
        worker.current = null;
        setBusy(false);
        if (event.data.error)
          setMessage(t("Could not simulate. Try again.", "模拟失败，请重试。"));
        else {
          setOptionIndex(0);
          setResult({ fingerprint: runFingerprint, value: event.data.result });
          setView("result");
        }
      };
      active.onerror = () => {
        if (worker.current !== active) return;
        active.terminate();
        worker.current = null;
        setBusy(false);
        setMessage(t("Could not simulate. Try again.", "模拟失败，请重试。"));
      };
      active.postMessage({
        courses: data.courses,
        fixed: selected,
        preferences,
      });
    } catch {
      worker.current?.terminate();
      worker.current = null;
      setBusy(false);
      setMessage(
        t(
          "Could not start local simulation. Try again.",
          "本地模拟未能启动，请重试。",
        ),
      );
    }
  }
  const conflicted = new Set(
    output?.conflicts.flatMap((c) => [c.left, c.right]) ?? [],
  );
  const days =
    locale === "zh"
      ? ["周一", "周二", "周三", "周四", "周五", "周六", "周日"]
      : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const unknownSeats =
    output?.choices
      .filter((choice) =>
        choice.sections.some(
          (section) => simulationAvailability(section) === "unknown",
        ),
      )
      .map((choice) => choice.key) ?? [];
  const notices = output
    ? [
        ...output.conflicts.map(
          (conflict) =>
            `${days[conflict.day]} · ${conflict.left} ↔ ${conflict.right === "blocked" ? t("Blocked time", "避开时段") : conflict.right}`,
        ),
        ...(output.unknown.length
          ? [`${t("Time TBA", "时间待公布")} · ${output.unknown.join(" · ")}`]
          : []),
        ...(output.unavailable.length
          ? [
              `${t("Selected sections missing", "所选班次缺失")} · ${output.unavailable.join(" · ")}`,
            ]
          : []),
        ...(output.restricted.length
          ? [
              `${t("Closed or waitlisted", "已满或候补班次")} · ${output.restricted.join(" · ")}`,
            ]
          : []),
        ...(unknownSeats.length
          ? [`${t("Seats unknown", "余位未知")} · ${unknownSeats.join(" · ")}`]
          : []),
        ...(output.linked.length
          ? [
              `${t("Confirm lecture/lab registration links", "请核对讲座与实验的注册关联")} · ${output.linked.join(" · ")}`,
            ]
          : []),
        ...(output.capped
          ? [
              t(
                "Search is bounded; other combinations may exist.",
                "本次组合搜索有数量限制，可能存在其他安排。",
              ),
            ]
          : []),
      ]
    : [];
  return (
    <div
      className="grid h-[min(760px,_calc(100dvh_-_220px))] min-h-0 min-w-0 grid-rows-[auto_auto_minmax(0,_1fr)] text-control max-[600px]:h-[calc(92dvh_-_185px)] max-[600px]:min-h-62.5 max-[360px]:h-[calc(92dvh_-_210px)]"
      data-analytics-area="planning_simulation"
      ref={root}
    >
      <div className="row-[1] mb-3 flex flex-wrap items-center gap-2.5 max-[600px]:mb-2 max-[600px]:gap-1.5 max-[600px]:text-meta">
        <Iconify iconify="lucide:calendar-clock" size={20} />
        <strong>
          {semesterLabel(term, locale)} · {campus}
        </strong>
        <span className="text-muted-foreground">
          {codes.length} {t("courses", "门课程")}
        </span>
      </div>
      <div className="ui-components-planning-semester-simulation-mobileTabs hidden max-[850px]:row-[2] max-[850px]:mb-2.5 max-[850px]:flex max-[850px]:gap-1.5 max-[850px]:rounded-[9px] max-[850px]:border max-[850px]:border-border max-[850px]:bg-[var(--subtle-surface)] max-[850px]:p-1">
        <button
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] border border-border bg-card px-2.5 py-[7px] text-control text-foreground hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-50 max-[850px]:flex-1 max-[850px]:justify-center max-[850px]:border-transparent max-[850px]:bg-transparent max-[850px]:aria-pressed:border-border max-[850px]:aria-pressed:bg-card max-[850px]:aria-pressed:text-primary"
          aria-label={t("Sections & preferences", "班次与偏好")}
          aria-pressed={view === "settings"}
          onClick={() => setView("settings")}
        >
          {t("Sections", "班次偏好")}
        </button>
        <button
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] border border-border bg-card px-2.5 py-[7px] text-control text-foreground hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-50 max-[850px]:flex-1 max-[850px]:justify-center max-[850px]:border-transparent max-[850px]:bg-transparent max-[850px]:aria-pressed:border-border max-[850px]:aria-pressed:bg-card max-[850px]:aria-pressed:text-primary"
          aria-pressed={view === "result"}
          onClick={() => setView("result")}
        >
          {t("Timetable", "时间表")}
        </button>
      </div>
      <div className="row-[3] grid min-h-0 grid-cols-[minmax(250px,_300px)_minmax(0,_1fr)] gap-5 max-[850px]:grid-cols-[1fr] max-[850px]:gap-0">
        <section
          className="min-h-0 min-w-0 [scrollbar-width:thin] [scrollbar-color:var(--line)_transparent] [scrollbar-gutter:stable] overflow-y-auto [overscroll-behavior:contain] pr-2.5 max-[850px]:grid max-[850px]:grid-cols-[repeat(2,_minmax(0,_1fr))] max-[850px]:items-start max-[850px]:gap-2.5 max-[520px]:grid-cols-[1fr] max-[850px]:[&[data-mobile-hidden='true']]:hidden"
          data-mobile-hidden={view !== "settings"}
          aria-label={t("Simulation settings", "模拟排课设置")}
        >
          <div className="mb-4 flex flex-wrap items-stretch gap-3 rounded-[9px] p-3 [background:var(--subtle-surface)] [border:1px_solid_var(--line)] max-[850px]:m-0">
            <button
              type="button"
              role="switch"
              aria-checked={preferences.compact}
              className="ui-components-planning-semester-simulation-compactToggle inline-flex w-full cursor-pointer items-center justify-between gap-1.5 rounded-[7px] border-0 border-border bg-transparent p-0 text-meta text-foreground hover:bg-transparent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-50"
              onClick={() =>
                preference({ ...preferences, compact: !preferences.compact })
              }
            >
              <span>
                {t("Keep classes close together", "尽量连排，减少空档")}
              </span>
              <span
                className={cn(
                  "ui-components-planning-semester-simulation-switchTrack inline-flex h-4.5 w-7.5 shrink-0 items-center rounded-[12px] bg-border p-0.5",
                  preferences.compact && "bg-primary",
                )}
                aria-hidden="true"
              >
                <i
                  className={cn(
                    "size-3.5 rounded-full bg-card [transition:transform_160ms_ease] motion-reduce:transition-none",
                    preferences.compact && "[transform:translateX(12px)]",
                  )}
                />
              </span>
            </button>
            <label className="flex w-full items-center justify-between gap-2 text-meta">
              {t("Travel buffer", "课间缓冲")}
              <ChoiceSelect
                className="inline-flex w-22.5 cursor-pointer items-center gap-1.5 rounded-[7px] border border-border bg-card px-2.5 py-[7px] text-foreground hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-50"
                value={preferences.buffer}
                onValueChange={(v) =>
                  preference({ ...preferences, buffer: Number(v) })
                }
              >
                {[0, 5, 10, 15, 20, 30, 60].map((n) => (
                  <option key={n} value={n}>
                    {n} min
                  </option>
                ))}
              </ChoiceSelect>
            </label>
          </div>
          <section className="mb-3 rounded-[9px] p-3 [border:1px_solid_var(--line)] max-[850px]:m-0">
            <h3 className="m-0 flex items-center gap-1.5 text-card-title">
              <Iconify iconify="lucide:sliders-horizontal" size={14} />
              {t("Avoid days or times", "避开指定日期与时段")} ·{" "}
              {preferences.blocked.length}
            </h3>
            <div className="mt-3 grid grid-cols-[repeat(2,_minmax(0,_1fr))] items-center gap-1.5">
              <ChoiceSelect
                className="col-span-full inline-flex w-full cursor-pointer items-center gap-1.5 rounded-[7px] border border-border bg-card px-2.5 py-[7px] text-meta text-foreground hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-50"
                aria-label={t("Day to avoid", "避开星期")}
                value={day}
                onValueChange={setDay}
              >
                {days.map((label, i) => (
                  <option key={i} value={i}>
                    {label}
                  </option>
                ))}
              </ChoiceSelect>
              <ChoiceSelect
                className="inline-flex w-full cursor-pointer items-center gap-1.5 rounded-[7px] border border-border bg-card px-2.5 py-[7px] text-meta text-foreground hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-50"
                aria-label={t("Start time", "开始时间")}
                value={start}
                onValueChange={setStart}
              >
                {times.slice(0, -1).map((n) => (
                  <option key={n} value={n}>
                    {timeLabel(n)}
                  </option>
                ))}
              </ChoiceSelect>
              <ChoiceSelect
                className="inline-flex w-full cursor-pointer items-center gap-1.5 rounded-[7px] border border-border bg-card px-2.5 py-[7px] text-meta text-foreground hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-50"
                aria-label={t("End time", "结束时间")}
                value={end}
                onValueChange={setEnd}
              >
                {times.slice(1).map((n) => (
                  <option key={n} value={n}>
                    {timeLabel(n)}
                  </option>
                ))}
              </ChoiceSelect>
              <button
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] border border-border bg-card px-2.5 py-[7px] text-control text-foreground hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-50"
                disabled={
                  Number(end) <= Number(start) ||
                  preferences.blocked.length >= 30
                }
                onClick={() =>
                  preference({
                    ...preferences,
                    blocked: [
                      ...preferences.blocked,
                      {
                        days: [Number(day)],
                        start: Number(start),
                        end: Number(end),
                      },
                    ],
                  })
                }
              >
                <Iconify iconify="lucide:plus" size={14} />
                {t("Block time", "避开时段")}
              </button>
              <button
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] border border-border bg-card px-2.5 py-[7px] text-control text-foreground hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-50"
                disabled={preferences.blocked.length >= 30}
                onClick={() =>
                  preference({
                    ...preferences,
                    blocked: [
                      ...preferences.blocked,
                      { days: [Number(day)], start: 0, end: 1440 },
                    ],
                  })
                }
              >
                {t("Block day", "避开全天")}
              </button>
            </div>
            <div className="m-[8px_0_0] flex flex-wrap items-center gap-[5px] [&:empty]:hidden">
              {preferences.blocked.map((b, i) => (
                <button
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] border border-border bg-card px-2.5 py-[7px] text-meta text-foreground hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-50"
                  key={i}
                  onClick={() =>
                    preference({
                      ...preferences,
                      blocked: preferences.blocked.filter((_, j) => j !== i),
                    })
                  }
                  aria-label={`${t("Remove", "移除")} ${days[b.days[0]]} ${timeLabel(b.start)}`}
                >
                  {b.days.map((d) => days[d]).join("/")} {timeLabel(b.start)}–
                  {timeLabel(b.end)}
                  <Iconify iconify="lucide:x" size={12} />
                </button>
              ))}
            </div>
          </section>
          <button
            type="button"
            className="ui-components-planning-semester-simulation-run inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-[7px] border border-transparent bg-primary px-2.5 py-[7px] text-control text-white hover:bg-[color-mix(in_srgb,var(--primary)_90%,black)] hover:text-white focus-visible:bg-[color-mix(in_srgb,var(--primary)_90%,black)] focus-visible:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:bg-[color-mix(in_srgb,var(--primary)_90%,black)] active:text-white disabled:cursor-default disabled:bg-primary disabled:text-white disabled:opacity-100 max-[850px]:col-span-full"
            data-analytics-action="planning_simulation_run"
            onClick={() => void run()}
            aria-busy={busy}
            disabled={busy || !codes.length}
          >
            <Iconify
              iconify="lucide:refresh-cw"
              size={15}
              className={
                busy
                  ? "[animation:ui-components-planning-semester-simulation-simulation-spin_1s_linear_infinite] [@media_(prefers-reduced-motion:_reduce)]:[animation:none]"
                  : undefined
              }
            />
            {busy
              ? phase === "availability"
                ? t(
                    `Updating live seats (${progress.completed}/${progress.total})…`,
                    `正在更新官方余位（${progress.completed}/${progress.total}）…`,
                  )
                : phase === "courses"
                  ? t(
                      `Fetching sections (${progress.completed}/${progress.total})…`,
                      `正在获取班次信息（${progress.completed}/${progress.total}）…`,
                    )
                  : t("Simulating…", "正在模拟…")
              : t("Fetch sections & simulate", "获取班次并模拟排课")}
          </button>
          {busy && phase !== "simulation" && (
            <div
              className="m-[6px_0] h-[3px] overflow-hidden bg-border"
              role="progressbar"
              aria-label={
                phase === "courses"
                  ? t("Fetching course sections", "正在获取课程班次")
                  : t("Checking live seats", "正在核对官方余位")
              }
              aria-valuemin={0}
              aria-valuemax={Math.max(1, progress.total)}
              aria-valuenow={progress.completed}
            >
              <span
                className="block h-full bg-primary [transition:width_160ms_linear] motion-reduce:transition-none"
                style={{
                  width: `${progress.total ? (progress.completed / progress.total) * 100 : 0}%`,
                }}
              />
            </div>
          )}
          <p
            className="max-[850px]:col-span-full"
            role="status"
            aria-live="polite"
          >
            {busy
              ? phase === "simulation"
                ? t("Building schedule options…", "正在生成排课方案…")
                : t(
                    `${progress.completed} of ${progress.total} completed${progress.failed ? ` · ${progress.failed} unavailable` : ""}`,
                    `已完成 ${progress.completed}/${progress.total}${progress.failed ? ` · ${progress.failed} 个余位未能核实` : ""}`,
                  )
              : message ||
                (!codes.length
                  ? t(
                      "Choose actual courses before simulating.",
                      "请先选择实际课程，再模拟时间安排。",
                    )
                  : !output && !busy
                    ? t(
                        "Your saved choices will be used in the next simulation.",
                        "模拟将使用当前课程、班次和时间偏好。",
                      )
                    : "")}
          </p>
          {loaded?.scope === scope && !!loaded.failed.length && (
            <p className="[color:#a4352a] max-[850px]:col-span-full">
              {t(
                "This semester's sections are unavailable for",
                "此学期班次暂不可用",
              )}{" "}
              · {loaded.failed.join(" · ")}
            </p>
          )}
          {loaded?.scope === scope &&
            loaded.courses.map((c) => {
              const key = `${c.subject} ${c.catalogNumber}`;
              return (
                <article
                  key={key}
                  className="m-[10px_0] rounded-[8px] bg-card p-2.5 [border:1px_solid_var(--line)] data-[conflict=true]:border-[#e9b3ac] data-[conflict=true]:bg-[#fff0ee] data-[conflict=true]:text-[#a4352a] max-[850px]:m-0 [&[data-uncertain='true']]:[background:color-mix(in_srgb,_#e9b949_7%,_var(--surface))] [&[data-uncertain='true']]:[border:1px_dashed_#bd8a28]"
                  style={{ "--course-color": colors[key] } as CSSProperties}
                  data-conflict={conflicted.has(key)}
                  data-uncertain={
                    output?.unknown.includes(key) || !c.sections.length
                  }
                >
                  <strong className="grid grid-cols-[9px_minmax(0,_1fr)] items-center gap-1 gap-x-[7px] text-meta before:inline-block before:size-[9px] before:shrink-0 before:rounded-full before:bg-[var(--course-color,var(--primary))] before:content-['']">
                    {key}
                    <span className="col-[2] text-meta leading-[1.45] font-normal text-muted-foreground">
                      {c.title}
                    </span>
                  </strong>
                  {!!fixed[key]?.length && (
                    <button
                      type="button"
                      className="ui-components-planning-semester-simulation-release mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] border border-border bg-card px-2 py-[5px] text-meta text-primary hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-50"
                      onClick={() =>
                        update((p) => ({
                          ...p,
                          schedule: {
                            ...p.schedule,
                            sectionChoices: {
                              ...p.schedule.sectionChoices,
                              [term]: {
                                ...p.schedule.sectionChoices?.[term],
                                [key]: [],
                              },
                            },
                          },
                        }))
                      }
                    >
                      {t("Use automatic sections", "全部自动选择")}
                    </button>
                  )}
                  {sectionGroups(c).map((group) => (
                    <label
                      className="mt-2.5 grid grid-cols-[1fr] items-center gap-1 text-meta"
                      key={group.component}
                    >
                      {group.component}
                      <ChoiceSelect
                        className="inline-flex w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-[7px] border border-border bg-card px-2.5 py-[7px] text-meta text-foreground hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-50"
                        aria-label={`${key} ${group.component}`}
                        value={
                          (fixed[key] ?? []).find((id) =>
                            group.sections.some((s) => s.classNumber === id),
                          ) ?? ""
                        }
                        onValueChange={(value) =>
                          choose(key, group.component, value)
                        }
                      >
                        <option value="">
                          {t(
                            "Automatic · compare all times",
                            "自动选择 · 比较全部时间",
                          )}
                        </option>
                        {group.sections.map((s) => (
                          <option key={s.classNumber} value={s.classNumber}>
                            {s.section} ·{" "}
                            {s.meetings
                              .map(
                                (m) =>
                                  `${m.days.map((d) => days[d]).join("/")} ${m.startTime && m.endTime ? `${m.startTime}–${m.endTime}` : /distance learning|^DL$/i.test(s.instructionMode) ? t("Self-paced online", "线上自主学习") : t("Time TBA", "时间待定")} · ${{ online: t("Online", "线上"), "in-person": t("In person", "线下"), unknown: t("Mode TBA", "方式待定") }[meetingDelivery(m, s.instructionMode)]} · ${s.session}`,
                              )
                              .join(" · ") ||
                              (/distance learning|^DL$/i.test(s.instructionMode)
                                ? t("Self-paced online", "线上自主学习")
                                : t("Time TBA", "时间待定"))}
                            {" · "}
                            {simulationAvailabilityLabel(s, locale)}
                          </option>
                        ))}
                      </ChoiceSelect>
                      <small className="filter-match-count text-meta text-muted-foreground">
                        {(() => {
                          const pinned = group.sections.filter((section) =>
                            (fixed[key] ?? []).includes(section.classNumber),
                          );
                          const current =
                            output?.choices
                              .find((choice) => choice.key === key)
                              ?.sections.filter((section) =>
                                group.sections.some(
                                  (candidate) =>
                                    candidate.classNumber ===
                                    section.classNumber,
                                ),
                              ) ?? [];
                          const selected = pinned.length ? pinned : current;
                          return selected.length
                            ? selected
                                .map(
                                  (section) =>
                                    `${pinned.length ? t("Pinned", "已固定") : t("Current", "当前方案")} · ${section.section} · ${simulationAvailabilityLabel(section, locale)}`,
                                )
                                .join(" · ")
                            : t("Any available section", "比较所有可用班次");
                        })()}
                      </small>
                    </label>
                  ))}
                </article>
              );
            })}
          {!!savedGroups.length && (
            <section className="col-[1_/_-1] mt-4 pt-3.5 [border-top:1px_solid_var(--line)]">
              <h3 className="mt-0 mb-2.5 text-card-title">
                {t("Saved schedule groups", "已保存课表组")}
              </h3>
              <div className="grid grid-cols-[repeat(auto-fit,_minmax(min(100%,_180px),_1fr))] gap-2.5">
                {savedGroups.map((calendar) => (
                  <button
                    className="grid cursor-pointer gap-[7px] rounded-[9px] border border-border bg-card p-2.5 text-left text-control text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    key={calendar.id}
                    onClick={() => setPreview(calendar)}
                  >
                    <strong className="text-meta">{calendar.title}</strong>
                    <CalendarPreview events={calendar.events} />
                    <small className="text-meta text-muted-foreground">
                      {calendar.fingerprint !== semesterFingerprint(plan, term)
                        ? t(
                            "Out of date · regenerate to replace",
                            "已过期 · 请重新生成替换",
                          )
                        : t("Preview schedule", "预览课表")}
                    </small>
                  </button>
                ))}
              </div>
            </section>
          )}
        </section>
        <section
          className="flex min-h-0 min-w-0 flex-col overflow-hidden pl-5 [border-left:1px_solid_var(--line)] max-[850px]:p-0 max-[850px]:[border:0] max-[850px]:[&[data-mobile-hidden='true']]:hidden"
          data-mobile-hidden={view !== "result"}
          aria-label={t("Weekly timetable", "每周时间表")}
        >
          {!output && (
            <div className="grid h-full min-h-0 [justify-items:center] rounded-[10px] p-6 text-center text-muted-foreground content-[center] [border:1px_dashed_var(--line)]">
              <Iconify iconify="lucide:calendar-clock" size={32} />
              <h3 className="mt-3.5 mb-1 text-card-title text-foreground">
                {t("Your weekly timetable", "每周时间表")}
              </h3>
              <p className="max-w-65 text-meta leading-[1.6]">
                {t(
                  "Run the simulation to compare sections and meeting times.",
                  "运行模拟后，在这里查看班次时间与冲突。",
                )}
              </p>
            </div>
          )}
          {output && (
            <>
              <div className="flex min-h-0 [flex:1] flex-col overflow-hidden">
                <nav
                  ref={navigation}
                  tabIndex={0}
                  className="mb-2 flex shrink-0 items-center gap-1.5 rounded-[6px] max-[600px]:mb-1 max-[600px]:text-meta [&:focus-visible]:[outline:2px_solid_var(--primary)] [&:focus-visible]:outline-offset-[-2px]"
                  aria-label={t("Timetable alternatives", "可选时间表")}
                >
                  <div className="mr-auto grid gap-[3px]">
                    <strong aria-live="polite">
                      {t("Schedule", "方案")} {activeIndex + 1} /{" "}
                      {Math.max(1, output.alternatives.length)}
                    </strong>
                    <small className="text-meta text-muted-foreground max-[600px]:hidden">
                      {t("← → Compare schedules", "← → 切换对比方案")}
                    </small>
                  </div>
                  <button
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] border border-border bg-card px-2.5 py-[7px] text-control text-foreground hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-50"
                    type="button"
                    aria-label={t("Previous timetable", "上一种时间表")}
                    disabled={activeIndex === 0}
                    onClick={() => {
                      navigation.current?.focus({ preventScroll: true });
                      setOptionIndex(activeIndex - 1);
                    }}
                  >
                    <Iconify iconify="lucide:chevron-left" size={16} />
                  </button>
                  <button
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] border border-border bg-card px-2.5 py-[7px] text-control text-foreground hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-50"
                    type="button"
                    aria-label={t("Next timetable", "下一种时间表")}
                    disabled={activeIndex + 1 >= output.alternatives.length}
                    onClick={() => {
                      navigation.current?.focus({ preventScroll: true });
                      setOptionIndex(activeIndex + 1);
                    }}
                  >
                    <Iconify iconify="lucide:chevron-right" size={16} />
                  </button>
                </nav>
                <div
                  className="m-[0_0_6px] flex shrink-0 items-center gap-2 rounded-[8px] p-[8px_10px] text-meta [color:#176647] [background:#e8f5ee] data-[conflict=true]:border-[#e9b3ac] data-[conflict=true]:bg-[#fff0ee] data-[conflict=true]:text-[#a4352a] max-[600px]:gap-[5px] max-[600px]:p-[6px_8px] max-[600px]:text-meta [&[data-incomplete='true']:not([data-conflict='true'])]:[color:#8a5b13] [&[data-incomplete='true']:not([data-conflict='true'])]:[background:#fff5dc] [&[data-incomplete='true']:not([data-conflict='true'])]:[border:1px_solid_#e4c67f]"
                  data-incomplete={Boolean(
                    output.unknown.length ||
                    output.unavailable.length ||
                    output.incomplete.length ||
                    output.restricted.length ||
                    loaded?.failed.length ||
                    unknownSeats.length,
                  )}
                  data-conflict={output.conflicts.length > 0}
                  role="status"
                >
                  {output.conflicts.length ||
                  output.unknown.length ||
                  output.incomplete.length ||
                  output.restricted.length ||
                  output.unavailable.length ||
                  loaded?.failed.length ||
                  unknownSeats.length ? (
                    <Iconify
                      className="shrink-0 max-[600px]:size-3.5"
                      iconify="lucide:alert-triangle"
                      size={18}
                    />
                  ) : (
                    <Iconify
                      className="shrink-0 max-[600px]:size-3.5"
                      iconify="lucide:check-circle2"
                      size={18}
                    />
                  )}
                  <strong>
                    {output.conflicts.length
                      ? t("Schedule conflicts found", "发现时间冲突")
                      : output.unknown.length ||
                          loaded?.failed.length ||
                          output.unavailable.length ||
                          output.incomplete.length ||
                          output.restricted.length ||
                          unknownSeats.length
                        ? t(
                            "No known conflicts · review details",
                            "已知时间无冲突 · 详情需核对",
                          )
                        : t("No meeting-time conflicts", "上课时间无冲突")}
                  </strong>
                </div>
                <SimulationTimetable
                  academic={academicDays}
                  choices={output.choices}
                  courses={loaded?.courses ?? []}
                  conflicted={conflicted}
                  locale={locale}
                  warnings={notices}
                />
              </div>
              <div className="mt-2 flex shrink-0 flex-wrap items-center gap-2 pt-2.5 [border-top:1px_solid_var(--line)]">
                <ChoiceSelect
                  className="inline-flex min-h-9 w-full basis-full cursor-pointer items-center gap-1.5 rounded-[7px] border border-border bg-card px-2.5 py-[7px] text-foreground hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-50"
                  aria-label={t("Save destination", "课表保存位置")}
                  value={replaceId}
                  onValueChange={setReplaceId}
                >
                  <option value="">
                    {t("Save as a new group", "保存为新的课表组")}
                  </option>
                  {savedGroups.map((calendar) => (
                    <option key={calendar.id} value={calendar.id}>
                      {t("Replace", "替换")} · {calendar.title}
                    </option>
                  ))}
                </ChoiceSelect>
                <button
                  className="ui-components-planning-semester-simulation-run inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] border border-transparent bg-primary px-2.5 py-[7px] text-control text-white hover:bg-[color-mix(in_srgb,var(--primary)_90%,black)] hover:text-white focus-visible:bg-[color-mix(in_srgb,var(--primary)_90%,black)] focus-visible:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:bg-[color-mix(in_srgb,var(--primary)_90%,black)] active:text-white disabled:cursor-default disabled:bg-primary disabled:text-white disabled:opacity-100"
                  disabled={
                    !output.choices.length ||
                    output.conflicts.length > 0 ||
                    (!replaceId &&
                      (plan.schedule.calendars?.length ?? 0) >= 40) ||
                    !!loaded?.failed.length ||
                    !!output.unavailable.length
                  }
                  onClick={async () => {
                    const id = replaceId || browserUuid();
                    update((p) => {
                      const previous = p.schedule.calendars?.find(
                        (calendar) => calendar.id === id,
                      );
                      const generated = calendarFromSimulation(
                        p,
                        term,
                        output.choices,
                        academicDays,
                        id,
                      );
                      const calendar = {
                        ...generated,
                        title:
                          previous?.title ??
                          `${semesterLabel(term, locale)} · ${output.choices.length}${t(" courses", " 门课程")} · ${t("Simulation", "模拟课表")}`,
                        description:
                          previous?.description || generated.description,
                        icon: previous?.icon ?? generated.icon,
                        color: previous?.color ?? generated.color,
                        reminders: previous?.reminders ?? generated.reminders,
                      };
                      return {
                        ...p,
                        schedule: {
                          ...p.schedule,
                          calendars: [
                            ...(p.schedule.calendars ?? []).filter(
                              (calendar) => calendar.id !== id,
                            ),
                            calendar,
                          ],
                        },
                      };
                    });
                    setReplaceId(id);
                    setMessage(
                      (await persist())
                        ? t("Schedule group saved", "课表组已保存")
                        : t(
                            "Could not save. Export a backup to keep your changes.",
                            "保存失败，请导出备份保留修改。",
                          ),
                    );
                  }}
                >
                  {t("Save this schedule group", "保存这组课表")}
                </button>
                <a
                  className="text-meta text-primary underline-offset-[3px]"
                  href="/calendar"
                >
                  {t("My calendars", "我的日程")}
                </a>
              </div>
            </>
          )}
        </section>
      </div>
      <WorkspaceDialog
        wide
        open={!!preview}
        onOpenChange={(open) => {
          if (!open) setPreview(null);
        }}
        title={preview?.title ?? ""}
        description={t(
          "Compare saved schedules · ← → to switch",
          "对比已保存课表 · ← → 切换",
        )}
        closeLabel={t("Close", "关闭")}
        guard={false}
      >
        {preview && (
          <div className="flex h-[min(620px,_calc(100dvh_-_240px))] min-h-0 flex-col gap-2 max-[600px]:h-[calc(92dvh_-_220px)] max-[600px]:min-h-57.5">
            <nav
              className="mb-2 flex shrink-0 items-center gap-1.5 rounded-[6px] max-[600px]:mb-1 max-[600px]:text-meta [&:focus-visible]:[outline:2px_solid_var(--primary)] [&:focus-visible]:outline-offset-[-2px]"
              ref={previewNavigation}
              tabIndex={0}
              aria-label={t("Saved schedule alternatives", "已保存课表切换")}
            >
              <div className="mr-auto grid gap-[3px]">
                <strong aria-live="polite">
                  {t("Saved schedule", "已保存课表")} {previewIndex + 1} /{" "}
                  {savedGroups.length}
                </strong>
                <small className="text-meta text-muted-foreground max-[600px]:hidden">
                  {t(
                    "Same time scale for every group",
                    "所有课表采用相同时间标尺",
                  )}
                </small>
              </div>
              <button
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] border border-border bg-card px-2.5 py-[7px] text-control text-foreground hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-50"
                type="button"
                aria-label={t("Previous saved schedule", "上一组已保存课表")}
                disabled={previewIndex <= 0}
                onClick={() => {
                  previewNavigation.current?.focus({ preventScroll: true });
                  setPreview(savedGroups[previewIndex - 1]);
                }}
              >
                <Iconify iconify="lucide:chevron-left" size={16} />
              </button>
              <button
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] border border-border bg-card px-2.5 py-[7px] text-control text-foreground hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-50"
                type="button"
                aria-label={t("Next saved schedule", "下一组已保存课表")}
                disabled={previewIndex + 1 >= savedGroups.length}
                onClick={() => {
                  previewNavigation.current?.focus({ preventScroll: true });
                  setPreview(savedGroups[previewIndex + 1]);
                }}
              >
                <Iconify iconify="lucide:chevron-right" size={16} />
              </button>
            </nav>
            <div className="min-h-0 [flex:1] overflow-hidden">
              <CalendarWeek
                fit
                timeBounds={savedBounds}
                events={preview.events}
                dates={(() => {
                  const first =
                    preview.events[0]?.start.slice(0, 10) ??
                    new Date().toISOString().slice(0, 10);
                  const monday = new Date(first + "T12:00:00Z");
                  monday.setUTCDate(
                    monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7),
                  );
                  return Array.from({ length: 7 }, (_, i) =>
                    new Date(+monday + i * 86400000).toISOString().slice(0, 10),
                  );
                })()}
                locale={locale}
              />
            </div>
            <a
              className="text-meta text-primary underline-offset-[3px]"
              href="/calendar"
            >
              {t("Edit in my calendars", "前往我的日程编辑")}
            </a>
          </div>
        )}
      </WorkspaceDialog>
    </div>
  );
}

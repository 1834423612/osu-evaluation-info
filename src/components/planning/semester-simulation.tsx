"use client";
import { PlanAction } from "./plan-action";
import { SimulationSectionSync } from "./simulation-section-sync";
import { timetableSelection } from "@/lib/calendar/timetable";
import {
  applySectionChanges,
  previewSectionChanges,
  sectionRoster,
  simulationSections,
  timetableUrl,
  type SectionPlan,
  type SectionChoices,
  type SectionChanges,
} from "@/lib/planning/section-links";
import { Button } from "@/components/ui/button";
import { SimulationBlocks } from "./simulation-blocks";
import { SimulationComparison } from "./simulation-comparison";
import { CampusLabel } from "@/components/ui/campus-label";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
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
import { semesterCampus, semesterLabel } from "@/lib/planning/workspace";
import { semesterCourseLookups } from "@/lib/planning/course-catalog";
import {
  defaultSimulationPreferences,
  hasScheduleWitness,
  sectionGroups,
  type simulateSchedule,
} from "@/lib/planning/simulation";
import { text, type Locale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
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
import { PlanningDialog } from "./planning-surface";
import type { UserCalendar } from "@/lib/calendar/model";
import { runSimulation } from "@/lib/planning/simulation-client";
import type { RunSettings } from "@/lib/planning/simulation-protocol";
import { isNoClassDate, type AcademicDay } from "@/lib/calendar/academic";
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
import {
  conflictLabel,
  ScheduleSummary,
  SeatBadge,
  ScheduleNavigation,
} from "./simulation-status";
type Result = ReturnType<typeof simulateSchedule>;
const noTrial: SectionChoices = {};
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
      'input, textarea, select, [role="combobox"], [role="radiogroup"], [role="textbox"], [role="spinbutton"], [role="listbox"], [role="option"], [contenteditable]:not([contenteditable="false"])',
    )
  )
    return 0;
  return event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
}
export function SemesterSimulation({
  source,
  onTrial,
  plan,
  term,
  locale,
  update,
  persist,
}: {
  plan: Plan;
  source?: SectionPlan;
  onTrial: (dirty: boolean) => void;
  term: string;
  locale: Locale;
  update: (fn: (p: Plan) => Plan) => void;
  persist: () => Promise<boolean>;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const context = usePlanningCatalog();
  const campus = semesterCampus(plan, term);
  const queries = useMemo(
    () => semesterCourseLookups(plan, term),
    [plan, term],
  );
  const codes = queries.map((q) => `${q.subject} ${q.number}`);
  const campuses = [...new Set([campus, ...queries.map((q) => q.campus)])];
  const scope = JSON.stringify([term, campus, queries]);
  const colors = simulationCourseColors(codes);
  const [loaded, setLoaded] = useState<{
    scope: string;
    courses: CatalogCourse[];
    failed: string[];
    publication?: string;
  } | null>(null);
  const [view, setView] = useState("settings");
  const [showPreferences, setShowPreferences] = useState(false);
  const [replaceId, setReplaceId] = useState("");
  const [saving, setSaving] = useState(false);
  const writing = useRef(false);
  const [saveNotice, setSaveNotice] = useState("");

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
  const [pendingScope, setPendingScope] = useState<string | null>(null),
    busy = pendingScope === scope,
    [message, setMessage] = useState("");
  const [result, setResult] = useState<{
    fingerprint: string;
    value: Result;
  } | null>(null);
  useEffect(() => {
    // On phones both views share a scroll pane. A rerun from the bottom
    // of settings must reveal the new conflict summary above the grid.
    if (result && window.matchMedia("(max-width: 600px)").matches)
      root.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [result]);
  const [optionIndex, setOptionIndex] = useState(0);
  const [priority, setPriority] = useState<RunSettings["priority"]>("balanced");
  const [seatPolicy, setSeatPolicy] =
    useState<RunSettings["seatPolicy"]>("smart");
  const closed = useMemo(() => {
    const dates = new Set<string>();
    for (const day of academicDays) {
      if (!day.noClasses) continue;
      const d = new Date(day.date + "T12:00Z");
      for (
        let n = 0;
        n < 370 && Number.isFinite(+d);
        n++, d.setUTCDate(d.getUTCDate() + 1)
      ) {
        const date = d.toISOString().slice(0, 10);
        if (date > day.end) break;
        if (isNoClassDate(date, [day])) dates.add(date);
      }
    }
    return [...dates];
  }, [academicDays]);
  const request = useRef<AbortController | null>(null);
  const preferences =
    plan.schedule.simulationPreferences?.[term] ?? defaultSimulationPreferences;
  const roster = useMemo(() => sectionRoster(plan, term), [plan, term]);
  const hasDrafts = [...roster.values()].some(
    (seat) => seat && !seat.registered,
  );
  const href = timetableUrl(term, source, hasDrafts);
  // Trials must never write through to a registered timetable as the student
  // compares candidates. A concurrent edit invalidates both trial and result.
  const selection = useMemo(
    () => timetableSelection(plan, term, true),
    [plan, term],
  );
  const [experiment, setExperiment] = useState<{
    selection: string;
    changes: SectionChoices;
  } | null>(null);
  const trial =
    experiment?.selection === selection ? experiment.changes : noTrial;
  const dirty = !!Object.keys(trial).length;
  useEffect(() => onTrial(dirty), [onTrial, dirty]);
  const { fixed, locked, blocked } = useMemo(
    () =>
      simulationSections(
        plan,
        term,
        loaded?.scope === scope ? loaded.courses : [],
        trial,
      ),
    [plan, term, loaded, scope, trial],
  );
  const fingerprint = JSON.stringify([
    scope,
    priority,
    seatPolicy,
    closed,
    preferences,
    selection,
    plan.schedule.sectionChoices?.[term],
    trial,
  ]);
  const simulation = result?.fingerprint === fingerprint ? result.value : null;
  const activeIndex = simulation
    ? Math.min(optionIndex, Math.max(0, simulation.alternatives.length - 1))
    : 0;
  const output = useMemo(
    () =>
      simulation
        ? { ...simulation, ...simulation.alternatives[activeIndex] }
        : null,
    [simulation, activeIndex],
  );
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
      setSaveNotice("");
      setOptionIndex((current) =>
        Math.max(
          0,
          Math.min(simulation.alternatives.length - 1, current + step),
        ),
      );
      navigation.current?.focus({ preventScroll: true });
    };
    // The dialog's default Close focus is a sibling of this component, not its descendant.
    window.addEventListener("keydown", navigate, true);
    return () => window.removeEventListener("keydown", navigate, true);
  }, [preview, simulation]);
  useEffect(
    () => () => {
      request.current?.abort();
    },
    [scope],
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
  function trySections(key: string, numbers: string[]) {
    const changes = { ...trial };
    const saved = plan.schedule.sectionChoices?.[term]?.[key] ?? [];
    if (
      numbers.length === saved.length &&
      numbers.every((n) => saved.includes(n))
    )
      delete changes[key];
    else changes[key] = numbers;
    setExperiment({ selection, changes });
    setSaveNotice("");
  }
  function choose(key: string, component: string, value: string) {
    const course = loaded?.courses.find(
      (c) => `${c.subject} ${c.catalogNumber}` === key,
    );
    const group = course
      ? (sectionGroups(course).find((group) => group.component === component)
          ?.sections ?? [])
      : [];
    const before =
      trial[key] ?? plan.schedule.sectionChoices?.[term]?.[key] ?? [];
    trySections(key, [
      ...before.filter(
        (id) =>
          course?.sections.some((s) => s.classNumber === id) &&
          !group.some((s) => s.classNumber === id),
      ),
      ...(value ? [value] : []),
    ]);
  }
  async function run() {
    request.current?.abort();
    setPendingScope(scope);
    setPhase("courses");
    setProgress({ completed: 0, total: codes.length, failed: 0 });
    setMessage("");
    setSaveNotice("");
    setResult(null);
    const controller = new AbortController();
    controller.signal.addEventListener(
      "abort",
      () => {
        if (request.current === controller) setPendingScope(null);
      },
      { once: true },
    );
    request.current = controller;
    let data = loaded;
    if (data?.scope === scope) {
      data = { ...data, courses: data.courses.map(withoutCourseAvailability) };
      setLoaded(data);
    }
    if (data?.scope !== scope || data.failed.length) {
      const responses = await Promise.allSettled(
        queries.map(async (query) => {
          try {
            const response = await context.reader.read(
              query,
              controller.signal,
            );
            if (
              response.course.termCode !== query.term ||
              response.course.campusCode.toUpperCase() !== query.campus
            )
              throw Error();
            return response;
          } finally {
            if (!controller.signal.aborted)
              setProgress((p) => ({ ...p, completed: p.completed + 1 }));
          }
        }),
      );
      if (controller.signal.aborted) return;
      data = {
        scope,
        publication: JSON.stringify(
          responses.map((r) =>
            r.status === "fulfilled"
              ? [r.value.course.id, r.value.fetchedAt]
              : null,
          ),
        ),
        courses: responses.flatMap((r) =>
          r.status === "fulfilled"
            ? [withoutCourseAvailability(r.value.course)]
            : [],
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
      setPendingScope(null);
      setMessage(
        t("Could not refresh sections. Try again.", "班次刷新失败，请重试。"),
      );
      return;
    }
    if (controller.signal.aborted) return;
    setLoaded(data);
    setPhase("simulation");
    const selected = simulationSections(plan, term, data.courses, trial);
    const runFingerprint = fingerprint;
    try {
      const value = await runSimulation(
        data.courses.map((c) =>
          selected.blocked.has(c.subject + " " + c.catalogNumber)
            ? { ...c, sections: [] }
            : c,
        ),
        selected.fixed,
        preferences,
        controller.signal,
        data.publication,
        {
          closed,
          priority,
          seatPolicy,
          registered: selected.locked,
          previous: plan.schedule.sectionChoices?.[term],
          engine:
            process.env.NEXT_PUBLIC_PLANNING_BOUNDED === "1"
              ? "bounded"
              : "exact",
        },
      );
      if (controller.signal.aborted || request.current !== controller) return;
      setPendingScope(null);
      setOptionIndex(0);
      setResult({ fingerprint: runFingerprint, value });
      setView("result");
    } catch {
      if (controller.signal.aborted || request.current !== controller) return;
      setPendingScope(null);
      setMessage(t("Could not simulate. Try again.", "模拟失败，请重试。"));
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
  function reviewSection(key: string, classNumber: string) {
    setView("settings");
    requestAnimationFrame(() => {
      const rows = root.current?.querySelectorAll<HTMLElement>(
        "[data-simulation-sections]",
      );
      const row = Array.from(rows ?? []).find(
        (node) =>
          node.dataset.course === key &&
          node.dataset.simulationSections?.split(" ").includes(classNumber),
      );
      const control = row?.querySelector<HTMLElement>('[role="combobox"]');
      control?.focus({ preventScroll: true });
      row?.scrollIntoView({ block: "center", behavior: "instant" });
    });
  }
  const notices = output
    ? [
        ...output.conflicts.map(
          (conflict) =>
            conflictLabel(conflict, locale) +
            " · " +
            conflict.meetings.map((m) => m.key + " " + m.section).join(" ↔ "),
        ),
        ...(output.unknown.length
          ? [`${t("Time TBA", "时间待公布")} · ${output.unknown.join(" · ")}`]
          : []),
        ...(output.unavailable.length
          ? [
              `${t("Selected sections missing", "所选班次缺失")} · ${output.unavailable.join(" · ")}`,
            ]
          : []),
        ...output.choices.flatMap(({ key, sections }) =>
          sections
            .filter((section) =>
              ["full", "waitlist"].includes(simulationAvailability(section)),
            )
            .map(
              (section) =>
                key +
                " · " +
                section.section +
                " · " +
                simulationAvailabilityLabel(section, locale),
            ),
        ),
        ...(unknownSeats.length
          ? [`${t("Seats unknown", "余位未知")} · ${unknownSeats.join(" · ")}`]
          : []),
        ...(output.linked.length
          ? [
              `${t("Confirm lecture/lab registration links", "请核对讲座与实验的注册关联")} · ${output.linked.join(" · ")}`,
            ]
          : []),
        ...(output.report.outputTruncated
          ? [
              t(
                "Showing 24 schedules for comparison.",
                "已保留 24 个方案供对比。",
              ),
            ]
          : []),
        ...(output.report.result === "invalid_input"
          ? [
              t(
                "Check duplicate courses or conflicting pins.",
                "请检查重复课程或互斥的固定班次。",
              ),
            ]
          : []),
        ...(output.report.result === "infeasible" && !output.conflicts.length
          ? [
              t(
                "No combination satisfies the selected filters.",
                "没有组合满足当前筛选条件。",
              ),
            ]
          : []),
        ...(output.metrics.daily.some((d) => d.estimated) ||
        !academicDays.length
          ? [
              t(
                "Regular week estimate. Check dates and closures.",
                "按常规周估算，请核对日期和停课日。",
              ),
            ]
          : []),
        ...(output.report.limitedBy.some(
          (reason) =>
            reason !== "missing_evidence" && reason !== "catalog_partial",
        )
          ? [
              t(
                "Search stopped early. Other combinations may exist.",
                "本次组合搜索有数量限制，可能存在其他安排。",
              ),
            ]
          : []),
      ]
    : [];
  const replaceGroup = savedGroups.find((group) => group.id === replaceId);
  const saveBlock = !output
    ? ""
    : output.blockedSeats.length
      ? t(
          "No verified seat match. Adjust sections or the seat filter.",
          "没有符合余位条件的班次，请调整选班或余位筛选。",
        )
      : output.conflicts.length
        ? t("Resolve the conflicts before saving.", "解决时间冲突后才能保存。")
        : !hasScheduleWitness(output)
          ? t(
              "Check meeting times and dates before saving.",
              "请先确认上课时间和日期再保存。",
            )
          : loaded?.failed.length ||
              output.unavailable.length ||
              !output.choices.length
            ? t(
                "Check unavailable sections and run again.",
                "请核对缺失的班次，再运行一次模拟。",
              )
            : !replaceId && (plan.schedule.calendars?.length ?? 0) >= 40
              ? t(
                  "40 groups saved. Choose a group to replace.",
                  "已保存 40 组课表，请选择要替换的课表。",
                )
              : replaceId && !replaceGroup
                ? t("Choose a new destination.", "请重新选择保存位置。")
                : "";
  const review = useMemo(() => {
    if (
      !output ||
      !hasScheduleWitness(output) ||
      !roster.size ||
      !loaded ||
      loaded.failed.length
    )
      return null;
    try {
      return previewSectionChanges(plan, term, loaded.courses, output.choices);
    } catch {
      return null;
    }
  }, [plan, term, loaded, output, roster.size]);
  async function applyToTimetable(pending: SectionChanges) {
    if (
      !output ||
      !simulation ||
      !review ||
      !hasScheduleWitness(output) ||
      !simulation.alternatives[activeIndex] ||
      writing.current
    )
      return;
    writing.current = true;
    setSaving(true);
    setSaveNotice("");
    try {
      const updated = applySectionChanges(plan, pending);
      update((p) => {
        if (p === plan) return updated;
        if (semesterFingerprint(p, term) !== semesterFingerprint(plan, term))
          throw Error("Schedule changed");
        return applySectionChanges(p, pending);
      });
      setExperiment(null);
      setOptionIndex(0);
      setResult({
        fingerprint: JSON.stringify([
          scope,
          priority,
          seatPolicy,
          closed,
          preferences,
          timetableSelection(updated, term, true),
          updated.schedule.sectionChoices?.[term],
          {},
        ]),
        value: {
          ...output,
          alternatives: [simulation.alternatives[activeIndex]],
        },
      });
      if (await persist())
        setSaveNotice(
          t(
            "Timetable updated. Registration status is unchanged.",
            "课表已更新，注册状态不变。",
          ),
        );
      else
        setSaveNotice(
          t(
            "Changes are not saved. Export a backup before leaving.",
            "修改尚未保存，离开前请导出备份。",
          ),
        );
    } catch {
      setSaveNotice(
        t(
          "The plan changed. Check the current sections and run again.",
          "规划有变，请核对最新班次后重新模拟。",
        ),
      );
    } finally {
      writing.current = false;
      setSaving(false);
    }
  }
  async function saveSchedule() {
    if (!output || writing.current || saveBlock) return;
    writing.current = true;
    setSaving(true);
    setSaveNotice("");
    try {
      const id = replaceId || browserUuid();
      update((p) => {
        if (
          semesterFingerprint(p, term) !== semesterFingerprint(plan, term) ||
          timetableSelection(p, term, true) !== selection
        )
          throw Error("placement_changed");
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
            `${semesterLabel(term, locale)} · ${output.choices.length}${t(output.choices.length === 1 ? " course" : " courses", " 门课程")} · ${t("Simulation", "模拟课表")}`,
          description: previous?.description || generated.description,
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
      if (!(await persist())) throw new Error();
      setSaveNotice(t("Schedule group saved", "课表组已保存"));
    } catch {
      setSaveNotice(
        t(
          "Could not save. Export a backup to keep your changes.",
          "保存失败，请导出备份保留修改。",
        ),
      );
    } finally {
      writing.current = false;
      setSaving(false);
    }
  }
  const saveButton = (onClick?: () => void) => (
    <Button
      type="button"
      className="h-9 px-3 text-control"
      disabled={saving || !!saveBlock}
      aria-busy={saving}
      onClick={onClick ?? saveSchedule}
    >
      {saving
        ? t("Saving…", "正在保存…")
        : t("Save this schedule group", "保存这组课表")}
    </Button>
  );
  return (
    <div
      className={cn(
        "grid min-h-0 min-w-0 gap-y-3 text-control",
        output &&
          "h-[min(760px,calc(100dvh-220px))] grid-rows-[auto_minmax(0,1fr)] max-[850px]:grid-rows-[auto_auto_minmax(0,1fr)] max-[600px]:h-auto max-[600px]:grid-rows-[auto_auto_auto]",
      )}
      data-simulation-setup={!output || undefined}
      data-analytics-area="planning_simulation"
      ref={root}
    >
      <header className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border pb-2.5 text-control leading-5">
        <strong className="inline-flex items-center gap-1.5">
          <Iconify iconify="lucide:calendar-clock" size={17} />
          {semesterLabel(term, locale)}
        </strong>
        <CampusLabel value={campuses} locale={locale} />
        {!!roster.size && (
          <a
            className="inline-flex min-h-8 min-w-0 items-center gap-1 text-meta font-medium text-sky-800 hover:underline"
            href={href}
          >
            <Iconify iconify="lucide:calendar-days" size={14} />
            <span className="min-w-0 wrap-anywhere">
              {source?.title ?? t("My academic plan", "我的学业规划")}
            </span>
            <span className="shrink-0 whitespace-nowrap">
              ·{" "}
              {hasDrafts
                ? t("Preview timetable", "课表预排")
                : t("Timetable", "课表")}
            </span>
          </a>
        )}
        <span className="ms-auto text-meta text-muted-foreground">
          {codes.length}{" "}
          {t(codes.length === 1 ? "course" : "courses", "门课程")}
        </span>
      </header>
      {!output && (
        <section
          aria-label={t("Weekly timetable", "每周时间表")}
          className="flex min-w-0 items-start gap-2.5 py-1"
        >
          <Iconify
            iconify="lucide:calendar-days"
            size={20}
            className="mt-0.5 shrink-0 text-primary"
          />
          <div className="min-w-0">
            <h3 className="m-0 text-card-title font-semibold">
              {t("Your weekly timetable", "每周时间表")}
            </h3>
            <p className="mt-1 text-meta leading-relaxed text-muted-foreground">
              {codes.length
                ? t(
                    "Run the simulation to compare sections and meeting times.",
                    "运行模拟后，在这里查看班次时间与冲突。",
                  )
                : t(
                    "Add a course to this semester to simulate its timetable.",
                    "先在此学期添加课程，即可模拟排课。",
                  )}
            </p>
            {codes.length > 0 && (
              <ul className="mt-2.5 flex flex-wrap gap-2">
                {codes.map((code, index) => (
                  <li
                    key={code}
                    className="flex max-w-full flex-wrap items-center gap-1.5 rounded-md border border-border bg-card px-2 py-1 text-meta font-semibold"
                  >
                    <i
                      aria-hidden="true"
                      className="size-2.5 shrink-0 rounded-sm"
                      style={{ backgroundColor: colors[code] }}
                    />
                    {code}
                    {queries[index].campus !== campus &&
                      " · " + queries[index].campus}
                    {roster.get(code)?.sections.map((n) => (
                      <span key={n} className="font-medium text-emerald-800">
                        {t("Record", "原记录")} · {n}
                      </span>
                    ))}
                    {(
                      trial[code] ??
                      plan.schedule.sectionChoices?.[term]?.[code] ??
                      []
                    ).map((n) => (
                      <span
                        key={n}
                        className="font-medium wrap-anywhere text-sky-800"
                      >
                        {trial[code]
                          ? t("Trial", "试排")
                          : t("Timetable", "课表")}{" "}
                        · #{n}
                      </span>
                    ))}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}
      {output && (
        <ToggleGroup
          type="single"
          value={view}
          onValueChange={(next) => {
            if (next) setView(next);
          }}
          aria-label={t("Simulation view", "排课视图")}
          className="w-full min-[851px]:hidden"
        >
          <ToggleGroupItem
            value="settings"
            aria-label={t("Sections & preferences", "班次与偏好")}
          >
            <Iconify iconify="lucide:sliders-horizontal" size={15} />
            {t("Sections", "班次偏好")}
          </ToggleGroupItem>
          <ToggleGroupItem value="result">
            <Iconify iconify="lucide:calendar-days" size={15} />
            {t("Timetable", "时间表")}
          </ToggleGroupItem>
        </ToggleGroup>
      )}
      <div
        className={cn(
          "grid min-h-0 min-w-0",
          output &&
            "grid-cols-[minmax(270px,312px)_minmax(0,1fr)] gap-4 max-[850px]:grid-cols-1 max-[850px]:gap-0",
        )}
      >
        <section
          className={cn(
            "grid min-h-0 min-w-0 content-start items-start gap-3 [&_[data-choice-select]]:cursor-pointer [&_[data-choice-select]]:text-meta [&_[data-choice-select]]:hover:bg-muted max-[850px]:[&[data-mobile-hidden='true']]:hidden",
            output
              ? "[scrollbar-width:thin] [scrollbar-color:var(--line)_transparent] overflow-y-auto overscroll-contain pr-2 max-[600px]:overflow-visible max-[600px]:pr-0 min-[660px]:max-[850px]:grid-cols-2"
              : "min-[600px]:grid-cols-2",
          )}
          data-mobile-hidden={Boolean(output) && view !== "settings"}
          aria-label={t("Simulation settings", "模拟排课设置")}
        >
          {dirty && (
            <div
              className="col-span-full flex flex-wrap items-center justify-between gap-x-2 rounded-lg bg-sky-50 px-2.5 py-1.5 text-meta text-sky-900"
              data-trial-sections
            >
              <span>
                {t(
                  "Trial only. Your timetable is unchanged.",
                  "仅本次试排，尚未更改课表。",
                )}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="px-1 text-meta font-medium text-sky-900"
                onClick={() => setExperiment(null)}
              >
                {t("Reset trial", "还原课表班次")}
              </Button>
            </div>
          )}
          {output && (
            <button
              type="button"
              className="col-span-full flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-border px-2.5 text-left text-meta hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary"
              aria-expanded={showPreferences}
              onClick={() => setShowPreferences(!showPreferences)}
            >
              <Iconify iconify="lucide:sliders-horizontal" size={15} />
              <strong>{t("Time preferences", "时间偏好")}</strong>
              <span className="ml-auto text-muted-foreground">
                {preferences.buffer} {t("min buffer", "分钟间隔")}
                {preferences.blocked.length
                  ? " · " +
                    preferences.blocked.length +
                    " " +
                    t("blocked", "个避开时段")
                  : ""}
              </span>
              <Iconify
                iconify={
                  showPreferences ? "lucide:chevron-up" : "lucide:chevron-down"
                }
                size={14}
              />
            </button>
          )}
          <div
            className={cn(
              "col-span-full grid min-w-0 gap-4 rounded-xl border border-border bg-background/65 p-3 sm:p-4",
              output
                ? "min-[660px]:max-[850px]:grid-cols-2"
                : "min-[660px]:grid-cols-2 min-[660px]:gap-6",
              output && !showPreferences && "hidden",
            )}
          >
            <div className="grid min-w-0 content-start gap-2">
              <h3 className="flex items-center gap-1.5 text-card-title font-semibold">
                <Iconify iconify="lucide:clock3" size={15} />
                {t("Between classes", "课间安排")}
              </h3>
              <label className="flex min-h-10 w-full items-center justify-between gap-3 text-control">
                {t("Keep classes close together", "尽量连排，减少空档")}
                <Switch
                  checked={preferences.compact}
                  onCheckedChange={(compact) =>
                    preference({ ...preferences, compact })
                  }
                />
              </label>
              <label className="flex min-h-10 w-full items-center justify-between gap-2 text-control">
                {t("Travel buffer", "课间缓冲")}
                <ChoiceSelect
                  className="w-fit min-w-0 shrink-0 bg-card text-meta"
                  value={preferences.buffer}
                  onValueChange={(v) =>
                    preference({ ...preferences, buffer: Number(v) })
                  }
                >
                  {[0, 5, 10, 15, 20, 30, 60].map((n) => (
                    <option key={n} value={n}>
                      {n} {t("min", "分钟")}
                    </option>
                  ))}
                </ChoiceSelect>
              </label>
              <label className="flex min-h-10 items-center justify-between gap-2 text-control">
                {t("Prioritize", "优先考虑")}
                <ChoiceSelect
                  value={priority}
                  onValueChange={(v) =>
                    setPriority(v as RunSettings["priority"])
                  }
                  className="w-fit bg-card text-meta"
                >
                  <option value="balanced">
                    {t("Overall fit", "综合安排")}
                  </option>
                  <option value="campus">{t("Fewer visits", "少到校")}</option>
                  <option value="gaps">{t("Shorter gaps", "少空档")}</option>
                  <option value="late">{t("Later starts", "晚点上课")}</option>
                  <option value="early">
                    {t("Earlier finish", "早点下课")}
                  </option>
                  <option value="changes">
                    {t("Fewer changes", "少改动")}
                  </option>
                </ChoiceSelect>
              </label>
              <label className="flex min-h-10 items-center justify-between gap-2 text-control">
                {t("Seats", "余位")}
                <ChoiceSelect
                  aria-label={t("Seat filter", "余位筛选")}
                  value={seatPolicy}
                  onValueChange={(v) =>
                    setSeatPolicy(v as RunSettings["seatPolicy"])
                  }
                  className="w-fit bg-card text-meta"
                >
                  <option value="smart">{t("Open first", "有余位优先")}</option>
                  <option value="open">{t("Open only", "仅有余位")}</option>
                  <option value="waitlist">
                    {t("Open or waitlist", "含候补")}
                  </option>
                  <option value="any">{t("Times only", "只看时间")}</option>
                </ChoiceSelect>
              </label>
              <p className="text-meta leading-relaxed text-muted-foreground">
                {seatPolicy === "smart"
                  ? t(
                      "Open sections first. If needed, compare the fewest waitlists, then the shortest queues.",
                      "优先选有余位的班次。需要候补时，先减少候补班次，再选排队人数少的。",
                    )
                  : seatPolicy === "any"
                    ? t(
                        "Includes closed sections and sections without seat data for time planning only.",
                        "仅比较上课时间，含已关闭或余位未知的班次。",
                      )
                    : t(
                        "Leave enough time to walk between classes. Shorter gaps will be flagged.",
                        "预留换教室的步行时间。课间间隔不足会标为冲突。",
                      )}
              </p>
            </div>
            <SimulationBlocks
              blocked={preferences.blocked}
              days={days}
              locale={locale}
              onChange={(blocked) => preference({ ...preferences, blocked })}
            />
          </div>
          <button
            type="button"
            className={cn(
              "ui-components-planning-semester-simulation-run col-span-full inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-[7px] border border-transparent bg-primary px-2.5 py-[7px] text-control text-white hover:bg-[color-mix(in_srgb,var(--primary)_90%,black)] hover:text-white focus-visible:bg-[color-mix(in_srgb,var(--primary)_90%,black)] focus-visible:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:bg-[color-mix(in_srgb,var(--primary)_90%,black)] active:text-white disabled:cursor-default disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100",
              !output &&
                "min-[851px]:w-auto min-[851px]:justify-self-end min-[851px]:px-4",
            )}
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
            className="col-span-full text-meta text-muted-foreground empty:hidden"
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
              : message}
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
          {loaded?.scope === scope && loaded.courses.length > 0 && (
            <h3 className="col-span-full flex flex-wrap items-center justify-between gap-1 text-card-title font-semibold">
              {t("Choose sections", "班次选择")}
              <span className="text-meta font-normal text-muted-foreground">
                {Object.values(fixed).flat().length} {t("pinned", "个已固定")}
              </span>
            </h3>
          )}
          {loaded?.scope === scope &&
            loaded.courses.map((c) => {
              const key = `${c.subject} ${c.catalogNumber}`;
              const conflicts =
                output?.conflicts.filter(
                  (item) => item.left === key || item.right === key,
                ) ?? [];
              const selected =
                output?.choices.find((choice) => choice.key === key)
                  ?.sections ?? [];
              return (
                <article
                  key={key}
                  className="min-w-0 rounded-xl border border-border bg-card p-3 focus-within:border-primary data-[conflict=true]:border-destructive/35 data-[uncertain=true]:border-dashed"
                  style={{ "--course-color": colors[key] } as CSSProperties}
                  data-conflict={conflicted.has(key)}
                  data-uncertain={
                    output?.unknown.includes(key) || !c.sections.length
                  }
                >
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <i
                      aria-hidden="true"
                      className="size-2.5 shrink-0 rounded-sm bg-[var(--course-color)]"
                    />
                    <strong className="mr-auto text-control font-semibold">
                      {key}
                      {c.campusCode.toUpperCase() !== campus &&
                        " · " + c.campusCode}
                    </strong>
                    {conflicts.length > 0 && (
                      <span className="inline-flex items-center gap-1 text-meta font-semibold text-destructive">
                        <Iconify iconify="lucide:alert-triangle" size={14} />
                        {t("Conflict", "冲突")}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-meta leading-snug text-muted-foreground">
                    {c.title}
                  </p>
                  {conflicts.length > 0 && (
                    <div className="mt-2 space-y-1 rounded-md bg-[#fff2ef] p-2 text-meta leading-snug text-destructive">
                      {conflicts.map((item, i) => (
                        <p key={i}>
                          {conflictLabel(item, locale)}
                          {item.meetings
                            .filter(
                              (m) => m.key !== key || item.left === item.right,
                            )
                            .map((m) => " · " + m.key + " " + m.section)}
                        </p>
                      ))}
                    </div>
                  )}
                  {blocked.has(key) && (
                    <p role="status" className="mt-1 text-meta text-amber-800">
                      {t(
                        "Section missing or ambiguous. Review this course in the timetable.",
                        "班次缺失或不唯一，请在课表中核对。",
                      )}
                    </p>
                  )}
                  {!!(trial[key] ?? plan.schedule.sectionChoices?.[term]?.[key])
                    ?.length && (
                    <button
                      type="button"
                      className="ui-components-planning-semester-simulation-release mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] border border-border bg-card px-2 py-[5px] text-meta text-primary hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-50"
                      onClick={() => trySections(key, [])}
                    >
                      {t("Use automatic sections", "全部自动选择")}
                    </button>
                  )}
                  {sectionGroups(c).map((group) => {
                    const recorded = group.sections.some((s) =>
                      locked[key]?.includes(s.classNumber),
                    );
                    const pinned = group.sections.filter((s) =>
                      fixed[key]?.includes(s.classNumber),
                    );
                    const current = pinned.length
                      ? pinned
                      : selected.filter((s) =>
                          group.sections.some(
                            (x) => x.classNumber === s.classNumber,
                          ),
                        );
                    return (
                      <div
                        key={group.component}
                        data-course={key}
                        data-simulation-sections={group.sections
                          .map((s) => s.classNumber)
                          .join(" ")}
                        className="mt-2.5 grid min-w-0 gap-1.5 border-t border-border/70 pt-2 text-meta"
                      >
                        <div className="flex min-w-0 flex-wrap items-center justify-between gap-1">
                          <span className="font-medium text-foreground">
                            {group.component}
                          </span>
                          {!!pinned.length && (
                            <span className="font-medium text-sky-800">
                              {recorded
                                ? t("From record", "导入锁定")
                                : trial[key]
                                  ? t("Trial", "试排")
                                  : t("Timetable", "课表已选")}
                            </span>
                          )}
                          {current.map((section) => (
                            <SeatBadge
                              key={section.classNumber}
                              variant="count"
                              section={section}
                              locale={locale}
                            />
                          ))}
                        </div>
                        <ChoiceSelect
                          className="min-h-9 w-full min-w-0 bg-card focus-visible:outline-2 focus-visible:outline-primary"
                          aria-label={`${key} ${group.component}`}
                          disabled={recorded || busy}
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
                                (/distance learning|^DL$/i.test(
                                  s.instructionMode,
                                )
                                  ? t("Self-paced online", "线上自主学习")
                                  : t("Time TBA", "时间待定"))}
                              {" · "}
                              {simulationAvailabilityLabel(s, locale)}
                            </option>
                          ))}
                        </ChoiceSelect>
                        {current.map((section) => (
                          <div
                            key={section.classNumber}
                            className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 text-meta leading-snug text-muted-foreground"
                          >
                            <span className="font-medium text-foreground">
                              {pinned.length
                                ? t("Pinned", "固定")
                                : t("Current", "当前")}{" "}
                              · {section.section} · #{section.classNumber}
                            </span>
                            <span className="tabular-nums">
                              {section.meetings
                                .map((m) =>
                                  m.startTime && m.endTime
                                    ? m.days.map((d) => days[d]).join("/") +
                                      " " +
                                      m.startTime +
                                      "–" +
                                      m.endTime
                                    : "",
                                )
                                .filter(Boolean)
                                .join(" · ") ||
                                (/distance learning|^DL$/i.test(
                                  section.instructionMode,
                                )
                                  ? t("Self-paced online", "线上自主学习")
                                  : t("Time TBA", "时间待公布"))}
                            </span>
                            {["full", "waitlist"].includes(
                              simulationAvailability(section),
                            ) && (
                              <span className="basis-full">
                                {simulationAvailabilityLabel(section, locale)}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    );
                  })}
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
                    className="grid min-w-0 cursor-pointer gap-2 rounded-xl border border-border bg-card p-3 text-left text-control text-foreground hover:border-primary/50 hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    key={calendar.id}
                    onClick={() => setPreview(calendar)}
                  >
                    <strong className="flex items-center justify-between gap-1 text-meta wrap-anywhere">
                      {calendar.title}
                      <Iconify
                        iconify="lucide:chevron-right"
                        size={15}
                        className="shrink-0"
                      />
                    </strong>
                    <CalendarPreview events={calendar.events} locale={locale} />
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
        {output && (
          <section
            className="flex min-h-0 min-w-0 flex-col overflow-hidden border-l border-border pl-4 max-[850px]:border-0 max-[850px]:p-0 max-[600px]:overflow-visible max-[850px]:[&[data-mobile-hidden='true']]:hidden"
            data-mobile-hidden={view !== "result"}
            aria-label={t("Weekly timetable", "每周时间表")}
          >
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden max-[600px]:overflow-visible">
              <ScheduleNavigation
                navigation={navigation}
                index={activeIndex}
                count={output.alternatives.length}
                select={(index) => {
                  setSaveNotice("");
                  setOptionIndex(index);
                }}
                locale={locale}
              />
              <SimulationComparison
                alternatives={output.alternatives}
                index={activeIndex}
                policy={seatPolicy}
                locked={locked}
                partial={!!loaded?.failed.length || !output.report.optimal}
                locale={locale}
                select={(index) => {
                  setSaveNotice("");
                  setOptionIndex(index);
                }}
              />
              <ScheduleSummary
                choices={output.choices}
                conflicts={output.conflicts}
                locked={locked}
                blockedSeats={output.blockedSeats}
                timeOnly={seatPolicy === "any"}
                linked={output.linked}
                diagnostic={!output.alternatives.length}
                incomplete={
                  !!(
                    !hasScheduleWitness(output) ||
                    output.incomplete.length ||
                    output.unavailable.length ||
                    loaded?.failed.length
                  )
                }
                locale={locale}
                review={reviewSection}
              />
              <SimulationTimetable
                academic={academicDays}
                choices={output.choices}
                courses={loaded?.courses ?? []}
                conflicts={output.conflicts}
                review={reviewSection}
                locale={locale}
                warnings={notices}
                metrics={
                  output.report.result === "feasible"
                    ? output.metrics
                    : undefined
                }
                repair={simulation?.alternatives[activeIndex]?.repair}
              />
            </div>
            <div className="mt-2 flex shrink-0 flex-wrap items-center gap-2 border-t border-border pt-2">
              {(saveBlock || saveNotice) && (
                <p
                  className={cn(
                    "basis-full text-meta font-medium wrap-anywhere",
                    saveBlock ? "text-destructive" : "text-foreground",
                  )}
                  role="status"
                >
                  {saveBlock || saveNotice}
                </p>
              )}
              <ChoiceSelect
                className="min-h-9 max-w-full min-w-0 rounded-md border border-border bg-card px-2 text-control sm:max-w-[48%]"
                disabled={saving}
                aria-label={t("Save destination", "课表保存位置")}
                value={replaceId}
                onValueChange={(value) => {
                  setReplaceId(value);
                  setSaveNotice("");
                }}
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
              {review && (
                <SimulationSectionSync
                  key={fingerprint + activeIndex}
                  review={review}
                  source={source}
                  locale={locale}
                  disabled={saving}
                  onConfirm={(pending) => void applyToTimetable(pending)}
                />
              )}
              {replaceGroup ? (
                <PlanAction
                  locale={locale}
                  title={t("Replace this schedule?", "替换已保存的课表？")}
                  description={t(
                    "The new schedule will replace the events in this group. Its name, color and reminders will stay the same.",
                    "这组日程将替换为当前方案，原名称、颜色和提醒设置保留。",
                  )}
                  item={replaceGroup.title}
                  label={t("Replace schedule", "替换课表")}
                  trigger={saveButton}
                  confirm={() => void saveSchedule()}
                />
              ) : (
                saveButton()
              )}
              <a
                className="ms-auto inline-flex min-h-9 items-center text-meta text-primary hover:underline"
                href="/calendar"
              >
                {t("My calendars", "我的日程")}
              </a>
            </div>
          </section>
        )}
      </div>
      <PlanningDialog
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
            <ScheduleNavigation
              navigation={previewNavigation}
              saved
              count={savedGroups.length}
              index={previewIndex}
              select={(index) => setPreview(savedGroups[index])}
              locale={locale}
            />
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
      </PlanningDialog>
    </div>
  );
}

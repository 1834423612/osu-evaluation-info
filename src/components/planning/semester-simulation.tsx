"use client";
import { PlanAction } from "./plan-action";
import { Button } from "@/components/ui/button";
import { RadioGroup } from "radix-ui";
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
      'input, textarea, select, [role="combobox"], [role="radiogroup"], [role="textbox"], [role="spinbutton"], [role="listbox"], [role="option"], [contenteditable]:not([contenteditable="false"])',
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
      setSaveNotice("");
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
    setSaveNotice("");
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
  const alreadyBlocked = (from: number, to: number) =>
    preferences.blocked.some(
      (b) => b.days.includes(Number(day)) && b.start <= from && b.end >= to,
    );
  const blockMessage =
    preferences.blocked.length >= 30
      ? t(
          "Remove a time before adding more. The limit is 30.",
          "已达 30 条上限，请先移除一个时段。",
        )
      : Number(end) <= Number(start)
        ? t(
            "End time must be later than start time.",
            "结束时间应晚于开始时间。",
          )
        : alreadyBlocked(Number(start), Number(end))
          ? t("This time is already blocked.", "这个时段已在避开范围内。")
          : "";
  function reviewConflict() {
    setView("settings");
    requestAnimationFrame(() => {
      const target =
        root.current?.querySelector<HTMLElement>(
          'article[data-conflict="true"] [role="combobox"]',
        ) ??
        root.current?.querySelector<HTMLElement>(
          '[role="radiogroup"] [aria-checked="true"]',
        );
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "center", behavior: "instant" });
    });
  }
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
  const replaceGroup = savedGroups.find((group) => group.id === replaceId);
  const saveBlock = !output
    ? ""
    : output.conflicts.length
      ? t("Resolve the conflicts before saving.", "解决时间冲突后才能保存。")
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
  async function saveSchedule() {
    if (!output || writing.current || saveBlock) return;
    writing.current = true;
    setSaving(true);
    setSaveNotice("");
    try {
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
      <header className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border pb-3 leading-5">
        <strong className="inline-flex items-center gap-1.5">
          <Iconify iconify="lucide:calendar-clock" size={17} />
          {semesterLabel(term, locale)}
        </strong>
        <CampusLabel value={campus} locale={locale} />
        <span className="ms-auto text-meta text-muted-foreground">
          {codes.length} {t("courses", "门课程")}
        </span>
      </header>
      {!output && (
        <section
          aria-label={t("Weekly timetable", "每周时间表")}
          className="flex min-w-0 items-start gap-3 rounded-xl border border-[#bfddd5] bg-success-soft p-3 sm:p-4"
        >
          <Iconify
            iconify="lucide:calendar-days"
            size={20}
            className="mt-0.5 shrink-0 text-muted-foreground"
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
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {codes.map((code) => (
                  <li
                    key={code}
                    className="text-meta font-medium after:ms-1.5 after:text-muted-foreground after:content-['·'] last:after:content-none"
                  >
                    {code}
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
            {t("Sections", "班次偏好")}
          </ToggleGroupItem>
          <ToggleGroupItem value="result">
            {t("Timetable", "时间表")}
          </ToggleGroupItem>
        </ToggleGroup>
      )}
      <div
        className={cn(
          "grid min-h-0 min-w-0",
          output &&
            "grid-cols-[minmax(250px,300px)_minmax(0,1fr)] gap-5 max-[850px]:grid-cols-1 max-[850px]:gap-0",
        )}
      >
        <section
          className={cn(
            "grid min-h-0 min-w-0 content-start items-start gap-3 [&_[data-choice-select]]:cursor-pointer [&_[data-choice-select]]:border-0 [&_[data-choice-select]]:bg-transparent [&_[data-choice-select]]:px-1 [&_[data-choice-select]]:text-meta [&_[data-choice-select]]:font-semibold [&_[data-choice-select]]:text-primary [&_[data-choice-select]:hover]:bg-muted max-[850px]:[&[data-mobile-hidden='true']]:hidden",
            output
              ? "[scrollbar-width:thin] [scrollbar-color:var(--line)_transparent] overflow-y-auto overscroll-contain pr-2 max-[600px]:overflow-visible max-[600px]:pr-0 min-[521px]:max-[850px]:grid-cols-2"
              : "min-[600px]:grid-cols-2",
          )}
          data-mobile-hidden={Boolean(output) && view !== "settings"}
          aria-label={t("Simulation settings", "模拟排课设置")}
        >
          <div className="grid min-w-0 content-start gap-2 border-b border-border pb-3">
            <h3 className="flex items-center gap-1.5 text-card-title font-semibold">
              <Iconify iconify="lucide:clock3" size={15} />
              {t("Between classes", "课间安排")}
            </h3>
            <label className="flex min-h-11 w-full items-center justify-between gap-3 text-control">
              {t("Keep classes close together", "尽量连排，减少空档")}
              <Switch
                checked={preferences.compact}
                onCheckedChange={(compact) =>
                  preference({ ...preferences, compact })
                }
              />
            </label>
            <label className="flex w-full items-center justify-between gap-2 text-meta">
              {t("Travel buffer", "课间缓冲")}
              <ChoiceSelect
                className="w-auto min-w-22 shrink-0 text-meta"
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
          <section className="min-w-0 border-b border-border pb-3">
            <h3 className="m-0 flex items-center gap-1.5 text-card-title font-semibold">
              <Iconify iconify="lucide:sliders-horizontal" size={14} />
              {t("Avoid days or times", "避开指定日期与时段")} ·{" "}
              {preferences.blocked.length}
            </h3>
            <div className="mt-3 grid grid-cols-[repeat(2,_minmax(0,_1fr))] items-center gap-1.5">
              <RadioGroup.Root
                value={day}
                onValueChange={setDay}
                orientation="horizontal"
                className="col-span-full grid grid-cols-7 gap-0.5 rounded-lg bg-muted p-0.5"
                aria-label={t("Day to avoid", "避开星期")}
              >
                {days.map((label, i) => (
                  <RadioGroup.Item
                    type="button"
                    key={label}
                    value={String(i)}
                    className="min-h-10 min-w-0 cursor-pointer rounded-md text-meta text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary data-[state=checked]:bg-card data-[state=checked]:font-semibold data-[state=checked]:text-primary data-[state=checked]:shadow-sm"
                  >
                    {label}
                  </RadioGroup.Item>
                ))}
              </RadioGroup.Root>
              <label className="flex min-w-0 flex-wrap items-center gap-1 text-meta text-muted-foreground">
                {t("From", "从")}
                <ChoiceSelect
                  className="text-meta"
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
              </label>
              <label className="flex min-w-0 flex-wrap items-center gap-1 text-meta text-muted-foreground">
                {t("To", "至")}
                <ChoiceSelect
                  className="text-meta"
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
              </label>
              <button
                className="inline-flex min-h-9 cursor-pointer items-center justify-center gap-1 text-meta font-semibold text-primary hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-50"
                disabled={!!blockMessage}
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
                className="inline-flex min-h-9 cursor-pointer items-center justify-center gap-1 border-l border-border text-meta font-semibold text-primary hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-50"
                disabled={
                  preferences.blocked.length >= 30 || alreadyBlocked(0, 1440)
                }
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
                <Iconify iconify="lucide:plus" size={14} />
                {t("Block day", "避开全天")}
              </button>
            </div>
            {blockMessage && (
              <p
                role="status"
                className="mt-1 rounded-md bg-[#fff5db] px-2 py-1 text-meta text-[#774b12]"
              >
                {blockMessage}
              </p>
            )}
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
                  aria-label={`${t("Remove", "移除")} ${b.days.map((d) => days[d]).join("/")} ${timeLabel(b.start)}–${timeLabel(b.end)}`}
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
          {loaded?.scope === scope &&
            loaded.courses.map((c) => {
              const key = `${c.subject} ${c.catalogNumber}`;
              return (
                <article
                  key={key}
                  className="min-w-0 rounded-lg border border-border bg-card p-2.5 data-[conflict=true]:border-[#e9b3ac] data-[conflict=true]:bg-[#fff0ee] data-[conflict=true]:text-[#a4352a] max-[850px]:m-0 [&[data-uncertain='true']]:border-dashed [&[data-uncertain='true']]:border-[#bd8a28] [&[data-uncertain='true']]:[background:color-mix(in_srgb,_#e9b949_7%,_var(--surface))]"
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
                        className="min-w-0 focus-visible:outline-2 focus-visible:outline-primary"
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
            className="flex min-h-0 min-w-0 flex-col overflow-hidden border-l border-border pl-5 max-[850px]:border-0 max-[850px]:p-0 max-[600px]:overflow-visible max-[850px]:[&[data-mobile-hidden='true']]:hidden"
            data-mobile-hidden={view !== "result"}
            aria-label={t("Weekly timetable", "每周时间表")}
          >
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden max-[600px]:overflow-visible">
              <nav
                ref={navigation}
                tabIndex={0}
                className="mb-2 flex shrink-0 items-center gap-1.5 rounded-lg bg-muted/55 px-2 py-1 max-[600px]:mb-1 max-[600px]:text-meta [&:focus-visible]:[outline:2px_solid_var(--primary)] [&:focus-visible]:outline-offset-[-2px]"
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
                    setSaveNotice("");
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
                    setSaveNotice("");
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
                {output.conflicts.length > 0 && (
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
                    {" "}
                    <div className="max-h-20 min-w-0 overflow-auto overscroll-contain text-meta wrap-anywhere">
                      {[
                        ...new Set(notices.slice(0, output.conflicts.length)),
                      ].map((line) => (
                        <p key={line}>{line}</p>
                      ))}
                    </div>
                    <Button
                      size="sm"
                      type="button"
                      variant="outline"
                      className="ms-auto"
                      onClick={reviewConflict}
                    >
                      {t("Review", "调整班次")}
                    </Button>
                  </div>
                )}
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
            <div className="mt-2 flex shrink-0 flex-wrap items-center gap-2 border-t border-border pt-2">
              {(saveBlock || saveNotice) && (
                <p
                  className="basis-full text-meta wrap-anywhere text-foreground"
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
      </PlanningDialog>
    </div>
  );
}

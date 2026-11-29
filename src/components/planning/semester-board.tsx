"use client";
import { cn } from "@/lib/utils";
import { SearchField } from "@/components/ui/search-field";
import { useActionNotice } from "@/hooks/use-action-notice";
import { trackUmamiEvent } from "@/components/analytics/umami-analytics";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  useDraggable,
  useDroppable,
  pointerWithin,
  closestCenter,
} from "@dnd-kit/core";
import { LayoutGroup, motion, useReducedMotion } from "motion/react";
import { CourseStatus } from "./course-status";
import { CatalogTermSelect } from "./catalog-term";
import dynamic from "next/dynamic";
import { Iconify, Search, GitBranch, Sparkles } from "@/components/ui/icons";
import type { Plan } from "@/lib/planning/model";
import { setCourseUserStatus } from "@/lib/planning/course-status";
import {
  catalogKey,
  planningCredits,
  creditLabel,
  type PlanningCourseDetail,
} from "@/lib/planning/course-catalog";
import {
  boardCourses,
  addPlanningCourse,
  semesterLabel,
  nextSemester,
  currentSemester,
  type BoardCourse,
  semesterCampus,
  planningCampuses,
  removeEmptySemester,
} from "@/lib/planning/workspace";
import { placeCourse, termOrder } from "@/lib/planning/schedule";
import { sessionSectionsForTerm } from "@/lib/planning/simulation";
import { applyRecommendationBundle } from "@/lib/planning/recommendation";
import { browserUuid } from "@/lib/uuid";
import { text, type Locale } from "@/lib/i18n";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import {
  PlanningCatalogProvider,
  usePlanningCourse,
  usePlanningCatalog,
} from "./course-catalog";
import { CourseInspector } from "./course-inspector";
import { PendingRequirements, SemesterGroups } from "./course-groups";
import { RequirementChoices } from "./requirement-choices";
import { assignRequirement, requirementCoverage } from "@/lib/planning/groups";
import { requirementCodes } from "@/lib/planning/programs";
import { PlanningSearch } from "./planning-search";
const RequirementMap = dynamic(() =>
  import("./requirement-map").then((m) => m.RequirementMap),
);
const SemesterSimulation = dynamic(() =>
  import("./semester-simulation").then((m) => m.SemesterSimulation),
);
const NextTerm = dynamic(() => import("./next-term").then((m) => m.NextTerm));
const subscribeNarrow = (notify: () => void) => {
  const media = window.matchMedia("(max-width: 1050px)");
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
};
const isNarrow = () => window.matchMedia("(max-width: 1050px)").matches;
function CourseCard({
  row,
  locale,
  terms,
  move,
  inspect,
  loaded,
  remove,
  choose,
  annotate,
  compact = false,
}: {
  row: BoardCourse;
  locale: Locale;
  terms: string[];
  move: (id: string, term: string) => void;
  inspect: (code: { subject: string; number: string }) => void;
  loaded: (key: string, detail: PlanningCourseDetail) => void;
  compact?: boolean;
  remove: (id: string) => void;
  choose: (row: BoardCourse) => void;
  annotate: (
    id: string,
    status: "registered" | "dropped-no-w" | "withdrawn-w" | undefined,
  ) => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const c = row.course;
  const lookup = usePlanningCourse(
    c.kind === "placeholder" ? null : c.subject,
    c.kind === "placeholder" ? null : c.number,
  );
  const context = usePlanningCatalog();
  const key = catalogKey({
    subject: c.subject ?? "",
    number: c.number ?? "",
    campus: context.campus,
    term: context.term,
  });
  useEffect(() => {
    if (lookup.detail) loaded(key, lookup.detail);
  }, [lookup.detail, key, loaded]);
  const credits = planningCredits(c, lookup.detail);
  const sessionSections = sessionSectionsForTerm(
    lookup.detail?.course,
    row.term,
    c.section,
  );
  const sessionNames = [
    ...new Set(
      sessionSections.map((section) => section.session).filter(Boolean),
    ),
  ];
  const sessionLabel = c.session
    ? `Session ${c.session}`
    : sessionNames.length === 1
      ? sessionNames[0]
      : sessionNames.length > 1
        ? t("Multiple sessions", "多个可选 Session")
        : null;
  const sessionDates = sessionSections
    .map(
      (section) =>
        `${section.session}: ${section.meetings.map((meeting) => [meeting.startDate?.slice(0, 10), meeting.endDate?.slice(0, 10)].filter(Boolean).join(" — ")).join(" · ")}`,
    )
    .join("\n");
  const locked =
    ["withdrawn", "dropped", "failed"].includes(c.status) ||
    row.protectedRecord ||
    c.status === "completed" ||
    c.status === "in-progress" ||
    row.term === "credit" ||
    !c.id;
  const reducedMotion = useReducedMotion();
  const { setNodeRef, setActivatorNodeRef, listeners, attributes, isDragging } =
    useDraggable({
      id: c.id ?? "record-" + c.subject + c.number,
      disabled: locked,
    });
  return (
    <motion.article
      ref={setNodeRef}
      layout={reducedMotion ? false : "position"}
      layoutId={c.id}
      transition={{ type: "spring", stiffness: 420, damping: 30, mass: 0.75 }}
      className={cn(
        "ui-components-planning-semester-board-card min-w-0 rounded-[7px] bg-card p-3 [box-shadow:0_1px_2px_#00000005] [border:1px_solid_var(--line)] [&[data-dragging='true']]:opacity-[0.25] [&[data-placeholder='true']]:[background:color-mix(in_srgb,_#d6ad49_4%,_var(--surface))] [&[data-placeholder='true']]:[border:1px_dashed_color-mix(in_srgb,_#bd861f_55%,_var(--line))] [&[data-status='planned']:not([data-placeholder='true'])]:[border-left:3px_solid_#729dcb]",
        compact && "p-2.5",
      )}
      data-status={c.status}
      data-dragging={isDragging}
      data-placeholder={c.kind === "placeholder"}
    >
      <div className="ui-components-planning-semester-board-cardTop flex items-start justify-between gap-2 max-[600px]:flex-wrap max-[600px]:gap-0">
        <button
          className="ui-components-planning-semester-board-courseCode inline-flex min-h-5.5 cursor-pointer items-center justify-start gap-1.5 rounded-[6px] border border-border bg-transparent p-0 text-left text-meta wrap-anywhere text-foreground transition-colors [border:0] hover:bg-transparent hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-55"
          disabled={c.kind !== "placeholder" && (!c.subject || !c.number)}
          onClick={() =>
            c.kind === "placeholder"
              ? choose(row)
              : inspect({ subject: c.subject!, number: c.number! })
          }
        >
          <b>
            {c.kind === "placeholder"
              ? c.subject
                ? `${c.subject} ${c.number}`
                : (c.title ?? t("Requirement placeholder", "学业要求占位符"))
              : `${c.subject} ${c.number}`}
          </b>
          {c.kind !== "placeholder" && (
            <Iconify iconify="lucide:info" size={12} aria-hidden="true" />
          )}
        </button>
        <span
          className="course-credits preview-summary-label helper-text shrink-0 text-meta leading-[22px] text-muted-foreground"
          title={
            credits.source === "catalog"
              ? t("Catalog credits", "目录学分")
              : t("Imported record", "导入记录")
          }
        >
          {creditLabel(credits.range) ||
            (lookup.status === "loading" ? "…" : "—")}
          {credits.range ? " " + t("cr", "学分") : ""}
        </span>
      </div>
      {c.kind !== "placeholder" && (
        <p className="ui-components-planning-semester-board-courseTitle filter-match-count m-[4px_0_8px] mb-0 text-meta wrap-anywhere text-muted-foreground">
          {lookup.detail?.course.title ??
            c.title ??
            (lookup.status === "loading"
              ? t("Loading course details…", "正在查询课程详情…")
              : t("Open course details", "查看课程详情"))}
        </p>
      )}
      {c.kind === "placeholder" && (
        <button
          className="ui-components-planning-semester-board-choosePlaceholder inline-flex min-h-8 cursor-pointer items-center justify-start gap-1.5 rounded-[6px] border border-border bg-transparent p-[5px_0] text-left text-meta leading-[1.5] [color:#a17118] text-foreground transition-colors hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-55"
          onClick={() => choose(row)}
        >
          {t(
            "Select a course to fulfill this requirement",
            "点击选择实际课程，完成此项要求",
          )}{" "}
          <Iconify iconify="lucide:arrow-right" size={13} />
        </button>
      )}
      {(c.section || sessionLabel) && (
        <small
          className="ui-components-planning-semester-board-courseTitle filter-match-count m-[4px_0_8px] mb-0 text-meta wrap-anywhere text-muted-foreground"
          title={sessionDates}
        >
          {c.section && `${t("Section", "班次")} ${c.section}`}
          {sessionLabel && `${c.section ? " · " : ""}${sessionLabel}`}
        </small>
      )}
      <div
        className={cn(
          "ui-components-planning-semester-board-cardFooter mt-[7px] flex flex-wrap items-center gap-[5px]",
          compact && "hidden",
        )}
      >
        <CourseStatus
          status={c.kind === "placeholder" ? "placeholder" : c.status}
          locale={locale}
        />
        {c.repeated && <CourseStatus status="repeated" locale={locale} />}
        {c.userStatus ? (
          <CourseStatus status={c.userStatus} locale={locale} manual />
        ) : null}
        {c.id && c.kind === "course" ? (
          <ChoiceSelect
            className="min-h-[25px] max-w-[125px] min-w-[55px] [flex:1] border-transparent bg-transparent p-[3px_4px] text-meta text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary [&[data-course-user-status]]:max-w-27.5 [&[data-course-user-status]]:min-w-18 [&[data-course-user-status]]:[flex:0_1_92px]"
            aria-label={`${t("Set personal status", "设置手动状态")} ${c.subject} ${c.number}`}
            data-course-user-status
            title={t(
              "Personal label; the source status is retained",
              "手动标签，来源状态仍保留",
            )}
            value={c.userStatus ?? "source"}
            onValueChange={(value) =>
              annotate(
                c.id!,
                value === "source"
                  ? undefined
                  : (value as "registered" | "dropped-no-w" | "withdrawn-w"),
              )
            }
            valueClassName="flex-1 text-left"
          >
            <option value="source">{t("Status", "状态")}</option>
            <option value="registered">{t("Registered", "已注册")}</option>
            <option value="dropped-no-w">
              {t("Dropped · no W", "退课 · 无 W")}
            </option>
            <option value="withdrawn-w">
              {t("Withdrawn · W", "退课 · 有 W")}
            </option>
          </ChoiceSelect>
        ) : null}
        {!locked && (
          <button
            className="ui-components-planning-semester-board-dragHandle ml-auto inline-flex min-h-[25px] cursor-grab [touch-action:none] items-center justify-center gap-1.5 rounded-[6px] border border-border bg-transparent p-[2px_4px] text-muted-foreground transition-colors hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:cursor-grabbing disabled:cursor-default disabled:opacity-55"
            ref={setActivatorNodeRef}
            {...listeners}
            {...attributes}
            aria-label={`${t("Drag", "拖动")} ${c.subject ?? ""} ${c.number ?? c.title ?? ""}`}
          >
            <Iconify iconify="lucide:grip-vertical" size={15} />
          </button>
        )}
        {row.protectedRecord && c.status === "planned" && (
          <span>{t("Recorded in another source", "其他来源已有修读记录")}</span>
        )}
        {!locked && (
          <ChoiceSelect
            className="min-h-[25px] max-w-[125px] min-w-[55px] [flex:1] border-transparent bg-transparent p-[3px_4px] text-meta text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            aria-label={`${t("Move", "移动")} ${c.subject ?? ""} ${c.number ?? t("placeholder", "占位项")}`}
            value={row.term}
            onValueChange={(value) => move(c.id!, value)}
            valueClassName="flex-1 text-left"
          >
            <option value="unassigned">
              {semesterLabel("unassigned", locale)}
            </option>
            {terms.map((term) => (
              <option key={term} value={term}>
                {semesterLabel(term, locale)}
              </option>
            ))}
          </ChoiceSelect>
        )}
        {!locked && c.id && (
          <button
            className="inline-flex min-h-[25px] cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-border bg-transparent p-[2px_4px] text-muted-foreground transition-colors hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-55"
            aria-label={`${t("Remove", "移除")} ${c.title ?? `${c.subject} ${c.number}`}`}
            onClick={() => remove(c.id!)}
          >
            <Iconify iconify="lucide:x" size={13} />
          </button>
        )}
      </div>
      {lookup.status === "error" && (
        <button
          className="inline-flex min-h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-border bg-transparent px-[9px] py-1.5 text-meta text-foreground transition-colors hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-55"
          onClick={lookup.retry}
        >
          {t("Retry catalog", "重试目录查询")}
        </button>
      )}
    </motion.article>
  );
}
export function SemesterBoard({
  plan,
  locale,
  update,
  persist,
  onReview,
  onCatalogTermChange,
  onTermActions,
}: {
  plan: Plan;
  locale: Locale;
  update: (fn: (p: Plan) => Plan) => void;
  persist: () => Promise<boolean>;
  onReview: () => void;
  onCatalogTermChange: (value: string) => void;
  onTermActions?: (term: string) => React.ReactNode;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const context = usePlanningCatalog();
  const narrow = useSyncExternalStore(subscribeNarrow, isNarrow, () => false);
  const [simulationTerm, setSimulationTerm] = useState<string | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [panel, setPanel] = useState<"requirements" | "search" | "suggestions">(
    "requirements",
  );
  const [selected, setSelected] = useState<{
    subject: string;
    number: string;
  } | null>(null);
  const [filter, setFilter] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [activeRequirement, setActiveRequirement] = useState<string | null>(
    null,
  );
  const [replacing, setReplacing] = useState<BoardCourse | null>(null);
  const [details, setDetails] = useState<Record<string, PlanningCourseDetail>>(
    {},
  );
  const [targetTerm, setTargetTerm] = useState(nextSemester);
  const ceiling = 18;
  const reducedMotion = useReducedMotion();
  const [dragged, setDragged] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 7 } }),
    useSensor(KeyboardSensor),
  );
  const [message, setMessage] = useActionNotice();
  const all = boardCourses(plan);
  const rows = all.filter((r) =>
    `${r.course.subject ?? ""} ${r.course.number ?? ""} ${r.course.title ?? ""}`
      .toLowerCase()
      .includes(filter.trim().toLowerCase()),
  );
  const startYear = Math.min(
    new Date().getFullYear(),
    ...all
      .filter((r) => !["credit", "unassigned"].includes(r.term))
      .map(
        (r) =>
          Number(r.term.slice(-4)) -
          Number(r.term.startsWith("Spring") || r.term.startsWith("Summer")),
      ),
  );
  const defaultTerms = Array.from({ length: 4 }, (_, i) => [
    `Autumn${startYear + i}`,
    `Spring${startYear + i + 1}`,
  ]).flat();
  const terms = [
    ...new Set([
      ...defaultTerms,
      currentSemester(),
      ...plan.schedule.terms,
      ...(plan.schedule.groups ?? []).flatMap((g) =>
        g.term ? [g.term.replace(/ /g, "")] : [],
      ),
      ...all
        .filter((r) => !["credit", "unassigned"].includes(r.term))
        .map((r) => r.term),
    ]),
  ].sort(termOrder);
  const loaded = useCallback(
    (key: string, detail: PlanningCourseDetail) =>
      setDetails((current) =>
        current[key] === detail ? current : { ...current, [key]: detail },
      ),
    [],
  );
  const inspect = (code: { subject: string; number: string }) => {
    setSelected(code);
  };
  async function add(code: { subject: string; number: string }) {
    try {
      let credits: number | null = null;
      if (activeRequirement) {
        try {
          const detail = await context.reader.read(
            {
              ...code,
              campus: semesterCampus(plan, targetTerm),
              term: context.term,
            },
            new AbortController().signal,
          );
          if (detail.course.creditsMin === detail.course.creditsMax)
            credits = detail.course.creditsMin;
        } catch {}
      }
      update((current) => {
        const next = activeRequirement
          ? assignRequirement(
              current,
              activeRequirement,
              code,
              targetTerm,
              credits,
              browserUuid,
            )
          : addPlanningCourse(current, code, targetTerm, browserUuid);
        if (
          replacing?.course.id &&
          (!activeRequirement ||
            requirementCoverage(next, activeRequirement).fulfilled)
        )
          next.semesters = next.semesters.map((s) => ({
            ...s,
            courses: s.courses.filter((c) => c.id !== replacing.course.id),
          }));
        return next;
      });
      if (!activeRequirement) setReplacing(null);
      setMessage(
        `${code.subject} ${code.number} · ${semesterLabel(targetTerm, locale)} · ${t("Added", "已加入")}`,
      );
    } catch {
      setMessage(
        t(
          "This course already has completed/in-progress credit, or the plan is at capacity. Check its source record.",
          "这门课程已有完成／进行中记录，或规划已达容量上限。请核对来源记录。",
        ),
      );
    }
  }
  function chooseRequirement(id: string, term?: string) {
    const rule = plan.requirements.find((r) => r.id === id);
    if (!rule) return;
    setActiveRequirement(id);
    setReplacing(null);
    setSelected(null);
    setPanel("search");
    setSearchQuery(rule.title ?? "");
    setDrawer(true);
    if (term && term !== "unassigned") setTargetTerm(term);
  }
  function choose(row: BoardCourse) {
    const normalize = (value: string) =>
      value
        .replace(/^Placeholder:\s*/i, "")
        .trim()
        .toLowerCase();
    const rule = plan.requirements.find(
      (r) =>
        r.title && normalize(r.title) === normalize(row.course.title ?? ""),
    );
    setActiveRequirement(rule?.id ?? null);
    setReplacing(row);
    if (!["unassigned", "credit"].includes(row.term)) setTargetTerm(row.term);
    setSearchQuery(
      row.course.subject
        ? `${row.course.subject} ${row.course.number}`
        : (row.course.title ?? ""),
    );
    setSelected(null);
    setPanel("search");
    setDrawer(true);
  }
  const academicYears = [
    ...new Set(
      terms.map(
        (term) =>
          Number(term.slice(-4)) -
          Number(term.startsWith("Spring") || term.startsWith("Summer")),
      ),
    ),
  ].sort();
  const currentTerm = currentSemester();
  const yearGroups = [
    ...(rows.some((r) => r.term === "unassigned") ||
    plan.schedule.groups?.some((g) => !g.term)
      ? [{ year: 0, terms: ["unassigned"] }]
      : []),
    ...academicYears.map((year) => ({
      year,
      terms: terms.filter(
        (term) =>
          Number(term.slice(-4)) -
            Number(term.startsWith("Spring") || term.startsWith("Summer")) ===
          year,
      ),
    })),
  ];
  if (narrow) {
    yearGroups.sort(
      (a, b) =>
        Number(b.terms.includes(currentTerm)) -
        Number(a.terms.includes(currentTerm)),
    );
    for (const group of yearGroups)
      group.terms.sort(
        (a, b) => Number(b === currentTerm) - Number(a === currentTerm),
      );
  }
  function move(id: string, term: string) {
    try {
      const next = placeCourse(plan, id, term === "unassigned" ? null : term);
      update(() => next);
      setMessage(t("Semester updated.", "已更新学期。"));
    } catch {
      setMessage(
        t(
          "Check this course's source before moving it.",
          "移动前请核对这门课程的来源。",
        ),
      );
    }
  }
  function remove(id: string) {
    update((p) => ({
      ...p,
      semesters: p.semesters.map((s) => ({
        ...s,
        courses: s.courses.filter((c) => c.id !== id),
      })),
    }));
  }
  const assistant = (
    <div className="min-w-0 p-4 max-[1050px]:p-0">
      <div className="mb-3 grid grid-cols-[minmax(0,_1fr)_minmax(0,_1fr)] items-end gap-2">
        <label className="course-credits preview-summary-label helper-text grid grid-cols-[minmax(0,_1fr)] items-center gap-2 text-meta text-muted-foreground">
          {t("Add courses to", "添加课程到")}
          <ChoiceSelect
            className="inline-flex min-h-7.5 w-full cursor-pointer items-center justify-between gap-1.5 rounded-[6px] bg-transparent p-[4px_7px] text-left text-meta text-foreground [border:1px_solid_var(--line)] [transition:background-color_0.16s,_box-shadow_0.16s] hover:[background:var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-[0.55] [@media_(prefers-reduced-motion:_reduce)]:[transition:none]"
            value={targetTerm}
            onValueChange={(value) => setTargetTerm(value)}
            valueClassName="flex-1 text-left"
          >
            {terms.map((term) => (
              <option key={term} value={term}>
                {semesterLabel(term, locale)}
              </option>
            ))}
          </ChoiceSelect>
        </label>
        <div className="course-credits preview-summary-label helper-text m-0 grid grid-cols-[minmax(0,_1fr)] items-center gap-2 text-meta text-muted-foreground">
          <span>{t("Course catalog", "课程目录")}</span>
          <CatalogTermSelect
            value={context.term}
            onChange={onCatalogTermChange}
            locale={locale}
            className="w-full text-meta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          />
        </div>
      </div>
      <>
        <div
          className="m-[0_-16px_16px] flex p-[0_12px] [border-bottom:1px_solid_var(--line)] max-[1050px]:mx-0 max-[1050px]:p-0"
          aria-label={t("Planning tools", "选课工具")}
        >
          {(
            [
              {
                id: "requirements",
                title: t("Remaining", "剩余要求"),
                Icon: GitBranch,
              },
              { id: "search", title: t("Search", "搜索课程"), Icon: Search },
              {
                id: "suggestions",
                title: t("Recommend", "推荐课程"),
                Icon: Sparkles,
              },
            ] as const
          ).map(({ id, title, Icon }) => (
            <button
              key={id}
              className="inline-flex min-h-8 [flex:1] cursor-pointer items-center justify-center gap-1.5 rounded-[0] border border-x-0! border-t-0! border-border bg-transparent p-[10px_4px] text-meta whitespace-nowrap text-foreground transition-colors [border-bottom:2px_solid_transparent] [border:1px_solid_var(--line)] [transition:background-color_0.16s,_box-shadow_0.16s] hover:bg-[var(--subtle-surface)] hover:[background:var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-[0.55] [&[aria-pressed=true]]:[border-bottom-color:var(--primary)] [&[aria-pressed=true]]:text-primary [@media_(prefers-reduced-motion:_reduce)]:[transition:none]"
              aria-pressed={panel === id}
              onClick={() => setPanel(id)}
            >
              <Icon size={15} />
              {title}
            </button>
          ))}
        </div>
        {panel === "requirements" && (
          <RequirementMap
            plan={plan}
            locale={locale}
            addCourse={add}
            onReview={onReview}
            inspectCourse={inspect}
            searchRequirement={(title) => {
              setSearchQuery(title);
              setReplacing(null);
              setActiveRequirement(null);
              setPanel("search");
            }}
            compact
            remainingOnly
          />
        )}
        {panel === "suggestions" && (
          <NextTerm
            inspect={inspect}
            plan={plan}
            locale={locale}
            onReview={onReview}
            initialTarget={targetTerm}
            onTargetChange={setTargetTerm}
            compact
            apply={(items, term) => {
              update((p) =>
                applyRecommendationBundle(p, items, term, browserUuid),
              );
              setTargetTerm(term);
              setMessage(t("Suggested courses added.", "推荐课程已加入。"));
            }}
          />
        )}
        {panel === "search" &&
          activeRequirement &&
          (() => {
            const rule = plan.requirements.find(
              (r) => r.id === activeRequirement,
            );
            if (!rule) return null;
            const codes = requirementCodes(rule);
            const choices = plan.requirements.filter(
              (child) => child.parentId === rule.id,
            );
            return (
              <section className="">
                <nav
                  aria-label={t("Search path", "搜索路径")}
                  className="mb-2.5 flex min-w-0 items-baseline gap-2 text-meta"
                >
                  <button
                    className="inline-flex min-h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-border bg-transparent p-[4px_0] text-meta whitespace-nowrap text-primary transition-colors [border:0] [transition:background-color_0.16s,_box-shadow_0.16s] hover:bg-[var(--subtle-surface)] hover:[background:var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-[0.55] [@media_(prefers-reduced-motion:_reduce)]:[transition:none]"
                    type="button"
                    onClick={() => {
                      setActiveRequirement(null);
                      setSearchQuery("");
                      setReplacing(null);
                    }}
                  >
                    {t("All courses", "全部课程搜索")}
                  </button>
                  <span aria-hidden="true">/</span>
                  <span
                    className="[&[aria-current]]:overflow-hidden [&[aria-current]]:text-ellipsis [&[aria-current]]:whitespace-nowrap"
                    aria-current="page"
                  >
                    {rule.title}
                  </span>
                </nav>
                <strong className="block text-control leading-[1.5]">
                  {rule.title}
                </strong>
                {rule.kind === "any" && choices.length ? (
                  choices.map((child) => (
                    <button
                      key={child.id}
                      className="inline-flex min-h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-border bg-transparent p-[6px_9px] text-meta text-foreground transition-colors [border-bottom:1px_solid_var(--line)] [border:1px_solid_var(--line)] [transition:background-color_0.16s,_box-shadow_0.16s] hover:bg-[var(--subtle-surface)] hover:[background:var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-[0.55] [@media_(prefers-reduced-motion:_reduce)]:[transition:none]"
                      onClick={() => setActiveRequirement(child.id)}
                    >
                      <span>{child.title}</span>
                      <Iconify iconify="lucide:plus" size={14} />
                    </button>
                  ))
                ) : codes.length ? (
                  codes.map((code) => (
                    <div
                      key={`${code.subject} ${code.number}`}
                      className="flex items-center justify-between gap-2 p-[10px_0] [border-bottom:1px_solid_var(--line)]"
                    >
                      <button
                        className="inline-flex min-h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-border bg-transparent p-[6px_9px] text-meta text-foreground transition-colors [border:1px_solid_var(--line)] [transition:background-color_0.16s,_box-shadow_0.16s] hover:bg-[var(--subtle-surface)] hover:[background:var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-[0.55] [@media_(prefers-reduced-motion:_reduce)]:[transition:none]"
                        onClick={() => inspect(code)}
                      >
                        {code.subject} {code.number}
                      </button>
                      <button
                        className="inline-flex min-h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-border bg-transparent p-[6px_9px] text-meta text-foreground transition-colors [border:1px_solid_var(--line)] [transition:background-color_0.16s,_box-shadow_0.16s] hover:bg-[var(--subtle-surface)] hover:[background:var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-[0.55] [@media_(prefers-reduced-motion:_reduce)]:[transition:none]"
                        onClick={() => void add(code)}
                      >
                        <Iconify iconify="lucide:plus" size={14} />
                        {t("Add", "添加")}
                      </button>
                    </div>
                  ))
                ) : (
                  <RequirementChoices
                    title={rule.title ?? ""}
                    relatedSubjects={[
                      ...new Set(
                        plan.requirements
                          .filter((row) => row.programId === rule.programId)
                          .flatMap(requirementCodes)
                          .map((code) => code.subject),
                      ),
                    ]}
                    locale={locale}
                    unavailable={all
                      .filter((r) =>
                        ["completed", "in-progress"].includes(r.course.status),
                      )
                      .map((r) => `${r.course.subject} ${r.course.number}`)}
                    add={(code) => void add(code)}
                    inspect={inspect}
                  />
                )}
              </section>
            );
          })()}
        {panel === "search" && !activeRequirement && (
          <PlanningSearch
            key={context.campus + "|" + context.term + "|" + searchQuery}
            locale={locale}
            initialQuery={searchQuery}
            unavailable={all
              .filter(
                (r) =>
                  r.course.status === "completed" ||
                  r.course.status === "in-progress",
              )
              .map((r) => `${r.course.subject} ${r.course.number}`)}
            requirementLabel={replacing?.course.title}
            inspect={inspect}
            add={add}
          />
        )}
      </>
      <p
        className="course-credits preview-summary-label helper-text text-meta leading-[1.6] text-muted-foreground [&:empty]:hidden"
        role="status"
        aria-live="polite"
      >
        {message}
      </p>
    </div>
  );
  const activeCourse = all.find((row) => row.course.id === dragged)?.course;
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={(args) => {
        const hits = pointerWithin(args);
        return args.pointerCoordinates ? hits : closestCenter(args);
      }}
      onDragStart={({ active }) => setDragged(String(active.id))}
      onDragCancel={() => setDragged(null)}
      onDragEnd={({ active, over }) => {
        setDragged(null);
        if (over) move(String(active.id), String(over.id));
        trackUmamiEvent("planning_drag", {
          area: "planning_board",
          status: over ? "dropped" : "cancelled",
          path: "/planning",
        });
      }}
    >
      <LayoutGroup>
        <section
          className="min-w-0"
          data-analytics-area="planning_board"
          aria-label={t("Semester planner", "学期规划看板")}
        >
          <div className="mb-4.5 flex items-center justify-between gap-3.5 max-[600px]:items-start">
            <div>
              <h2 className="m-[0_0_6px] text-section-title font-semibold tracking-[-0.025em] max-[600px]:text-section-title">
                {t("Your semester plan", "我的学期规划")}
              </h2>
            </div>
            <button
              className="ui-components-planning-semester-board-primary inline-flex min-h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-border bg-transparent p-[6px_9px] text-meta text-foreground transition-colors [border:1px_solid_var(--line)] [transition:background-color_0.16s,_box-shadow_0.16s] hover:bg-[var(--subtle-surface)] hover:[background:var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-[0.55] [@media_(prefers-reduced-motion:_reduce)]:[transition:none]"
              onClick={() => {
                setSelected(null);
                setReplacing(null);
                setSearchQuery("");
                setActiveRequirement(null);
                setPanel("search");
                setDrawer(true);
              }}
            >
              <Iconify iconify="lucide:plus" size={17} />
              {t("Add courses", "添加课程")}
            </button>
          </div>
          <div className="grid grid-cols-[minmax(0,_1fr)_minmax(330px,_30%)] items-start gap-6 max-[1050px]:grid-cols-[minmax(0,_1fr)]">
            <div className="min-w-0">
              <div className="mb-5 flex items-center gap-2">
                <label className="flex min-w-0 [flex:1] items-center gap-2 rounded-[8px] bg-card p-[0_12px] text-muted-foreground [border:1px_solid_var(--line)] [&:focus-within]:border-primary [&:focus-within]:[box-shadow:0_0_0_2px_color-mix(in_srgb,_var(--primary)_15%,_transparent)]">
                  <Search size={16} />
                  <SearchField
                    className="w-full min-w-0 bg-transparent p-[10px_0] text-control text-foreground [outline:0] [border:0] focus-visible:outline-none!"
                    aria-label={t("Filter planned courses", "筛选已规划课程")}
                    placeholder={t("Find in my plan", "在规划中查找")}
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                  />
                </label>
                <button
                  className="ui-components-planning-semester-board-mobileTools inline-flex min-h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-border bg-transparent p-[6px_9px] text-meta text-foreground transition-colors [border:1px_solid_var(--line)] [transition:background-color_0.16s,_box-shadow_0.16s] hover:bg-[var(--subtle-surface)] hover:[background:var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-[0.55] max-[1050px]:inline-flex [@media_(prefers-reduced-motion:_reduce)]:[transition:none]"
                  onClick={() => {
                    setSelected(null);
                    setPanel("requirements");
                    setDrawer(true);
                  }}
                >
                  <GitBranch size={16} />
                  {t("Requirements", "学业要求")}
                </button>
              </div>
              {!all.length && (
                <div className="mb-5 rounded-[10px] p-7.5 text-center [border:1px_dashed_var(--line)]">
                  <Iconify
                    className="m-auto text-muted-foreground"
                    iconify="lucide:calendar-days"
                    size={28}
                  />
                  <h3 className="m-[12px_0_8px] text-card-title">
                    {t("Start with your BDP plan", "从 BDP 规划开始")}
                  </h3>
                  <p className="text-control text-muted-foreground">
                    {t(
                      "Import your courses or search to build your first semester.",
                      "导入已有课程，或通过搜索安排第一个学期。",
                    )}
                  </p>
                  <button
                    className="inline-flex min-h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-border bg-transparent p-[6px_9px] text-meta text-foreground transition-colors [border:1px_solid_var(--line)] [transition:background-color_0.16s,_box-shadow_0.16s] hover:bg-[var(--subtle-surface)] hover:[background:var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-[0.55] [@media_(prefers-reduced-motion:_reduce)]:[transition:none]"
                    onClick={onReview}
                  >
                    {t("Import PDFs", "导入 PDF")}
                    <Iconify
                      className="m-auto text-muted-foreground"
                      iconify="lucide:arrow-right"
                      size={15}
                    />
                  </button>
                </div>
              )}
              <div className="grid gap-7">
                <PendingRequirements
                  plan={plan}
                  locale={locale}
                  choose={chooseRequirement}
                />
                {yearGroups.map(({ year, terms: yearTerms }) => (
                  <section className="grid min-w-0 gap-4" key={year}>
                    <header className="mb-3 flex items-center gap-3">
                      <h3 className="m-0 text-card-title font-semibold">
                        {year
                          ? `${year} – ${year + 1}`
                          : t("To arrange", "待安排")}
                      </h3>
                      <span className="text-meta text-muted-foreground">
                        {rows.filter((r) => yearTerms.includes(r.term)).length}{" "}
                        {t("courses", "门课程")}
                      </span>
                    </header>
                    <div className="grid grid-cols-[repeat(2,_minmax(0,_1fr))] items-start gap-3.5 max-[600px]:grid-cols-[1fr] min-[1500px]:grid-cols-[repeat(3,_minmax(0,_1fr))]">
                      {yearTerms.map((term) => {
                        const group = rows.filter((r) => r.term === term);
                        const ranges = new Map<string, Set<string>>();
                        group.forEach((r, index) => {
                          if (
                            ["withdrawn", "dropped", "failed"].includes(
                              r.course.status,
                            )
                          )
                            return;
                          const code =
                            r.course.subject && r.course.number
                              ? `${r.course.subject} ${r.course.number}`
                              : `placeholder-${index}`;
                          const range = planningCredits(
                            r.course,
                            details[
                              catalogKey({
                                subject: r.course.subject ?? "",
                                number: r.course.number ?? "",
                                term: context.term,
                                campus: semesterCampus(plan, term),
                              })
                            ],
                          ).range;
                          const values = ranges.get(code) ?? new Set<string>();
                          values.add(JSON.stringify(range));
                          ranges.set(code, values);
                        });
                        let min = 0,
                          max = 0,
                          pending = 0;
                        for (const values of ranges.values()) {
                          const range =
                            values.size === 1
                              ? (JSON.parse([...values][0]) as {
                                  min: number;
                                  max: number;
                                } | null)
                              : null;
                          if (range) {
                            min += range.min;
                            max += range.max;
                          } else pending++;
                        }
                        const original = plan.semesters.find(
                          (s) =>
                            s.term?.replace(/ /g, "") === term &&
                            plan.documents.some(
                              (d) =>
                                d.id === s.documentId &&
                                d.source === "student-plan",
                            ),
                        );
                        return (
                          <TermColumn
                            key={term}
                            term={term}
                            className="min-w-0 [scroll-margin-top:var(--planning-tools-offset,_96px)] rounded-[10px] p-3.5 [background:var(--subtle-surface)] [border:1px_solid_var(--line)] [transition:background-color_0.18s,_box-shadow_0.18s] max-[600px]:p-3 [&[data-drop-target='true']]:[box-shadow:inset_0_0_0_2px_var(--primary)] [&[data-drop-target='true']]:[background:color-mix(in_srgb,_var(--primary)_8%,_var(--surface))] [@media_(prefers-reduced-motion:_reduce)]:[transition:none]"
                            data-selected={targetTerm === term}
                            data-unassigned={term === "unassigned"}
                            aria-label={semesterLabel(term, locale)}
                          >
                            <header className="mb-2.5 flex justify-between gap-2">
                              <div>
                                <h3 className="m-0 text-card-title font-semibold">
                                  {semesterLabel(term, locale)}
                                </h3>
                                <p className="m-[4px_0_0] text-meta text-muted-foreground">
                                  {group.length} {t("courses", "门课程")}
                                </p>
                              </div>
                              <span
                                className="text-right text-card-title leading-[1.15] tabular-nums [&[data-over='true']]:[color:#b86716]"
                                data-over={min > ceiling}
                              >
                                {creditLabel({ min, max })}
                                <small className="mt-[3px] block text-meta text-muted-foreground">
                                  {pending
                                    ? t("known credits", "已知学分")
                                    : t("credits", "学分")}
                                </small>
                              </span>
                            </header>
                            <div
                              className="m-[0_0_12px] h-[3px] overflow-hidden rounded-[6px] bg-border"
                              aria-hidden="true"
                            >
                              <span
                                className="block h-full [background:color-mix(in_srgb,_var(--primary)_65%,_var(--line))] [&[data-over=true]]:[background:#c78332]"
                                style={{
                                  width: `${Math.min(100, (min / Math.max(1, ceiling)) * 100)}%`,
                                }}
                                data-over={min > ceiling}
                              />
                            </div>

                            <PlanningCatalogProvider
                              campus={semesterCampus(plan, term)}
                              term={context.term}
                            >
                              <div className="grid gap-2">
                                <SemesterGroups
                                  plan={plan}
                                  term={term}
                                  terms={terms}
                                  locale={locale}
                                  choose={chooseRequirement}
                                  update={update}
                                />
                                {group.map((row, i) => (
                                  <CourseCard
                                    key={row.course.id ?? i}
                                    row={row}
                                    locale={locale}
                                    terms={terms}
                                    move={move}
                                    inspect={(code) => {
                                      if (term !== "unassigned")
                                        setTargetTerm(term);
                                      inspect(code);
                                    }}
                                    loaded={loaded}
                                    remove={remove}
                                    choose={choose}
                                    annotate={(id, status) =>
                                      update((p) =>
                                        setCourseUserStatus(p, id, status),
                                      )
                                    }
                                  />
                                ))}
                                {!group.length && (
                                  <div className="course-credits preview-summary-label helper-text p-[24px_10px] text-center text-meta text-muted-foreground">
                                    {t("Drop courses here", "拖入课程到此学期")}
                                  </div>
                                )}
                              </div>
                            </PlanningCatalogProvider>

                            {term !== "unassigned" && (
                              <div className="ui-components-planning-semester-board-termOptions mb-2.5 flex items-center justify-between gap-2 rounded-[7px] bg-card p-0 text-primary [background:color-mix(in_srgb,_var(--primary)_6%,_var(--surface))] [border:1px_solid_color-mix(in_srgb,_var(--primary)_25%,_var(--line))]">
                                <Iconify
                                  className="ml-2.5 shrink-0"
                                  iconify="lucide:map-pin"
                                  size={15}
                                  aria-hidden="true"
                                />
                                <ChoiceSelect
                                  className="inline-flex min-h-[27px] max-w-42.5 [flex:1] cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border-transparent bg-transparent p-[3px_7px] text-left text-meta text-muted-foreground [border:1px_solid_var(--line)] [transition:background-color_0.16s,_box-shadow_0.16s] hover:[background:var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-[0.55] [@media_(prefers-reduced-motion:_reduce)]:[transition:none]"
                                  aria-label={`${semesterLabel(term, locale)} ${t("campus", "校区")}`}
                                  value={semesterCampus(plan, term)}
                                  onValueChange={(campus) =>
                                    update((p) => ({
                                      ...p,
                                      schedule: {
                                        ...p.schedule,
                                        campuses: {
                                          ...p.schedule.campuses,
                                          [term]: campus as "COL",
                                        },
                                      },
                                    }))
                                  }
                                  valueClassName="flex-1 text-left"
                                >
                                  {planningCampuses.map(([value, label]) => (
                                    <option key={value} value={value}>
                                      {label}
                                    </option>
                                  ))}
                                </ChoiceSelect>
                                {term.startsWith("Summer") &&
                                  !all.some((r) => r.term === term) && (
                                    <button
                                      className="inline-flex min-h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-border bg-transparent p-[6px_9px] text-meta text-foreground transition-colors [border:1px_solid_var(--line)] [transition:background-color_0.16s,_box-shadow_0.16s] hover:bg-[var(--subtle-surface)] hover:[background:var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-[0.55] [@media_(prefers-reduced-motion:_reduce)]:[transition:none]"
                                      aria-label={t(
                                        "Remove empty summer",
                                        "收起空夏季",
                                      )}
                                      onClick={() => {
                                        update((p) =>
                                          removeEmptySemester(p, term),
                                        );
                                        if (targetTerm === term)
                                          setTargetTerm(
                                            `Spring${term.slice(-4)}`,
                                          );
                                      }}
                                    >
                                      <Iconify iconify="lucide:x" size={14} />
                                    </button>
                                  )}
                              </div>
                            )}
                            {term !== "unassigned" && (
                              <button
                                className="ui-components-planning-semester-board-simulate filter-match-count mb-3 inline-flex min-h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-border bg-transparent p-[6px_9px] text-meta text-foreground transition-colors [background:var(--subtle-surface)] [border:1px_solid_var(--line)] [transition:background-color_0.16s,_box-shadow_0.16s] hover:bg-[var(--subtle-surface)] hover:[background:var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-[0.55] [&:hover]:text-primary [&:hover]:[background:color-mix(in_srgb,_var(--primary)_10%,_var(--surface))] [@media_(prefers-reduced-motion:_reduce)]:[transition:none]"
                                onClick={() => setSimulationTerm(term)}
                              >
                                <Iconify
                                  iconify="lucide:calendar-clock"
                                  size={14}
                                />
                                {t("Simulate schedule", "模拟排课")}
                              </button>
                            )}
                            {term !== "unassigned"
                              ? onTermActions?.(term)
                              : null}
                            {pending > 0 &&
                              original?.reportedCredits != null && (
                                <small className="course-credits preview-summary-label helper-text mb-2 block text-meta leading-[1.6] text-muted-foreground">
                                  {t("BDP export total", "BDP 导出时合计")} ·{" "}
                                  {original.reportedCredits}{" "}
                                  {t("credits", "学分")}
                                </small>
                              )}
                            {pending > 0 && (
                              <small className="course-credits preview-summary-label helper-text mb-2 block text-meta leading-[1.6] text-muted-foreground">
                                {pending}{" "}
                                {t("credit values pending", "项学分待补充")}
                              </small>
                            )}
                            {min > ceiling && (
                              <small className="course-credits preview-summary-label helper-text mb-2 block text-meta leading-[1.6] text-muted-foreground">
                                {t(
                                  "Above your credit ceiling",
                                  "超过你的学分上限",
                                )}
                              </small>
                            )}
                            {term !== "unassigned" && (
                              <button
                                className="mt-[9px] inline-flex min-h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-border bg-transparent p-[6px_9px] text-meta text-foreground transition-colors [border:1px_solid_var(--line)] [transition:background-color_0.16s,_box-shadow_0.16s] hover:bg-[var(--subtle-surface)] hover:[background:var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-[0.55] [@media_(prefers-reduced-motion:_reduce)]:[transition:none]"
                                onClick={() => {
                                  if (term !== "unassigned")
                                    setTargetTerm(term);
                                  setSelected(null);
                                  setPanel("search");
                                  setReplacing(null);
                                  setSearchQuery("");
                                  setActiveRequirement(null);
                                  setDrawer(true);
                                }}
                              >
                                <Iconify iconify="lucide:plus" size={15} />
                                {t("Add a course", "添加课程")}
                              </button>
                            )}
                          </TermColumn>
                        );
                      })}
                      {!!year && !yearTerms.includes(`Summer${year + 1}`) && (
                        <button
                          className="ui-components-planning-semester-board-summer col-[1/-1] inline-flex min-h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-border bg-transparent p-[6px_9px] text-meta text-foreground transition-colors [border:1px_solid_var(--line)] [transition:background-color_0.16s,_box-shadow_0.16s] hover:bg-[var(--subtle-surface)] hover:[background:var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-[0.55] min-[1500px]:col-[auto] min-[1500px]:min-h-25 [@media_(prefers-reduced-motion:_reduce)]:[transition:none]"
                          disabled={terms.length >= 24}
                          onClick={() => {
                            const term = `Summer${year + 1}`;
                            update((p) => ({
                              ...p,
                              schedule: {
                                ...p.schedule,
                                terms: [
                                  ...new Set([...p.schedule.terms, term]),
                                ],
                              },
                            }));
                            setTargetTerm(term);
                            setPanel("search");
                            setSelected(null);
                            setReplacing(null);
                            setSearchQuery("");
                            setActiveRequirement(null);
                            setDrawer(true);
                          }}
                        >
                          + {semesterLabel(`Summer${year + 1}`, locale)}
                        </button>
                      )}
                    </div>
                  </section>
                ))}
              </div>
              <button
                className="m-[18px_0] inline-flex min-h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-border bg-transparent p-[6px_9px] text-meta text-foreground transition-colors [border:1px_solid_var(--line)] [transition:background-color_0.16s,_box-shadow_0.16s] hover:bg-[var(--subtle-surface)] hover:[background:var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-[0.55] [@media_(prefers-reduced-motion:_reduce)]:[transition:none]"
                disabled={terms.length >= 22}
                onClick={() => {
                  const year = academicYears.at(-1)! + 1;
                  update((p) => ({
                    ...p,
                    schedule: {
                      ...p.schedule,
                      terms: [
                        ...new Set([
                          ...p.schedule.terms,
                          ...terms,
                          `Autumn${year}`,
                          `Spring${year + 1}`,
                        ]),
                      ],
                    },
                  }));
                }}
              >
                {t("+ Add academic year", "+ 添加学年")}
              </button>
              {(["transfer", "exam"] as const).map(
                (origin) =>
                  rows.some(
                    (r) =>
                      r.term === "credit" && r.semester.creditOrigin === origin,
                  ) && (
                    <details
                      key={origin}
                      className="m-[12px_0] p-[14px_0_0] [border-top:1px_solid_var(--line)]"
                    >
                      <summary className="cursor-pointer text-control font-semibold">
                        {origin === "transfer"
                          ? t("Transfer credits", "转学学分")
                          : t("Exam credits", "考试学分")}{" "}
                        ·{" "}
                        {
                          rows.filter(
                            (r) =>
                              r.term === "credit" &&
                              r.semester.creditOrigin === origin,
                          ).length
                        }
                      </summary>
                      <div className="mt-3 grid grid-cols-[repeat(3,_minmax(0,_1fr))] gap-2 max-[600px]:grid-cols-[repeat(2,_minmax(0,_1fr))]">
                        {rows
                          .filter(
                            (r) =>
                              r.term === "credit" &&
                              r.semester.creditOrigin === origin,
                          )
                          .map((row, i) => (
                            <CourseCard
                              compact
                              key={row.course.id ?? i}
                              row={row}
                              locale={locale}
                              terms={terms}
                              move={move}
                              inspect={inspect}
                              loaded={loaded}
                              remove={remove}
                              choose={choose}
                              annotate={(id, status) =>
                                update((p) =>
                                  setCourseUserStatus(p, id, status),
                                )
                              }
                            />
                          ))}
                      </div>
                    </details>
                  ),
              )}
              <p className="course-credits preview-summary-label helper-text text-meta leading-[1.6] text-muted-foreground">
                {t(
                  "Credit totals are planning estimates from the selected catalog. Imported records retain their original credit values.",
                  "学分汇总采用所选目录的规划估算。原始导入记录保留其学分值。",
                )}
              </p>
              <p
                role="status"
                aria-live="polite"
                className="course-credits preview-summary-label helper-text text-meta leading-[1.6] text-muted-foreground [&:empty]:hidden"
              >
                {message}
              </p>
            </div>
            <WorkspaceDialog
              closeOnly
              guard={false}
              wide
              open={simulationTerm !== null}
              onOpenChange={(open) => {
                if (!open) setSimulationTerm(null);
              }}
              title={t("Schedule simulation", "模拟排课")}
              description={t(
                "Sections, time preferences and conflicts",
                "班次、时间偏好与冲突",
              )}
              closeLabel={t("Close", "关闭")}
            >
              {simulationTerm && (
                <SemesterSimulation
                  key={simulationTerm}
                  plan={plan}
                  term={simulationTerm}
                  locale={locale}
                  update={update}
                  persist={persist}
                />
              )}
            </WorkspaceDialog>
            <WorkspaceDialog
              wide
              closeOnly
              guard={false}
              open={selected !== null}
              onOpenChange={(open) => {
                if (!open) setSelected(null);
              }}
              title={t("Course details", "课程详情")}
              description={semesterLabel(targetTerm, locale)}
              closeLabel={t("Close", "关闭")}
            >
              <PlanningCatalogProvider
                campus={semesterCampus(plan, targetTerm)}
                term={context.term}
              >
                {selected && (
                  <CourseInspector
                    code={selected}
                    plan={plan}
                    locale={locale}
                    back={() => setSelected(null)}
                    add={add}
                    inspect={inspect}
                  />
                )}
              </PlanningCatalogProvider>
            </WorkspaceDialog>
            {narrow ? (
              <WorkspaceDialog
                closeOnly
                wide
                open={drawer && !selected}
                onOpenChange={setDrawer}
                title={t("Course planning", "选课与要求")}
                description={semesterLabel(targetTerm, locale)}
                closeLabel={t("Close", "关闭")}
                guard={false}
              >
                <PlanningCatalogProvider
                  campus={semesterCampus(plan, targetTerm)}
                  term={context.term}
                >
                  {assistant}
                </PlanningCatalogProvider>
              </WorkspaceDialog>
            ) : (
              <aside
                className="sticky top-[var(--planning-tools-offset,_96px)] max-h-[calc(100dvh_-_100px)] overflow-y-auto [overscroll-behavior:contain] rounded-[10px] bg-card [border:1px_solid_var(--line)]"
                aria-label={t("Course planning tools", "选课辅助工具")}
              >
                <PlanningCatalogProvider
                  campus={semesterCampus(plan, targetTerm)}
                  term={context.term}
                >
                  {assistant}
                </PlanningCatalogProvider>
              </aside>
            )}
          </div>
        </section>
        <DragOverlay
          dropAnimation={
            reducedMotion
              ? null
              : { duration: 260, easing: "cubic-bezier(.2,.8,.2,1.15)" }
          }
        >
          {activeCourse && (
            <div className="grid [transform:rotate(1.5deg)] gap-[5px] rounded-[9px] bg-card p-3.5 text-control text-foreground [box-shadow:0_16px_35px_#00000026] [border:1px_solid_var(--line)] [@media_(prefers-reduced-motion:_reduce)]:[transform:none]">
              <strong>
                {activeCourse.subject} {activeCourse.number}
              </strong>
              <span className="text-meta text-muted-foreground">
                {activeCourse.title}
              </span>
            </div>
          )}
        </DragOverlay>
      </LayoutGroup>
    </DndContext>
  );
}
function TermColumn({
  term,
  children,
  ...props
}: React.ComponentProps<"section"> & {
  term: string;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: term });
  return (
    <section {...props} ref={setNodeRef} data-drop-target={isOver}>
      {children}
    </section>
  );
}

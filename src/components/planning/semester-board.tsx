"use client";
import { PlanAction } from "./plan-action";
import { TransferButton } from "./plan-transfer";
import type { TransferScope } from "@/lib/planning/plan-transfer";
import { SemesterHeading, SemesterLine } from "./semester-lines";
import { displayGpa, type GpaTerm } from "@/lib/gpa/calculation";
import { assignmentCareer } from "@/lib/planning/reference-model";
import { BoardCampus, ReviewCampuses } from "./semester-campus";
import { CampusLabel } from "@/components/ui/campus-label";
import { PlanningAssistantFrame } from "./planning-assistant-frame";
import { cn } from "@/lib/utils";
import { SearchField } from "@/components/ui/search-field";
import { createLocalTextIndex } from "@/lib/search/local-text";
import { useActionNotice } from "@/hooks/use-action-notice";
import { trackUmamiEvent } from "@/components/analytics/umami-analytics";
import { Button } from "@/components/ui/button";
import { ChoiceSelect } from "@/components/ui/choice-select";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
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
import { CourseResult, SemesterResults } from "./course-results";
import {
  fillResultHours,
  setCourseResults,
  type ResultChange,
} from "@/lib/planning/record-results";
import { CourseStatus } from "./course-status";
import { CatalogTermSelect } from "./catalog-term";
import dynamic from "next/dynamic";
import { Iconify, Search, GitBranch } from "@/components/ui/icons";
import { academicYear, type Plan } from "@/lib/planning/model";
import { addAcademicYear, boardTerms } from "@/lib/planning/year-management";
import { RemoveYear, RemovedYears } from "./year-management";
import {
  sectionRosters,
  timetableUrl,
  sectionOptions,
  type SectionPlan,
} from "@/lib/planning/section-links";
import { TimetableSection, type SectionLink } from "./timetable-section";
import { setCourseUserStatus } from "@/lib/planning/course-status";
import {
  catalogKey,
  pathwayReference,
  planningCredits,
  creditLabel,
  fixedCatalogCredits,
  assignmentLookup,
  matchesOffering,
  type CourseLookup,
  type PlanningCourseDetail,
} from "@/lib/planning/course-catalog";
import {
  boardCourses,
  canHideUnassigned,
  setUnassignedHidden,
  unassignedVisibility,
  addPlanningCourse,
  semesterLabel,
  nextSemester,
  currentSemester,
  type BoardCourse,
  plannedPlacement,
  semesterCampus,
  removeEmptySemester,
} from "@/lib/planning/workspace";
import { courseCampus, placeCourse } from "@/lib/planning/schedule";
import {
  sessionSectionsForTerm,
  semesterCatalogCode,
} from "@/lib/planning/simulation";
import { applyRecommendationBundle } from "@/lib/planning/recommendation";
import { browserUuid } from "@/lib/uuid";
import { text, type Locale } from "@/lib/i18n";
import { PlanningDialog } from "./planning-surface";
import {
  PlanningCatalogProvider,
  usePlanningCourse,
  usePlanningCatalog,
} from "./course-catalog";
import { CourseInspector, useCourseInspection } from "./course-inspector";
import { PendingRequirements, SemesterGroups } from "./course-groups";
import { RequirementChoices } from "./requirement-choices";
import {
  assignRequirement,
  requirementCoverage,
  refreshAssignment,
  unlinkReference,
} from "@/lib/planning/groups";
import { confirmedPaths } from "@/lib/planning/reference-coverage";
import { parseCampus } from "@/lib/planning/reference-placement";
import {
  RequirementLinks,
  type RequirementLink,
  type ReviewLink,
} from "./requirement-links";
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
function boardTerm(term: string) {
  return term === "unassigned" || term === "credit"
    ? ""
    : semesterCatalogCode(term.replace(/ /g, ""));
}
type Level = Pick<CourseLookup, "career" | "campuses">;
function boardCredits(
  row: BoardCourse,
  campus: string,
  levels: Level[] = [],
  detail?: PlanningCourseDetail,
) {
  const { course, term } = row;
  if (
    course.kind !== "course" ||
    (course.status !== "planned" &&
      !(
        course.personalResult &&
        !row.result?.recorded &&
        course.credits === null
      )) ||
    term === "credit"
  )
    return planningCredits(course);
  const query = {
    subject: course.subject ?? "",
    number: course.number ?? "",
    term: boardTerm(term),
    campus,
  };
  const exact =
    detail &&
    matchesOffering(query, detail.course) &&
    levels.every((level) =>
      matchesOffering({ ...query, ...level }, detail.course),
    );
  // The credit estimate from a different placement must not follow a moved course.
  const hours = !exact ? pathwayReference(course, term, campus) : null;
  if (hours !== null)
    return {
      range: { min: hours, max: hours },
      source: "reference" as const,
    };
  return planningCredits(
    { ...course, credits: null },
    exact ? detail : undefined,
  );
}
function SemesterCourse({
  plan,
  ...props
}: React.ComponentProps<typeof CourseCard> & { plan: Plan }) {
  const { row } = props;
  const campus =
    props.sectionLink?.seat.campus ?? courseCampus(plan, row.course, row.term);
  if (campus === semesterCampus(plan, row.term))
    return <CourseCard {...props} />;
  return (
    <PlanningCatalogProvider campus={campus} term={boardTerm(row.term)}>
      <CourseCard {...props} secondary={semesterCampus(plan, row.term)} />
    </PlanningCatalogProvider>
  );
}
function CourseCard({
  sectionLink,
  levels,
  reviewLink,
  row,
  locale,
  terms,
  move,
  inspect,
  loaded,
  remove,
  hideUnassigned,
  choose,
  applyResults,
  annotate,
  compact = false,
  secondary,
}: {
  row: BoardCourse;
  sectionLink?: SectionLink;
  levels?: RequirementLink[];
  reviewLink?: ReviewLink;
  locale: Locale;
  terms: string[];
  move: (id: string, term: string) => void;
  inspect: (code: { subject: string; number: string }) => void;
  loaded: (key: string, detail: PlanningCourseDetail) => void;
  compact?: boolean;
  secondary?: ReturnType<typeof semesterCampus>;
  remove: (id: string) => void;
  hideUnassigned?: () => void;
  choose: (row: BoardCourse) => void;
  applyResults?: (edits: ResultChange[]) => void;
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
  const credits = boardCredits(row, context.campus, levels, lookup.detail);
  const options =
    sectionLink && sectionOptions(sectionLink.seat, lookup.detail?.course);
  const sessionSections = options?.selected.size
    ? [...options.selected]
    : sessionSectionsForTerm(lookup.detail?.course, row.term, c.section);
  const sessionNames = [
    ...new Set(
      sessionSections.map((section) => section.session).filter(Boolean),
    ),
  ];
  const rawSession = c.session
    ? `Session ${c.session}`
    : sessionNames.length === 1
      ? sessionNames[0]
      : sessionNames.length > 1
        ? t("Multiple sessions", "多个可选 Session")
        : null;
  const sessionLabel = /^Regular(?: Academic Term)?$/i.test(rawSession ?? "")
    ? t("Regular", "常规学期")
    : rawSession;
  const sessionDates = sessionSections
    .map(
      (section) =>
        `${section.session}: ${section.meetings.map((meeting) => [meeting.startDate?.slice(0, 10), meeting.endDate?.slice(0, 10)].filter(Boolean).join(" — ")).join(" · ")}`,
    )
    .join("\n");
  const locked =
    ["withdrawn", "dropped", "failed"].includes(c.status) ||
    !!c.personalResult ||
    !!c.bdpGrade ||
    !!row.result?.conflict ||
    row.protectedRecord ||
    c.status === "completed" ||
    c.status === "in-progress" ||
    row.term === "credit" ||
    !c.id;
  const editableStatus =
    c.id &&
    c.kind === "course" &&
    !c.personalResult &&
    !c.bdpGrade &&
    !row.result?.conflict;
  const label = c.title ?? [c.subject, c.number].filter(Boolean).join(" ");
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
        "ui-components-planning-semester-board-card @container/course min-w-0 scroll-mt-[var(--planning-tools-offset,96px)] scroll-mb-28 border-b border-slate-200/90 px-1 py-3 last:border-b-0 focus-within:bg-slate-50 hover:bg-slate-50/80 data-[dragging=true]:opacity-25 data-[placeholder=true]:bg-amber-50/50",
        compact &&
          "rounded-xl border border-slate-200 bg-white px-3 last:border-b",
      )}
      tabIndex={-1}
      data-planned-id={c.id}
      data-course-campus={context.campus}
      data-status={c.status}
      data-dragging={isDragging}
      data-placeholder={c.kind === "placeholder"}
    >
      <SemesterLine
        subject={c.kind === "placeholder" ? null : c.subject}
        code={
          <button
            className="ui-components-planning-semester-board-courseCode -my-1.5 inline-flex min-h-8 min-w-0 cursor-pointer items-center gap-1 rounded-md text-left font-semibold wrap-anywhere hover:text-primary disabled:cursor-default"
            disabled={c.kind !== "placeholder" && (!c.subject || !c.number)}
            onClick={() =>
              c.kind === "placeholder"
                ? choose(row)
                : inspect({ subject: c.subject!, number: c.number! })
            }
          >
            <span>
              {c.kind === "placeholder"
                ? c.subject
                  ? `${c.subject} ${c.number}`
                  : (c.title ?? t("Requirement placeholder", "学业要求占位符"))
                : `${c.subject} ${c.number}`}
            </span>
            {c.kind !== "placeholder" && (
              <Iconify
                iconify="lucide:info"
                size={13}
                className="shrink-0 text-slate-400"
                aria-hidden="true"
              />
            )}
          </button>
        }
        actions={
          !locked &&
          !compact && (
            <button
              className="ui-components-planning-semester-board-dragHandle -my-2 inline-flex size-9 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-slate-500 hover:bg-accent hover:text-foreground active:cursor-grabbing"
              ref={setActivatorNodeRef}
              {...listeners}
              {...attributes}
              aria-label={[t("Drag", "拖动"), c.subject, c.number ?? c.title]
                .filter(Boolean)
                .join(" ")}
            >
              <Iconify iconify="lucide:grip-vertical" size={17} />
            </button>
          )
        }
        credits={
          <span
            title={
              credits.source === "catalog"
                ? t("Catalog credits", "目录学分")
                : credits.source === "reference"
                  ? t("Plan estimate", "规划参考")
                  : credits.source === "record"
                    ? c.personalResult && !row.result?.recorded
                      ? t("Personal result", "手动结课记录")
                      : t("Imported record", "导入记录")
                    : t("Credits unconfirmed", "学分待核验")
            }
          >
            {c.status === "failed" ||
            c.userStatus === "withdrawn-w" ||
            c.userStatus === "dropped-no-w" ||
            c.status === "withdrawn" ||
            c.status === "dropped" ? (
              t("No credit", "不计学分")
            ) : (
              <>
                {creditLabel(credits.range) ||
                  (lookup.status === "loading" ? "…" : "—")}
                {credits.range ? " " + t("cr", "学分") : ""}
              </>
            )}
          </span>
        }
        title={
          c.kind !== "placeholder" &&
          (lookup.detail?.course.title ??
            c.title ??
            (lookup.status === "loading"
              ? t("Loading course details…", "正在查询课程详情…")
              : t("Open course details", "查看课程详情")))
        }
        meta={
          (secondary ||
            (!sectionLink && c.section) ||
            sessionLabel ||
            credits.source === "reference") && (
            <>
              {credits.source === "reference" && (
                <span>{t("Plan estimate", "规划参考")}</span>
              )}
              {secondary && (
                <span className="inline-flex items-center gap-1">
                  {t("Cross-campus", "跨校修读")}
                  <CampusLabel value={context.campus} locale={locale} />
                </span>
              )}
              {!sectionLink && c.section && (
                <span className="whitespace-nowrap">
                  {t("Section", "班次")} {c.section}
                </span>
              )}
              {sessionLabel && (
                <span
                  className="max-w-full text-pretty wrap-anywhere"
                  title={sessionDates || rawSession || undefined}
                >
                  {sessionLabel}
                </span>
              )}
            </>
          )
        }
      />
      {!compact && sectionLink && (
        <TimetableSection
          link={sectionLink}
          options={options ?? null}
          locale={locale}
          loading={lookup.status === "loading"}
        />
      )}
      {c.status === "planned" &&
        !c.userStatus &&
        c.studySuggestion?.term === row.term && (
          <span className="mt-1 inline-flex rounded-md bg-[#eef3fb] px-1.5 py-0.5 text-meta font-medium text-[#315984]">
            {c.studySuggestion.kind === "season"
              ? t("Forecast · check when published", "预估 · 开课后核对")
              : c.studySuggestion.kind === "elective"
                ? t("Suggested elective", "选修建议")
                : t("Check eligibility", "适用条件待确认")}
          </span>
        )}
      {!compact && levels && reviewLink && (
        <RequirementLinks
          row={row}
          links={levels}
          review={(id, decision) =>
            reviewLink(
              id,
              secondary && decision.action === "check"
                ? {
                    ...decision,
                    proof: { ...decision.proof, homeCampus: secondary },
                  }
                : decision,
            )
          }
          locale={locale}
          campus={parseCampus(context.campus)}
          hours={
            c.draftCampus?.campus !== "COL" &&
            credits.source === "catalog" &&
            credits.range &&
            credits.range.min === credits.range.max
              ? credits.range.min
              : null
          }
        />
      )}
      {c.kind === "placeholder" && (
        <button
          className="ui-components-planning-semester-board-choosePlaceholder mt-1 inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg px-1 text-left text-meta text-amber-900 hover:bg-amber-100"
          onClick={() => choose(row)}
        >
          {t(
            "Select a course to fulfill this requirement",
            "点击选择实际课程，完成此项要求",
          )}{" "}
          <Iconify iconify="lucide:arrow-right" size={13} />
        </button>
      )}
      <div
        className={cn(
          "ui-components-planning-semester-board-cardFooter mt-1.5 flex flex-wrap items-center gap-x-1 gap-y-0.5 text-meta @max-[300px]/course:gap-x-0",
          compact && "hidden",
        )}
      >
        {(!editableStatus || c.userStatus) && (
          <CourseStatus
            manual={!!c.personalResult && !row.result?.recorded}
            status={c.kind === "placeholder" ? "placeholder" : c.status}
            locale={locale}
          />
        )}
        {c.repeated && <CourseStatus status="repeated" locale={locale} />}
        {editableStatus ? (
          <ChoiceSelect
            className="cursor-pointer gap-1 border-transparent bg-transparent px-0.5 py-0.5 text-meta font-medium text-slate-600 hover:bg-slate-100 data-[size=default]:min-h-9 max-sm:px-0.5 @max-[300px]/course:[&_[data-status]_svg]:hidden"
            renderOption={(value) =>
              value === "source" ? (
                <CourseStatus status={c.status} locale={locale} />
              ) : (
                <CourseStatus
                  status={value as NonNullable<typeof c.userStatus>}
                  locale={locale}
                  manual
                />
              )
            }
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
          >
            <option value="source">{t("Set status", "设置状态")}</option>
            <option value="registered">{t("Registered", "已注册")}</option>
            <option value="dropped-no-w">
              {t("Dropped · no W", "退课 · 无 W")}
            </option>
            <option value="withdrawn-w">
              {t("Withdrawn · W", "退课 · 有 W")}
            </option>
          </ChoiceSelect>
        ) : null}
        {!compact && applyResults && (
          <CourseResult row={row} locale={locale} apply={applyResults} />
        )}
        {row.protectedRecord && c.status === "planned" && (
          <span>{t("Recorded in another source", "其他来源已有修读记录")}</span>
        )}
        {hideUnassigned && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="ms-auto h-8 gap-1 text-meta text-muted-foreground has-[>svg]:px-1.5"
            title={t(
              "Hide from To arrange and keep the source record",
              "从待安排隐藏，保留导入记录",
            )}
            aria-label={[
              t("Hide from To arrange", "从待安排隐藏"),
              c.subject,
              c.number,
            ].join(" ")}
            onClick={hideUnassigned}
          >
            <Iconify iconify="lucide:eye-off" size={14} />
            {t("Hide", "隐藏")}
          </Button>
        )}
        {!locked && (
          <div className="ms-auto flex min-w-0 items-center gap-1 @max-[300px]/course:gap-0">
            <ChoiceSelect
              className="w-fit max-w-full cursor-pointer gap-1 border-slate-200 bg-white px-1.5 py-0.5 text-meta font-medium text-slate-600 hover:bg-slate-100 data-[size=default]:min-h-9 max-sm:px-1 @max-[350px]/course:[&_[data-move-label]]:inline-flex @max-[350px]/course:[&_[data-move-term]]:hidden"
              renderOption={(value) => (
                <>
                  <span data-move-term>{semesterLabel(value, locale)}</span>
                  <span
                    data-move-label
                    className="hidden items-center gap-1 align-middle"
                  >
                    {t("Move", "移动")}
                  </span>
                </>
              )}
              aria-label={`${t("Move", "移动")} ${c.subject ?? ""} ${c.number ?? t("placeholder", "占位项")}`}
              title={t("Move to another semester", "移动到其他学期")}
              value={row.term}
              onValueChange={(value) => move(c.id!, value)}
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
            {c.id && !compact && (
              <PlanAction
                locale={locale}
                title={t("Remove course from plan?", "从规划中移除课程？")}
                description={t(
                  "This also clears its placement, group membership and requirement assignments.",
                  "此操作也会清除该课程的学期安排、分组和学业要求关联。",
                )}
                item={semesterLabel(row.term, locale) + " · " + label}
                label={t("Remove course", "移除课程")}
                trigger={(open) => (
                  <Button
                    size="icon-sm"
                    type="button"
                    variant="ghost"
                    className="size-9 text-slate-500 hover:bg-destructive/10 hover:text-destructive @max-[300px]/course:w-8"
                    aria-label={t("Remove", "移除") + " " + label}
                    onClick={open}
                  >
                    <Iconify iconify="lucide:x" size={15} />
                  </Button>
                )}
                confirm={() => remove(c.id!)}
              />
            )}
          </div>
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
  onTransfer,
  initialProgram,
  onProgram,
  source,
  gpaTerms,
  arrival,
  onArrive,
  assignmentSignal,
  plan,
  locale,
  update,
  persist,
  onReview,
  onCatalogTermChange,
  onTermActions,
}: {
  gpaTerms: GpaTerm[];
  initialProgram?: string;
  onProgram: (id: string | undefined) => void;
  source?: SectionPlan;
  plan: Plan;
  locale: Locale;
  assignmentSignal: () => AbortSignal;
  update: (fn: (p: Plan) => Plan) => void;
  persist: () => Promise<boolean>;
  onReview: () => void;
  onCatalogTermChange: (value: string) => void;
  onTermActions?: (term: string) => React.ReactNode;
  onTransfer?: (scope: TransferScope) => void;
  arrival?: string | null;
  onArrive?: (term: null) => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const context = usePlanningCatalog();
  const narrow = useSyncExternalStore(subscribeNarrow, isNarrow, () => false);
  const [simulationTerm, setSimulationTerm] = useState<string | null>(null);
  const [trial, setTrial] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [panel, setPanel] = useState<"requirements" | "search" | "suggestions">(
    "requirements",
  );
  const {
    selected,
    inspect,
    navigate,
    close: closeInspection,
    opener: inspectionOpener,
  } = useCourseInspection();
  const [filter, setFilter] = useState("");
  const [foldedYears, setFoldedYears] = useState<number[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeRequirement, setActiveRequirement] = useState<string | null>(
    null,
  );
  const [replacing, setReplacing] = useState<BoardCourse | null>(null);
  const [details, setDetails] = useState<Record<string, PlanningCourseDetail>>(
    {},
  );
  const [requestedTerm, setTargetTerm] = useState(
    () => arrival ?? nextSemester(),
  );
  // Wait for the lazy board and its responsive order before moving focus. A
  // proposal can end several screens below the first newly scheduled course.
  useEffect(() => {
    if (!arrival) return;
    const frame = requestAnimationFrame(() => {
      const column = document.getElementById("planning-term-" + arrival);
      if (column) {
        setTargetTerm(arrival);
        column.focus({ preventScroll: true });
        column.scrollIntoView({ block: "start", behavior: "instant" });
      }
      onArrive?.(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [arrival, onArrive]);
  const { visible: all, hidden } = useMemo(
    () => unassignedVisibility(plan, boardCourses(plan)),
    [plan],
  );
  const restoreLabel = t("Restore hidden courses", "恢复已隐藏课程");
  function toggleUnassigned(id: string, hide: boolean) {
    update((current) => setUnassignedHidden(current, id, hide));
    setMessage(
      hide
        ? t(
            "Hidden from To arrange. Your source record is unchanged.",
            "已从待安排隐藏，原始记录保留。",
          )
        : t("Restored to To arrange.", "课程已恢复到待安排。"),
    );
    requestAnimationFrame(() => {
      const target = hide
        ? document.querySelector<HTMLElement>("[data-restore-unassigned]")
        : document.querySelector<HTMLElement>(
            `[data-planned-id="${id}"] button`,
          );
      target?.focus({ preventScroll: true });
    });
  }
  const terms = useMemo(() => boardTerms(plan, all), [plan, all]);
  const seatsByTerm = useMemo(() => sectionRosters(plan), [plan]);
  function sectionLink(row: BoardCourse): SectionLink | undefined {
    if (
      row.course.kind !== "course" ||
      !["planned", "in-progress"].includes(row.course.status) ||
      (row.course.userStatus && row.course.userStatus !== "registered")
    )
      return;
    const seat = seatsByTerm
      .get(row.term)
      ?.get(row.course.subject + " " + row.course.number);
    if (seat) return { seat, source, plan, update };
  }
  const targetTerm = plan.schedule.removedYears?.[academicYear(requestedTerm)]
    ? (terms.find((term) => term === nextSemester()) ??
      terms.find((term) => term === currentSemester()) ??
      terms[0] ??
      nextSemester())
    : requestedTerm;
  const boardRows = useMemo(
    () =>
      plan.schedule.removedYears
        ? all.filter((r) => !plan.schedule.removedYears?.[academicYear(r.term)])
        : all,
    [all, plan.schedule.removedYears],
  );
  const plannedIndex = useMemo(
    () =>
      createLocalTextIndex(boardRows, ({ course }) => [
        [course.subject, course.number].join(" "),
        course.title ?? "",
      ]),
    [boardRows],
  );
  const retained = selected?.requirementId
    ? plannedPlacement(plan, selected.code)
    : selected &&
      all.find(
        ({ term, course }) =>
          term === targetTerm &&
          course.status === "planned" &&
          course.subject === selected.code.subject &&
          course.number === selected.code.number,
      );
  const inspectionTerm = retained?.term ?? targetTerm;
  const inspectionCampus = retained
    ? courseCampus(plan, retained.course, inspectionTerm)
    : semesterCampus(plan, inspectionTerm);
  const levels = useMemo(() => {
    const levels = new Map<string, RequirementLink[]>();
    const programs = new Map(plan.programs.map((p) => [p.id, p]));
    const requirements = new Map(plan.requirements.map((r) => [r.id, r]));
    for (const [id, courses] of confirmedPaths(plan, requirements)) {
      const r = requirements.get(id);
      const program = r && programs.get(r.programId);
      if (
        !r?.referenceRule ||
        !program?.reference ||
        program.documentId !== r.documentId
      )
        continue;
      const link = {
        id,
        career: assignmentCareer(program),
        campuses: program.reference.campuses,
        title: r.title || r.referenceRule.path,
        program: [program.code || program.title, program.reference.label].join(
          " · ",
        ),
      };
      for (const cid of courses)
        levels.set(cid, [...(levels.get(cid) ?? []), link]);
    }
    return levels;
  }, [plan]);
  useEffect(() => {
    const fills = new Map<
      string,
      { term: string; campus: string; hours: number }
    >();
    for (const row of all) {
      const { course: c, term, result } = row;
      const note = c.personalResult;
      if (
        !note?.campus ||
        !result?.owner ||
        result.recorded ||
        note.hours !== undefined ||
        note.term !== term ||
        c.credits !== null ||
        c.status !== "completed"
      )
        continue;
      const campus = note.campus;
      const detail =
        details[
          catalogKey({
            subject: c.subject!,
            number: c.number!,
            term: boardTerm(term),
            campus,
          })
        ];
      if (!detail) continue;
      const { range, source } = boardCredits(
        row,
        campus,
        levels.get(result.owner),
        detail,
      );
      if (source === "catalog" && range && range.min === range.max)
        fills.set(result.owner, { term, campus, hours: range.min });
    }
    if (fills.size) update((p) => fillResultHours(p, fills));
  }, [all, details, levels, update]);
  const ceiling = 18;
  const reducedMotion = useReducedMotion();
  const [dragged, setDragged] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 7 } }),
    useSensor(KeyboardSensor),
  );
  const [message, setMessage] = useActionNotice();
  const query = filter.trim();
  const rows = useMemo(
    () => (query ? plannedIndex.filter(query) : boardRows),
    [boardRows, plannedIndex, query],
  );

  const loaded = useCallback(
    (key: string, detail: PlanningCourseDetail) =>
      setDetails((current) =>
        current[key] === detail ? current : { ...current, [key]: detail },
      ),
    [],
  );
  function inspectSearchChoice(code: { subject: string; number: string }) {
    inspect(code, activeRequirement ?? undefined, replacing?.course.id);
  }
  function addSearchChoice(code: { subject: string; number: string }) {
    return add(code, activeRequirement ?? undefined, replacing?.course.id);
  }
  async function add(
    code: { subject: string; number: string },
    requirementId?: string,
    replacementId?: string,
  ) {
    const signal = assignmentSignal();
    const lookup = requirementId
      ? assignmentLookup(plan, requirementId, code, targetTerm)
      : undefined;
    try {
      const credits = lookup
        ? await fixedCatalogCredits(context.reader, lookup, signal)
        : null;
      if (signal.aborted) return;
      update((current) => {
        const actual = requirementId
          ? assignmentLookup(current, requirementId, code, targetTerm)
          : undefined;
        const unchanged =
          actual &&
          lookup &&
          actual.term === lookup.term &&
          actual.campus === lookup.campus &&
          actual.homeCampus === lookup.homeCampus &&
          actual.career === lookup.career &&
          (!actual.campuses?.length || actual.campuses.includes(actual.campus));
        const next = requirementId
          ? assignRequirement(
              current,
              requirementId,
              code,
              targetTerm,
              unchanged ? credits : null,
              browserUuid,
              lookup?.campus,
            )
          : addPlanningCourse(current, code, targetTerm, browserUuid);
        if (next === current) return current;
        if (
          replacementId &&
          (!requirementId || requirementCoverage(next, requirementId).fulfilled)
        )
          next.semesters = next.semesters.map((s) => ({
            ...s,
            courses: s.courses.filter(
              (c) => c.id !== replacementId || c.kind !== "placeholder",
            ),
          }));
        return next;
      });
      if (replacementId && !requirementId) setReplacing(null);
      setMessage(
        requirementId
          ? `${code.subject} ${code.number} · ${t("Assigned to requirement", "已关联要求")}`
          : `${code.subject} ${code.number} · ${semesterLabel(targetTerm, locale)} · ${t("Added", "已加入")}`,
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : "";
      setMessage(
        reason === "group_result"
          ? t(
              "This group has a finished course. Undo its completion before changing the selection.",
              "备选组已有结课记录，如需改选请先撤销结课。",
            )
          : reason === "result_attempt_exists"
            ? t(
                "This course has a result for this semester. Choose another semester for a retake.",
                "这门课在该学期已有成绩记录。重修请选择其他学期。",
              )
            : t(
                "This course already has completed/in-progress credit, or the plan is at capacity. Check its source record.",
                "这门课程已有完成／进行中记录，或规划已达容量上限。请核对来源记录。",
              ),
      );
    }
  }
  const assistantPane = useRef<HTMLElement>(null);
  function revealAssistant() {
    if (narrow) {
      setDrawer(true);
      return;
    }
    requestAnimationFrame(() => {
      const pane = assistantPane.current;
      if (!pane) return;
      pane.scrollTop = 0;
      const search = pane.querySelector<HTMLInputElement>(
        '[data-analytics-area="planning_search"] input:not([type="hidden"])',
      );
      (search ?? pane).focus({ preventScroll: true });
    });
  }
  function chooseRequirement(id: string, term?: string) {
    const rule = plan.requirements.find((r) => r.id === id);
    if (!rule) return;
    setActiveRequirement(id);
    setReplacing(null);
    closeInspection();
    setPanel("search");
    setSearchQuery(rule.title ?? "");
    revealAssistant();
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
    closeInspection();
    setPanel("search");
    revealAssistant();
  }
  const academicYears = [...new Set(terms.map(academicYear))].sort();
  const currentTerm = currentSemester();
  const courseCount = (count: number) =>
    t(`${count} ${count === 1 ? "course" : "courses"}`, `${count} 门课程`);
  const yearGroups = academicYears.map((year) => ({
    year,
    terms: terms.filter((term) => academicYear(term) === year),
  }));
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
  if (
    rows.some((row) => row.term === "unassigned") ||
    plan.schedule.groups?.some((group) => !group.term)
  )
    yearGroups.unshift({ year: 0, terms: ["unassigned"] });
  function jumpToTerm(term: string) {
    const group = yearGroups.find((entry) => entry.terms.includes(term));
    if (!group) return;
    setFoldedYears((years) => years.filter((year) => year !== group.year));
    requestAnimationFrame(() => {
      const column = document.getElementById(`planning-term-${term}`);
      column?.focus({ preventScroll: true });
      column?.scrollIntoView({
        block: "start",
        behavior: reducedMotion ? "instant" : "smooth",
      });
    });
  }
  const reviewLink: ReviewLink = (id, decision) => {
    try {
      update((current) =>
        decision.action === "release"
          ? unlinkReference(current, decision.requirementId, id)
          : refreshAssignment(current, id, decision.proof),
      );
      setMessage(
        decision.action === "release"
          ? t(
              "Requirement unlinked. The course stays in the plan.",
              "已解除要求关联，课程保留在规划中。",
            )
          : t(
              "Assigned credits updated for this placement.",
              "已按当前学期和校区更新关联学分。",
            ),
      );
    } catch {
      setMessage(
        t(
          "Check this placement and its credit limit before confirming.",
          "请先核对排课位置和这项要求的学分上限。",
        ),
      );
    }
  };
  function move(id: string, term: string) {
    try {
      const source = all.find((row) => row.course.id === id);
      if (!source || source.term === term) return;
      const next = placeCourse(plan, id, term === "unassigned" ? null : term);
      update(() => next);
      const destination = yearGroups.find((group) =>
        group.terms.includes(term),
      );
      if (destination)
        setFoldedYears((years) =>
          years.filter((year) => year !== destination.year),
        );
      requestAnimationFrame(() => {
        const column = document.getElementById("planning-term-" + term);
        const card = column?.querySelector<HTMLElement>(
          '[data-planned-id="' + CSS.escape(id) + '"]',
        );
        const target = card ?? column;
        target?.focus({ preventScroll: true });
        target?.scrollIntoView({
          block: "nearest",
          behavior: reducedMotion ? "instant" : "smooth",
        });
      });
      setMessage(
        [
          source.course.subject,
          source.course.number ?? source.course.title,
          "→",
          semesterLabel(term, locale),
        ]
          .filter(Boolean)
          .join(" "),
      );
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
    const term = all.find((row) => row.course.id === id)?.term;
    update((p) => ({
      ...p,
      semesters: p.semesters.map((s) => ({
        ...s,
        courses: s.courses.filter((c) => c.id !== id),
      })),
    }));
    requestAnimationFrame(() =>
      document
        .getElementById("planning-term-" + term)
        ?.focus({ preventScroll: true }),
    );
  }
  const assistant = (
    <div className="min-w-0 ps-4 max-[1050px]:p-0">
      <PlanningAssistantFrame
        locale={locale}
        terms={terms}
        targetTerm={targetTerm}
        onTargetTermChange={setTargetTerm}
        panel={panel}
        onPanelChange={setPanel}
        catalogPicker={
          panel === "search" ? (
            <CatalogTermSelect
              value={context.term}
              onChange={onCatalogTermChange}
              locale={locale}
              className="w-fit border-0 bg-transparent px-1 text-control font-medium hover:bg-muted"
            />
          ) : (
            <span className="text-meta font-medium">
              {semesterLabel(targetTerm, locale)} ·{" "}
              {semesterCampus(plan, targetTerm)}
            </span>
          )
        }
      >
        {panel === "requirements" && (
          <RequirementMap
            initialProgram={initialProgram}
            onProgram={onProgram}
            plan={plan}
            locale={locale}
            addCourse={add}
            onReview={onReview}
            inspectCourse={inspect}
            targetLabel={semesterLabel(targetTerm, locale)}
            onChooseRequirement={chooseRequirement}
            compact
            remainingOnly
          />
        )}
        {panel === "suggestions" && (
          <NextTerm
            initialProgram={initialProgram}
            onProgram={onProgram}
            inspect={inspect}
            plan={plan}
            locale={locale}
            onReview={onReview}
            initialTarget={targetTerm}
            onTargetChange={setTargetTerm}
            compact
            apply={(items, term, options) => {
              update((p) =>
                applyRecommendationBundle(p, items, term, browserUuid, options),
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
            const codes = requirementCodes(rule, plan);
            const choices = plan.requirements.filter(
              (child) => child.parentId === rule.id,
            );
            return (
              <section className="[&>button]:w-full [&>button]:justify-between [&>button]:rounded-none [&>button]:border-0 [&>button]:border-b [&>button]:py-3 [&>button]:text-left [&>div>button]:border-0 [&>div>button]:text-primary">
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
                        onClick={() => inspectSearchChoice(code)}
                      >
                        {code.subject} {code.number}
                      </button>
                      <button
                        className="inline-flex min-h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-border bg-transparent p-[6px_9px] text-meta text-foreground transition-colors [border:1px_solid_var(--line)] [transition:background-color_0.16s,_box-shadow_0.16s] hover:bg-[var(--subtle-surface)] hover:[background:var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-[0.55] [@media_(prefers-reduced-motion:_reduce)]:[transition:none]"
                        onClick={() => void addSearchChoice(code)}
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
                          .flatMap((row) => requirementCodes(row, plan))
                          .map((code) => code.subject),
                      ),
                    ]}
                    locale={locale}
                    unavailable={all
                      .filter((r) =>
                        ["completed", "in-progress"].includes(r.course.status),
                      )
                      .map((r) => `${r.course.subject} ${r.course.number}`)}
                    add={addSearchChoice}
                    inspect={inspectSearchChoice}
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
            inspect={inspectSearchChoice}
            add={addSearchChoice}
          />
        )}
      </PlanningAssistantFrame>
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
          <ReviewCampuses
            plan={plan}
            locale={locale}
            terms={terms}
            update={update}
          />
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(330px,30%)] items-start gap-5 max-[1050px]:grid-cols-[minmax(0,1fr)]">
            <div className="@container/terms min-w-0">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h2 className="sr-only">
                  {t("Your semester plan", "我的学期规划")}
                </h2>
                <ChoiceSelect
                  value=""
                  aria-label={t("Jump to semester", "跳转至学期")}
                  className="w-fit min-w-0 border-0 bg-transparent px-1 text-meta hover:bg-muted @min-[600px]/terms:order-1"
                  onValueChange={jumpToTerm}
                >
                  <option value="">
                    {t("Jump to semester", "跳转至学期")}
                  </option>
                  {yearGroups
                    .flatMap((group) => group.terms)
                    .map((term) => (
                      <option key={term} value={term}>
                        {semesterLabel(term, locale)}
                      </option>
                    ))}
                </ChoiceSelect>
                <Button
                  className="ui-components-planning-semester-board-primary @min-[600px]/terms:order-2"
                  onClick={() => {
                    closeInspection();
                    setReplacing(null);
                    setSearchQuery("");
                    setActiveRequirement(null);
                    setPanel("search");
                    revealAssistant();
                  }}
                >
                  <Iconify iconify="lucide:plus" size={17} />
                  {t("Add courses", "添加课程")}
                </Button>
                <div className="flex min-w-0 basis-full items-center gap-2 @min-[600px]/terms:flex-1">
                  <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-slate-500 focus-within:border-primary">
                    <Search size={16} />
                    <SearchField
                      className="w-full min-w-0 bg-transparent p-[10px_0] text-control text-foreground [outline:0] [border:0] focus-visible:outline-none!"
                      aria-label={t("Filter planned courses", "筛选已规划课程")}
                      placeholder={t("Find course", "在规划中查找")}
                      value={filter}
                      onChange={(e) => {
                        setFilter(e.target.value);
                        if (e.target.value.trim()) setFoldedYears([]);
                      }}
                    />
                  </label>
                  <button
                    className="ui-components-planning-semester-board-mobileTools inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 px-2 text-meta hover:bg-muted min-[1051px]:hidden"
                    onClick={() => {
                      closeInspection();
                      setPanel("requirements");
                      revealAssistant();
                    }}
                  >
                    <GitBranch size={16} />
                    {t("Requirements", "学业要求")}
                  </button>
                </div>
              </div>
              {query && (
                <p
                  role="status"
                  className="mb-2 flex items-center justify-between gap-2 text-meta text-muted-foreground"
                >
                  {t(
                    `${rows.length} of ${boardRows.length} entries match. Credits include all courses.`,
                    `匹配 ${rows.length}/${boardRows.length} 项，学分按完整学期计算。`,
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setFilter("")}
                  >
                    {t("Clear filter", "清除筛选")}
                  </Button>
                </p>
              )}
              {!all.length && (
                <div className="my-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-slate-200 bg-white p-4">
                  <Iconify
                    className="shrink-0 text-primary"
                    iconify="lucide:calendar-days"
                    size={28}
                  />
                  <h3 className="text-card-title font-semibold">
                    {t("Start with your BDP plan", "从 BDP 规划开始")}
                  </h3>
                  <p className="text-control text-muted-foreground">
                    {t(
                      "Import your courses or search to build your first semester.",
                      "导入已有课程，或通过搜索安排第一个学期。",
                    )}
                  </p>
                  <Button
                    className="sm:ms-auto"
                    size="sm"
                    variant="outline"
                    onClick={onReview}
                  >
                    {t("Import PDFs", "导入 PDF")}
                    <Iconify
                      className="m-auto text-muted-foreground"
                      iconify="lucide:arrow-right"
                      size={15}
                    />
                  </Button>
                </div>
              )}
              <div className="grid gap-3 sm:gap-4">
                <PendingRequirements
                  plan={plan}
                  locale={locale}
                  choose={chooseRequirement}
                />
                {hidden.length > 0 && (
                  <ChoiceSelect
                    data-restore-unassigned
                    aria-label={restoreLabel}
                    value=""
                    className="gap-1.5 rounded-lg border-slate-200 px-2 py-1 text-meta text-slate-600 data-[size=default]:min-h-8"
                    onValueChange={(id) => {
                      if (id) toggleUnassigned(id, false);
                    }}
                  >
                    <option value="">
                      {restoreLabel} ({hidden.length})
                    </option>
                    {hidden.map(({ course }) => (
                      <option key={course.id} value={course.id}>
                        {[course.subject, course.number]
                          .filter(Boolean)
                          .join(" ") || course.title}
                      </option>
                    ))}
                  </ChoiceSelect>
                )}
                <RemovedYears
                  plan={plan}
                  locale={locale}
                  update={update}
                  onRestore={(year) => {
                    setFoldedYears((years) =>
                      years.filter((value) => value !== year),
                    );
                    requestAnimationFrame(() => {
                      const header = document.querySelector<HTMLElement>(
                        `[aria-controls="planning-year-${year}"]`,
                      );
                      header?.focus({ preventScroll: true });
                      header?.scrollIntoView({ block: "center" });
                    });
                  }}
                />
                {yearGroups.map(({ year, terms: yearTerms }) => (
                  <section className="grid min-w-0 gap-2" key={year}>
                    {year > 0 && (
                      <header className="flex items-center gap-2">
                        <h3 className="min-w-0">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="gap-2 px-1 text-card-title font-semibold tabular-nums has-[>svg]:px-1"
                            aria-expanded={!foldedYears.includes(year)}
                            aria-controls={`planning-year-${year}`}
                            onClick={() =>
                              setFoldedYears((years) =>
                                years.includes(year)
                                  ? years.filter((value) => value !== year)
                                  : [...years, year],
                              )
                            }
                          >
                            <Iconify
                              iconify={
                                foldedYears.includes(year)
                                  ? "lucide:chevron-right"
                                  : "lucide:chevron-down"
                              }
                              size={16}
                            />
                            {year} – {year + 1}
                          </Button>
                        </h3>
                        <span className="text-meta text-muted-foreground tabular-nums">
                          {courseCount(
                            rows.filter((r) => yearTerms.includes(r.term))
                              .length,
                          )}
                        </span>
                        <span aria-hidden className="h-px flex-1 bg-border" />
                        {onTransfer && (
                          <TransferButton
                            scope={{ kind: "year", year }}
                            onOpen={onTransfer}
                            locale={locale}
                          />
                        )}
                        <RemoveYear
                          plan={plan}
                          year={year}
                          locale={locale}
                          update={update}
                        />
                      </header>
                    )}
                    <div
                      id={`planning-year-${year}`}
                      className={cn(
                        "grid-cols-1 items-start gap-3",
                        foldedYears.includes(year) ? "hidden" : "grid",
                        year > 0 && "@min-[600px]/terms:grid-cols-2",
                        yearTerms.length > 2 &&
                          "@min-[960px]/terms:grid-cols-3",
                      )}
                    >
                      {yearTerms.map((term) => {
                        const group = rows.filter((r) => r.term === term);
                        const termRows = all.filter((r) => r.term === term);
                        const seats = seatsByTerm.get(term);
                        const knownHours = new Map<string, number>();
                        function applyResults(edits: ResultChange[]) {
                          const changes = edits.map((e) => ({
                            ...e,
                            hours: knownHours.get(e.id),
                          }));
                          update((p) => setCourseResults(p, term, changes));
                        }
                        const ranges = new Map<string, Set<string>>();
                        termRows.forEach((r, index) => {
                          if (
                            r.course.userStatus === "withdrawn-w" ||
                            r.course.userStatus === "dropped-no-w" ||
                            (r.course.bdpGrade &&
                              r.course.status === "unknown") ||
                            ["withdrawn", "dropped", "failed"].includes(
                              r.course.status,
                            )
                          )
                            return;
                          const code =
                            r.course.subject && r.course.number
                              ? `${r.course.subject} ${r.course.number}`
                              : `placeholder-${index}`;
                          const campus =
                            sectionLink(r)?.seat.campus ??
                            courseCampus(plan, r.course, term);
                          const { range, source } = boardCredits(
                            r,
                            campus,
                            levels.get(r.course.id ?? ""),
                            details[
                              catalogKey({
                                subject: r.course.subject ?? "",
                                number: r.course.number ?? "",
                                term: boardTerm(term),
                                campus,
                              })
                            ],
                          );
                          // Result entry may only reuse confirmed hours.
                          if (
                            source !== "reference" &&
                            range &&
                            range.min === range.max &&
                            r.course.id
                          )
                            knownHours.set(r.course.id, range.min);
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
                        const gpa = gpaTerms.find(
                          (entry) => entry.term === term,
                        )?.summary.gpa;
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
                            id={`planning-term-${term}`}
                            tabIndex={-1}
                            className="min-w-0 scroll-mt-[var(--planning-tools-offset,96px)] rounded-2xl border border-slate-200 bg-white px-3.5 shadow-xs outline-offset-4 focus-visible:outline-2 focus-visible:outline-primary data-[drop-target=true]:bg-blue-50 data-[drop-target=true]:ring-2 data-[drop-target=true]:ring-blue-500 data-[selected=true]:border-[#8acbbd] motion-safe:transition-colors max-sm:px-3"
                            data-selected={targetTerm === term}
                            data-unassigned={term === "unassigned"}
                            aria-label={semesterLabel(term, locale)}
                          >
                            <SemesterHeading
                              term={term}
                              locale={locale}
                              summary={
                                <>
                                  {" "}
                                  {courseCount(group.length)}
                                  {gpa != null && (
                                    <strong
                                      data-telemetry-private
                                      data-semester-gpa
                                      title={t(
                                        "Semester GPA · based on recorded grades",
                                        "学期 GPA · 根据已有成绩估算",
                                      )}
                                      className="rr-block font-semibold whitespace-nowrap text-teal-800 tabular-nums"
                                    >
                                      GPA {displayGpa(gpa)}
                                    </strong>
                                  )}
                                  {term === currentTerm && (
                                    <strong className="font-medium text-teal-700">
                                      {t("Current semester", "本学期")}
                                    </strong>
                                  )}
                                </>
                              }
                              credits={
                                pending && pending === ranges.size
                                  ? "—"
                                  : creditLabel({ min, max })
                              }
                              unit={
                                pending && pending === ranges.size
                                  ? t("Credits pending", "学分待核验")
                                  : pending
                                    ? t(
                                        min === 1 && max === 1
                                          ? "known credit"
                                          : "known credits",
                                        "已知学分",
                                      )
                                    : t(
                                        min === 1 && max === 1
                                          ? "credit"
                                          : "credits",
                                        "学分",
                                      )
                              }
                              over={min > ceiling}
                            />
                            <div
                              className="h-1 overflow-hidden rounded-full bg-slate-100"
                              aria-hidden="true"
                            >
                              <span
                                className="block h-full rounded-full bg-slate-400 data-[over=true]:bg-amber-600"
                                style={{
                                  width: `${Math.min(100, (min / Math.max(1, ceiling)) * 100)}%`,
                                }}
                                data-over={min > ceiling}
                              />
                            </div>
                            {term !== "unassigned" && (
                              <div className="flex flex-wrap items-center justify-between gap-x-1 gap-y-1 border-b border-slate-200 py-1.5">
                                <div className="flex w-fit max-w-full items-center gap-2">
                                  <BoardCampus
                                    plan={plan}
                                    locale={locale}
                                    term={term}
                                    update={update}
                                  />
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
                                {!!seats?.size && (
                                  <a
                                    href={timetableUrl(
                                      term,
                                      source,
                                      [...seats.values()].some(
                                        (s) => !!s && !s.registered,
                                      ),
                                    )}
                                    data-term-timetable={term}
                                    className="inline-flex min-h-9 items-center gap-1 rounded-lg px-1 text-meta font-medium text-sky-800 hover:bg-sky-50 focus-visible:outline-2 focus-visible:outline-primary"
                                  >
                                    <Iconify
                                      iconify="lucide:calendar-days"
                                      size={14}
                                    />
                                    {t("Timetable", "课表")}
                                  </a>
                                )}
                                {onTransfer && (
                                  <TransferButton
                                    scope={{ kind: "term", term }}
                                    onOpen={onTransfer}
                                    locale={locale}
                                  />
                                )}
                                <SemesterResults
                                  rows={termRows}
                                  locale={locale}
                                  term={term}
                                  apply={applyResults}
                                />
                              </div>
                            )}
                            <div>
                              <PlanningCatalogProvider
                                campus={semesterCampus(plan, term)}
                                term={boardTerm(term)}
                              >
                                <div className="grid">
                                  <SemesterGroups
                                    plan={plan}
                                    term={term}
                                    terms={terms}
                                    locale={locale}
                                    choose={chooseRequirement}
                                    update={update}
                                  />
                                  {group.map((row, i) => (
                                    <SemesterCourse
                                      key={row.course.id ?? i}
                                      sectionLink={sectionLink(row)}
                                      plan={plan}
                                      row={row}
                                      levels={levels.get(row.course.id ?? "")}
                                      reviewLink={reviewLink}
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
                                      hideUnassigned={
                                        canHideUnassigned(row)
                                          ? () =>
                                              toggleUnassigned(
                                                row.course.id!,
                                                true,
                                              )
                                          : undefined
                                      }
                                      choose={choose}
                                      applyResults={applyResults}
                                      annotate={(id, status) =>
                                        update((p) =>
                                          setCourseUserStatus(p, id, status),
                                        )
                                      }
                                    />
                                  ))}
                                  {!group.length && (
                                    <div className="my-3 flex min-h-20 items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-3 text-center text-meta text-slate-600">
                                      <Iconify
                                        iconify={
                                          query
                                            ? "lucide:search"
                                            : "lucide:arrow-down-right"
                                        }
                                        size={16}
                                      />
                                      {query
                                        ? t(
                                            "No matching courses",
                                            "本学期没有匹配课程",
                                          )
                                        : t(
                                            "Drop courses here",
                                            "拖入课程到此学期",
                                          )}
                                    </div>
                                  )}
                                </div>
                              </PlanningCatalogProvider>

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
                                  {t(
                                    pending === 1
                                      ? "credit value pending"
                                      : "credit values pending",
                                    "项学分待核验",
                                  )}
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
                                <div
                                  role="group"
                                  aria-label={
                                    semesterLabel(term, locale) +
                                    " " +
                                    t("actions", "操作")
                                  }
                                  className="@container/actions bottom-0 z-10 grid gap-1 border-t border-slate-200 bg-white py-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] [&_button]:min-w-0 [&_button]:px-1 [&_button]:whitespace-normal max-sm:[&_button]:leading-tight [@media(min-height:32rem)]:sticky"
                                >
                                  <div className="grid grid-cols-2 gap-1">
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="h-auto min-h-9 py-1 leading-tight"
                                      aria-label={t(
                                        "Simulate schedule",
                                        "模拟排课",
                                      )}
                                      onClick={() => setSimulationTerm(term)}
                                    >
                                      <Iconify
                                        iconify="lucide:calendar-clock"
                                        size={15}
                                      />
                                      <span className="@max-[320px]/actions:hidden">
                                        {t("Simulate schedule", "模拟排课")}
                                      </span>
                                      <span className="@min-[320px]/actions:hidden">
                                        {t("Simulate", "模拟排课")}
                                      </span>
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      className="text-primary"
                                      onClick={() => {
                                        setTargetTerm(term);
                                        closeInspection();
                                        setPanel("search");
                                        setReplacing(null);
                                        setSearchQuery("");
                                        setActiveRequirement(null);
                                        revealAssistant();
                                      }}
                                    >
                                      <Iconify
                                        iconify="lucide:plus"
                                        size={15}
                                      />
                                      {t("Add a course", "添加课程")}
                                    </Button>
                                  </div>
                                  {onTermActions?.(term)}
                                </div>
                              )}
                            </div>
                          </TermColumn>
                        );
                      })}
                      {!!year && !yearTerms.includes(`Summer${year + 1}`) && (
                        <button
                          className="ui-components-planning-semester-board-summer col-span-full inline-flex min-h-9 w-fit cursor-pointer items-center gap-1 rounded-lg px-1.5 text-meta font-medium text-slate-600 hover:bg-sky-50 hover:text-sky-800 disabled:cursor-default disabled:opacity-55"
                          disabled={
                            plan.schedule.terms.length >= 24 || year >= 2099
                          }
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
                            closeInspection();
                            setReplacing(null);
                            setSearchQuery("");
                            setActiveRequirement(null);
                            revealAssistant();
                          }}
                        >
                          <Iconify iconify="lucide:plus" size={15} />
                          {semesterLabel(`Summer${year + 1}`, locale)}
                        </button>
                      )}
                    </div>
                  </section>
                ))}
              </div>
              <button
                className="my-4 inline-flex min-h-10 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white px-3 text-control font-medium hover:bg-slate-50 disabled:cursor-default disabled:opacity-55"
                disabled={
                  plan.schedule.terms.length > 22 ||
                  (academicYears.at(-1) ?? 0) >= 2099
                }
                onClick={() => {
                  const year =
                    (academicYears.at(-1) ?? academicYear(currentTerm) - 1) + 1;
                  update((p) => addAcademicYear(p, year));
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
                    <section key={origin} className="mb-5">
                      <h3 className="text-card-title font-semibold">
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
                      </h3>
                      <div className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(min(100%,16rem),1fr))] gap-2">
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
                    </section>
                  ),
              )}
              <p className="course-credits preview-summary-label helper-text text-meta leading-[1.6] text-muted-foreground">
                {t(
                  "Planned credits use the catalog for each semester and campus. A dash means credits are unconfirmed. Imported records keep their original values.",
                  "计划课程按所在学期和校区的课程目录估算学分。破折号表示学分待核验。导入记录保留原始学分。",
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
            <PlanningDialog
              closeOnly
              guard={trial}
              dirty={trial}
              detectFormChanges={false}
              wide
              open={simulationTerm !== null}
              onOpenChange={(open) => {
                if (!open) {
                  setTrial(false);
                  setSimulationTerm(null);
                }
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
                  source={source}
                  onTrial={setTrial}
                  plan={plan}
                  term={simulationTerm}
                  locale={locale}
                  update={update}
                  persist={persist}
                />
              )}
            </PlanningDialog>
            {selected && (
              <PlanningCatalogProvider
                campus={inspectionCampus}
                term={boardTerm(inspectionTerm)}
              >
                <CourseInspector
                  code={selected.code}
                  requirementId={selected.requirementId}
                  plan={plan}
                  locale={locale}
                  back={closeInspection}
                  destination={
                    semesterLabel(inspectionTerm, locale) +
                    (inspectionCampus === semesterCampus(plan, inspectionTerm)
                      ? ""
                      : " · " + inspectionCampus)
                  }
                  opener={inspectionOpener}
                  add={(code) =>
                    add(code, selected.requirementId, selected.replacementId)
                  }
                  inspect={navigate}
                />
              </PlanningCatalogProvider>
            )}
            {narrow ? (
              <PlanningDialog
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
                  term={
                    panel === "search" ? context.term : boardTerm(targetTerm)
                  }
                >
                  {assistant}
                </PlanningCatalogProvider>
              </PlanningDialog>
            ) : (
              <aside
                ref={assistantPane}
                tabIndex={-1}
                className="sticky top-[var(--planning-tools-offset,96px)] max-h-[max(16rem,calc(100dvh-var(--planning-tools-offset,96px)-1rem))] [scrollbar-width:thin] overflow-y-auto overscroll-contain border-l border-border"
                aria-label={t("Course planning tools", "选课辅助工具")}
              >
                <PlanningCatalogProvider
                  campus={semesterCampus(plan, targetTerm)}
                  term={
                    panel === "search" ? context.term : boardTerm(targetTerm)
                  }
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
              : { duration: 260, easing: "cubic-bezier(.2,.8,.2,1)" }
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

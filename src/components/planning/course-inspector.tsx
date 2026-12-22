"use client";
import { requirementProgress } from "@/lib/planning/snapshots";
import { auditProgramView } from "@/lib/planning/requirement-outline";
import {
  useId,
  useMemo,
  useState,
  useRef,
  type ReactNode,
  type RefObject,
} from "react";
import { Button } from "@/components/ui/button";
import { CourseDetailDrawer } from "@/components/catalog/course-detail-drawer";
import {
  CourseDetailWorkspace,
  type DetailTab,
} from "@/components/catalog/course-detail-workspace";
import { DrawerTitle, DrawerDescription } from "@/components/ui/drawer";
import { SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { useSectionAvailability } from "@/hooks/use-section-availability";
import { Iconify } from "@/components/ui/icons";
import subjectVocabulary from "../../../data/planning/subjects.json";
import type { Plan } from "@/lib/planning/model";
import {
  prerequisiteText,
  prerequisiteReferences,
  matchesPrerequisite,
  type PlanningCourseDetail,
} from "@/lib/planning/course-catalog";
import { usePreferences } from "@/hooks/use-preferences";
import { CourseStatus } from "./course-status";
import { resultPlan } from "@/lib/planning/course-results";
import { boardCourses } from "@/lib/planning/workspace";
import { usePlanningCourse } from "./course-catalog";
import { text, type Locale } from "@/lib/i18n";
type CourseCode = { subject: string; number: string };
type Inspection = {
  code: CourseCode;
  requirementId?: string;
  replacementId?: string;
};

export function useCourseInspection() {
  const [selected, setSelected] = useState<Inspection | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  function inspect(
    code: CourseCode,
    requirementId?: string,
    replacementId?: string,
  ) {
    opener.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setSelected({ code, requirementId, replacementId });
  }
  function navigate(code: CourseCode, relation: "variant" | "prerequisite") {
    setSelected((current) =>
      relation === "variant" && current ? { ...current, code } : { code },
    );
  }
  return {
    selected,
    inspect,
    navigate,
    opener,
    close: () => setSelected(null),
  };
}
export function CourseInspector({
  code,
  plan,
  locale,
  back,
  opener,
  destination,
  blockedReason,
  requirementId,
  add,
  inspect,
}: {
  code: {
    subject: string;
    number: string;
  };
  plan: Plan;
  locale: Locale;
  back: () => void;
  opener: RefObject<HTMLElement | null>;
  destination: string;
  blockedReason?: string;
  requirementId?: string;
  add: (code: { subject: string; number: string }) => void;
  inspect: (code: CourseCode, relation: "variant" | "prerequisite") => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const restrictionId = useId();
  const lookup = usePlanningCourse(code.subject, code.number, true);
  const detailId = useId();
  const [tab, setTab] = useState<DetailTab>("sections");
  const course = lookup.detail?.course;
  const prereq = course ? prerequisiteText(course.description) : null;
  const references = prerequisiteReferences(
    prereq ?? "",
    code.subject,
    subjectVocabulary.subjects,
  );
  const observations = resultPlan(plan)
    .semesters.flatMap((s) => s.courses)
    .filter(
      (c) =>
        c.subject === code.subject &&
        c.number === code.number &&
        c.evidenceRole !== "option",
    );
  const board = boardCourses(plan);
  const matching = board.filter(
    (row) =>
      row.course.kind === "course" &&
      row.course.subject === code.subject &&
      row.course.number === code.number,
  );
  const alreadyPlanned = matching.some(
    (row) => row.course.status === "planned",
  );
  const reference = useMemo(() => {
    if (!requirementId) return;
    const rule = plan.requirements.find((r) => r.id === requirementId);
    if (!rule?.referenceRule) return;
    const program = plan.programs.find((p) => p.id === rule.programId);
    return (
      program &&
      auditProgramView(plan, program, locale).rules.find(
        (r) => r.id === requirementId,
      )
    );
  }, [locale, plan, requirementId]);
  const option = reference?.courses.find(
    (c) => c.subject === code.subject && c.number === code.number,
  );
  const restriction =
    blockedReason ??
    (reference?.record?.report?.status === "completed"
      ? t(
          "Your BDP report already marks this requirement complete. Review your reports to check the match.",
          "你的 BDP 报告已将此项标为完成。可返回查看报告，核对此项记录。",
        )
      : reference &&
          (reference.blocked ||
            !option ||
            option.review ||
            (option.boardState === "planned" && !option.assignExisting))
        ? t(
            "Check the requirement and existing course assignments before adding this course.",
            "请先核对该要求与现有课程关联。",
          )
        : undefined);
  const backLabel = t("Back to choices", "返回选课");
  const assign = !!requirementId && alreadyPlanned;
  const actionLabel = assign
    ? t("Assign to requirement", "关联此要求")
    : t("Add to selected semester", "加入所选学期");
  const actions = (
    <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-meta">
      <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        className="size-8 text-muted-foreground"
        aria-label={backLabel}
        title={backLabel}
        onClick={back}
      >
        <Iconify iconify="lucide:arrow-left" size={16} />
      </Button>
      <span className="min-w-0 text-muted-foreground">{destination}</span>
      <Button
        type="button"
        size="sm"
        className="ms-auto h-8 max-w-full gap-1 rounded-lg px-2.5 text-meta disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100 has-[>svg]:px-2.5"
        aria-label={actionLabel}
        title={actionLabel}
        aria-describedby={restriction ? restrictionId : undefined}
        disabled={
          !!restriction ||
          (!reference &&
            !!requirementId &&
            requirementProgress(plan, requirementId).state === "satisfied") ||
          matching.some((row) => row.protectedRecord) ||
          observations.some(
            (c) => c.status === "completed" || c.status === "in-progress",
          )
        }

        onClick={() => add(code)}
      >
        <Iconify iconify="lucide:plus" size={15} />
        {assign ? actionLabel : t("Add to semester", "加入所选学期")}
      </Button>
    </div>
  );
  const context = (
    <div className="my-2 grid min-w-0 gap-2 text-meta text-muted-foreground empty:hidden">
      {restriction && (
        <p
          id={restrictionId}
          role="status"
          className="basis-full text-meta text-muted-foreground"
        >
          {restriction}
        </p>
      )}

      {references.length > 0 && (
        <section
          aria-label={t("Prerequisites & restrictions", "先修与选课条件")}
        >
          <h4 className="mb-1 font-medium text-foreground">
            {t("Prerequisites & restrictions", "先修与选课条件")}
          </h4>
          <ul className="flex min-w-0 flex-wrap gap-1.5">
            {references.map((c) => {
              const recorded = board.filter((row) =>
                matchesPrerequisite(c, row.course, prereq ?? ""),
              );
              const status = [
                "completed",
                "in-progress",
                "planned",
                "withdrawn",
                "dropped",
                "failed",
                "unknown",
              ].find((status) =>
                recorded.some((row) => row.course.status === status),
              ) as
                | Plan["semesters"][number]["courses"][number]["status"]
                | undefined;
              return (
                <li
                  className="inline-flex max-w-full flex-wrap items-center gap-x-1.5 rounded-lg border border-border px-2 py-0.5"
                  key={c.subject + c.number}
                >
                  <button
                    className="text-link min-h-8 text-meta font-semibold hover:underline"
                    onClick={() => inspect(c, "prerequisite")}
                  >
                    {c.subject} {c.number}
                  </button>
                  <CourseStatus
                    status={status ?? "remaining"}
                    locale={locale}
                  />
                  {recorded.some((row) => row.course.number !== c.number) && (
                    <small className="text-meta leading-[1.6] text-muted-foreground">
                      {recorded
                        .filter((row) => row.course.number !== c.number)
                        .map(
                          (row) => `${row.course.subject} ${row.course.number}`,
                        )
                        .join(" · ")}
                    </small>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="mt-1">
            {t(
              "Check the full wording above for alternatives, concurrent study and minimum grades.",
              "替代条件、同时修读和最低成绩请按上方完整原文核对。",
            )}
          </p>
        </section>
      )}
      {observations.length > 0 && (
        <section
          className="max-h-28 overflow-y-auto rounded-lg bg-muted px-2 py-1.5"
          aria-label={t("Imported observations", "导入记录")}
        >
          <h4 className="mb-1 font-medium text-foreground">
            {t("Imported observations", "导入记录")} · {observations.length}
          </h4>
          {observations.map((c, index) => (
            <p key={c.id ?? index}>
              {t("Source", "来源")}{" "}
              {plan.documents.findIndex((d) => d.id === c.documentId) + 1} ·{" "}
              {t("Original credits", "原始学分")} {c.credits ?? "—"} ·{" "}
              <CourseStatus status={c.status} locale={locale} />
            </p>
          ))}
        </section>
      )}
    </div>
  );
  return (
    <CourseDetailDrawer
      planning
      tab={tab}
      detailId={detailId}
      locale={locale}
      opener={opener}
      onClose={back}
    >
      {(mobile) => {
        if (lookup.detail)
          return (
            <PlanningDetails
              key={lookup.detail.course.id}
              mobile={mobile}
              detailId={detailId}
              locale={locale}
              tab={tab}
              setTab={setTab}
              detail={lookup.detail}
              retry={lookup.retry}
              back={back}
              actions={actions}
              context={context}
            />
          );
        const Title = mobile ? DrawerTitle : SheetTitle;
        const Description = mobile ? DrawerDescription : SheetDescription;
        return (
          <div className="min-w-0 flex-1 overflow-y-auto p-4 text-control">
            <div className="flex items-center gap-2">
              <Title className="min-w-0 flex-1 text-card-title">
                {code.subject} {code.number} · {destination}
              </Title>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={t("Close", "关闭")}
                onClick={back}
              >
                <Iconify iconify="lucide:x" size={16} />
              </Button>
            </div>
            <Description
              id={mobile ? undefined : detailId + "-description"}
              className="my-2 text-meta text-muted-foreground"
            >
              {lookup.status === "loading"
                ? t("Loading course…", "正在查询课程…")
                : t("Course details unavailable", "课程详情暂不可用")}
            </Description>
            {actions}
            {context}
            {!!lookup.variants.length && (
              <section
                aria-label={t("Available course variants", "可选的小数点课程")}
                className="mt-4 grid min-w-0 gap-2"
              >
                <p>
                  {t(
                    "Details for this base number could not be loaded. The catalog archive has these specific variants; choose the one you want to inspect.",
                    "未能取得此基础课号的详情。目录存档提供以下具体课程版本，请选择要查看的一门。",
                  )}
                </p>
                {lookup.variants.map((variant) => (
                  <button
                    className="flex min-h-9 cursor-pointer flex-wrap items-center justify-between gap-1 rounded-lg border border-border px-2 py-1 text-left text-meta hover:bg-muted"
                    key={variant.id}
                    onClick={() =>
                      inspect(
                        {
                          subject: variant.subject,
                          number: variant.catalogNumber,
                        },
                        "variant",
                      )
                    }
                  >
                    <strong>
                      {variant.subject} {variant.catalogNumber}
                    </strong>
                    <span>{variant.title}</span>
                  </button>
                ))}
              </section>
            )}

            {lookup.variantError && (
              <p role="alert">
                {t(
                  "Could not load the complete course family",
                  "未能读取完整课程版本",
                )}{" "}
                · {lookup.variantError}
              </p>
            )}
            {lookup.status === "error" && (
              <button
                onClick={lookup.retry}
                className="inline-flex min-h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-border bg-transparent px-[9px] py-1.5 text-foreground transition-colors hover:bg-[var(--subtle-surface)] disabled:cursor-default disabled:opacity-55"
              >
                <Iconify iconify="lucide:refresh-cw" size={14} />
                {t("Retry details", "重试查询")}
              </button>
            )}
          </div>
        );
      }}
    </CourseDetailDrawer>
  );
}

// Planning resolves exact campus, term and catalog variants before opening
// the same workspace that search drives from URL state.
function PlanningDetails({
  detail,
  locale,
  mobile,
  detailId,
  tab,
  setTab,
  back,
  retry,
  actions,
  context,
}: {
  detail: PlanningCourseDetail;
  locale: Locale;
  mobile: boolean;
  detailId: string;
  tab: DetailTab;
  setTab: (tab: DetailTab) => void;
  back: () => void;
  retry: () => void;
  actions: ReactNode;
  context: ReactNode;
}) {
  const [source, setSource] = useState<"official" | "rmp">("official");
  const [instructor, setInstructor] = useState<string | null>(null);
  const preferences = usePreferences();
  const seatChecks = useSectionAvailability(detail.course, {
    visible: true,
    open: tab === "sections",
    focused: true,
    watch: preferences.enrollmentWatch,
    intervalSeconds: preferences.enrollmentWatchInterval,
  });
  return (
    <CourseDetailWorkspace
      mobile={mobile}
      detailId={detailId}
      locale={locale}
      seatChecks={seatChecks}
      detailSource={{
        mode: detail.sourceMode,
        snapshotAt: detail.fetchedAt ?? undefined,
      }}
      loading={false}
      error={false}
      tab={tab}
      focusSection={null}
      onClose={back}
      onRetry={retry}
      onTabChange={setTab}
      ratingSource={source}
      setRatingSource={(value) => {
        if (value === "official" || value === "rmp") {
          setSource(value);
          setInstructor(null);
        }
      }}
      ratingInstructor={instructor}
      setRatingInstructor={setInstructor}
      enrollmentWatch={preferences.enrollmentWatch}
      enrollmentWatchInterval={preferences.enrollmentWatchInterval}
      onEnrollmentWatchChange={preferences.setEnrollmentWatch}
      onEnrollmentWatchIntervalChange={preferences.setEnrollmentWatchInterval}
      saved={preferences.saved.some((item) => item.id === detail.course.id)}
      onSave={preferences.toggleSaved}
      planning={{ actions, context }}
    />
  );
}

"use client";
import { requirementProgress } from "@/lib/planning/snapshots";
import { auditProgramView } from "@/lib/planning/requirement-outline";
import { useId, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { CampusLabel } from "@/components/ui/campus-label";
import { Iconify } from "@/components/ui/icons";
import subjectVocabulary from "../../../data/planning/subjects.json";
import type { Plan } from "@/lib/planning/model";
import {
  prerequisiteText,
  prerequisiteReferences,
  matchesPrerequisite,
  creditLabel,
  planningCredits,
} from "@/lib/planning/course-catalog";
import { TranslateText } from "@/components/translation/translate-text";
import { CourseSaveButton } from "@/components/saved/course-save-button";
import { usePreferences } from "@/hooks/use-preferences";
import { CourseDetailTabs } from "./course-detail-tabs";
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
  function inspect(
    code: CourseCode,
    requirementId?: string,
    replacementId?: string,
  ) {
    setSelected({ code, requirementId, replacementId });
  }
  function navigate(code: CourseCode, relation: "variant" | "prerequisite") {
    setSelected((current) =>
      relation === "variant" && current ? { ...current, code } : { code },
    );
  }
  return { selected, inspect, navigate, close: () => setSelected(null) };
}
export function CourseInspector({
  code,
  plan,
  locale,
  back,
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
  blockedReason?: string;
  requirementId?: string;
  add: (code: { subject: string; number: string }) => void;
  inspect: (code: CourseCode, relation: "variant" | "prerequisite") => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const restrictionId = useId();
  const lookup = usePlanningCourse(code.subject, code.number, true);
  const preferences = usePreferences();
  const course = lookup.detail?.course;
  const prereq = course ? prerequisiteText(course.description) : null;
  const overview = prereq
    ? course?.description.slice(0, course.description.indexOf(prereq)).trim()
    : course?.description;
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
  const rating = course?.evaluation?.primary;
  return (
    <div className="min-w-0" data-analytics-area="planning_course_details">
      <button
        onClick={back}
        className="ui-components-planning-semester-board-back mb-[15px] inline-flex min-h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[7px] border border-border bg-card p-[7px_10px] text-meta text-muted-foreground transition-colors [border:1px_solid_var(--line)] hover:bg-[var(--subtle-surface)] hover:[background:var(--subtle-surface)] disabled:cursor-default disabled:opacity-55"
      >
        <Iconify iconify="lucide:arrow-left" size={15} />
        {t("Back to choices", "返回选课")}
      </button>
      <div className="mb-2 text-meta font-semibold text-primary">
        {code.subject} {code.number}
      </div>
      <h3 className="m-[0_0_12px] text-card-title leading-[1.35] tracking-[-0.02em]">
        {course?.title ??
          (lookup.status === "loading"
            ? t("Loading course…", "正在查询课程…")
            : t("Course details unavailable", "课程详情暂不可用"))}
      </h3>
      {!!lookup.variants.length && (
        <section
          aria-label={t("Available course variants", "可选的小数点课程")}
          className=""
        >
          <p>
            {t(
              "Details for this base number could not be loaded. The catalog archive has these specific variants; choose the one you want to inspect.",
              "未能取得此基础课号的详情。目录存档提供以下具体课程版本，请选择要查看的一门。",
            )}
          </p>
          {lookup.variants.map((variant) => (
            <button
              className="flex min-h-8 cursor-pointer items-center justify-between gap-2 rounded-[6px] border border-border bg-transparent p-[10px_0] text-foreground transition-colors [border-bottom:1px_solid_var(--line)] hover:bg-[var(--subtle-surface)] disabled:cursor-default disabled:opacity-55"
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
      {course && (
        <p className="filter-match-count flex flex-wrap gap-2 text-meta text-muted-foreground">
          {creditLabel(
            planningCredits({ kind: "course", credits: null }, lookup.detail)
              .range,
          )}{" "}
          {t("credits", "学分")}
          <span>
            {course.term} ·{" "}
            <CampusLabel value={course.campus} locale={locale} />
          </span>
          {rating && (
            <span>
              {rating.instrument} {rating.score?.toFixed(2)} / 5
            </span>
          )}
        </p>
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
      <div className="ui-components-planning-semester-board-detailActions m-[12px_0] flex flex-wrap items-center gap-3">
        {course && (
          <CourseSaveButton
            course={course}
            locale={locale}
            saved={preferences.saved.some((item) => item.id === course.id)}
            onSave={preferences.toggleSaved}
          />
        )}
        <Button
          type="button"
          className="h-auto min-h-11 max-w-full whitespace-normal disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100"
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
          <Iconify iconify="lucide:plus" size={16} />
          {requirementId && alreadyPlanned
            ? t("Assign to requirement", "关联此要求")
            : t("Add to selected semester", "加入所选学期")}
        </Button>
        {restriction && (
          <p
            id={restrictionId}
            role="status"
            className="basis-full text-meta text-muted-foreground"
          >
            {restriction}
          </p>
        )}
      </div>
      <div className="m-[18px_0] grid grid-cols-[minmax(0,_1fr)] gap-4 max-[750px]:grid-cols-[1fr] max-[750px]:gap-4">
        {overview && (
          <TranslateText
            text={overview}
            locale={locale}
            className="ui-components-planning-semester-board-description m-0 text-control leading-[1.65] text-muted-foreground"
          />
        )}
        <section className="ui-components-planning-semester-board-prerequisites m-0 rounded-[10px] p-3.5 [background:var(--subtle-surface)] [border-block:1px_solid_var(--line)] [border:1px_solid_var(--line)]">
          <h4 className="m-[0_0_10px] flex gap-1.5 text-card-title">
            <Iconify iconify="lucide:git-branch" size={16} />
            {t("Prerequisites & restrictions", "先修与选课条件")}
          </h4>
          {prereq ? (
            <TranslateText text={prereq} locale={locale} />
          ) : (
            <p className="text-meta leading-[1.6] text-muted-foreground">
              {t(
                "Check the course catalog for the applicable prerequisite wording.",
                "请在课程目录核对适用的先修条件。",
              )}
            </p>
          )}
          {references.length > 0 && (
            <ul className="m-[12px_0] grid grid-cols-[repeat(auto-fit,_minmax(160px,_1fr))] gap-[7px] p-0 [list-style:none]">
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
                    className="flex items-center justify-between gap-2 rounded-[7px] p-[5px_7px] [border:1px_solid_var(--line)]"
                    key={c.subject + c.number}
                  >
                    <button
                      className="inline-flex min-h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[7px] border border-border bg-transparent p-[3px_0] text-meta text-foreground transition-colors [border:0] hover:bg-[var(--subtle-surface)] hover:[background:var(--subtle-surface)] disabled:cursor-default disabled:opacity-55"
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
                            (row) =>
                              `${row.course.subject} ${row.course.number}`,
                          )
                          .join(" · ")}
                      </small>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {references.length > 0 && (
            <small className="text-meta leading-[1.6] text-muted-foreground">
              {t(
                "Follow the full wording above for alternatives, concurrent study and minimum grades.",
                "替代条件、同时修读和最低成绩请按上方完整原文核对。",
              )}
            </small>
          )}
        </section>
      </div>
      {observations.length > 0 && (
        <details className="mb-[15px] rounded-[8px] p-[10px_12px] text-meta [border:1px_solid_var(--line)]">
          <summary className="flex cursor-pointer items-center gap-[7px] [list-style:none] before:text-body before:text-primary before:[content:'+'] [&::-webkit-details-marker]:hidden [details[open]>&]:before:content-['−']">
            {t("Imported observations", "导入记录")} · {observations.length}
          </summary>
          {observations.map((c, index) => (
            <p key={c.id ?? index}>
              {t("Source", "来源")}{" "}
              {plan.documents.findIndex((d) => d.id === c.documentId) + 1} ·{" "}
              {t("Original credits", "原始学分")} {c.credits ?? "—"} ·{" "}
              <CourseStatus status={c.status} locale={locale} />
            </p>
          ))}
        </details>
      )}
      {lookup.detail && (
        <small className="text-meta leading-[1.6] text-muted-foreground">
          {lookup.detail.sourceMode === "mirror"
            ? t("Catalog snapshot", "目录快照")
            : t("Official catalog", "官方目录")}
          {lookup.detail.fetchedAt
            ? " · " + lookup.detail.fetchedAt.slice(0, 10)
            : ""}
        </small>
      )}
      {course && (
        <CourseDetailTabs key={course.id} course={course} locale={locale} />
      )}
    </div>
  );
}

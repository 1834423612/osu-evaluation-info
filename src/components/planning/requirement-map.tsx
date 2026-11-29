"use client";
import { cn } from "@/lib/utils";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { useState } from "react";
import { Iconify } from "@/components/ui/icons";
import type { Plan } from "@/lib/planning/model";
import { requirementCoverage } from "@/lib/planning/groups";
import { requirementProgress } from "@/lib/planning/snapshots";
import { planningPrograms, requirementCodes } from "@/lib/planning/programs";
import { boardCourses } from "@/lib/planning/workspace";
import { text, type Locale } from "@/lib/i18n";
import { isGraduationConstraint } from "@/lib/planning/requirement-search";
import { RequirementChoices } from "./requirement-choices";
import { CourseStatus } from "./course-status";
export function RequirementMap({
  plan,
  locale,
  addCourse,
  onReview,
  inspectCourse,
  compact = false,
  remainingOnly = false,
}: {
  plan: Plan;
  locale: Locale;
  addCourse: (c: { subject: string; number: string }) => void;
  onReview: () => void;
  inspectCourse?: (c: { subject: string; number: string }) => void;
  searchRequirement?: (title: string) => void;
  compact?: boolean;
  remainingOnly?: boolean;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [selected, setSelected] = useState("");
  const [selectedMode, setMode] = useState<
    "official" | "planned" | "unknown" | null
  >(null);
  const mode =
    selectedMode ??
    (["planned", "official", "unknown"] as const).find((m) =>
      plan.documents.some(
        (d) =>
          d.auditMode === m &&
          plan.requirements.some((r) => r.documentId === d.id),
      ),
    ) ??
    "official";
  const [remaining, setRemaining] = useState(remainingOnly);
  const documents = new Map(plan.documents.map((d) => [d.id, d]));
  const programs = planningPrograms(plan).filter(
    (p) => documents.get(p.documentId)?.auditMode === mode,
  );
  const activePrograms = selected
    ? programs.filter((p) => p.id === selected)
    : programs;
  const rules = plan.requirements.filter((r) =>
    activePrograms.some((p) => p.id === r.programId),
  );
  const roster = boardCourses(plan),
    statusPriority = {
      completed: 7,
      "in-progress": 6,
      planned: 5,
      repeated: 4,
      unknown: 3,
      failed: 2,
      withdrawn: 1,
      dropped: 0,
    },
    facts = new Map(
      roster
        .filter((r) => r.course.subject && r.course.kind !== "placeholder")
        .sort(
          (a, b) =>
            statusPriority[a.course.status] - statusPriority[b.course.status],
        )
        .map((r) => [`${r.course.subject} ${r.course.number}`, r.course]),
    );
  function branch(
    parentId: string | null,
    programId: string,
    depth = 0,
  ): React.ReactNode {
    if (depth > 24) return null;
    return rules
      .filter((r) => r.parentId === parentId && r.programId === programId)
      .map((r) => {
        const progress = requirementProgress(plan, r.id);
        if (remaining && progress.state === "satisfied") return null;
        const coverage = requirementCoverage(plan, r.id);
        const status =
          (coverage.fulfilled &&
          r.reportedStatus !== "completed" &&
          plan.schedule.groups?.some((g) => g.requirementId === r.id)
            ? "planned"
            : r.reportedStatus) ??
          (
            {
              satisfied: "completed",
              planned: "planned",
              insufficient: "remaining",
              unresolved: "remaining",
            } as const
          )[progress.state];
        const alternatives = requirementCodes(r);
        const children = rules.filter((c) => c.parentId === r.id);
        const constraint =
          r.kind === "all"
            ? t("fulfill all", "全部满足")
            : r.kind === "any"
              ? t("fulfill any", "满足任一")
              : r.minimumCredits !== null
                ? `${r.minimumCredits} ${t("credits minimum", "最低学分")}`
                : r.minimumCourses !== null
                  ? `${r.minimumCourses} ${t("course(s)", "门课程")}`
                  : "";
        return (
          <li
            key={r.id}
            className={cn(
              "relative pt-2",
              depth > 0 &&
                "before:absolute before:top-2 before:left-[-25px] before:h-5.5 before:w-6 before:rounded-bl-xl before:border-b before:border-l before:border-border before:content-[''] last:after:absolute last:after:top-[31px] last:after:bottom-0 last:after:left-[-25px] last:after:w-px last:after:bg-background last:after:content-[''] max-[600px]:before:left-[-13px] max-[600px]:before:w-3 max-[600px]:last:after:left-[-13px]",
              compact &&
                depth > 0 &&
                "before:left-[-13px] before:w-3 last:after:left-[-13px] last:after:bg-card",
            )}
          >
            <details
              className="overflow-hidden rounded-[10px] bg-card [border:1px_solid_var(--line)] [&[data-depth='0']]:[border-left:3px_solid_#679f97] [&[open]]:pb-2.5"
              open={depth < 1}
              data-depth={Math.min(depth, 3)}
              data-state={status}
            >
              <summary
                className={cn(
                  compact ? "gap-[7px] p-2" : "gap-2.5 p-[9px_12px]",
                  "flex min-h-11.5 cursor-pointer items-center rounded-[5px] [border-left:0] [border:0] [list-style:none] hover:[background:color-mix(in_srgb,_var(--primary)_3%,_var(--subtle-surface))] max-[600px]:gap-[7px] max-[600px]:p-2",
                  "[&::-webkit-details-marker]:hidden [details[open]>&]:rounded-t-[9px] [details[open]>&]:border-b [details[open]>&]:border-border",
                  depth === 0
                    ? "bg-[color-mix(in_srgb,#679f97_7%,var(--surface))]"
                    : depth === 1
                      ? "bg-[var(--subtle-surface)]"
                      : "bg-card",
                )}
              >
                <CourseStatus status={status} locale={locale} iconOnly />
                <span className="flex min-w-0 [flex:1] flex-wrap items-center gap-2 max-[600px]:gap-[5px]">
                  <strong
                    className={cn(
                      compact
                        ? "text-meta"
                        : "text-control max-[600px]:text-meta",
                      "leading-[1.5] font-semibold wrap-anywhere",
                    )}
                  >
                    {r.title ??
                      (alternatives.length
                        ? alternatives
                            .map((c) => `${c.subject} ${c.number}`)
                            .join(" / ")
                        : t("Degree requirement", "学业要求"))}
                  </strong>
                  {constraint && (
                    <span className="rounded-[4px] bg-card p-[2px_6px] text-meta font-normal text-muted-foreground [border:0]">
                      {constraint}
                      {coverage.count > 0 &&
                        ` · ${coverage.count} ${t("assigned", "已安排")}`}
                    </span>
                  )}
                </span>
                <span
                  className="ui-components-planning-requirement-map-chevron text-section-title text-muted-foreground [transition:transform_0.15s] [@media_(prefers-reduced-motion:_reduce)]:[transition:none] [details[open]>summary_&]:rotate-90"
                  aria-hidden="true"
                >
                  ›
                </span>
              </summary>
              {!!alternatives.length && (
                <div
                  className={cn(
                    "ui-components-planning-requirement-map-courseRows ml-3 grid gap-1.5 p-[8px_0_0_24px] [border-left:1px_solid_var(--line)] max-[600px]:pl-3",
                    compact && "ml-2.5 pl-3",
                  )}
                >
                  {alternatives.map((c) => {
                    const key = `${c.subject} ${c.number}`,
                      fact = facts.get(key),
                      locked =
                        fact?.status === "completed" ||
                        fact?.status === "in-progress";
                    return (
                      <div
                        className={cn(
                          "ui-components-planning-requirement-map-courseRow flex min-w-0 items-center gap-2.5 rounded-[5px] bg-card p-[8px_12px] [border:1px_solid_var(--line)] max-[600px]:flex-wrap max-[600px]:p-2",
                          compact && "flex-wrap gap-1.5 p-[7px]",
                        )}
                        key={key}
                      >
                        <CourseStatus
                          status={fact?.status ?? "remaining"}
                          locale={locale}
                          iconOnly
                        />
                        <button
                          onClick={() => inspectCourse?.(c)}
                          disabled={!inspectCourse}
                          className="inline-flex min-h-8 min-w-0 flex-1 cursor-pointer flex-wrap items-center justify-start gap-[7px] rounded-[6px] border-0 border-border bg-transparent p-0 text-left text-foreground transition-colors hover:bg-[var(--subtle-surface)] disabled:cursor-default disabled:opacity-55"
                        >
                          <b className="text-meta font-medium">{key}</b>
                          {fact?.title && (
                            <span className="text-meta text-muted-foreground">
                              {fact.title}
                            </span>
                          )}
                        </button>
                        {locked ? (
                          <small className="text-meta whitespace-nowrap text-muted-foreground max-[600px]:ml-9">
                            {fact.status === "completed"
                              ? t("Completed", "已完成")
                              : t("In progress", "正在修读")}
                          </small>
                        ) : (
                          <button
                            aria-label={`${t("Add", "添加")} ${key}`}
                            onClick={() => addCourse(c)}
                            className="inline-flex min-h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-border bg-transparent px-[9px] py-1.5 text-foreground transition-colors hover:bg-[var(--subtle-surface)] disabled:cursor-default disabled:opacity-55"
                          >
                            <Iconify iconify="lucide:plus" size={15} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              {children.length > 0 && (
                <ol
                  className={cn(
                    "mr-2.5",
                    "m-0 mr-2.5 ml-3 list-none border-l-2 border-[color-mix(in_srgb,var(--primary)_20%,var(--line))] p-0 pl-6 max-[600px]:ml-2.5 max-[600px]:pl-3",
                    compact && "ml-2.5 pl-3",
                  )}
                >
                  {branch(r.id, programId, depth + 1)}
                </ol>
              )}
              {!children.length &&
                !alternatives.length &&
                r.title &&
                !isGraduationConstraint(r.title) && (
                  <RequirementChoices
                    title={r.title}
                    relatedSubjects={[
                      ...new Set(
                        rules
                          .filter((rule) => rule.programId === programId)
                          .flatMap(requirementCodes)
                          .map((code) => code.subject),
                      ),
                    ].slice(0, 12)}
                    locale={locale}
                    unavailable={[...facts]
                      .filter(([, c]) =>
                        ["completed", "in-progress"].includes(c.status),
                      )
                      .map(([code]) => code)}
                    add={addCourse}
                    inspect={inspectCourse}
                  />
                )}
            </details>
          </li>
        );
      });
  }
  return (
    <section
      className="min-w-0"
      data-compact={compact}
      data-analytics-area="planning_requirements"
    >
      {!compact && (
        <div className="mb-5.5 flex items-center justify-between">
          <div>
            <h2 className="m-[0_0_7px] text-section-title tracking-[-0.025em]">
              {t("Track your progress", "学业进度")}
            </h2>
            <p className="m-0 text-control text-muted-foreground">
              {t(
                "Your imported BDP requirements, organized by program.",
                "按专业查看导入的 BDP 学业要求。",
              )}
            </p>
          </div>
          <Iconify
            className="text-muted-foreground"
            iconify="lucide:git-branch"
            size={30}
          />
        </div>
      )}
      <div
        className={cn(
          "ui-components-planning-requirement-map-viewModes mb-4 flex w-[fit-content] max-w-full flex-wrap gap-1 rounded-[8px] p-1 [background:var(--subtle-surface)]",
          compact && "w-full",
        )}
      >
        {(["official", "planned", "unknown"] as const)
          .filter(
            (value) =>
              value !== "unknown" ||
              plan.programs.some(
                (p) =>
                  documents.get(p.documentId)?.auditMode === "unknown" &&
                  plan.requirements.some((r) => r.programId === p.id),
              ),
          )
          .map((value) => (
            <button
              className={cn(
                "inline-flex min-h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-border bg-transparent px-[9px] py-1.5 text-foreground transition-colors hover:bg-[var(--subtle-surface)] disabled:cursor-default disabled:opacity-55",
                "p-[8px_14px] text-meta text-muted-foreground [&[aria-pressed=true]]:bg-card [&[aria-pressed=true]]:text-primary [&[aria-pressed=true]]:[box-shadow:0_1px_3px_#0000000d]",
                compact && "[flex:1] p-[6px_4px] text-meta",
                compact && "flex-1 p-[6px_4px] text-meta",
              )}
              key={value}
              aria-pressed={mode === value}
              onClick={() => {
                setMode(value);
                setSelected("");
              }}
            >
              {value === "official"
                ? t("Official", "Official · 正式要求")
                : value === "planned"
                  ? t("Planned", "Planned · 规划要求")
                  : t("Other reports", "其他报告")}
            </button>
          ))}
      </div>
      <div
        className={cn(
          "ui-components-planning-requirement-map-toolbar mb-5 flex flex-wrap items-end justify-between gap-3",
          compact && "mb-2 gap-2",
        )}
      >
        <label className="grid max-w-150 min-w-0 [flex:1] gap-[7px] text-meta text-muted-foreground">
          {t("Program", "专业")}
          <ChoiceSelect
            className="max-w-full text-left"
            value={selected}
            onValueChange={(value) => setSelected(value)}
          >
            <option value="">{t("All programs", "全部专业要求")}</option>
            {programs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title ?? p.code ?? t("Program", "专业")}
              </option>
            ))}
          </ChoiceSelect>
        </label>
        <button
          className="ui-components-planning-requirement-map-check inline-flex min-h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-border bg-transparent px-[9px] py-1.5 text-meta text-foreground transition-colors [border:1px_solid_var(--line)] hover:bg-[var(--subtle-surface)] disabled:cursor-default disabled:opacity-55 [&[aria-pressed=true]]:text-primary [&[aria-pressed=true]]:[background:color-mix(in_srgb,_var(--primary)_8%,_var(--surface))]"
          aria-pressed={remaining}
          onClick={() => setRemaining(!remaining)}
        >
          {t("Hide completed", "隐藏已完成")}
        </button>
      </div>
      {rules.length ? (
        activePrograms.map((program) => (
          <div key={program.id}>
            <div
              className={cn(
                "ui-components-planning-requirement-map-program p-[14px_0_18px]",
                compact && "p-[12px_0]",
              )}
            >
              <h3
                className={cn(
                  "m-[0_0_6px] text-card-title font-semibold",
                  compact && "text-card-title",
                )}
              >
                {program.title ?? program.code}
              </h3>
              {program.declaration === "undeclared" && (
                <span className="mr-3.5 [display:inline-block] text-meta text-muted-foreground">
                  {t("Not declared", "目标专业 · 未正式注册")}
                </span>
              )}
              {program.appliedVersion && (
                <span className="mr-3.5 [display:inline-block] text-meta text-muted-foreground">
                  Applied Version {program.appliedVersion}
                </span>
              )}
              {program.catalogTerm && (
                <span className="mr-3.5 [display:inline-block] text-meta text-muted-foreground">
                  Catalog Term {program.catalogTerm}
                </span>
              )}
            </div>
            <ol className="ui-components-planning-requirement-map-tree m-0 p-0 [list-style:none]">
              {branch(null, program.id)}
            </ol>
          </div>
        ))
      ) : (
        <div className="p-6 text-center text-muted-foreground">
          <Iconify className="m-auto" iconify="lucide:git-branch" size={32} />
          <h3 className="text-card-title text-foreground">
            {t("Bring your degree requirements", "导入你的专业要求")}
          </h3>
          <p className="text-meta leading-[1.6]">
            {t(
              "Import the Official or Planned audit from Track Progress.",
              "从 Track Progress 导入 Official 或 Planned 审核报告。",
            )}
          </p>
          <button
            onClick={onReview}
            className="inline-flex min-h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-border bg-transparent px-[9px] py-1.5 text-foreground transition-colors hover:bg-[var(--subtle-surface)] disabled:cursor-default disabled:opacity-55"
          >
            {t("Import reports", "导入报告")}
          </button>
        </div>
      )}
      {!compact && (
        <p className="course-credits preview-summary-label helper-text m-[22px_0_0] text-meta leading-[1.7] text-muted-foreground">
          {t(
            "BDP report status reflects the export date. New planning choices do not change your official degree audit.",
            "BDP 状态对应报告导出时的结果。本站新增的课程安排不会修改官方毕业审核。",
          )}
        </p>
      )}
    </section>
  );
}

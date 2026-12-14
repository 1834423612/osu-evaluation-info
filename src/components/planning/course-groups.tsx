"use client";
import { PlanAction } from "./plan-action";
import { useState } from "react";
import { Iconify } from "@/components/ui/icons";
import type { Plan } from "@/lib/planning/model";
import {
  actionableRequirements,
  requirementCoverage,
  createAlternativeGroup,
  moveCourseGroup,
  removeCourseGroup,
  editAlternativeGroup,
} from "@/lib/planning/groups";
import { planningPrograms } from "@/lib/planning/programs";
import { boardCourses, semesterLabel } from "@/lib/planning/workspace";
import { browserUuid } from "@/lib/uuid";
import { text, type Locale } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { ChoiceSelect } from "@/components/ui/choice-select";
type Props = {
  plan: Plan;
  locale: Locale;
  choose: (id: string, term?: string) => void;
};
export function PendingRequirements({ plan, locale, choose }: Props) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const pending = actionableRequirements(plan).filter(
    (r) =>
      !requirementCoverage(plan, r.id).fulfilled &&
      !plan.schedule.groups?.some((g) => g.requirementId === r.id),
  );
  if (!pending.length) return null;
  return (
    <details
      className="group/pending min-w-0 border-y border-[#ead9ab] bg-[#fff5d9]/75"
      data-analytics-area="planning_pending"
    >
      <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-3 py-1 text-control font-medium hover:bg-[#ffefbf] focus-visible:-outline-offset-2 sm:min-h-9 [&::-webkit-details-marker]:hidden">
        <Iconify
          iconify="lucide:layers"
          size={16}
          className="shrink-0 text-muted-foreground"
        />
        {t("Requirements to arrange", "待安排的学业要求")}
        <span className="text-meta font-normal text-muted-foreground tabular-nums">
          {pending.length}
        </span>
        <Iconify
          className="ms-auto shrink-0 text-muted-foreground group-open/pending:rotate-180"
          iconify="lucide:chevron-down"
          size={16}
        />
      </summary>
      {planningPrograms(plan).map((p) => {
        const rules = pending.filter((r) => r.programId === p.id);
        return rules.length ? (
          <details key={p.id} className="mx-3 border-t border-border">
            <summary className="flex min-h-11 cursor-pointer items-center gap-2 py-1 text-control before:w-4 before:shrink-0 before:text-center before:text-primary before:[content:'+'] sm:min-h-9 [&::-webkit-details-marker]:hidden [details[open]>&]:before:content-['−']">
              {p.title ?? p.code}
              <span className="ml-auto text-meta text-muted-foreground tabular-nums">
                {rules.length}
              </span>
            </summary>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))] gap-2 pb-2">
              {rules.map((r) => {
                const coverage = requirementCoverage(plan, r.id);
                return (
                  <button
                    className="flex min-h-11 min-w-0 cursor-pointer flex-col items-start gap-1 rounded-md border border-dashed border-border bg-card px-2.5 py-1.5 text-left text-meta hover:border-primary/50 hover:bg-muted"
                    key={r.id}
                    onClick={() => choose(r.id)}
                  >
                    <strong className="text-meta wrap-anywhere">
                      {r.title?.split(/\s+[–—-]\s+Choose/i)[0] ??
                        r.alternatives
                          .map((c) => `${c.subject} ${c.number}`)
                          .join(" / ")}
                    </strong>
                    <span className="flex w-full flex-wrap items-center gap-x-2 text-meta text-muted-foreground">
                      <small className="text-meta tabular-nums empty:hidden">
                        {r.kind === "any" &&
                        plan.requirements.some(
                          (child) => child.parentId === r.id,
                        )
                          ? t("Choose one course pathway", "选择一组课程方案")
                          : coverage.minimumCourses > 0 &&
                            `${coverage.count}/${coverage.minimumCourses} ${t("courses", "门课程")}`}
                        {coverage.minimumCredits > 0 &&
                          `${coverage.minimumCourses > 0 ? " · " : ""}${coverage.credits}/${coverage.minimumCredits} ${t("credits", "学分")}`}
                      </small>
                      <span className="inline-flex items-center gap-1 text-primary">
                        <Iconify iconify="lucide:plus" size={12} />
                        {t("Choose courses", "选择课程")}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </details>
        ) : null;
      })}
    </details>
  );
}
export function SemesterGroups({
  plan,
  term,
  terms,
  locale,
  choose,
  update,
}: {
  term: string;
  terms: string[];
  update: (fn: (p: Plan) => Plan) => void;
} & Props) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [selected, setSelected] = useState<string[]>([]),
    [error, setError] = useState("");
  const courses = plan.semesters.flatMap((s) => s.courses);
  const groups = plan.schedule.groups ?? [];
  const used = new Set(groups.flatMap((g) => g.courseIds));
  const placed = new Set(
    boardCourses(plan)
      .filter((row) => row.term === term)
      .map((row) => row.course.id),
  );
  const eligible = courses.filter(
    (c) =>
      c.id &&
      placed.has(c.id) &&
      c.kind === "course" &&
      c.status === "planned" &&
      !used.has(c.id),
  );
  const candidates = [
    ...new Map(eligible.map((c) => [`${c.subject} ${c.number}`, c])).values(),
  ];
  const eligibleSelection = selected.filter((id) =>
    candidates.some((c) => c.id === id),
  );
  return (
    <div className="grid gap-2" data-analytics-area="planning_groups">
      {groups
        .filter((g) => (g.term?.replace(/ /g, "") ?? "unassigned") === term)
        .map((g) => {
          const coverage = g.requirementId
            ? requirementCoverage(plan, g.requirementId)
            : null;
          return (
            <article
              key={g.id}
              className="flex min-w-0 flex-col items-stretch gap-[7px] rounded-[9px] bg-card p-2.5 text-left text-meta [border:1px_dashed_color-mix(in_srgb,_var(--primary)_40%,_var(--line))] [&[data-filled='true']]:[border-style:solid] [&[data-kind='alternatives']]:[border-color:#8b78bc] [&[data-kind='alternatives']]:[background:color-mix(in_srgb,_#a99add_8%,_var(--surface))]"
              data-kind={g.kind}
              data-filled={coverage?.fulfilled ?? Boolean(g.selectedCourseId)}
            >
              <header className="flex items-center gap-2">
                <strong className="min-w-0 flex-1 wrap-anywhere">
                  {g.kind === "alternatives"
                    ? t("Choose one alternative", "备选课程 · 多选一")
                    : g.title}
                </strong>
                <PlanAction
                  locale={locale}
                  title={t("Remove group?", "移除分组？")}
                  item={g.title + " · " + semesterLabel(term, locale)}
                  description={t(
                    "Courses stay in your plan. This removes the group and its links to the program requirements.",
                    "课程会保留在规划中。移除分组时，也会解除该组与专业要求的关联。",
                  )}
                  label={t("Remove group", "移除分组")}
                  trigger={(open) => (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      onClick={open}
                      className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                      aria-label={t("Remove group", "移除分组")}
                    >
                      <Iconify iconify="lucide:x" size={15} />
                    </Button>
                  )}
                  confirm={() => update((p) => removeCourseGroup(p, g.id))}
                />
              </header>
              {coverage && (
                <small className="flex items-center gap-[5px] text-muted-foreground">
                  {coverage.minimumCourses > 0 &&
                    `${coverage.count}/${coverage.minimumCourses} ${t("courses", "门课程")}`}
                  {coverage.minimumCredits > 0 &&
                    `${coverage.minimumCourses > 0 ? " · " : ""}${coverage.credits}/${coverage.minimumCredits} ${t("credits", "学分")}`}
                  {coverage.fulfilled && (
                    <Iconify iconify="lucide:check" size={13} />
                  )}
                </small>
              )}
              <div className="flex flex-wrap gap-[5px]">
                {g.courseIds.map((id) => {
                  const c = courses.find((c) => c.id === id);
                  if (!c) return null;
                  return g.kind === "alternatives" ? (
                    <span
                      key={id}
                      className="inline-flex max-w-full items-stretch rounded-md border border-[#b8acd0] bg-[color-mix(in_srgb,#a99add_14%,var(--surface))]"
                    >
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 min-w-0 shrink gap-1 rounded-e-none px-2 text-meta hover:bg-muted aria-pressed:bg-success-soft aria-pressed:text-success"
                        aria-pressed={g.selectedCourseId === id}
                        onClick={() =>
                          update((p) => ({
                            ...p,
                            schedule: {
                              ...p.schedule,
                              groups: p.schedule.groups?.map((row) =>
                                row.id === g.id
                                  ? {
                                      ...row,
                                      selectedCourseId:
                                        row.selectedCourseId === id ? null : id,
                                    }
                                  : row,
                              ),
                            },
                          }))
                        }
                      >
                        {g.selectedCourseId === id && (
                          <Iconify iconify="lucide:check" size={12} />
                        )}{" "}
                        {c.subject} {c.number}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="h-auto rounded-s-none border-s border-[#b8acd0] text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        title={t("Move out of group", "移出备选组")}
                        aria-label={`${t("Move out of group", "移出备选组")} ${c.subject} ${c.number}`}
                        onClick={() =>
                          update((p) =>
                            editAlternativeGroup(p, g.id, id, false),
                          )
                        }
                      >
                        <Iconify iconify="lucide:x" size={14} />
                      </Button>
                    </span>
                  ) : (
                    <span
                      className="rounded-[4px] p-[3px_5px] [background:var(--subtle-surface)]"
                      key={id}
                    >
                      {c.subject} {c.number}
                    </span>
                  );
                })}
              </div>
              {g.kind === "alternatives" && (
                <ChoiceSelect
                  className="inline-flex min-h-7 cursor-pointer items-center gap-[5px] self-start rounded-[5px] p-[5px_7px] text-meta [background:var(--subtle-surface)] [border:1px_solid_var(--line)] hover:[background:color-mix(in_srgb,_var(--primary)_12%,_var(--surface))]"
                  aria-label={t("Add alternative course", "添加备选课程")}
                  value=""
                  onValueChange={(courseId) => {
                    if (courseId)
                      update((p) =>
                        editAlternativeGroup(p, g.id, courseId, true),
                      );
                  }}
                >
                  <option value="">
                    {t("Add a planned course…", "添加已有计划课程…")}
                  </option>
                  {courses
                    .filter(
                      (course) =>
                        course.id &&
                        course.status === "planned" &&
                        course.kind === "course" &&
                        !used.has(course.id),
                    )
                    .map((course) => (
                      <option key={course.id} value={course.id}>
                        {course.subject} {course.number} · {course.title}
                      </option>
                    ))}
                </ChoiceSelect>
              )}
              {g.requirementId && !coverage?.fulfilled && (
                <button
                  className="inline-flex min-h-8 cursor-pointer items-center justify-center gap-[5px] self-start rounded-[5px] border border-border bg-transparent p-[5px_7px] text-meta text-foreground transition-colors [background:var(--subtle-surface)] [border:1px_solid_var(--line)] hover:bg-[var(--subtle-surface)] hover:[background:color-mix(in_srgb,_var(--primary)_12%,_var(--surface))] disabled:cursor-default disabled:opacity-55"
                  onClick={() => choose(g.requirementId!, term)}
                >
                  <Iconify iconify="lucide:plus" size={13} />
                  {t("Add another course", "继续选择课程")}
                </button>
              )}
              <ChoiceSelect
                className="inline-flex min-h-7 cursor-pointer items-center gap-[5px] self-start rounded-[5px] p-[5px_7px] text-meta [background:var(--subtle-surface)] [border:1px_solid_var(--line)] hover:[background:color-mix(in_srgb,_var(--primary)_12%,_var(--surface))]"
                aria-label={t("Move group to semester", "移动分组学期")}
                value={term}
                onValueChange={(value) =>
                  update((p) =>
                    moveCourseGroup(
                      p,
                      g.id,
                      value === "unassigned" ? null : value,
                    ),
                  )
                }
              >
                <option value="unassigned">{t("To arrange", "待安排")}</option>
                {terms.map((value) => (
                  <option key={value} value={value}>
                    {semesterLabel(value, locale)}
                  </option>
                ))}
              </ChoiceSelect>
            </article>
          );
        })}
      {term !== "unassigned" && candidates.length > 1 && (
        <details className="group/alternatives mb-2 rounded-[7px] bg-card p-[0_10px] [border:1px_solid_var(--line)]">
          <summary className="flex min-h-10 cursor-pointer items-center gap-[5px] p-[7px_0] text-meta text-muted-foreground [list-style:none] [&::-webkit-details-marker]:hidden">
            <Iconify
              iconify="lucide:plus"
              size={15}
              className="group-open/alternatives:rotate-45"
            />
            {t("Alternative course group", "备选课程组")}
            <span className="ms-auto tabular-nums">
              {eligibleSelection.length} / {candidates.length}
            </span>
          </summary>
          <p className="text-meta text-muted-foreground">
            {t(
              "Select two or more courses, then choose one for this semester.",
              "先选至少两门课程组成备选组，再确定本学期修读哪一门。",
            )}
          </p>
          <div className="m-[8px_0] flex max-h-40 flex-col gap-0.5 overflow-auto overscroll-contain text-meta">
            {candidates.map((c) => (
              <label
                className="flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-1.5 hover:bg-muted has-checked:bg-success-soft"
                key={c.id}
              >
                <input
                  type="checkbox"
                  className="size-4 shrink-0 accent-primary"
                  checked={selected.includes(c.id!)}
                  onChange={(e) =>
                    setSelected((ids) =>
                      e.target.checked
                        ? [...ids, c.id!]
                        : ids.filter((id) => id !== c.id),
                    )
                  }
                />
                {c.subject} {c.number}
                {c.title && (
                  <span
                    className="min-w-0 flex-1 truncate text-muted-foreground"
                    title={c.title}
                  >
                    {c.title}
                  </span>
                )}
              </label>
            ))}
          </div>
          <Button
            type="button"
            size="sm"
            className="mb-2"
            disabled={eligibleSelection.length < 2}
            onClick={() => {
              try {
                const next = createAlternativeGroup(
                  plan,
                  eligibleSelection,
                  term,
                  browserUuid,
                );
                update(() => next);
                setSelected([]);
                setError("");
              } catch {
                setError(
                  t(
                    "Choose at least two available planned courses.",
                    "请选择至少两门未分组的计划课程。",
                  ),
                );
              }
            }}
          >
            {t("Create group", "创建备选组")}
          </Button>
          <p role="status">{error}</p>
        </details>
      )}
    </div>
  );
}

"use client";
import { useState } from "react";
import { Iconify } from "@/components/ui/icons";
import type { Plan } from "@/lib/planning/model";
import {
  actionableRequirements,
  requirementCoverage,
  createAlternativeGroup,
  moveCourseGroup,
  editAlternativeGroup,
} from "@/lib/planning/groups";
import { planningPrograms } from "@/lib/planning/programs";
import { boardCourses, semesterLabel } from "@/lib/planning/workspace";
import { browserUuid } from "@/lib/uuid";
import { text, type Locale } from "@/lib/i18n";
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
      className="mb-4 rounded-[12px] bg-card p-3.5 [border:1px_solid_var(--line)]"
      data-analytics-area="planning_pending"
    >
      <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-card-title">
        <Iconify iconify="lucide:layers" size={17} />
        {t("Requirements to arrange", "待安排的学业要求")}
        <span>{pending.length}</span>
        <Iconify className="ms-auto" iconify="lucide:chevron-down" size={16} />
      </summary>
      {planningPrograms(plan).map((p) => {
        const rules = pending.filter((r) => r.programId === p.id);
        return rules.length ? (
          <details key={p.id}>
            <summary className="flex cursor-pointer items-center gap-2.5 p-[11px_0] text-meta [border-top:1px_solid_var(--line)] [list-style:none] before:w-4.5 before:shrink-0 before:text-body before:text-primary before:[content:'+'] [&::-webkit-details-marker]:hidden [details[open]>&]:before:content-['−']">
              {p.title ?? p.code}
              <span className="ml-auto text-muted-foreground">
                {rules.length}
              </span>
            </summary>
            <div className="grid grid-cols-[repeat(auto-fit,_minmax(190px,_1fr))] gap-2 p-[4px_0_12px]">
              {rules.map((r) => {
                const coverage = requirementCoverage(plan, r.id);
                return (
                  <button
                    className="ui-components-planning-course-groups-requirement flex min-h-8 min-w-0 cursor-pointer flex-col items-stretch justify-start gap-[7px] rounded-[9px] border border-border bg-card p-2.5 text-left text-meta text-foreground transition-colors [border:1px_dashed_color-mix(in_srgb,_var(--primary)_35%,_var(--line))] hover:bg-[var(--subtle-surface)] disabled:cursor-default disabled:opacity-55 [&:hover]:[background:var(--subtle-surface)]"
                    key={r.id}
                    onClick={() => choose(r.id)}
                  >
                    <strong className="text-meta wrap-anywhere">
                      {r.title?.split(/\s+[–—-]\s+Choose/i)[0] ??
                        r.alternatives
                          .map((c) => `${c.subject} ${c.number}`)
                          .join(" / ")}
                    </strong>
                    <small>
                      {r.kind === "any" &&
                      plan.requirements.some((child) => child.parentId === r.id)
                        ? t("Choose one course pathway", "选择一组课程方案")
                        : coverage.minimumCourses > 0 &&
                          `${coverage.count}/${coverage.minimumCourses} ${t("courses", "门课程")}`}
                      {coverage.minimumCredits > 0 &&
                        `${coverage.minimumCourses > 0 ? " · " : ""}${coverage.credits}/${coverage.minimumCredits} ${t("credits", "学分")}`}
                    </small>
                    <span className="flex items-center gap-[5px] text-muted-foreground">
                      <Iconify iconify="lucide:plus" size={12} />
                      {t("Choose courses", "选择课程")}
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
                <strong className="[flex:1]">
                  {g.kind === "alternatives"
                    ? t("Choose one alternative", "备选课程 · 多选一")
                    : g.title}
                </strong>
                <button
                  className="inline-flex min-h-8 cursor-pointer items-center justify-center gap-[5px] rounded-[5px] border border-border bg-transparent p-[3px] text-meta text-foreground transition-colors [background:var(--subtle-surface)] [border:1px_solid_var(--line)] hover:bg-[var(--subtle-surface)] hover:[background:color-mix(in_srgb,_var(--primary)_12%,_var(--surface))] disabled:cursor-default disabled:opacity-55"
                  aria-label={t("Remove group", "移除分组")}
                  onClick={() =>
                    update((p) => ({
                      ...p,
                      schedule: {
                        ...p.schedule,
                        groups: p.schedule.groups?.filter(
                          (row) => row.id !== g.id,
                        ),
                      },
                    }))
                  }
                >
                  <Iconify iconify="lucide:x" size={13} />
                </button>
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
                      className="ui-components-planning-course-groups-member inline-flex items-center gap-0.5 rounded-[4px] p-[3px_5px] [background:var(--subtle-surface)]"
                    >
                      <button
                        className="inline-flex min-h-8 cursor-pointer items-center justify-center gap-[5px] rounded-[5px] border border-border bg-transparent p-[5px_7px] text-meta text-foreground transition-colors [background:var(--subtle-surface)] [border:0] hover:bg-[var(--subtle-surface)] hover:[background:color-mix(in_srgb,_var(--primary)_12%,_var(--surface))] disabled:cursor-default disabled:opacity-55 [&[aria-pressed=true]]:[background:color-mix(in_srgb,_#29a383_18%,_var(--surface))]"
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
                      </button>
                      <button
                        className="inline-flex min-h-8 cursor-pointer items-center justify-center gap-[5px] rounded-[5px] border border-border bg-transparent p-[5px_7px] text-meta text-foreground transition-colors [background:var(--subtle-surface)] [border:0] hover:bg-[var(--subtle-surface)] hover:[background:color-mix(in_srgb,_var(--primary)_12%,_var(--surface))] disabled:cursor-default disabled:opacity-55"
                        aria-label={`${t("Move out of group", "移出备选组")} ${c.subject} ${c.number}`}
                        onClick={() =>
                          update((p) =>
                            editAlternativeGroup(p, g.id, id, false),
                          )
                        }
                      >
                        <Iconify iconify="lucide:x" size={12} />
                      </button>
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
        <details className="mb-2 rounded-[7px] bg-card p-[0_10px] [border:1px_solid_var(--line)]">
          <summary className="flex min-h-8 cursor-pointer items-center gap-[5px] p-[7px_0] text-meta text-muted-foreground [list-style:none] [&::-webkit-details-marker]:hidden [details[open]>&]:before:content-['−']">
            <Iconify iconify="lucide:plus" size={13} />
            {t("Alternative course group", "备选课程组")}
          </summary>
          <div className="m-[8px_0] flex max-h-40 flex-col gap-1.5 overflow-auto text-meta">
            {candidates.map((c) => (
              <label className="flex items-center gap-1.5" key={c.id}>
                <input
                  type="checkbox"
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
              </label>
            ))}
          </div>
          <button
            className="inline-flex min-h-8 cursor-pointer items-center justify-center gap-[5px] rounded-[5px] border border-border bg-transparent p-[5px_7px] text-meta text-foreground transition-colors [background:var(--subtle-surface)] [border:1px_solid_var(--line)] hover:bg-[var(--subtle-surface)] hover:[background:color-mix(in_srgb,_var(--primary)_12%,_var(--surface))] disabled:cursor-default disabled:opacity-55"
            disabled={selected.length < 2}
            onClick={() => {
              try {
                const next = createAlternativeGroup(
                  plan,
                  selected,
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
          </button>
          <p role="status">{error}</p>
        </details>
      )}
    </div>
  );
}

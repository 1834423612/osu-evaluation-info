"use client";
import { Checkbox } from "@/components/ui/checkbox";
import { PlanningDialog } from "./planning-surface";
import { PlanAction } from "./plan-action";
import { useState } from "react";
import { Iconify } from "@/components/ui/icons";
import type { Plan } from "@/lib/planning/model";
import {
  actionableRequirements,
  requirementCoverage,
  createAlternativeGroup,
  toggleAlternative,
  moveCourseGroup,
  removeCourseGroup,
  editAlternativeGroup,
} from "@/lib/planning/groups";
import { auditPrograms } from "@/lib/planning/audit-groups";
import { AuditRole, auditName } from "./audit-identity";
import { planningPrograms } from "@/lib/planning/programs";
import { hasGroupResult, resultPlan } from "@/lib/planning/course-results";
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
  const [open, setOpen] = useState(false);
  const title = t("Requirements to arrange", "待安排的学业要求");
  const pending = actionableRequirements(plan).filter(
    (r) =>
      !requirementCoverage(plan, r.id).fulfilled &&
      !plan.schedule.groups?.some((g) => g.requirementId === r.id),
  );
  if (!pending.length) return null;
  // A report can apply the same GE rule to more than one major. Offer
  // that requirement once and keep its source id for course assignment.
  const owners = new Map<string, Plan["programs"]>();
  const programs = open ? planningPrograms(plan) : [];
  for (const program of programs) {
    for (const part of auditPrograms(plan, program)) {
      const parents = owners.get(part.id) ?? [];
      parents.push(program);
      owners.set(part.id, parents);
    }
  }
  const groups = new Map<
    string,
    { parents: Plan["programs"]; rules: typeof pending }
  >();
  if (open)
    for (const rule of pending) {
      const parents = owners.get(rule.programId);
      if (!parents) continue;
      const key = parents.map((p) => p.id).join("|");
      const group = groups.get(key) ?? { parents, rules: [] };
      group.rules.push(rule);
      groups.set(key, group);
    }
  return (
    <div data-analytics-area="planning_pending">
      <Button
        type="button"
        variant="outline"
        className="min-h-10 w-full justify-start gap-2 rounded-xl border-slate-200 bg-white px-3 text-control font-medium text-slate-700 shadow-none"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Iconify
          iconify="lucide:layers"
          size={16}
          className="shrink-0 text-slate-500"
        />
        {title}
        <span className="text-meta font-normal text-slate-600 tabular-nums">
          {pending.length}
        </span>
        <Iconify
          className="ms-auto shrink-0 text-slate-500"
          iconify="lucide:chevron-right"
          size={16}
        />
      </Button>
      {open && (
        <PlanningDialog
          open
          guard={false}
          onOpenChange={setOpen}
          title={title}
          description={t(
            "Choose a requirement to find courses.",
            "选择一项学业要求，查找可用的课程。",
          )}
          closeLabel={t("Close", "关闭")}
        >
          <div className="grid gap-4" data-telemetry-private>
            {[...groups].map(([key, { parents, rules }]) => {
              return (
                <section key={key} className="min-w-0">
                  <h3 className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-control font-semibold wrap-anywhere">
                    {parents.length === 1 ? (
                      <AuditRole
                        plan={plan}
                        program={parents[0]}
                        locale={locale}
                      />
                    ) : (
                      <span className="text-meta text-teal-800">
                        {t("Shared requirements", "共同毕业要求")}
                      </span>
                    )}
                    {parents.map((p) => auditName(p, locale)).join(" / ")}
                    <span className="ml-auto text-meta text-muted-foreground tabular-nums">
                      {rules.length}
                    </span>
                  </h3>
                  <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))] gap-2 pb-2">
                    {rules.map((r) => {
                      const coverage = requirementCoverage(plan, r.id);
                      return (
                        <button
                          className="flex min-h-11 min-w-0 cursor-pointer flex-col items-start gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left text-meta hover:border-primary/50 hover:bg-muted"
                          key={r.id}
                          onClick={() => {
                            setOpen(false);
                            choose(r.id);
                          }}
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
                                ? t(
                                    "Choose one course pathway",
                                    "选择一组课程方案",
                                  )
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
                </section>
              );
            })}
          </div>
        </PlanningDialog>
      )}
    </div>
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
  const [open, setOpen] = useState(false);
  const title = t("Alternative course group", "备选课程组");
  const [selected, setSelected] = useState<string[]>([]),
    [error, setError] = useState("");
  const projection = resultPlan(plan);
  const courses = projection.semesters.flatMap((s) => s.courses);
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
      c.userStatus !== "withdrawn-w" &&
      c.userStatus !== "dropped-no-w" &&
      !used.has(c.id),
  );
  const candidates = [
    ...new Map(eligible.map((c) => [`${c.subject} ${c.number}`, c])).values(),
  ];
  const eligibleSelection = selected.filter((id) =>
    candidates.some((c) => c.id === id),
  );
  return (
    <div
      className="mt-2 grid min-w-0 gap-2 empty:hidden"
      data-analytics-area="planning_groups"
    >
      {groups
        .filter((g) => (g.term?.replace(/ /g, "") ?? "unassigned") === term)
        .map((g) => {
          const survey =
            g.kind === "alternatives" && g.title === "University Survey";
          const locked = hasGroupResult(projection, g);
          const coverage = g.requirementId
            ? requirementCoverage(plan, g.requirementId)
            : null;
          return (
            <article
              key={g.id}
              className="flex min-w-0 flex-col items-stretch gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-left text-meta data-[kind=alternatives]:border-violet-200 data-[kind=alternatives]:bg-violet-50/70"
              data-kind={g.kind}
              data-filled={coverage?.fulfilled ?? Boolean(g.selectedCourseId)}
            >
              <header className="flex items-center gap-2">
                <strong className="min-w-0 flex-1 wrap-anywhere">
                  {survey
                    ? g.selectedCourseId
                      ? t("Survey · filled", "Survey · 已安排")
                      : t("Survey · choose a course", "Survey · 待安排")
                    : g.kind === "alternatives"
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
                      disabled={locked}
                      aria-label={t("Remove group", "移除分组")}
                    >
                      <Iconify iconify="lucide:x" size={15} />
                    </Button>
                  )}
                  confirm={() => update((p) => removeCourseGroup(p, g.id))}
                />
              </header>
              {survey && (
                <p className="text-meta text-muted-foreground">
                  {t(
                    "Any selected course fills this draft slot. Confirm eligibility with your college.",
                    "选择任意课程即可填入规划，是否认可请向学院核实。",
                  )}
                </p>
              )}
              {coverage && (
                <small className="flex items-center gap-1.5 text-meta text-slate-600 tabular-nums">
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
                      className="inline-flex max-w-full items-stretch rounded-lg border border-violet-300 bg-white"
                    >
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 min-w-0 shrink gap-1 rounded-e-none px-2 text-meta hover:bg-muted aria-pressed:bg-success-soft aria-pressed:text-success"
                        disabled={locked}
                        aria-pressed={g.selectedCourseId === id}
                        onClick={() =>
                          update((p) => toggleAlternative(p, g.id, id))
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
                        className="h-auto rounded-s-none border-s border-violet-300 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        disabled={locked}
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
              {!locked && g.kind === "alternatives" && (
                <ChoiceSelect
                  className="cursor-pointer self-start rounded-lg border-slate-200 bg-white px-2 py-1 text-meta hover:bg-slate-50 data-[size=default]:min-h-9"
                  aria-label={t("Add alternative course", "添加备选课程")}
                  value=""
                  onValueChange={(courseId) => {
                    if (courseId)
                      update((p) =>
                        survey
                          ? toggleAlternative(
                              editAlternativeGroup(p, g.id, courseId, true),
                              g.id,
                              courseId,
                            )
                          : editAlternativeGroup(p, g.id, courseId, true),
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
                        {[course.subject, course.number, course.title]
                          .filter(Boolean)
                          .join(" ")}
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
                className="cursor-pointer self-start rounded-lg border-slate-200 bg-white px-2 py-1 text-meta hover:bg-slate-50 data-[size=default]:min-h-9"
                disabled={locked}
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
        <>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-haspopup="dialog"
            onClick={() => setOpen(true)}
            className="w-full justify-start gap-1.5 rounded-lg bg-slate-50 px-2 text-meta font-medium text-slate-600 hover:bg-slate-100"
          >
            <Iconify iconify="lucide:plus" size={15} />
            {title}
            <span className="ms-auto tabular-nums">
              {eligibleSelection.length ? eligibleSelection.length + " / " : ""}
              {candidates.length}
            </span>
          </Button>
          {open && (
            <PlanningDialog
              open
              onOpenChange={setOpen}
              title={title}
              guard={false}
              description={
                semesterLabel(term, locale) +
                " · " +
                t(
                  "Select two or more courses, then choose one for this semester.",
                  "先选至少两门课程组成备选组，再确定本学期修读哪一门。",
                )
              }
              closeLabel={t("Close", "关闭")}
            >
              <div className="grid gap-3">
                <div className="grid divide-y divide-slate-200 text-control">
                  {candidates.map((c) => (
                    <label
                      className="flex min-h-12 cursor-pointer items-center gap-2 rounded-lg px-2 py-2 font-semibold hover:bg-slate-50 has-checked:bg-success-soft"
                      key={c.id}
                    >
                      <Checkbox
                        checked={selected.includes(c.id!)}
                        onCheckedChange={(nextChecked) =>
                          setSelected((ids) =>
                            nextChecked
                              ? [...ids, c.id!]
                              : ids.filter((id) => id !== c.id),
                          )
                        }
                      />
                      {c.subject} {c.number}
                      {c.title && (
                        <span
                          className="min-w-0 flex-1 text-meta font-normal wrap-anywhere text-muted-foreground"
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
                      setOpen(false);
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
                <p
                  className="text-meta text-primary empty:hidden"
                  role="status"
                >
                  {error}
                </p>
              </div>
            </PlanningDialog>
          )}
        </>
      )}
    </div>
  );
}

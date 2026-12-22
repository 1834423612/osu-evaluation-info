import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { Iconify } from "@/components/ui/icons";
import { Input } from "@/components/ui/input";
import { displayGpa, simulateSemester } from "@/lib/gpa/calculation";
import { text, type Locale } from "@/lib/i18n";
import { finalGrades, type FinalGrade } from "@/lib/planning/final-grades";
import type { Plan } from "@/lib/planning/model";
import { canFinish } from "@/lib/planning/record-results";
import { placedCatalogEvidence, termOrder } from "@/lib/planning/schedule";
import { boardCourses, semesterLabel } from "@/lib/planning/workspace";
import { numberValue } from "./number-field";

type Trial = {
  id: number;
  source?: string;
  code?: string;
  term?: string;
  hours: string;
  grade: FinalGrade | "";
};
const blank = (id: number): Trial => ({ id, hours: "3", grade: "" });

export function WhatIf({
  locale,
  plan,
  prior,
}: {
  locale: Locale;
  plan: Plan;
  prior: { gpa: number; units: number } | null;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const seq = useRef(1);
  const [rows, setRows] = useState<Trial[]>([blank(1)]);
  const pending = useMemo(() => {
    const inactive = new Set(
      plan.schedule.groups?.flatMap((g) =>
        g.kind === "alternatives"
          ? g.courseIds.filter((id) => id !== g.selectedCourseId)
          : [],
      ),
    );
    return boardCourses(plan)
      .filter((r) => canFinish(r) && !inactive.has(r.course.id!))
      .sort((a, b) => termOrder(a.term, b.term));
  }, [plan]);
  const remaining = pending.filter(
    (r) => !rows.some((x) => x.source === r.course.id),
  );
  function update(id: number, patch: Partial<Trial>) {
    setRows((existing) =>
      existing.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    );
  }
  function add(id?: string) {
    const row = remaining.find((r) => r.course.id === id);
    const trial = blank(++seq.current);
    if (row) {
      const c = row.course;
      trial.source = c.id;
      trial.code = c.subject + " " + c.number;
      trial.term = row.term;
      const hours =
        placedCatalogEvidence(plan).get(c.id!)?.hours ??
        ((row.semester.term ?? c.term)?.replaceAll(" ", "") === row.term &&
        !c.catalogPlacement
          ? c.credits
          : null);
      trial.hours = hours ? String(hours) : "";
    }
    setRows((old) =>
      row &&
      old.length === 1 &&
      !old[0].source &&
      !old[0].grade &&
      old[0].hours === "3"
        ? [trial]
        : [...old, trial],
    );
  }
  const graded = rows.flatMap((r) => {
    const hours = numberValue(r.hours, 0.001, 99);
    return r.grade && hours !== null ? [{ grade: r.grade, hours }] : [];
  });
  const invalid = rows.some(
    (r) => r.grade && numberValue(r.hours, 0.001, 99) === null,
  );
  const trial =
    graded.length && !invalid
      ? simulateSemester(prior ?? { gpa: 0, units: 0 }, graded)
      : null;
  return (
    <section className="min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5">
      <h2 className="text-card-title font-semibold">
        {t("Try a semester", "模拟一个学期")}
      </h2>
      <p className="mt-1 text-meta text-muted-foreground">
        {t(
          "Use OSU course grades only. Leave out transfer and exam credits. These estimates stay out of your plan.",
          "只填写 OSU 课程成绩，跳过转学分和考试折抵。模拟成绩不会写入学期规划。",
        )}
      </p>
      <div className="mt-4 grid gap-2.5">
        {rows.map((row, i) => {
          const label = row.code ?? t("Course " + (i + 1), "课程 " + (i + 1));
          const bad = !!row.grade && numberValue(row.hours, 0.001, 99) === null;
          return (
            <div
              key={row.id}
              className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2rem] items-center gap-x-2 gap-y-1.5 border-b border-border/80 pb-3 sm:grid-cols-[minmax(0,1fr)_5rem_7rem_2rem]"
            >
              <div className="col-span-full text-control font-medium wrap-anywhere sm:col-span-1">
                {label}
                {row.term && (
                  <span className="block text-meta font-normal text-muted-foreground">
                    {semesterLabel(row.term, locale)}
                  </span>
                )}
              </div>
              <label className="grid gap-1 text-meta text-muted-foreground">
                {t("Hours", "学分")}
                <Input
                  aria-label={label + " " + t("hours", "学分")}
                  inputMode="decimal"
                  autoComplete="off"
                  maxLength={6}
                  value={row.hours}
                  aria-invalid={bad}
                  onChange={(e) => update(row.id, { hours: e.target.value })}
                />
              </label>
              <div className="grid min-w-0 gap-1 text-meta text-muted-foreground">
                {t("Grade", "成绩")}
                <ChoiceSelect
                  value={row.grade}
                  aria-label={label + " " + t("grade", "成绩")}
                  className="min-h-11 w-full"
                  onValueChange={(grade) =>
                    update(row.id, { grade: grade as Trial["grade"] })
                  }
                >
                  <option value="">{t("Select", "选择")}</option>
                  {finalGrades.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </ChoiceSelect>
              </div>
              <Button
                variant="ghost"
                size="icon-sm"
                className="mt-5 h-11"
                aria-label={t("Remove ", "删除 ") + label}
                onClick={() =>
                  setRows((existing) =>
                    existing.length === 1
                      ? [blank(row.id)]
                      : existing.filter((r) => r.id !== row.id),
                  )
                }
              >
                <Iconify iconify="lucide:x" />
              </Button>
              {bad && (
                <span className="col-span-full text-meta text-destructive">
                  {t(
                    "Enter hours above 0 and up to 99.",
                    "请输入大于 0 且不超过 99 的学分。",
                  )}
                </span>
              )}
            </div>
          );
        })}
      </div>
      <div className="my-3 flex flex-wrap items-center gap-2">
        <Button variant="outline" onClick={() => add()}>
          <Iconify iconify="lucide:plus" />
          {t("Add course", "添加课程")}
        </Button>
        {!!remaining.length && (
          <ChoiceSelect
            value=""
            className="min-h-10"
            aria-label={t("Add from plan", "从规划添加")}
            onValueChange={(id) => {
              if (id) add(id);
            }}
          >
            <option value="">{t("Add from plan", "从规划添加")}</option>
            {remaining.map(({ course, term }) => (
              <option key={course.id} value={course.id}>
                {course.subject} {course.number} · {semesterLabel(term, locale)}
              </option>
            ))}
          </ChoiceSelect>
        )}
      </div>
      <dl
        role="status"
        data-trial-result
        className="grid grid-cols-2 gap-3 rounded-xl bg-muted/60 p-3 text-meta tabular-nums sm:p-4"
      >
        <div>
          <dt>{t("Semester GPA", "模拟学期 GPA")}</dt>
          <dd className="mt-1 text-section-title font-semibold">
            {displayGpa(trial?.semester.gpa ?? null)}
          </dd>
        </div>
        <div>
          <dt>{t("New cumulative GPA", "模拟累计 GPA")}</dt>
          <dd className="mt-1 text-section-title font-semibold text-primary">
            {displayGpa(prior && trial ? trial.cumulative : null)}
          </dd>
        </div>
        {trial && (
          <div className="col-span-full text-muted-foreground">
            <dt className="inline">
              {t("Semester GPA hours", "学期 GPA 学分")}
            </dt>{" "}
            <dd className="inline">{trial.semester.units}</dd>
          </div>
        )}
      </dl>
    </section>
  );
}

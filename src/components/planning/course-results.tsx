"use client";
import { Checkbox } from "@/components/ui/checkbox";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";
import { semesterLabel, type BoardCourse } from "@/lib/planning/workspace";
import {
  finalGrades,
  gradeOutcome,
  type FinalGrade,
} from "@/lib/planning/final-grades";
import {
  canFinish,
  canAnnotate,
  type ResultChange,
} from "@/lib/planning/record-results";
import { PlanningDialog } from "./planning-surface";
import { PlanAction } from "./plan-action";

const code = ({ course }: BoardCourse) => course.subject + " " + course.number;
type Update = (edits: ResultChange[]) => void;
function GradePicker({
  locale,
  row,
  value,
  onChange,
}: {
  locale: Locale;
  row: BoardCourse;
  value?: FinalGrade;
  onChange: (grade?: FinalGrade) => void;
}) {
  const recorded =
    row.result?.recorded ??
    (row.course.personalResult ? undefined : row.course.status);
  const grades = finalGrades.filter((g) =>
    recorded === "failed"
      ? gradeOutcome(g) === "failed"
      : recorded === "completed"
        ? gradeOutcome(g) !== "failed"
        : true,
  );
  const name = text(locale, "Final grade", "期末成绩");
  return (
    <ChoiceSelect
      data-final-grade
      aria-label={name + " " + code(row)}
      title={name}
      className="h-7 max-w-full shrink-0 gap-1 rounded-md border-slate-200 bg-card px-1.5 py-0.5 text-meta font-semibold tabular-nums hover:bg-muted data-[size=default]:min-h-7 max-sm:h-8 max-sm:px-1.5 max-sm:py-0.5 max-sm:data-[size=default]:min-h-8 [&_svg]:size-3.5"
      value={value ?? ""}
      onValueChange={(g) => onChange(g ? (g as FinalGrade) : undefined)}
    >
      <option value="">{name}</option>
      {grades.map((g) => (
        <option key={g} value={g}>
          {g}
        </option>
      ))}
    </ChoiceSelect>
  );
}

export function CourseResult({
  row,
  locale,
  apply,
}: {
  row: BoardCourse;
  locale: Locale;
  apply: Update;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { course: c, result } = row;
  const control = useRef<HTMLDivElement>(null);
  if (!c.id) return null;
  const id = c.id;
  const note = c.personalResult;
  const canMark = canFinish(row);
  const posted =
    !!c.bdpGrade || !!result?.recorded || (!note && canAnnotate(row));
  const undo = posted
    ? t("Clear note", "清除备注")
    : t("Undo completion", "撤销结课");
  const update = (edit: ResultChange, focus = false) => {
    apply([edit]);
    if (focus)
      requestAnimationFrame(() =>
        control.current
          ?.querySelector<HTMLElement>(
            "[data-final-grade],[data-finish-course]",
          )
          ?.focus({ preventScroll: true }),
      );
  };
  if (
    !canMark &&
    !canAnnotate(row) &&
    !note &&
    !c.bdpGrade &&
    !result?.conflict
  )
    return null;
  return (
    <div
      ref={control}
      className="inline-flex max-w-full flex-wrap items-center gap-x-1 gap-y-1 text-meta"
      data-telemetry-private=""
    >
      {canMark ? (
        <Button
          data-finish-course
          size="sm"
          variant="ghost"
          className="h-8 gap-1 px-1.5 text-meta text-success hover:bg-success-soft hover:text-success has-[>svg]:px-1.5"
          aria-label={t("Mark completed", "标为已结课") + " " + code(row)}
          onClick={() => update({ id }, true)}
        >
          <Iconify iconify="lucide:circle-check" size={15} />
          {t("Finish", "结课")}
        </Button>
      ) : (
        <>
          {c.bdpGrade && (
            <strong className="rounded-md bg-muted px-2 py-1 text-foreground tabular-nums">
              BDP · {c.bdpGrade}
            </strong>
          )}
          {canAnnotate(row) && (
            <>
              <GradePicker
                locale={locale}
                row={row}
                value={note?.grade}
                onChange={(grade) =>
                  update({ id, grade, clear: !grade && posted })
                }
              />
            </>
          )}
          {note && (
            <PlanAction
              locale={locale}
              title={undo + "?"}
              description={
                posted
                  ? t(
                      "Your BDP result stays on the plan.",
                      "BDP 的修读记录和成绩会保留。",
                    )
                  : t(
                      "This restores the earlier status and clears your grade note.",
                      "将恢复之前的修读状态，并清除这门课的个人成绩备注。",
                    )
              }
              item={[semesterLabel(row.term, locale), code(row), note.grade]
                .filter(Boolean)
                .join(" · ")}
              label={undo}
              confirm={() => update({ id, clear: true }, true)}
              trigger={(open) => (
                <Button
                  data-clear-result
                  aria-label={undo + " " + code(row)}
                  variant="ghost"
                  size="sm"
                  title={undo}
                  className="h-7 gap-1 text-meta text-muted-foreground has-[>svg]:px-1.5 max-sm:h-8 @max-[280px]/course:w-8"
                  onClick={open}
                >
                  <Iconify iconify="lucide:rotate-ccw" size={14} />
                  <span className="@max-[280px]/course:hidden">
                    {posted ? undo : t("Undo", "撤销")}
                  </span>
                </Button>
              )}
            />
          )}
          {result?.conflict && (
            <span
              role="status"
              className="inline-flex w-full items-start gap-1.5 rounded-md bg-[#fff1d5] px-2 py-1.5 text-[#75420b]"
            >
              <Iconify
                iconify="lucide:triangle-alert"
                size={15}
                className="mt-0.5 shrink-0"
              />
              {result.recorded === "unknown" && !c.bdpGrade
                ? t(
                    "BDP reports disagree. Check the transcript.",
                    "BDP 报告不一致，请核对成绩单。",
                  )
                : t("Your entry", "个人记录") +
                  " " +
                  (note?.grade ?? t("Completed", "已结课")) +
                  t(
                    " differs. BDP takes priority.",
                    " 与 BDP 不同，按 BDP 计算。",
                  )}
            </span>
          )}
        </>
      )}
    </div>
  );
}

export function SemesterResults({
  locale,
  rows,
  term,
  apply,
}: {
  locale: Locale;
  rows: BoardCourse[];
  term: string;
  apply: Update;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [draft, setDraft] = useState<Set<string> | null>(null);
  const [grades, setGrades] = useState<Record<string, FinalGrade | undefined>>(
    {},
  );
  const [dirty, setDirty] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const eligible = rows.filter(canFinish);
  const marked = rows.filter(
    (r) => r.course.personalResult && !r.result?.recorded,
  );
  const label = semesterLabel(term, locale);
  const selectAll = () => new Set(eligible.map((r) => r.course.id!));
  const changes = eligible
    .filter((r) => draft?.has(r.course.id!))
    .map((r) => ({
      id: r.course.id!,
      finishOnly: true,
      grade: grades[r.course.id!],
    }));
  const failed = changes.filter(
    (e) => e.grade && gradeOutcome(e.grade) === "failed",
  ).length;
  const close = () => {
    setDraft(null);
    requestAnimationFrame(() => button.current?.focus({ preventScroll: true }));
  };
  if (!eligible.length && !marked.length) return null;
  return (
    <div
      className="ms-auto flex min-w-0 flex-wrap items-center justify-end gap-x-1"
      data-telemetry-private=""
    >
      {eligible.length > 0 ? (
        <Button
          data-term-results
          ref={button}
          variant="ghost"
          size="sm"
          className="gap-1.5 rounded-lg bg-success-soft text-meta text-success hover:bg-success/15 hover:text-success has-[>svg]:px-2"
          onClick={() => {
            setDirty(false);
            setGrades({});
            setDraft(selectAll());
          }}
        >
          <Iconify iconify="lucide:list-checks" size={16} />
          {t("Finish semester", "学期结课")}
        </Button>
      ) : (
        <PlanAction
          title={t("Undo manual completions?", "撤销本学期手动结课？")}
          locale={locale}
          description={t(
            "This clears the selected semester's manual completions and grade notes. Reported results stay intact.",
            "将恢复本学期手动结课前的状态并清除相关成绩备注。BDP 已确认的课程不受影响。",
          )}
          item={label + " · " + marked.map(code).join(", ")}
          label={t("Undo completions", "撤销手动结课")}
          confirm={() =>
            apply(marked.map((r) => ({ id: r.course.id!, clear: true })))
          }
          trigger={(open) => (
            <Button
              ref={button}
              onClick={open}
              variant="ghost"
              size="sm"
              className="gap-1.5 text-meta text-success hover:bg-success-soft hover:text-success has-[>svg]:px-2"
            >
              <Iconify iconify="lucide:rotate-ccw" size={15} />
              {t("Undo completions", "撤销学期结课")}
            </Button>
          )}
        />
      )}
      {draft && (
        <PlanningDialog
          open
          closeOnly
          dirty={dirty}
          detectFormChanges={false}
          title={label + " · " + t("Finish semester", "学期结课")}
          description={t(
            "Select finished courses from the full semester. Optional grades stay in your private plan and backups.",
            "从整个学期中勾选已结课的课程。期末成绩可稍后填写，仅保存在私密规划和备份中。",
          )}
          closeLabel={t("Close", "关闭")}
          onOpenChange={(open) => {
            if (!open) close();
          }}
        >
          <div
            className="rr-block grid min-w-0 gap-3"
            data-telemetry-private=""
          >
            <div className="flex flex-wrap items-center justify-between gap-1 text-control">
              <strong aria-live="polite" className="tabular-nums">
                {t("Selected", "已选")} {changes.length} / {eligible.length}
              </strong>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setDirty(true);
                  setDraft(
                    changes.length === eligible.length
                      ? new Set()
                      : selectAll(),
                  );
                }}
              >
                {changes.length === eligible.length
                  ? t("Deselect all", "取消全选")
                  : t("Select all", "全选")}
              </Button>
            </div>
            <div className="divide-y divide-border border-y border-border">
              {eligible.map((row) => {
                const id = row.course.id!,
                  checked = draft.has(id),
                  grade = grades[id];
                return (
                  <div
                    key={id}
                    className="flex flex-wrap items-center gap-2 py-2.5"
                  >
                    <label className="flex min-h-10 min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-control font-semibold">
                      <Checkbox
                        className="size-4.5 data-[state=checked]:border-success data-[state=checked]:bg-success"
                        checked={checked}
                        onCheckedChange={(nextChecked) => {
                          const entries = new Set(draft);
                          if (nextChecked) entries.add(id);
                          else entries.delete(id);
                          setDirty(true);
                          setDraft(entries);
                        }}
                      />
                      <span className="min-w-0 wrap-anywhere">
                        {code(row)}
                        {row.course.title && (
                          <span className="mt-0.5 line-clamp-2 text-meta font-normal text-muted-foreground">
                            {row.course.title}
                          </span>
                        )}
                      </span>
                    </label>
                    {checked && (
                      <GradePicker
                        row={row}
                        locale={locale}
                        value={grade}
                        onChange={(g) => {
                          setGrades({ ...grades, [id]: g });
                          setDirty(true);
                        }}
                      />
                    )}
                  </div>
                );
              })}
            </div>
            {rows.length > eligible.length && (
              <p className="text-meta text-muted-foreground">
                {t(
                  "Already finished, withdrawn, and unconfirmed courses are skipped.",
                  "自动跳过已结课、已退课和待确认的课程。",
                )}
              </p>
            )}
            <details className="text-meta leading-relaxed text-muted-foreground">
              <summary className="cursor-pointer font-medium text-foreground">
                {t("How grades affect progress", "成绩如何影响进度")}
              </summary>
              <p className="mt-1">
                {t(
                  "E, EN, NP, NEN, U and UEN earn no credit. PA, PE and S need review for letter-grade requirements.",
                  "E、EN、NP、NEN、U 和 UEN 不计学分。PA、PE 和 S 遇到最低字母成绩要求时需核对。",
                )}
              </p>
              <p>
                {t(
                  "Leave the grade blank to record a completed course. For I, IX or P, wait for the final result before marking it complete.",
                  "成绩留空时按已修完处理。若为 I、IX 或 P，请等最终成绩确定后再结课。",
                )}
              </p>
              {t(
                "A course can earn credit without meeting a program's minimum grade.",
                "结课不代表满足专业的最低成绩要求。",
              )}{" "}
              <a
                href="https://registrar.osu.edu/student-hub/transcripts-and-verifications/transcript-key/"
                target="_blank"
                rel="noreferrer"
                className="text-link font-medium underline underline-offset-2"
              >
                {t("OSU grades", "OSU 成绩说明")} ↗
              </a>
            </details>
            <div className="sticky -bottom-1 flex flex-wrap items-center justify-end gap-2 bg-card py-1">
              {failed > 0 && (
                <span className="me-auto text-meta text-primary">
                  {failed} {t("without credit", "门不计学分")}
                </span>
              )}
              <Button
                data-apply-results
                disabled={!changes.length}
                onClick={() => {
                  apply(changes);
                  close();
                }}
              >
                <Iconify iconify="lucide:check" size={16} />
                {t("Mark completed", "确认结课")} ({changes.length})
              </Button>
            </div>
          </div>
        </PlanningDialog>
      )}
    </div>
  );
}

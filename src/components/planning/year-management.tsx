"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";
import type { Plan } from "@/lib/planning/model";
import { semesterLabel } from "@/lib/planning/workspace";
import {
  removeAcademicYear,
  restoreAcademicYear,
  yearPreview,
} from "@/lib/planning/year-management";
import { PlanningDialog } from "./planning-surface";

type Props = {
  plan: Plan;
  locale: Locale;
  update: (fn: (p: Plan) => Plan) => void;
};

export function RemovedYears({
  plan,
  locale,
  update,
  onRestore,
}: Props & { onRestore: (year: number) => void }) {
  const years = Object.keys(plan.schedule.removedYears ?? {}).map(Number);
  const [full, setFull] = useState<number | null>(null);
  const label = text(locale, "Restore year", "恢复学年");
  if (!years.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ChoiceSelect
        data-restore-year
        aria-label={label}
        value=""
        className="rounded-lg text-control"
        onValueChange={(value) => {
          if (!value) return;
          const year = Number(value);
          if (
            plan.schedule.terms.length > 21 &&
            restoreAcademicYear(plan, year) === plan
          ) {
            setFull(year);
            return;
          }
          setFull(null);
          update((p) => restoreAcademicYear(p, year));
          onRestore(year);
        }}
      >
        <option value="">
          {label} ({years.length})
        </option>
        {years.map((year) => (
          <option key={year} value={year}>
            {year} – {year + 1}
          </option>
        ))}
      </ChoiceSelect>
      {full && years.includes(full) && plan.schedule.terms.length > 21 && (
        <p role="status" className="text-meta text-amber-800">
          {text(
            locale,
            `This plan allows 24 saved semesters. Remove an empty semester or year to restore ${full}–${full + 1}.`,
            `每个方案最多保存 24 个学期。请先移除空学期或学年，再恢复 ${full}–${full + 1} 学年。`,
          )}
        </p>
      )}
    </div>
  );
}

export function RemoveYear({
  plan,
  year,
  locale,
  update,
}: Props & { year: number }) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [open, setOpen] = useState(false);
  const [move, setMove] = useState(false);
  const preview = open ? yearPreview(plan, year) : null;
  const range = `${year}–${year + 1}`;
  const label = t(`Remove ${range} academic year`, `移除 ${range} 学年`);
  return (
    <>
      <Button
        type="button"
        data-remove-year={year}
        variant="ghost"
        size="sm"
        aria-label={label}
        title={label}
        className="min-h-9 shrink-0 gap-1.5 px-2 text-meta font-medium text-slate-500 hover:bg-rose-50 hover:text-rose-700"
        onClick={() => {
          setMove(false);
          setOpen(true);
        }}
      >
        <Iconify iconify="lucide:trash2" size={15} />
        <span className="hidden sm:inline">{t("Remove year", "移除学年")}</span>
      </Button>
      {preview && (
        <PlanningDialog
          open={open}
          onOpenChange={setOpen}
          guard={false}
          detectFormChanges={false}
          title={t(`Remove ${range}?`, `移除 ${range} 学年？`)}
          description={t(
            "Only this plan will change. You can restore this year above the semester list.",
            "只影响当前方案的看板。可随时在学期列表上方选择「恢复学年」。",
          )}
          closeLabel={t("Close", "关闭")}
        >
          <dl
            className="rr-block grid divide-y divide-slate-200 rounded-xl bg-slate-50 px-3 text-control"
            data-telemetry-private
          >
            {preview.terms.map((term) => {
              const rows = preview.rows.filter((row) => row.term === term);
              return (
                <div
                  key={term}
                  className="flex items-baseline justify-between gap-3 py-3"
                >
                  <dt className="shrink-0 font-medium">
                    {semesterLabel(term, locale)}
                  </dt>
                  <dd className="min-w-0 text-right wrap-anywhere text-slate-600">
                    {rows.length
                      ? rows
                          .map(
                            ({ course: c }) =>
                              [c.subject, c.number].filter(Boolean).join(" ") ||
                              c.title ||
                              t("Requirement", "要求"),
                          )
                          .join(" · ")
                      : t("Empty", "空学期")}
                  </dd>
                </div>
              );
            })}
          </dl>
          {!!preview.rows.length && (
            <p className="mt-3 flex gap-2 text-control leading-relaxed text-slate-600">
              <Iconify
                className="mt-0.5 shrink-0 text-emerald-700"
                iconify="lucide:shield-check"
                size={17}
              />
              {t(
                "Courses, registrations, imported records, grades and GPA are preserved.",
                "保留课程、注册信息、导入记录、成绩和 GPA。",
              )}
            </p>
          )}
          {!!preview.drafts.length && (
            <label className="mt-3 flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 p-3 text-control">
              <Checkbox
                className="mt-0.5"
                checked={move}
                onCheckedChange={setMove}
              />
              <span>
                {t(
                  `Unassign my draft courses (${preview.drafts.length})`,
                  `把自建的 ${preview.drafts.length} 门草稿移至「待安排」`,
                )}
                <span className="mt-1 block text-meta leading-relaxed text-slate-600">
                  {t(
                    "They stay in To arrange when you restore the year.",
                    "恢复学年后，已移动的课程仍在「待安排」。",
                  )}
                </span>
              </span>
            </label>
          )}
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <Button
              data-cancel-remove-year
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
            >
              {t("Cancel", "取消")}
            </Button>
            <Button
              type="button"
              data-confirm-remove-year
              className="bg-rose-700 text-white hover:bg-rose-800"
              onClick={() => {
                const ids = move
                  ? preview.drafts.map(({ course }) => course.id!)
                  : [];
                update((p) => removeAcademicYear(p, year, ids));
                setOpen(false);
                requestAnimationFrame(() =>
                  document
                    .querySelector<HTMLElement>("[data-restore-year]")
                    ?.focus({ preventScroll: true }),
                );
              }}
            >
              {t("Remove year", "移除学年")}
            </Button>
          </div>
        </PlanningDialog>
      )}
    </>
  );
}

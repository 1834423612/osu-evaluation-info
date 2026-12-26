"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { CampusSelect } from "@/components/ui/campus-select";
import { Checkbox } from "@/components/ui/checkbox";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { HistoryCalendar } from "./history-calendar";
import { HistoryConflict, HistoryConflictReview } from "./history-conflict";
import {
  useHistorySelection,
  type HistorySelection,
} from "./history-selection";
import { Iconify } from "@/components/ui/icons";
import type { CatalogCourse } from "@/lib/catalog/types";
import type { HistoryCampus, HistoryDetail } from "@/lib/history/offerings";
import { fetchCourseHistory } from "@/lib/history/offerings-client";
import { text, type Locale } from "@/lib/i18n";
import {
  hasHistoryConflict,
  HistoryScopeNote,
  historyKey,
  useCourseHistory,
} from "./history-preview";
import { NewTabIcon, observationLabel, termKey } from "./history-sources";
import { HistoryObservationView } from "./history-observation";

export default function CourseHistory({
  course,
  locale,
  onCatalog,
  onEvaluations,
}: {
  course: CatalogCourse;
  locale: Locale;
  onCatalog: () => void;
  onEvaluations: () => void;
}) {
  const { campus: initial, code, career } = historyKey(course);
  const campusId = useId();
  const selection = useHistorySelection(
    course.id,
    [code, career, initial, course.termCode].join(":"),
    initial,
  );
  const { campus, strict = false } = selection.pick;
  const [attempt, retry] = useState(0);
  const t = (en: string, zh: string) => text(locale, en, zh);
  return (
    <section
      data-offering-history=""
      className="grid min-w-0 gap-3 text-control"
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-card-title font-semibold">
          <Iconify
            iconify="lucide:history"
            size={18}
            className="text-primary"
          />
          <span className="hidden @min-[30rem]/details:inline">
            {t("Past terms and grades", "历年记录与成绩")}
          </span>
          <span className="@min-[30rem]/details:hidden">
            {t("Past terms", "历年记录")}
          </span>
        </h2>
        <CampusSelect
          id={campusId}
          locale={locale}
          className="min-h-11"
          aria-label={t("History campus", "历史校区")}
          value={campus ?? ""}
          placeholder={!initial ? t("Select campus", "选择校区") : undefined}
          onValueChange={(value) =>
            selection.changeCampus(value as HistoryCampus)
          }
        />
      </div>

      {campus && (
        <RecordReader
          key={[campus, code, career, strict, attempt].join(":")}
          {...{ locale, code, campus, campusId, career, strict, selection }}
          retry={() => retry((v) => v + 1)}
          onCatalog={campus === initial ? onCatalog : undefined}
          onEvaluations={campus === initial ? onEvaluations : undefined}
          currentTerm={course.termCode}
        />
      )}
    </section>
  );
}

function RecordReader({
  campus,
  campusId,
  code,
  career,
  locale,
  strict,
  selection,
  retry,
  onCatalog,
  onEvaluations,
  currentTerm,
}: {
  campus: HistoryCampus;
  campusId: string;
  code: string;
  career?: string;
  locale: Locale;
  strict: boolean;
  selection: HistorySelection;
  retry: () => void;
  onCatalog?: () => void;
  onEvaluations?: () => void;
  currentTerm: string;
}) {
  const result = useCourseHistory(
    fetchCourseHistory,
    campus,
    code,
    career,
    strict,
  );
  const t = (en: string, zh: string) => text(locale, en, zh);
  if (!result)
    return (
      <p
        className="flex min-h-48 items-center justify-center gap-2 rounded-lg bg-[var(--dw-surface)] py-5 text-muted-foreground"
        role="status"
        data-history-loading=""
      >
        <Iconify
          iconify="lucide:loader-circle"
          size={20}
          className="motion-safe:animate-spin"
        />
        {t("Looking up past terms…", "正在查询历年记录…")}
      </p>
    );
  if (result === "unavailable")
    return (
      <div
        role="alert"
        className="flex min-h-36 flex-wrap items-center gap-3 rounded-lg bg-[var(--dw-amber-soft)] p-4 text-[var(--dw-amber)]"
      >
        {t(
          "Past records are temporarily unavailable. Current sections still work.",
          "历史资料暂不可用，仍可查看当前班次。",
        )}
        <Button variant="outline" type="button" onClick={retry}>
          {t("Retry", "重试")}
        </Button>
      </div>
    );
  const conflict = hasHistoryConflict(result);
  return (
    <>
      {conflict ? (
        <HistoryConflict
          {...{ campus, code, locale }}
          record={result}
          changeCampus={(next) => {
            // Keep focus on a control that survives the new campus request.
            document.getElementById(campusId)?.focus();
            selection.changeCampus(next);
          }}
        />
      ) : !result.observations.length ? (
        <p
          data-history-empty=""
          role="status"
          className="flex min-h-40 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-[var(--dw-line)] bg-[var(--dw-surface)] px-6 py-4 text-center text-muted-foreground"
        >
          <Iconify iconify="lucide:search-x" size={26} />
          {t(
            "No matching records here. Try another campus. Missing records do not confirm cancellation.",
            "此校区未查到匹配记录，可切换校区。缺少记录不代表停开。",
          )}
        </p>
      ) : (
        <>
          {result.historyScope === "course_code" && (
            <HistoryScopeNote locale={locale} />
          )}
          <TermPicker
            rows={result.observations}
            {...{
              locale,
              onCatalog,
              onEvaluations,
              currentTerm,
              campus,
              code,
              selection,
            }}
          />
        </>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-3 text-meta text-muted-foreground">
        {(strict ||
          (!conflict && result.observations.some((r) => r.inferred))) && (
          <label className="inline-flex min-h-10 cursor-pointer items-center gap-2">
            <Checkbox
              checked={strict}
              onCheckedChange={(checked) =>
                selection.select({
                  ...selection.pick,
                  strict: checked === true,
                })
              }
            />
            {t("Exclude inferred terms", "排除推断学期的记录")}
          </label>
        )}
        <a
          className="inline-flex min-h-10 items-center gap-1 rounded-sm font-medium hover:underline"
          href="/methodology#offering-history"
          target="_blank"
          rel="noreferrer"
        >
          <Iconify iconify="lucide:book-open" size={15} />
          {t("Sources and coverage", "来源与覆盖")}
          <NewTabIcon />
        </a>
      </div>
    </>
  );
}

function TermPicker({
  rows,
  selection,
  locale,
  onCatalog,
  onEvaluations,
  currentTerm,
  campus,
  code,
}: {
  rows: HistoryDetail[];
  selection: HistorySelection;
  locale: Locale;
  onCatalog?: () => void;
  onEvaluations?: () => void;
  currentTerm: string;
  campus: HistoryCampus;
  code: string;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { pick, remembered, select, chart } = selection;
  const sorted = rows.toSorted((a, b) => b.term.localeCompare(a.term));
  const years = [...new Set(sorted.map((r) => termKey(r.term).slice(2)))];
  const year = pick.year && years.includes(pick.year) ? pick.year : "";
  const season = pick.season || "all";
  const matching = sorted.filter(
    (r) =>
      termKey(r.term).endsWith(year) &&
      (season === "all" || termKey(r.term).startsWith(season)),
  );
  const row =
    matching.find((r) => r.term === pick.term) ??
    matching.find((r) => r.term === remembered?.term) ??
    matching[0];
  const choose = (term: string) => select({ ...pick, year, season, term });
  const label = t("Observed term", "观测学期");
  const yearLabel = t("Year", "年份");
  return (
    <>
      <HistoryCalendar
        rows={sorted}
        active={row}
        year={year}
        season={season}
        locale={locale}
        count={matching.length}
        onSeason={(value) =>
          select({ ...pick, year, season: value, term: undefined })
        }
        onTerm={(entry, resetYear) => {
          const key = termKey(entry.term);
          select({
            ...pick,
            year: resetYear || !year ? "" : key.slice(2),
            season: key.startsWith(season) ? season : "all",
            term: entry.term,
          });
        }}
      />
      <div className="grid grid-cols-[minmax(6.5rem,auto)_minmax(0,1fr)] items-start gap-x-3 gap-y-1 text-meta">
        <label className="grid min-w-0 gap-1 font-medium">
          <span className="sr-only">{yearLabel}</span>
          <ChoiceSelect
            className="min-h-11 w-full justify-between"
            aria-label={yearLabel}
            value={year}
            onValueChange={(value) =>
              select({ ...pick, year: value, season, term: undefined })
            }
          >
            <option value="">{t("All years", "全部年份")}</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </ChoiceSelect>
        </label>
        {row && (
          <label className="grid min-w-0 gap-1 font-medium">
            <span className="sr-only">{label}</span>
            <ChoiceSelect
              className="min-h-11 w-full justify-between [&_[data-season-note]]:hidden @min-[32rem]/details:[&_[data-season-note]]:inline"
              aria-label={label}
              value={row.term}
              onValueChange={choose}
              renderOption={(term) => {
                const entry = matching.find((entry) => entry.term === term);
                return entry ? (
                  <>
                    {termKey(term)}
                    <span data-season-note="">
                      {" "}
                      · {observationLabel(entry.evidence, locale)}
                    </span>
                  </>
                ) : (
                  term
                );
              }}
            >
              {matching.map((r) => (
                <option key={r.term} value={r.term}>
                  {termKey(r.term) +
                    " · " +
                    observationLabel(r.evidence, locale)}
                </option>
              ))}
            </ChoiceSelect>
          </label>
        )}
      </div>
      {row ? (
        <HistoryObservationView
          row={row}
          reviewLink={<HistoryConflictReview {...{ campus, code, locale }} />}
          chart={chart({ ...pick, year, season, term: row.term })}
          locale={locale}
          onCatalog={row.term === currentTerm ? onCatalog : undefined}
          onEvaluations={onEvaluations}
          evaluationsHref={
            "/api/evaluations?" +
            new URLSearchParams({
              subject: code.slice(0, code.lastIndexOf(" ")),
              catalog: code.slice(code.lastIndexOf(" ") + 1),
              campus,
            })
          }
          catalogHref={
            "/?" +
            new URLSearchParams({
              q: code,
              campus: campus.toLowerCase(),
              term: row.term,
            })
          }
        />
      ) : (
        <p className="py-4 text-muted-foreground">
          {t(
            "No record for this season and year. Try all years or a different season.",
            "此年份与季节未见记录，可查看全部年份或切换季节。",
          )}
        </p>
      )}
    </>
  );
}

"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { CampusSelect } from "@/components/ui/campus-select";
import { Checkbox } from "@/components/ui/checkbox";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { CatalogCourse } from "@/lib/catalog/types";
import type { HistoryCampus, HistoryDetail } from "@/lib/history/offerings";
import { fetchCourseHistory } from "@/lib/history/offerings-client";
import { text, type Locale } from "@/lib/i18n";
import { historyKey, useCourseHistory } from "./history-preview";
import { observationLabel, termKey } from "./history-sources";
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
  const [campus, setCampus] = useState(initial);
  const [strict, setStrict] = useState(false);
  const [attempt, retry] = useState(0);
  const t = (en: string, zh: string) => text(locale, en, zh);
  return (
    <section data-offering-history="" className="min-w-0 text-control">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <h2 className="text-card-title font-semibold">
          {t("Past terms and grades", "历年记录与成绩")}
        </h2>
        <CampusSelect
          locale={locale}
          className="min-h-11"
          aria-label={t("History campus", "历史校区")}
          value={campus ?? ""}
          placeholder={!initial ? t("Select campus", "选择校区") : undefined}
          onValueChange={(value) => setCampus(value as HistoryCampus)}
        />
      </div>
      <p className="my-1 text-meta leading-relaxed text-muted-foreground">
        {t(
          "Sources may cover different sections. Keep counts separate. Check current sections for seats.",
          "各来源覆盖的班次可能不同，人数不能相加。余位请查看当前班次。",
        )}{" "}
        <a
          className="rounded-sm text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
          href="/methodology#offering-history"
          target="_blank"
          rel="noreferrer"
        >
          {t("Sources and coverage", "来源与覆盖")}
        </a>
      </p>
      {campus && (
        <RecordReader
          key={[campus, code, career, strict, attempt].join(":")}
          {...{ locale, code, campus, career, strict, setStrict }}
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
  code,
  career,
  locale,
  strict,
  setStrict,
  retry,
  onCatalog,
  onEvaluations,
  currentTerm,
}: {
  campus: HistoryCampus;
  code: string;
  career?: string;
  locale: Locale;
  strict: boolean;
  setStrict: (value: boolean) => void;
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
        className="py-5 text-muted-foreground"
        role="status"
        data-history-loading=""
      >
        {t("Looking up past terms…", "正在查询历年记录…")}
      </p>
    );
  if (result === "unavailable")
    return (
      <div role="alert" className="flex flex-wrap items-center gap-2 py-3">
        {t(
          "Past records are temporarily unavailable. Current sections still work.",
          "历史资料暂不可用，仍可查看当前班次。",
        )}
        <Button variant="outline" type="button" onClick={retry}>
          {t("Retry", "重试")}
        </Button>
      </div>
    );
  const conflict = result.identity === "conflict";
  return (
    <>
      {(strict || result.observations.some((r) => r.inferred)) && (
        <label className="flex min-h-11 w-fit cursor-pointer items-center gap-2 text-meta">
          <Checkbox
            checked={strict}
            onCheckedChange={(checked) => setStrict(checked === true)}
          />
          {t("Exclude inferred terms", "排除推断学期的记录")}
        </label>
      )}
      {conflict || !result.observations.length ? (
        <p
          data-history-empty=""
          role="status"
          className="py-4 text-muted-foreground"
        >
          {conflict
            ? t(
                "Several identities match this code. Check the course and career before comparing records.",
                "这个课号对应多个身份，请先核实课程与学生类型。",
              )
            : t(
                "No matching records here. Try another campus. Missing records do not confirm cancellation.",
                "此校区未查到匹配记录，可切换校区。缺少记录不代表停开。",
              )}
        </p>
      ) : (
        <TermPicker
          rows={result.observations}
          {...{ locale, onCatalog, onEvaluations, currentTerm, campus, code }}
        />
      )}
    </>
  );
}

function TermPicker({
  rows,
  locale,
  onCatalog,
  onEvaluations,
  currentTerm,
  campus,
  code,
}: {
  rows: HistoryDetail[];
  locale: Locale;
  onCatalog?: () => void;
  onEvaluations?: () => void;
  currentTerm: string;
  campus: HistoryCampus;
  code: string;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [year, setYear] = useState("");
  const [season, setSeason] = useState("all");
  const [term, setTerm] = useState("");
  const sorted = rows.toSorted((a, b) => b.term.localeCompare(a.term));
  const years = [...new Set(sorted.map((r) => termKey(r.term).slice(2)))];
  const matching = sorted.filter(
    (r) =>
      termKey(r.term).endsWith(year) &&
      (season === "all" || termKey(r.term).startsWith(season)),
  );
  const row = matching.find((r) => r.term === term) ?? matching[0];
  const label = t("Observed term", "观测学期");
  const yearLabel = t("Year", "年份");
  return (
    <>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2">
        <ToggleGroup
          type="single"
          aria-label={t("Season", "季节")}
          value={season}
          onValueChange={(value) => {
            if (value) {
              setSeason(value);
              setTerm("");
            }
          }}
        >
          {[
            ["all", t("All", "全部")],
            ["SP", t("Spring", "春季")],
            ["SU", t("Summer", "夏季")],
            ["AU", t("Autumn", "秋季")],
          ].map(([key, name]) => (
            <ToggleGroupItem
              data-season={key}
              key={key}
              value={key}
              aria-label={key === "all" ? name : key + " · " + name}
              className="min-h-10 min-w-11 px-2 text-control"
            >
              {key === "all" ? name : key}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <span
          data-history-count-terms=""
          role="status"
          className="text-meta text-muted-foreground tabular-nums"
        >
          {t(
            matching.length +
              " " +
              (matching.length === 1 ? "term" : "terms") +
              " on record",
            matching.length + " 个学期有记录",
          )}
        </span>
      </div>
      <div className="mt-2 grid grid-cols-[minmax(6.5rem,auto)_minmax(0,1fr)] items-start gap-x-3 gap-y-1 text-meta">
        <label className="grid min-w-0 gap-1 font-medium">
          {yearLabel}
          <ChoiceSelect
            className="min-h-11 w-full justify-between"
            aria-label={yearLabel}
            value={year}
            onValueChange={(value) => {
              setYear(value);
              setTerm("");
            }}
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
            {label}
            <ChoiceSelect
              className="min-h-11 w-full justify-between"
              aria-label={label}
              value={row.term}
              onValueChange={setTerm}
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

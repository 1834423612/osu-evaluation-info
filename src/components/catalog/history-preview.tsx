"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { courseAcademicCareers } from "@/lib/catalog/presentation";
import type { CatalogCourse } from "@/lib/catalog/types";
import { campusOption, text, type Locale } from "@/lib/i18n";
import type {
  HistoryCampus,
  HistoryCourse,
  HistoryObservation,
  HistoryQuery,
} from "@/lib/history/offerings";
import { fetchCourseSummary } from "@/lib/history/offerings-client";
import { HistorySources, observationLabel, termKey } from "./history-sources";

export function historyKey(course: CatalogCourse) {
  const [first, ...other] = courseAcademicCareers(course);
  const career = other.length
    ? undefined
    : /^(Undergraduate|UGRD)$/i.test(first)
      ? "UGRD"
      : /^(Graduate|GRAD)$/i.test(first)
        ? "GRAD"
        : undefined;
  return {
    campus: campusOption(
      course.campusCode || course.campus,
    )?.value.toUpperCase() as HistoryCampus | undefined,
    code: (
      course.subject.trim() +
      " " +
      course.catalogNumber.trim()
    ).toUpperCase(),
    career,
  };
}

type Request<T extends HistoryObservation> = (
  campus: HistoryCampus,
  code: string,
  signal: AbortSignal,
  options: Pick<HistoryQuery, "career" | "excludeInferred" | "latestBefore">,
) => Promise<HistoryCourse<T>>;

export function useCourseHistory<T extends HistoryObservation>(
  read: Request<T>,
  campus: HistoryCampus | undefined,
  code: string,
  career?: string,
  excludeInferred = false,
  latestBefore?: string,
) {
  const [result, setResult] = useState<HistoryCourse<T> | "unavailable" | null>(
    null,
  );
  useEffect(() => {
    if (!campus) return;
    const controller = new AbortController();
    const signal = controller.signal;
    read(campus, code, signal, { career, excludeInferred, latestBefore }).then(
      (course) => {
        if (!signal.aborted) setResult(course);
      },
      () => {
        if (!signal.aborted) setResult("unavailable");
      },
    );
    return () => controller.abort();
  }, [read, campus, code, career, excludeInferred, latestBefore]);
  return campus ? result : null;
}

export function HistoryPreview({
  course,
  locale,
  open,
  onEvaluations,
}: {
  course: CatalogCourse;
  locale: Locale;
  open: () => void;
  onEvaluations: () => void;
}) {
  const { campus, code, career } = historyKey(course);
  const record = useCourseHistory(
    fetchCourseSummary,
    campus,
    code,
    career,
    false,
    course.termCode,
  );
  const latest =
    record && record !== "unavailable" && record.identity !== "conflict"
      ? record.observations
          .filter(
            (entry) =>
              entry.term < course.termCode && entry.evidence !== "unknown",
          )
          .sort((a, b) => b.term.localeCompare(a.term))[0]
      : undefined;
  const t = (en: string, zh: string) => text(locale, en, zh);
  return (
    <span className="inline-flex max-w-full min-w-0 flex-wrap items-center gap-x-2">
      <Button
        data-history-open={course.id}
        variant="ghost"
        size="xs"
        className="h-auto min-h-8 max-w-full flex-wrap gap-1.5 px-1 text-meta font-semibold whitespace-normal text-primary"
        aria-haspopup="dialog"
        onClick={open}
      >
        <Iconify iconify="lucide:history" size={14} aria-hidden="true" />
        {t("Past terms", "历年记录")}
        {latest ? (
          <span
            data-history-latest={latest.term}
            className="font-normal text-foreground"
          >
            {termKey(latest.term)} · {observationLabel(latest.evidence, locale)}
            {latest.inferred && t(" · Inferred term", " · 推断学期")}
          </span>
        ) : (
          record && (
            <span className="font-normal text-muted-foreground">
              {record === "unavailable"
                ? t("Unavailable", "暂不可用")
                : record.identity === "conflict"
                  ? t("Check identity", "身份待核")
                  : t("No earlier records", "未见往年记录")}
            </span>
          )
        )}
      </Button>
      {latest && (
        <HistorySources
          compact
          sources={latest.sources}
          locale={locale}
          onEvaluations={onEvaluations}
          catalogHref={
            campus
              ? "/?" +
                new URLSearchParams({
                  q: code,
                  term: latest.term,
                  campus: campus.toLowerCase(),
                })
              : undefined
          }
        />
      )}
    </span>
  );
}

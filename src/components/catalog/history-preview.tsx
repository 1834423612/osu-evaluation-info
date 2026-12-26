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
import { termKey } from "./history-sources";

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

export function hasHistoryConflict(course: HistoryCourse) {
  return (
    course.identity === "conflict" ||
    course.missingReason === "identity_conflict"
  );
}

function courseScopeDescription(locale: Locale) {
  return text(
    locale,
    "Records combine offering numbers by campus and course code, without separating undergraduate and graduate students.",
    "按校区和课号统计，包含不同开课编号，未区分本科和研究生。",
  );
}

export function HistoryScopeNote({ locale }: { locale: Locale }) {
  return (
    <p
      data-history-code-scope=""
      className="flex items-start gap-1.5 text-meta text-muted-foreground"
    >
      <Iconify iconify="lucide:info" size={15} className="mt-0.5 shrink-0" />
      {courseScopeDescription(locale)}
    </p>
  );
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
}: {
  course: CatalogCourse;
  locale: Locale;
  open: () => void;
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
    record && record !== "unavailable" && !hasHistoryConflict(record)
      ? record.observations
          .filter(
            (entry) =>
              entry.term < course.termCode && entry.evidence !== "unknown",
          )
          .sort((a, b) => b.term.localeCompare(a.term))[0]
      : undefined;
  const scope =
    latest &&
    record &&
    record !== "unavailable" &&
    record.historyScope === "course_code"
      ? courseScopeDescription(locale)
      : undefined;
  const t = (en: string, zh: string) => text(locale, en, zh);
  return (
    <Button
      data-history-open={course.id}
      title={scope}
      variant="ghost"
      size="xs"
      className="h-auto min-h-8 max-w-full flex-wrap gap-x-1.5 gap-y-0.5 px-1 text-meta font-semibold whitespace-normal text-primary"
      aria-haspopup="dialog"
      onClick={open}
    >
      <Iconify className="size-3.5" iconify="lucide:history" size={13} />
      {t("Past terms", "历年记录")}
      {latest ? (
        <span
          data-history-latest={latest.term}
          className="border-l border-border pl-1.5 font-normal text-muted-foreground"
        >
          <strong className="font-medium tabular-nums">
            {termKey(latest.term)}
          </strong>
          {latest.inferred && t(" · Inferred term", " · 推断学期")}
          {scope && <span className="sr-only"> · {scope}</span>}
        </span>
      ) : (
        record && (
          <span className="font-normal text-muted-foreground">
            {record === "unavailable"
              ? t("Unavailable", "暂不可用")
              : hasHistoryConflict(record)
                ? t("Records differ", "记录有差异")
                : t("No earlier records", "未见往年记录")}
          </span>
        )
      )}
    </Button>
  );
}

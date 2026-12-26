import { Iconify } from "@/components/ui/icons";
import type { ReactNode } from "react";
import type { HistoryDetail } from "@/lib/history/offerings";
import type { HistoryChart } from "@/lib/history/selection";
import { localizedTermCode, text, type Locale } from "@/lib/i18n";
import { HistorySources, observationLabel, termKey } from "./history-sources";

import { Distribution } from "./history-grades";

export function HistoryObservationView({
  row,
  reviewLink,
  chart,
  locale,
  onCatalog,
  onEvaluations,
  catalogHref,
  evaluationsHref,
}: {
  row: HistoryDetail;
  reviewLink?: ReactNode;
  chart?: HistoryChart;
  locale: Locale;
  onCatalog?: () => void;
  onEvaluations?: () => void;
  catalogHref?: string;
  evaluationsHref?: string;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  function count(key: string, label: string, value: number | null) {
    return (
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 py-0.5 text-meta">
        <dt className="text-muted-foreground">{label}</dt>
        <dd
          data-history-count={key}
          className="m-0 font-semibold text-foreground tabular-nums"
        >
          {value ?? t("Unknown", "未知")}
        </dd>
      </div>
    );
  }
  return (
    <section
      data-observed-term={row.term}
      data-evidence={row.evidence}
      className="grid min-w-0 gap-2.5 border-t border-[var(--dw-line)] pt-3 text-control"
    >
      <h3 className="flex flex-wrap items-center justify-between gap-1 text-card-title font-semibold">
        <span>
          {localizedTermCode(row.term, locale)}{" "}
          <span className="ml-1 text-meta font-medium text-muted-foreground tabular-nums">
            {termKey(row.term)}
          </span>
        </span>
        <span className="flex items-center gap-1 text-meta text-muted-foreground">
          <Iconify
            iconify={
              row.reportedTotal !== null
                ? "lucide:file-chart-column"
                : row.listedSections
                  ? "lucide:calendar-clock"
                  : "lucide:book-open"
            }
            size={15}
          />
          {observationLabel(row.evidence, locale)}
        </span>
      </h3>
      {(row.reportedTotal !== null ||
        row.listedSections > 0 ||
        row.sources.some((s) => s.kind === "eari")) && (
        <dl className="flex min-w-0 flex-wrap gap-2 tabular-nums">
          {row.reportedTotal !== null && (
            <div className="min-w-0 flex-1 basis-32 rounded-lg bg-[var(--dw-green-soft)] px-3 py-2 text-[var(--dw-green)]">
              <dt className="flex min-h-5 items-start gap-1.5 text-meta font-medium">
                <Iconify
                  iconify="lucide:graduation-cap"
                  size={16}
                  className="mt-0.5 shrink-0"
                />
                {t("Reported grades", "成绩人次")}
              </dt>
              <dd
                data-history-count="reported"
                className="text-section-title font-semibold tabular-nums"
              >
                {row.reportedTotal}
              </dd>
              <dd>
                <dl className="mt-1 border-t border-current/15 pt-1 text-foreground">
                  {count(
                    "gradeSections",
                    t("Graded sections", "公开成绩班次"),
                    row.gradeSections,
                  )}
                  {count("letters", t("A–E grades", "A–E 人次"), row.lettersAE)}
                </dl>
              </dd>
            </div>
          )}
          {row.sources.some((s) => s.kind === "eari") && (
            <div className="min-w-0 flex-1 basis-32 rounded-lg bg-[var(--dw-blue-soft)] px-3 py-2 text-[var(--dw-blue)]">
              <dt className="flex min-h-5 items-start gap-1.5 text-meta font-medium">
                <Iconify
                  iconify="lucide:users"
                  size={16}
                  className="mt-0.5 shrink-0"
                />
                {t("EARI enrollment", "EARI 注册人次")}
              </dt>
              <dd
                data-history-count="eari"
                className={
                  row.eariEnrolled === null
                    ? "text-card-title"
                    : "text-section-title font-semibold tabular-nums"
                }
              >
                {row.eariEnrolled ?? t("Unknown", "未知")}
              </dd>
              <dd>
                <dl className="mt-1 border-t border-current/15 pt-1 text-foreground">
                  {count(
                    "eariSections",
                    t("EARI sections", "EARI 班次"),
                    row.eariSections,
                  )}
                  {count(
                    "eariCapacity",
                    t("EARI capacity", "EARI 容量"),
                    row.eariCapacity,
                  )}
                </dl>
              </dd>
            </div>
          )}
          {row.listedSections > 0 && (
            <div className="min-w-0 flex-1 basis-32 rounded-lg bg-[var(--dw-amber-soft)] px-3 py-2 text-[var(--dw-amber)]">
              <dt className="flex min-h-5 items-start gap-1.5 text-meta font-medium">
                <Iconify
                  iconify="lucide:calendar-days"
                  size={16}
                  className="mt-0.5 shrink-0"
                />
                {t("Listed sections", "排课班次")}
              </dt>
              <dd
                data-history-count="listedSections"
                className="text-section-title font-semibold tabular-nums"
              >
                {row.listedSections}
              </dd>
              <dd>
                <dl className="mt-1 border-t border-current/15 pt-1 text-foreground">
                  {count(
                    "scheduleEnrolled",
                    t("Schedule enrollment", "课表注册人次"),
                    row.scheduleEnrolled,
                  )}
                  {count(
                    "scheduleCapacity",
                    t("Schedule capacity", "课表容量"),
                    row.scheduleCapacity,
                  )}
                </dl>
              </dd>
            </div>
          )}
        </dl>
      )}
      {(row.catalogSections > 0 ||
        row.evalSections > 0 ||
        row.identifiedSections > 0) && (
        <dl className="flex min-w-0 flex-wrap gap-x-4 gap-y-1 rounded-md bg-[var(--dw-surface)] px-3 py-2 [&>div]:items-center [&>div>dd]:text-control [&>div>dd]:text-[var(--dw-blue)]">
          {row.catalogSections > 0 &&
            count(
              "catalog",
              t("Catalog sections", "目录班次"),
              row.catalogSections,
            )}
          {row.evalSections > 0 &&
            count(
              "evaluation",
              t("Evaluated sections", "有评价的班次"),
              row.evalSections,
            )}
          {row.identifiedSections > 0 &&
            count(
              "identified",
              t("Distinct class numbers", "去重班号"),
              row.identifiedSections,
            )}
        </dl>
      )}
      <Distribution row={row} locale={locale} selection={chart} />
      <footer className="grid min-w-0 gap-1.5 border-t border-[var(--dw-line)] pt-2">
        <HistorySources
          {...{
            locale,
            onCatalog,
            onEvaluations,
            catalogHref,
            evaluationsHref,
          }}
          sources={row.sources}
        />
        {row.reportTerm && (
          <p className="my-1 text-meta text-muted-foreground">
            {t("OSU EARI report", "OSU EARI 报表")} · {termKey(row.reportTerm)}{" "}
            ·{" "}
            {row.basis === "prior_15_day"
              ? t("Prior year, day 15", "上年同期第 15 天")
              : t("Report snapshot", "当期快照")}
          </p>
        )}
        {!!row.conflictedSections && (
          <div
            data-history-excluded=""
            className="flex flex-wrap items-center justify-between gap-x-3 rounded-md bg-[var(--dw-surface)] px-2 py-1 text-meta"
          >
            <p className="flex min-w-0 flex-1 basis-56 items-start gap-1.5 py-1 text-muted-foreground">
              <Iconify
                iconify="lucide:info"
                size={15}
                className="mt-0.5 shrink-0 text-[var(--dw-blue)]"
              />
              {t(
                "Excluded " +
                  row.conflictedSections +
                  (row.conflictedSections === 1
                    ? " class number"
                    : " class numbers") +
                  " linked to different courses this term. Remaining records are for reference only.",
                "本学期有 " +
                  row.conflictedSections +
                  " 个班号对应不同课程，已排除。其余记录仅供参考。",
              )}
            </p>
            {reviewLink}
          </div>
        )}
        {row.historyTitle && row.sources.some((s) => s.kind === "bulletin") && (
          <p className="my-1 text-meta">
            {t("Title in the bulletin", "年度目录课名")} · {row.historyTitle}
          </p>
        )}
        {row.inferred && (
          <p className="mt-1 text-meta text-[var(--dw-amber)]">
            {t(
              "Inferred term from the workbook label. Original code ",
              "按工作簿标签推断学期，原码 ",
            )}
            {row.originalTerm}
          </p>
        )}
      </footer>
    </section>
  );
}

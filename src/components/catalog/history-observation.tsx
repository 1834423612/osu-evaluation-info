import { Iconify } from "@/components/ui/icons";
import type { HistoryDetail } from "@/lib/history/offerings";
import { localizedTermCode, text, type Locale } from "@/lib/i18n";
import { HistorySources, observationLabel, termKey } from "./history-sources";

const letters = ["A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D+", "D", "E"];

function Distribution({ row, locale }: { row: HistoryDetail; locale: Locale }) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { marks, lettersAE } = row;
  if (!marks) return null;
  const labels = letters.filter((label) => Object.hasOwn(marks, label));
  const other = Object.keys(marks).filter((label) => !letters.includes(label));
  const denominator = lettersAE && lettersAE > 0 ? lettersAE : null;
  return (
    <section className="grid min-w-0 gap-2 border-t border-border pt-4">
      <h4 className="flex items-center gap-2 text-card-title font-semibold">
        <Iconify
          iconify="lucide:chart-column"
          size={18}
          className="text-[var(--dw-green)]"
        />
        {t("Grade distribution", "成绩分布")}
      </h4>
      <p className="my-1 text-meta text-muted-foreground">
        {denominator
          ? t(
              "Share of " + denominator + " A–E grades",
              "占 " + denominator + " 份 A–E 成绩的比例",
            )
          : t(
              "No usable A–E total. Counts only.",
              "A–E 无有效总数，仅显示人次。",
            )}
      </p>
      <dl className="grid rounded-lg border border-border bg-[var(--dw-bg)] px-3 py-2 text-meta tabular-nums">
        {labels.map((label) => {
          const count = marks[label];
          const share =
            denominator !== null && count !== null
              ? (100 * count) / denominator
              : null;
          return (
            <div
              key={label}
              data-history-mark={label}
              className="grid min-h-7 grid-cols-[2rem_1fr] items-center rounded-sm px-1 transition-colors hover:bg-[var(--dw-surface)]"
            >
              <dt className="font-medium">{label}</dt>
              <dd className="m-0 grid min-w-0 grid-cols-[minmax(0,1fr)_3rem_3.5rem] items-center gap-1 text-right">
                <span
                  aria-hidden="true"
                  className="h-2.5 overflow-hidden rounded-sm bg-[var(--dw-surface)]"
                >
                  {share !== null && (
                    <span
                      className="block h-full origin-left rounded-sm bg-[var(--dw-green)] motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out"
                      style={{ transform: "scaleX(" + share / 100 + ")" }}
                    />
                  )}
                </span>
                <span>{count ?? "—"}</span>
                <span className="text-muted-foreground">
                  {share === null ? null : share.toFixed(1) + "%"}
                </span>
              </dd>
            </div>
          );
        })}
      </dl>
      {!!other.length && (
        <>
          <h5 className="mt-2 text-control font-semibold">
            {t("Other marks · counts only", "其他成绩 · 仅列人次")}
          </h5>
          <dl className="mt-1 grid grid-cols-2 gap-x-4 text-meta tabular-nums @min-[32rem]/details:grid-cols-4">
            {other.map((label) => (
              <div
                key={label}
                data-history-mark={label}
                className="flex min-h-7 items-center justify-between gap-x-2 border-b border-border"
              >
                <dt>{label}</dt>
                <dd className="m-0 font-medium">{marks[label] ?? "—"}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
      <p className="mt-2 text-meta leading-relaxed text-muted-foreground">
        {t(
          "A dash marks a blank cell. Zero is shown as 0. Only columns in this release are listed.",
          "横线表示原表空白，零值显示为 0。仅列出该批次实际包含的档位。",
        )}
      </p>
    </section>
  );
}

export function HistoryObservationView({
  row,
  locale,
  onCatalog,
  onEvaluations,
  catalogHref,
  evaluationsHref,
}: {
  row: HistoryDetail;
  locale: Locale;
  onCatalog?: () => void;
  onEvaluations?: () => void;
  catalogHref?: string;
  evaluationsHref?: string;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  function count(key: string, label: string, value: number | null) {
    return (
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-1 py-0.5 text-meta">
        <dt className="text-muted-foreground">{label}</dt>
        <dd data-history-count={key} className="m-0 font-semibold tabular-nums">
          {value ?? t("Unknown", "未知")}
        </dd>
      </div>
    );
  }
  return (
    <section
      data-observed-term={row.term}
      data-evidence={row.evidence}
      className="grid min-w-0 gap-3 border-t border-border pt-3 text-control"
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
      {!!row.conflictedSections && (
        <p className="my-1 text-meta text-[var(--dw-amber)]">
          {t(
            "Excluded " +
              row.conflictedSections +
              (row.conflictedSections === 1
                ? " class number"
                : " class numbers") +
              " with conflicting course identities this term. Use the remaining sources for reference only.",
            "本学期有 " +
              row.conflictedSections +
              " 个班号的课程身份与其他来源冲突，已隔离。其余资料仅供参考。",
          )}
        </p>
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
      {(row.reportedTotal !== null ||
        row.listedSections > 0 ||
        row.sources.some((s) => s.kind === "eari")) && (
        <dl className="flex min-w-0 flex-wrap gap-2 tabular-nums">
          {row.reportedTotal !== null && (
            <div className="min-w-0 flex-1 basis-32 rounded-lg bg-[var(--dw-green-soft)] p-3 text-[var(--dw-green)]">
              <dt className="flex min-h-10 items-start gap-1.5 text-meta font-medium @min-[21rem]/details:min-h-6">
                <Iconify
                  iconify="lucide:graduation-cap"
                  size={16}
                  className="mt-0.5 shrink-0"
                />
                {t("Reported grades", "成绩人次")}
              </dt>
              <dd
                data-history-count="reported"
                className="text-metric font-semibold"
              >
                {row.reportedTotal}
              </dd>
              <dd>
                <dl className="mt-2 border-t border-current/15 pt-1.5 text-foreground">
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
            <div className="min-w-0 flex-1 basis-32 rounded-lg bg-[var(--dw-blue-soft)] p-3 text-[var(--dw-blue)]">
              <dt className="flex min-h-10 items-start gap-1.5 text-meta font-medium @min-[21rem]/details:min-h-6">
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
                    : "text-metric font-semibold"
                }
              >
                {row.eariEnrolled ?? t("Unknown", "未知")}
              </dd>
              <dd>
                <dl className="mt-2 border-t border-current/15 pt-1.5 text-foreground">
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
            <div className="min-w-0 flex-1 basis-32 rounded-lg bg-[var(--dw-amber-soft)] p-3 text-[var(--dw-amber)]">
              <dt className="flex min-h-10 items-start gap-1.5 text-meta font-medium @min-[21rem]/details:min-h-6">
                <Iconify
                  iconify="lucide:calendar-days"
                  size={16}
                  className="mt-0.5 shrink-0"
                />
                {t("Listed sections", "排课班次")}
              </dt>
              <dd
                data-history-count="listedSections"
                className="text-metric font-semibold"
              >
                {row.listedSections}
              </dd>
              <dd>
                <dl className="mt-2 border-t border-current/15 pt-1.5 text-foreground">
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
        <dl className="grid min-w-0 gap-1 text-meta @min-[32rem]/details:flex @min-[32rem]/details:divide-x @min-[32rem]/details:divide-border [&>div]:grow @min-[32rem]/details:[&>div]:px-2 [&>div:first-child]:pl-0 [&>div:last-child]:pr-0">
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
      {row.reportTerm && (
        <p className="my-1 text-meta text-muted-foreground">
          {t("OSU EARI report", "OSU EARI 报表")} · {termKey(row.reportTerm)} ·{" "}
          {row.basis === "prior_15_day"
            ? t("Prior year, day 15", "上年同期第 15 天")
            : t("Report snapshot", "当期快照")}
        </p>
      )}
      <p className="flex gap-1.5 text-meta text-muted-foreground">
        <Iconify iconify="lucide:info" className="mt-0.5 shrink-0" size={14} />
        {t(
          "Coverage varies by source. Keep counts separate. Check current sections for seats.",
          "各来源覆盖范围不同，人数不能相加。余位请查看当前班次。",
        )}
      </p>
      <HistorySources
        {...{ locale, onCatalog, onEvaluations, catalogHref, evaluationsHref }}
        sources={row.sources}
      />
      {!!row.locators.length && (
        <details className="mt-1 max-w-full text-meta text-muted-foreground">
          <summary className="w-fit cursor-pointer py-1 font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring">
            {t("Source rows", "来源行号")}
          </summary>
          <p className="max-h-28 overflow-y-auto wrap-anywhere tabular-nums">
            {row.locators.join(" · ")}
          </p>
        </details>
      )}
      <Distribution row={row} locale={locale} />
    </section>
  );
}

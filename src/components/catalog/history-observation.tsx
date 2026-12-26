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
    <section className="mt-4 min-w-0 border-t border-border pt-3">
      <h4 className="text-card-title font-semibold">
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
      <dl className="my-2 grid gap-y-0.5 text-control tabular-nums">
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
              className="grid min-h-6 grid-cols-[2rem_1fr] items-center"
            >
              <dt className="font-medium">{label}</dt>
              <dd className="m-0 grid min-w-0 grid-cols-[minmax(0,1fr)_4rem_4.5rem] items-center gap-1 text-right">
                <span
                  aria-hidden="true"
                  className="h-2 overflow-hidden rounded-sm bg-muted"
                >
                  {share !== null && (
                    <span
                      className="block h-full rounded-sm bg-success"
                      style={{ width: share + "%" }}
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
          <h5 className="mt-3 text-control font-semibold">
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
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 py-1">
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
      className="mt-3 min-w-0 border-t border-border pt-3 text-control"
    >
      <h3 className="flex flex-wrap items-baseline justify-between gap-1 text-card-title font-semibold">
        <span>
          {localizedTermCode(row.term, locale)} · {termKey(row.term)}
        </span>
        <span className="text-control text-foreground">
          {observationLabel(row.evidence, locale)}
        </span>
      </h3>
      {!!row.conflictedSections && (
        <p className="my-1 text-meta text-warning">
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
        <p className="mt-1 text-meta text-warning">
          {t(
            "Inferred term from the workbook label. Original code ",
            "按工作簿标签推断学期，原码 ",
          )}
          {row.originalTerm}
        </p>
      )}
      <dl className="my-2 grid min-w-0 gap-x-6 @min-[32rem]/details:grid-cols-2">
        {row.reportedTotal !== null && (
          <>
            {count(
              "reported",
              t("Reported grades", "成绩人次"),
              row.reportedTotal,
            )}
            {count(
              "gradeSections",
              t("Sections with grades", "公开成绩班次"),
              row.gradeSections,
            )}
            {count("letters", t("A–E grades", "A–E 人次"), row.lettersAE)}
          </>
        )}
        {row.sources.some((s) => s.kind === "eari") && (
          <>
            {count(
              "eari",
              t("EARI enrollment", "EARI 注册人次"),
              row.eariEnrolled,
            )}
            {count(
              "eariSections",
              t("EARI sections", "EARI 注册班次"),
              row.eariSections,
            )}
            {count(
              "eariCapacity",
              t("EARI capacity", "EARI 容量"),
              row.eariCapacity,
            )}
          </>
        )}
        {row.listedSections > 0 && (
          <>
            {count(
              "listedSections",
              t("Scheduled sections", "排课班次"),
              row.listedSections,
            )}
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
          </>
        )}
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
      {row.reportTerm && (
        <p className="my-1 text-meta text-muted-foreground">
          {t("OSU EARI report", "OSU EARI 报表")} · {termKey(row.reportTerm)} ·{" "}
          {row.basis === "prior_15_day"
            ? t("Prior year, day 15", "上年同期第 15 天")
            : t("Report snapshot", "当期快照")}
        </p>
      )}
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

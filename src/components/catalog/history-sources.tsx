import { requestScope } from "@/content/methodology/releases";
import type {
  HistorySource,
  HistoryObservation,
} from "@/lib/history/offerings";
import { safeHistoryUrl } from "@/lib/history/source-link";
import { text, type Locale } from "@/lib/i18n";

export function observationLabel(
  evidence: HistoryObservation["evidence"],
  locale: Locale,
) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  return {
    grade_and_enrolled: t("Grades and enrollment", "成绩与注册"),
    grade_observed: t("Released grades", "公开成绩"),
    enrolled: t("Positive enrollment", "正注册"),
    schedule_only: t("Schedule only", "仅排课"),
    listed_zero: t("Listed with zero enrollment", "排课且零注册"),
    cancelled: t("Cancelled", "已取消"),
    catalog: t("Published catalog", "官方目录"),
    evaluation: t("Evaluation record", "评价记录"),
    unknown: t("Unknown", "未知"),
  }[evidence];
}

export function termKey(term: string) {
  const season = term[3] === "8" ? "AU" : term[3] === "4" ? "SU" : "SP";
  return season + "20" + term.slice(1, 3);
}

export function HistorySources({
  sources,
  locale,
  compact = false,
  onCatalog,
  onEvaluations,
  catalogHref,
  evaluationsHref,
}: {
  sources: HistorySource[];
  locale: Locale;
  compact?: boolean;
  onCatalog?: () => void;
  onEvaluations?: () => void;
  catalogHref?: string;
  evaluationsHref?: string;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const has = (kind: HistorySource["kind"]) =>
    sources.some((s) => s.kind === kind);
  function links(kind: HistorySource["kind"], label: string) {
    const urls = [
      ...new Set(
        sources
          .filter((s) => s.kind === kind)
          .map((s) => safeHistoryUrl(kind, s.url))
          .filter((u): u is string => !!u),
      ),
    ];
    return urls.length ? (
      urls.map((href, index) => (
        <a
          key={href}
          href={href}
          target="_blank"
          rel="noreferrer"
          className="inline-block max-w-full rounded-sm text-primary underline underline-offset-4 hover:decoration-2 focus-visible:outline-2 focus-visible:outline-ring"
        >
          {kind === "grade"
            ? requestScope(href, locale)
            : href.startsWith("https://kb.osu.edu/")
              ? t(
                  "OSU Knowledge Bank · Lima catalog",
                  "OSU Knowledge Bank · 利马课程目录",
                )
              : label + (urls.length > 1 ? " " + (index + 1) : "")}
        </a>
      ))
    ) : (
      <span>
        {label} · {t("Link unavailable", "暂无链接")}
      </span>
    );
  }
  if (!sources.length) return null;
  return (
    <span
      data-history-sources=""
      className="inline-flex max-w-full min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 text-meta leading-relaxed wrap-anywhere text-muted-foreground"
    >
      {has("grade") && (
        <>
          <span>
            {compact
              ? "The Ohio State University · Grades LLC"
              : t(
                  "Grade distributions released by The Ohio State University via Grades LLC. Coverage is limited to released sections.",
                  "成绩分布由 The Ohio State University 公开，经 Grades LLC 提供，仅覆盖已公开班次。",
                )}
          </span>
          {links("grade", t("Request", "公开申请"))}
        </>
      )}
      {has("eari") && (
        <>
          <a
            href="https://eari.osu.edu/course_enrollment.aspx"
            target="_blank"
            rel="noreferrer"
            className="rounded-sm text-primary underline underline-offset-4 hover:decoration-2 focus-visible:outline-2 focus-visible:outline-ring"
          >
            OSU EARI
          </a>
          {links("eari", t("Enrollment report", "注册报表"))}
        </>
      )}
      {has("schedule") &&
        links("schedule", t("OSU campus schedule", "OSU 分校课表"))}
      {has("bulletin") &&
        links("bulletin", t("Course Offerings Bulletin", "年度课程目录"))}
      {has("catalog") &&
        (onCatalog ? (
          <button
            type="button"
            onClick={onCatalog}
            className="rounded-sm text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
          >
            {t("Catalog sections", "目录班次")}
          </button>
        ) : catalogHref ? (
          <a
            href={catalogHref}
            target="_blank"
            rel="noreferrer"
            className="rounded-sm text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
          >
            {t("OSU Catalog", "OSU 课程目录")}
          </a>
        ) : (
          <span>{t("OSU Catalog", "OSU 课程目录")}</span>
        ))}
      {has("evaluation") &&
        (onEvaluations ? (
          <button
            type="button"
            onClick={onEvaluations}
            className="rounded-sm text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
          >
            {t("Teaching evaluations", "教学评价")}
          </button>
        ) : evaluationsHref ? (
          <a
            href={evaluationsHref}
            target="_blank"
            rel="noreferrer"
            className="rounded-sm text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
          >
            {t("OSU evaluation data", "OSU 教学评价数据")}
          </a>
        ) : (
          <span>{t("OSU evaluations", "OSU 教学评价")}</span>
        ))}
    </span>
  );
}

import { requestScope } from "@/content/methodology/releases";
import { Iconify } from "@/components/ui/icons";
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
    enrolled: t("Students enrolled", "有学生注册"),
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

export function NewTabIcon() {
  return (
    <Iconify
      iconify="lucide:external-link"
      className="ml-1 inline-block shrink-0 align-[-0.12em]"
      size={13}
    />
  );
}

export function HistorySources({
  sources,
  locale,
  onCatalog,
  onEvaluations,
  catalogHref,
  evaluationsHref,
}: {
  sources: HistorySource[];
  locale: Locale;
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
    if (!urls.length)
      return (
        <span>
          {label} · {t("Link unavailable", "暂无链接")}
        </span>
      );
    function caption(href: string, index: number) {
      if (kind === "grade") return label + " · " + requestScope(href, locale);
      if (kind === "bulletin") {
        const name = href.startsWith("https://kb.osu.edu/")
          ? "OSU Knowledge Bank"
          : label;
        return name + (urls.length > 1 ? " · " + (index + 1) : "");
      }
      return label;
    }
    return (
      <span className="inline-flex min-w-0 flex-wrap items-center gap-1">
        {kind !== "grade" && kind !== "bulletin" && urls.length > 1 ? (
          <span>{label}</span>
        ) : null}
        {urls.map((href, index) => (
          <a
            key={href}
            href={href}
            target="_blank"
            rel="noreferrer"
            title={caption(href, index)}
            aria-label={
              urls.length > 1 && kind !== "bulletin"
                ? caption(href, index) + " · " + (index + 1)
                : caption(href, index)
            }
            className="min-h-7 min-w-0 rounded-sm font-medium text-current underline decoration-current/40 underline-offset-4 hover:decoration-current focus-visible:outline-2 focus-visible:outline-ring"
          >
            {kind === "grade" || kind === "bulletin" || urls.length === 1
              ? caption(href, index)
              : index + 1}
            <NewTabIcon />
          </a>
        ))}
      </span>
    );
  }
  if (!sources.length) return null;
  return (
    <span
      data-history-sources=""
      className="flex max-w-full min-w-0 flex-wrap items-start gap-2 text-meta leading-relaxed wrap-anywhere text-muted-foreground [&_a]:min-h-7 [&_a]:content-center [&_a]:text-current! [&_a]:underline! [&_a]:underline-offset-4 [&_button]:min-h-7 [&_button]:text-current!"
    >
      <span className="inline-flex min-h-7 items-center gap-1.5">
        <Iconify iconify="lucide:info" size={15} />
        {t("Sources", "来源")}
      </span>
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3">
        {has("grade") &&
          links("grade", "The Ohio State University, via Grades LLC")}
        {has("eari") && (
          <>
            <a
              href="https://eari.osu.edu/course_enrollment.aspx"
              target="_blank"
              rel="noreferrer"
              className="rounded-sm text-current underline underline-offset-4 hover:decoration-2 focus-visible:outline-2 focus-visible:outline-ring"
            >
              OSU EARI
              <NewTabIcon />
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
              className="rounded-sm text-current underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
            >
              {t("Catalog sections", "目录班次")}
            </button>
          ) : catalogHref ? (
            <a
              href={catalogHref}
              target="_blank"
              rel="noreferrer"
              className="rounded-sm text-current underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
            >
              {t("OSU Catalog", "OSU 课程目录")}
              <NewTabIcon />
            </a>
          ) : (
            <span>{t("OSU Catalog", "OSU 课程目录")}</span>
          ))}
        {has("evaluation") &&
          (onEvaluations ? (
            <button
              type="button"
              onClick={onEvaluations}
              className="rounded-sm text-current underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
            >
              {t("Teaching evaluations", "教学评价")}
            </button>
          ) : evaluationsHref ? (
            <a
              href={evaluationsHref}
              target="_blank"
              rel="noreferrer"
              className="rounded-sm text-current underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
            >
              {t("OSU evaluation data", "OSU 教学评价数据")}
              <NewTabIcon />
            </a>
          ) : (
            <span>{t("OSU evaluations", "OSU 教学评价")}</span>
          ))}
      </span>
    </span>
  );
}

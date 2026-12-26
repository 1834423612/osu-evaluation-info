import type { SeasonSupport } from "@/lib/planning/study-season-history";
import { HistorySources } from "@/components/catalog/history-sources";
import {
  localizedCampus,
  localizedTermCode,
  text,
  type Locale,
} from "@/lib/i18n";

export function SeasonalEvidence({
  evidence,
  campus,
  locale,
}: {
  evidence: SeasonSupport;
  campus: string;
  locale: Locale;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { season, strongYears, scheduleYears, latest, alternative } = evidence;
  return (
    <section
      data-seasonal-support=""
      className="grid min-w-0 gap-1.5 border-t border-border py-3 text-control leading-relaxed wrap-anywhere"
    >
      <h4 className="font-semibold">
        {t("Why this term?", "为什么安排在此学期？")}
      </h4>
      <p>
        {localizedCampus(campus, locale)} · {season} ·{" "}
        {t("Latest record", "最近记录")} {localizedTermCode(latest, locale)}
      </p>
      {strongYears.length > 0 && (
        <p>
          {t("Released grades or positive enrollment", "公开成绩或正注册")} ·{" "}
          {strongYears.join(", ")}
        </p>
      )}
      {scheduleYears.length > 0 && (
        <p>
          {t("Schedule only", "仅排课")} · {scheduleYears.join(", ")}
        </p>
      )}
      <p className="text-meta text-muted-foreground">
        {alternative
          ? t(
              "This choice replaced " +
                alternative.code +
                " in the same term. It had stronger recent evidence for this season at this campus.",
              "同一学期内，这门课取代了 " +
                alternative.code +
                "，因为本校区近期同季的历史依据更强。",
            )
          : t(
              "The forecast uses a matching catalog season. These past records provide additional context.",
              "此学期按同季官方目录预测，以下来源提供补充依据。",
            )}
      </p>
      {alternative?.sources?.length ? (
        <p className="text-meta font-medium">
          {t("Sources for both courses", "所比较课程的资料来源")}
        </p>
      ) : null}
      <HistorySources
        sources={[...evidence.sources, ...(alternative?.sources ?? [])]}
        locale={locale}
      />
      <p className="text-meta text-warning">
        {evidence.risk === "schedule_only"
          ? t(
              "A listing does not confirm teaching.",
              "仅有排课，无法确认实际授课。",
            )
          : evidence.risk === "limited"
            ? t("Only one year has stronger evidence.", "仅一年有较强依据。")
            : null}{" "}
        {t(
          "Future sections and seats are unconfirmed.",
          "未来班次和余位尚未确认。",
        )}
      </p>
      <a
        href="https://classes.osu.edu/"
        target="_blank"
        rel="noreferrer"
        className="inline-flex min-h-10 w-fit items-center rounded-sm font-medium text-primary underline underline-offset-4 hover:decoration-2 focus-visible:outline-2 focus-visible:outline-ring"
      >
        {t("Check the official class schedule", "复核 OSU 正式课表")}
      </a>
    </section>
  );
}

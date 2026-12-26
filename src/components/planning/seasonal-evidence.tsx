import { Iconify } from "@/components/ui/icons";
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
  const first = evidence.years[0],
    last = evidence.years.at(-1);
  const years =
    first && last
      ? Array.from(
          { length: Math.min(5, last - first + 1) },
          (_, i) => first + i,
        )
      : [];
  const labels = {
    strong: t("Released grades or positive enrollment", "公开成绩或正注册"),
    listed: t("Schedule only", "仅排课"),
    missing: t("No supporting record", "无补充记录"),
  };
  const strength = (year: number) =>
    strongYears.includes(year)
      ? "strong"
      : scheduleYears.includes(year)
        ? "listed"
        : "missing";
  const symbols = {
    strong: "lucide:check",
    listed: "lucide:calendar-days",
    missing: "lucide:circle-help",
  };
  const tones = {
    strong: "bg-[var(--season-green)] text-[var(--season-bg)]",
    listed:
      "bg-[var(--season-bg)] text-[var(--season-amber)] ring-1 ring-inset ring-current",
    missing: "bg-[var(--season-surface)] text-muted-foreground",
  };
  return (
    <section
      data-seasonal-support=""
      className="grid min-w-0 gap-3 rounded-lg border border-[var(--line)] bg-[var(--season-bg)] p-3 text-control leading-relaxed wrap-anywhere text-foreground [color-scheme:light_dark] [--ink:light-dark(#282233,#faf6f1)] [--line:light-dark(#ddd4c7,#514958)] [--muted:light-dark(#615a68,#c9c1cf)] [--primary:light-dark(#ba0c2f,#ff9eae)] [--season-amber:light-dark(#88601d,#e9c176)] [--season-bg:light-dark(#fffdf8,#211e28)] [--season-green:light-dark(#196856,#91d7bd)] [--season-surface:light-dark(#f6f1e7,#2c2734)]"
    >
      <header className="flex flex-wrap items-center justify-between gap-1">
        <h4 className="flex items-center gap-1.5 text-card-title font-semibold">
          <Iconify
            iconify="lucide:history"
            className="text-primary"
            size={17}
          />
          {t("Why this term?", "为什么安排在此学期？")}
        </h4>
        <span className="text-meta font-medium text-muted-foreground">
          {localizedCampus(campus, locale)} · {season}
        </span>
      </header>
      <figure
        data-seasonal-timeline=""
        className="grid min-w-0 gap-2 rounded-md bg-[var(--season-surface)] px-2 py-3"
      >
        <figcaption className="text-center text-meta text-muted-foreground">
          {t("Latest supplemental record", "最近补充记录")}{" "}
          <strong className="text-foreground">
            {localizedTermCode(latest, locale)}
          </strong>
        </figcaption>
        <ol className="flex min-w-0 items-start justify-center">
          {years.map((y) => {
            const key = strength(y);
            return (
              <li
                key={y}
                className="relative grid min-w-0 flex-1 place-items-center gap-1 before:absolute before:inset-x-0 before:top-3.5 before:h-0.5 before:bg-[var(--line)] first:before:left-1/2 last:before:right-1/2"
              >
                <span
                  aria-hidden="true"
                  className={
                    "relative grid size-7 place-items-center rounded-full " +
                    tones[key]
                  }
                >
                  <Iconify iconify={symbols[key]} size={15} strokeWidth={2.3} />
                </span>
                <span className="text-meta font-semibold tabular-nums">
                  {y}
                  <span className="sr-only"> {labels[key]}</span>
                </span>
              </li>
            );
          })}
        </ol>
        <ul className="flex flex-wrap justify-center gap-x-3 gap-y-1 border-t border-border pt-2 text-meta">
          {(["strong", "listed", "missing"] as const)
            .filter((key) => years.some((y) => strength(y) === key))
            .map((key) => (
              <li key={key} className="inline-flex items-center gap-1">
                <Iconify
                  iconify={symbols[key]}
                  size={14}
                  className={
                    "shrink-0 " +
                    (key === "strong"
                      ? "text-[var(--season-green)]"
                      : key === "listed"
                        ? "text-[var(--season-amber)]"
                        : "text-muted-foreground")
                  }
                />
                {labels[key]}
              </li>
            ))}
        </ul>
      </figure>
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
      <p className="border-t border-border pt-2 text-meta text-[var(--season-amber)]">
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
        className="inline-flex min-h-10 w-fit items-center gap-1.5 rounded-md font-semibold text-primary underline underline-offset-4 hover:decoration-2 focus-visible:outline-2 focus-visible:outline-ring"
      >
        {t("Check the official class schedule", "复核 OSU 正式课表")}
        <Iconify iconify="lucide:arrow-up-right" size={15} />
      </a>
    </section>
  );
}

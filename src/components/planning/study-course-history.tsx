import { localizedTermCode, text, type Locale } from "@/lib/i18n";
import type { HistoryPage } from "@/lib/planning/reference-model";
import type { OfferingEvidence } from "@/lib/planning/study-offering-evidence";

type Props = { evidence: OfferingEvidence; locale: Locale };

function summary({ evidence, locale }: Props) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const {
    observed,
    known,
    requestedSeasons: total,
    lastOffered,
    reason,
  } = evidence;
  if (reason === "rule_season")
    return t(
      "Season from course rules. No section verified.",
      "仅有开课季节规则，实际班次未知。",
    );
  if (!known) return t("Insufficient records for this season", "同季资料不足");
  if (!observed && known === total)
    return t(
      `No offerings found in ${total} verified seasons`,
      `已核实 ${total} 个同季，均未见开课`,
    );
  const season = evidence.observations.at(-1)?.term[3];
  const period =
    season === "8"
      ? t("autumns", "秋季")
      : season === "2"
        ? t("springs", "春季")
        : season === "4"
          ? t("summers", "夏季")
          : t("seasons", "同季");
  const scope = t(
    `${known} of ${total} ${period} verified · offered in ${observed}`,
    `近 ${total} 个${period}可核实 ${known} 个，其中 ${observed} 个开过`,
  );
  if (!lastOffered) return scope;
  const latest = localizedTermCode(lastOffered, locale);
  return scope + t(" · Last offered " + latest, " · 上次 " + latest);
}

export function HistorySummary(props: Props) {
  const { evidence, locale } = props;
  const t = (en: string, zh: string) => text(locale, en, zh);
  const warning =
    evidence.reason === "recent_absence"
      ? t("Not offered last season", "上个同季未开")
      : evidence.reason === "old"
        ? t("Older record", "记录较旧")
        : evidence.reason === "ambiguous"
          ? t("Check course identity", "课程身份待核")
          : "";
  return (
    <span
      data-study-history={evidence.reason}
      className="grid min-w-0 gap-0.5 text-meta leading-snug text-muted-foreground tabular-nums"
    >
      {(warning || evidence.simulationOnly) && (
        <span className="font-medium text-warning">
          {[
            warning,
            evidence.simulationOnly ? t("Comparison only", "仅供比较") : "",
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
      )}
      <span>{summary(props)}</span>
    </span>
  );
}

export function HistoryRecord({
  evidence,
  source,
  locale,
}: Props & { source?: HistoryPage }) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const labels = {
    offered: t("Offered", "有开课"),
    absent: t("No offering found", "未见开课"),
    unknown: t("No data", "资料缺失"),
    ambiguous: t("Match unclear", "匹配存疑"),
  };
  return (
    <div data-history-record="" className="grid min-w-0 scroll-mt-4 gap-2">
      <HistorySummary {...{ evidence, locale }} />
      <dl className="m-0 grid min-w-0 gap-x-3 gap-y-1 sm:grid-cols-3">
        {evidence.observations.map(({ term, state }) => {
          const date = source?.terms.find((r) => r.term === term)?.publishedAt;
          return (
            <div
              key={term}
              data-history-state={state}
              className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 rounded-md bg-muted px-2.5 py-2 text-meta sm:grid"
            >
              <dt className="font-medium tabular-nums">
                {localizedTermCode(term, locale)}
              </dt>
              <dd
                className={
                  "m-0 font-semibold " +
                  (state === "offered"
                    ? "text-success"
                    : state === "absent"
                      ? "text-foreground"
                      : "text-warning")
                }
              >
                {labels[state]}
              </dd>
              {date && (
                <dd className="m-0 text-muted-foreground tabular-nums">
                  <span className="sr-only">{t("Published ", "发布于 ")}</span>
                  <time dateTime={date}>{date.slice(0, 10)}</time>
                </dd>
              )}
            </div>
          );
        })}
      </dl>
      {source && (
        <span className="text-meta text-muted-foreground">
          {t("Catalog history through ", "历史目录截至 ")}
          <time dateTime={source.asOf}>{source.asOf.slice(0, 10)}</time> ·{" "}
          {source.campus}
        </span>
      )}
      {evidence.known < evidence.requestedSeasons && (
        <p className="m-0 text-meta text-muted-foreground">
          {t(
            "Missing or ambiguous seasons are excluded from verified counts.",
            "资料缺失或匹配存疑的学期不计入已核实学期。",
          )}
        </p>
      )}
    </div>
  );
}

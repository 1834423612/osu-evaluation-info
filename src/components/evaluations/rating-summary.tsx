import { cn } from "@/lib/utils";
import { CircleHelp, TrendingUp, TriangleAlert } from "@/components/ui/icons";
import type {
  CourseEvaluationSummary,
  EvaluationConfidence,
  EvaluationSignal,
} from "@/lib/evaluations/types";
import { localizedTerm, type Locale } from "@/lib/i18n";
export const evaluationLabels = {
  en: {
    positive: "Positive signal",
    mixed: "Mixed signal",
    caution: "Review carefully",
    insufficient: "Limited evidence",
    high: "Broad coverage",
    moderate: "Moderate coverage",
    limited: "Limited coverage",
    responses: "responses",
    unavailable: "Ratings unavailable",
    noData: "No matched ratings",
    weighting:
      "Weighted by response count and recency. Evaluation responses are not unique students.",
  },
  zh: {
    positive: "评价积极",
    mixed: "评价不一",
    caution: "建议审慎了解",
    insufficient: "参考样本有限",
    high: "样本覆盖较广",
    moderate: "样本覆盖适中",
    limited: "样本覆盖有限",
    responses: "份回答",
    unavailable: "评分暂不可用",
    noData: "暂无匹配评价",
    weighting: "按回答数量与时间衰减加权；回答数不等于独立学生人数。",
  },
} as const;
export function EvaluationSignalLabel({
  signal,
  locale,
}: {
  signal: EvaluationSignal;
  locale: Locale;
}) {
  const Icon =
    signal === "positive"
      ? TrendingUp
      : signal === "caution"
        ? TriangleAlert
        : CircleHelp;
  return (
    <span
      className="filter-match-count inline-flex items-center gap-1 text-meta leading-[1.5] font-medium text-muted-foreground [&[data-signal='caution']]:[color:#b63f31] [&[data-signal='mixed']]:text-secondary-foreground [&[data-signal='positive']]:[color:var(--positive,_#35704a)]"
      data-signal={signal}
    >
      <Icon size={13} aria-hidden="true" />
      {evaluationLabels[locale][signal]}
    </span>
  );
}
export function confidenceLabel(
  confidence: EvaluationConfidence,
  locale: Locale,
) {
  return evaluationLabels[locale][confidence];
}
export function RatingSummary({
  summary,
  locale,
  className,
}: {
  summary?: CourseEvaluationSummary;
  locale: Locale;
  className?: string;
}) {
  const labels = evaluationLabels[locale];
  if (!summary?.primary) {
    return (
      <span className={cn("text-meta text-muted-foreground", className)}>
        {!summary
          ? locale === "zh"
            ? "评价尚未加载"
            : "Evaluations not loaded"
          : summary.status === "unavailable"
            ? labels.unavailable
            : labels.noData}
      </span>
    );
  }
  const metrics = [
    summary.primary,
    ...(summary.metrics ?? []).filter(
      (metric) => metric.instrument !== summary.primary!.instrument,
    ),
  ];
  return (
    <span
      className={cn("grid min-w-0 gap-1", className)}
      title={labels.weighting}
    >
      {metrics.map((metric, index) => {
        const period = [
          ...new Set([metric.firstTerm, metric.lastTerm].filter(Boolean)),
        ]
          .map((term) => localizedTerm(term, locale))
          .join(" – ");
        return (
          <span
            key={metric.instrument}
            className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5"
          >
            <span className="inline-flex items-baseline gap-1">
              <strong
                className={cn(
                  "font-semibold tabular-nums",
                  index
                    ? "text-control text-muted-foreground"
                    : "text-page-title leading-none tracking-tight",
                )}
              >
                {metric.score.toFixed(2)}
              </strong>
              <span className="text-meta text-muted-foreground">/ 5</span>
              <span className="ml-1 text-meta font-semibold">
                {metric.instrument}
              </span>
            </span>
            <span className="text-meta text-muted-foreground">
              {metric.responseCount.toLocaleString(
                locale === "zh" ? "zh-CN" : "en-US",
              )}{" "}
              {locale === "en" && metric.responseCount === 1
                ? "response"
                : labels.responses}
              {period && ` · ${period}`}
            </span>
            {!index && (
              <EvaluationSignalLabel
                signal={metric.recommendation}
                locale={locale}
              />
            )}
          </span>
        );
      })}
    </span>
  );
}
export default RatingSummary;

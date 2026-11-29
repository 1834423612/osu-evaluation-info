import { cn } from "@/lib/utils";
import { CircleHelp, TrendingUp, TriangleAlert } from "@/components/ui/icons";
import type {
  CourseEvaluationSummary,
  EvaluationConfidence,
  EvaluationSignal,
} from "@/lib/evaluations/types";
import type { Locale } from "@/lib/i18n";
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
  compact = false,
}: {
  summary?: CourseEvaluationSummary;
  locale: Locale;
  className?: string;
  compact?: boolean;
}) {
  const labels = evaluationLabels[locale];
  if (compact) {
    const metrics = summary?.metrics?.length
      ? summary.metrics
      : summary?.primary
        ? [summary.primary]
        : [];
    return (
      <span className="grid gap-0.5 text-meta text-muted-foreground">
        {metrics.length ? (
          metrics.map((metric) => (
            <span key={metric.instrument} className="tabular-nums">
              {metric.instrument}{" "}
              <strong className="text-foreground">
                {metric.score.toFixed(2)} / 5
              </strong>{" "}
              ·{" "}
              {metric.responseCount.toLocaleString(
                locale === "zh" ? "zh-CN" : "en-US",
              )}{" "}
              {labels.responses} · {metric.lastTerm}
            </span>
          ))
        ) : (
          <span>
            {!summary
              ? locale === "zh"
                ? "评价尚未加载"
                : "Evaluations not loaded"
              : summary.status === "unavailable"
                ? labels.unavailable
                : labels.noData}
          </span>
        )}
      </span>
    );
  }
  if (!summary?.primary) {
    return (
      <div
        className={cn(
          "course-credits preview-summary-label helper-text flex flex-col items-start gap-1 text-meta text-muted-foreground",
          className,
        )}
      >
        <span
          className="text-section-title leading-[1.1] font-medium text-muted-foreground"
          aria-hidden="true"
        >
          —
        </span>
        <span>
          {summary?.status === "unavailable"
            ? labels.unavailable
            : labels.noData}
        </span>
      </div>
    );
  }
  const metric = summary.primary;
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col items-start gap-[5px] text-foreground",
        className,
      )}
    >
      <div
        className="flex items-baseline gap-[5px] whitespace-nowrap"
        title={labels.weighting}
      >
        <span className="text-metric leading-[1.1] font-semibold tracking-[0] tabular-nums max-[480px]:text-section-title">
          {metric.score.toFixed(2)}
        </span>
        <span className="course-credits preview-summary-label helper-text text-meta text-muted-foreground">
          / 5
        </span>
        <span className="ml-[3px] text-meta font-semibold tracking-[0] text-muted-foreground">
          {metric.instrument}
        </span>
      </div>
      <span className="course-credits preview-summary-label helper-text text-meta leading-[1.4] text-muted-foreground">
        {metric.responseCount.toLocaleString(
          locale === "zh" ? "zh-CN" : "en-US",
        )}{" "}
        {labels.responses}
        <span aria-hidden="true"> · </span>
        {metric.lastTerm}
      </span>
      <EvaluationSignalLabel signal={metric.recommendation} locale={locale} />
    </div>
  );
}
export default RatingSummary;

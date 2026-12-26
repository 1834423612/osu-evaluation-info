import { ratingPaint } from "@/lib/evaluations/rating-palette";
import { cn } from "@/lib/utils";
import {
  CircleHelp,
  Iconify,
  TrendingUp,
  TriangleAlert,
} from "@/components/ui/icons";
import type {
  CourseEvaluationSummary,
  EvaluationConfidence,
  EvaluationSignal,
} from "@/lib/evaluations/types";
import { localizedTerm, text, type Locale } from "@/lib/i18n";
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
      style={ratingPaint(
        signal === "positive"
          ? "SSLE"
          : signal === "mixed"
            ? "difficulty"
            : signal === "caution"
              ? "caution"
              : "missing",
      )}
      className="filter-match-count inline-flex items-center gap-1 rounded-md bg-[var(--rating-soft)] px-1.5 text-meta leading-[1.5] font-medium text-[var(--rating-ink)]"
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
  const metric = summary.primary;
  const period = [
    ...new Set([metric.firstTerm, metric.lastTerm].filter(Boolean)),
  ]
    .map((term) => localizedTerm(term, locale))
    .join(" – ");
  const coverage =
    metric.termCount > 0
      ? text(
          locale,
          `${metric.termCount} ${metric.termCount === 1 ? "term" : "terms"}`,
          `${metric.termCount} 学期`,
        )
      : "";
  return (
    <span
      className={cn(
        "flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 text-meta",
        className,
      )}
    >
      <span
        style={ratingPaint(metric.instrument)}
        className="inline-flex items-baseline gap-1 text-[var(--rating-ink)]"
        title={labels.weighting}
      >
        <strong className="text-section-title leading-none font-semibold tabular-nums">
          {metric.score.toFixed(2)}
        </strong>
        <span className="text-muted-foreground">/ 5</span>
        <span className="ml-1 border-b-2 border-[var(--rating-fill)] font-semibold">
          {metric.instrument}
        </span>
      </span>
      <span className="text-muted-foreground">
        {metric.responseCount.toLocaleString(
          locale === "zh" ? "zh-CN" : "en-US",
        )}{" "}
        {locale === "en" && metric.responseCount === 1
          ? "response"
          : labels.responses}
      </span>
      {coverage && (
        <span
          className="ml-auto inline-flex items-center gap-1 whitespace-nowrap text-muted-foreground"
          title={period}
        >
          <Iconify
            iconify="lucide:calendar-days"
            size={13}
            aria-hidden="true"
          />
          {coverage}
          {period && <span className="sr-only"> · {period}</span>}
        </span>
      )}
    </span>
  );
}
export default RatingSummary;

"use client";
import { ratingPaint } from "@/lib/evaluations/rating-palette";
import { Button } from "@/components/ui/button";
import { CampusLabel } from "@/components/ui/campus-label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { ReferenceInfo } from "@/components/reference/reference-info";
import { useEffect, useId, useRef, useState } from "react";
import { useCourseView } from "@/hooks/use-course-view";
import { SceneMascot } from "@/components/brand/scene-mascot";
import { Iconify } from "@/components/ui/icons";
import { Community } from "@/components/community/community";
import type {
  CourseEvaluationSummary,
  EvaluationMetric,
} from "@/lib/evaluations/types";
import { localizedTerm, text, type Locale } from "@/lib/i18n";
import { SCORING_POLICY } from "@/lib/evaluations/scoring";
import { confidenceLabel, EvaluationSignalLabel } from "./rating-summary";
import { SSLEDetailNotice } from "./ssle-notice";
import { InstructorDirectoryIdentity } from "@/components/people/people-directory-lookup";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
const copy = {
  en: {
    title: "Student evaluations",
    responses: "Responses",
    responseRate: "Response rate",
    records: "Instructor-section records",
    terms: "Terms",
    weightedScore: "Response & recency weighted",
    SEI: "Overall instructor rating · item 10",
    SSLE: "Mean across learning-experience items",
    history: "By term",
    chartLabel: "Response-weighted average by term, on a 1 to 5 scale",
    chartTable: "View exact term values",
    chartHint: "Hover or tap any term · ← → to explore · Esc to clear",
    sections: "instructor-section records",
    responseRateShort: "Response rate",
    term: "Term",
    score: "Score",
    instruments:
      "The evaluation changed from SEI to SSLE in Autumn 2025. Each instrument is shown separately.",
    instructors: "Instructors",
    unscoredNote:
      "Instructors with published course evaluations appear first. A missing score can reflect a teaching assistant, a new appointment, or no published evaluation; it does not establish a role. Open an instructor to view directory appointments.",
    currentOffering: "Current classes",
    pastOffering: "Past offerings",
    courseTotal: "All instructors combined for this course",
    noInstructorMatch: "No matching OSU evaluation record",
    noInstructorData: "No course evaluations for this instructor",
    exact: "Exact OSU email match",
    noData: "No evaluations match this course.",
    unavailable: "Evaluation data is temporarily unavailable.",
    noDataDetail:
      "A missing rating is not a negative rating. Official course and section information is still available.",
    source: "Source",
    imported: "Database import",
    latest: "Latest evaluation term",
    older: "Earlier instrument",
    current: "Latest available instrument",
    unavailableValue: "Not available",
  },
  zh: {
    title: "学生教学评价",
    responses: "回答数量",
    responseRate: "回应率",
    records: "班次记录",
    terms: "覆盖学期",
    weightedScore: "回答数量与时间加权",
    SEI: "第 10 题：教师总体评价",
    SSLE: "学习体验各题目均分",
    history: "分学期趋势",
    chartLabel: "各学期按回答数量加权的平均分，量表范围 1 至 5 分",
    chartTable: "查看各学期准确数据",
    chartHint: "沿学期移动或轻点查看 · 方向键切换 · Esc 清除",
    sections: "条班次记录",
    responseRateShort: "回应率",
    term: "学期",
    score: "评分",
    instruments:
      "OSU 于 2025 年秋季由 SEI 更换为 SSLE；两种量表分别展示，不混合计算。",
    instructors: "教师",
    unscoredNote:
      "有本课程官方评价的教师优先显示。暂无评分可能涉及助教、新任职或尚无公开评价，不能据此认定身份；展开教师可查看目录中的公开任职部门。",
    currentOffering: "当前班次",
    pastOffering: "往届班次",
    courseTotal: "本课程所有教师合并统计",
    noInstructorMatch: "OSU 评价资料中没有对应班次记录",
    noInstructorData: "该教师暂无本课程评价",
    exact: "OSU 邮箱完全匹配",
    noData: "本课程暂无匹配的教学评价。",
    unavailable: "教学评价数据暂时无法读取。",
    noDataDetail: "缺少评分不代表负面评价；仍可查看官方课程和开课班次信息。",
    source: "来源",
    imported: "数据库导入时间",
    latest: "最新评价学期",
    older: "早期量表",
    current: "最新可用量表",
    unavailableValue: "暂无数据",
  },
} as const;
function number(value: number, locale: Locale) {
  return value.toLocaleString(locale === "zh" ? "zh-CN" : "en-US");
}
function TrendChart({
  metric,
  locale,
}: {
  metric: EvaluationMetric;
  locale: Locale;
}) {
  const chartId = useId();
  const chartRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(520);
  const [hoveredPoint, setHoveredPoint] = useState<number | null>(null);
  const [selectedPoint, setSelectedPoint] = useState<number | null>(null);
  const activePoint = hoveredPoint ?? selectedPoint;
  const labels = copy[locale];
  const points = metric.trend.toSorted((a, b) => a.sortKey - b.sortKey);
  const height = 172;
  const left = 28;
  const right = 28;
  const top = 18;
  const bottom = 34;
  const plotHeight = height - top - bottom;
  const plotWidth = width - left - right;
  const x = (index: number) =>
    left +
    (points.length === 1
      ? plotWidth / 2
      : (index / (points.length - 1)) * plotWidth);
  const y = (score: number) => top + ((5 - score) / 4) * plotHeight;
  const line = points
    .map((point, index) => `${x(index)},${y(point.score)}`)
    .join(" ");
  const active = activePoint === null ? null : points[activePoint];
  const activeX = activePoint === null ? 0 : x(activePoint);
  const activeY = active ? y(active.score) : 0;
  const tooltipWidth = Math.min(212, width - 8);
  const tooltipHeight = 62;
  const tooltipX = Math.min(
    Math.max(4, activeX - tooltipWidth / 2),
    width - tooltipWidth - 4,
  );
  const tooltipY =
    activeY > top + tooltipHeight + 12
      ? activeY - tooltipHeight - 12
      : Math.min(activeY + 14, height - bottom - tooltipHeight - 4);
  const labelCount = Math.min(
    6,
    points.length,
    Math.max(2, Math.floor(plotWidth / 96) + 1),
  );
  const labelIndices = new Set(
    Array.from({ length: labelCount }, (_, index) =>
      labelCount === 1
        ? 0
        : Math.round((index * (points.length - 1)) / (labelCount - 1)),
    ),
  );
  useEffect(() => {
    const container = chartRef.current;
    if (!container) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.max(240, Math.round(entry.contentRect.width)));
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);
  if (points.length === 0) return null;
  return (
    <div
      className="min-w-0"
      ref={chartRef}
      data-chart
      style={ratingPaint(metric.instrument)}
    >
      <svg
        className="block h-43 w-full [touch-action:pan-y] overflow-visible"
        viewBox={`0 0 ${width} ${height}`}
        role="group"
        aria-label={`${metric.instrument} · ${labels.history}`}
        aria-describedby={`${chartId}-description ${chartId}-hint`}
        onPointerLeave={() => setHoveredPoint(null)}
        data-trend-chart
      >
        <desc id={`${chartId}-description`}>
          {labels.chartLabel}.{" "}
          {points
            .map(
              (point) =>
                `${point.term}: ${point.score.toFixed(2)}, ${point.responses} ${labels.responses}`,
            )
            .join("; ")}
        </desc>
        {[1, 2, 3, 4, 5].map((tick) => (
          <g key={tick} aria-hidden="true">
            <line
              x1={left}
              x2={width - right}
              y1={y(tick)}
              y2={y(tick)}
              className="[stroke:var(--line)] [stroke-width:0.8] [stroke-dasharray:2_5]"
            />
            <text
              x={left - 12}
              y={y(tick) + 4}
              textAnchor="end"
              className="[fill:var(--muted)] [font-family:inherit] text-meta"
            >
              {tick}
            </text>
          </g>
        ))}
        <line
          x1={left}
          x2={width - right}
          y1={height - bottom}
          y2={height - bottom}
          className="[stroke:var(--line)] [stroke-width:1]"
          aria-hidden="true"
        />
        {points.length > 1 ? (
          <polyline
            points={line}
            className="[fill:none] [stroke:var(--rating-line)] [stroke-width:2] [stroke-linecap:round] [stroke-linejoin:round]"
            aria-hidden="true"
          />
        ) : null}
        {active ? (
          <g pointerEvents="none" aria-hidden="true">
            <rect
              x={Math.max(left, activeX - 12)}
              y={top}
              width={Math.min(24, width - right - Math.max(left, activeX - 12))}
              height={plotHeight}
              rx="5"
              className="[fill:color-mix(in_srgb,_var(--rating-line)_5%,_transparent)]"
            />
            <line
              x1={activeX}
              x2={activeX}
              y1={top}
              y2={height - bottom + 5}
              className="[stroke:var(--rating-line)] [stroke-width:1.25] [stroke-dasharray:4_4] [stroke-linecap:round]"
            />
            <line
              x1={left}
              x2={width - right}
              y1={activeY}
              y2={activeY}
              className="[stroke:var(--rating-line)] [stroke-width:0.8] opacity-[0.7] [stroke-dasharray:2_5]"
            />
            <circle
              cx={activeX}
              cy={activeY}
              r="8"
              className="[fill:color-mix(in_srgb,_var(--rating-line)_12%,_transparent)] [stroke:color-mix(in_srgb,_var(--rating-line)_22%,_transparent)] [stroke-width:1]"
            />
            <circle
              cx={activeX}
              cy={height - bottom}
              r="3"
              className="[fill:var(--rating-line)] [stroke:white] [stroke-width:1.5]"
            />
          </g>
        ) : null}
        {points.map((point, index) => {
          const pointX = x(index);
          const pointY = y(point.score);
          const bandLeft =
            index === 0 ? left - 10 : (x(index - 1) + pointX) / 2;
          const bandRight =
            index === points.length - 1
              ? width - right + 10
              : (pointX + x(index + 1)) / 2;
          return (
            <g key={point.term}>
              <rect
                x={bandLeft}
                y={top - 7}
                width={bandRight - bandLeft}
                height={height - top + 4}
                rx="5"
                className="cursor-pointer [fill:transparent] [stroke:transparent] [outline:none] [-webkit-tap-highlight-color:transparent] [&:focus-visible]:[fill:color-mix(in_srgb,_var(--primary)_5%,_transparent)] [&:focus-visible]:[stroke:var(--ring)] [&:focus-visible]:[stroke-width:1] [&:focus-visible]:[outline:none]"
                tabIndex={0}
                role="button"
                data-trend-point={index}
                aria-pressed={selectedPoint === index}
                aria-label={`${point.term}: ${point.score.toFixed(2)} / 5, ${number(point.responses, locale)} ${labels.responses}, ${labels.responseRate}: ${point.responseRate === null ? "—" : `${point.responseRate.toFixed(0)}%`}, ${point.sections} ${labels.sections}`}
                onPointerEnter={() => setHoveredPoint(index)}
                onPointerMove={() => setHoveredPoint(index)}
                onFocus={() => setHoveredPoint(index)}
                onBlur={() => setHoveredPoint(null)}
                onClick={() => {
                  setSelectedPoint((current) =>
                    current === index ? null : index,
                  );
                  setHoveredPoint(null);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    setSelectedPoint((current) =>
                      current === index ? null : index,
                    );
                  }
                  if (
                    ["ArrowLeft", "ArrowRight", "Home", "End"].includes(
                      event.key,
                    )
                  ) {
                    event.preventDefault();
                    const next =
                      event.key === "Home"
                        ? 0
                        : event.key === "End"
                          ? points.length - 1
                          : Math.max(
                              0,
                              Math.min(
                                points.length - 1,
                                index + (event.key === "ArrowRight" ? 1 : -1),
                              ),
                            );
                    chartRef.current
                      ?.querySelector<SVGRectElement>(
                        `[data-trend-point="${next}"]`,
                      )
                      ?.focus();
                  }
                  if (event.key === "Escape") {
                    event.preventDefault();
                    event.stopPropagation();
                    setSelectedPoint(null);
                    setHoveredPoint(null);
                  }
                }}
              />
              <circle
                cx={pointX}
                cy={pointY}
                r={activePoint === index ? 4.5 : 3.5}
                className={`pointer-events-none [fill:var(--rating-fill)] [stroke:var(--surface,_#fff)] [stroke-width:1.5] ${activePoint === index ? "[fill:var(--rating-fill)] [stroke:#fff] [stroke-width:2]" : ""}`}
                pointerEvents="none"
                aria-hidden="true"
              />
              {labelIndices.has(index) ? (
                <text
                  x={
                    points.length === 1
                      ? pointX
                      : index === 0
                        ? 2
                        : index === points.length - 1
                          ? width - 2
                          : pointX
                  }
                  y={height - 10}
                  textAnchor={
                    points.length === 1
                      ? "middle"
                      : index === 0
                        ? "start"
                        : index === points.length - 1
                          ? "end"
                          : "middle"
                  }
                  className={`[fill:var(--muted)] [font-family:inherit] text-meta ${activePoint === index ? "[fill:var(--rating-ink)] font-bold" : ""}`}
                  pointerEvents="none"
                  aria-hidden="true"
                >
                  {point.term}
                </text>
              ) : null}
            </g>
          );
        })}
        {/* SVG paint order keeps the tooltip above every point and hit area. */}
        {active ? (
          <g pointerEvents="none" aria-hidden="true" data-trend-tooltip>
            <rect
              className="[fill:var(--rating-soft)] [stroke:var(--rating-line)] [stroke-width:1] [filter:drop-shadow(_0_4px_7px_color-mix(in_srgb,_var(--ink)_25%,_transparent)_)]"
              x={tooltipX}
              y={tooltipY}
              width={tooltipWidth}
              height={tooltipHeight}
              rx="9"
            />
            <text
              className="[fill:var(--rating-ink)] [font-family:inherit] text-meta font-semibold"
              x={tooltipX + 11}
              y={tooltipY + 18}
            >
              {active.term} · {active.score.toFixed(2)} / 5
            </text>
            <text
              className="[fill:var(--rating-ink)] [font-family:inherit] text-meta font-semibold"
              x={tooltipX + 11}
              y={tooltipY + 35}
            >
              {number(active.responses, locale)} {labels.responses}
            </text>
            <text
              x={tooltipX + 11}
              y={tooltipY + 50}
              className="ui-components-evaluations-evaluation-panel-pointTooltipDetail [fill:var(--rating-ink)] [font-family:inherit] text-meta font-medium"
            >
              {labels.responseRateShort}:{" "}
              {active.responseRate === null
                ? "—"
                : `${active.responseRate.toFixed(0)}%`}
              {" · "}
              {number(active.sections, locale)} {labels.sections}
            </text>
          </g>
        ) : null}
      </svg>
      <p
        className="m-[0_0_3px] text-meta leading-[1.6] text-muted-foreground"
        id={`${chartId}-hint`}
      >
        {labels.chartHint}
      </p>
      <Collapsible className="mt-2 border-y border-[var(--we-border)]">
        <CollapsibleTrigger className="group/evaluation-disclosure flex min-h-11 w-full cursor-pointer items-center gap-2 px-1 py-2.5 text-left text-control font-semibold text-[var(--we-blue)] hover:bg-[var(--we-soft)] focus-visible:outline-2 focus-visible:outline-ring">
          <Iconify
            iconify="lucide:table-2"
            size={16}
            className="shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <span>{labels.chartTable}</span>
          <Iconify
            className="ml-auto shrink-0 group-data-[state=open]/evaluation-disclosure:rotate-180"
            iconify="lucide:chevron-down"
            size={16}
            aria-hidden="true"
          />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="min-w-0 overflow-x-auto border-t border-border px-2 pb-2">
            <table className="w-full [border-collapse:collapse] text-left text-meta whitespace-nowrap">
              <thead>
                <tr>
                  <th
                    className="p-[6px_8px] font-medium tabular-nums [border-bottom:1px_solid_var(--line)]"
                    scope="col"
                  >
                    {labels.term}
                  </th>
                  <th
                    className="p-[6px_8px] font-medium tabular-nums [border-bottom:1px_solid_var(--line)]"
                    scope="col"
                  >
                    {labels.score}
                  </th>
                  <th
                    className="p-[6px_8px] font-medium tabular-nums [border-bottom:1px_solid_var(--line)]"
                    scope="col"
                  >
                    {labels.responses}
                  </th>
                  <th
                    className="p-[6px_8px] font-medium tabular-nums [border-bottom:1px_solid_var(--line)]"
                    scope="col"
                  >
                    {labels.responseRate}
                  </th>
                </tr>
              </thead>
              <tbody>
                {points.map((point) => (
                  <tr key={point.term}>
                    <th
                      className="p-[6px_8px] font-medium tabular-nums [border-bottom:1px_solid_var(--line)]"
                      scope="row"
                    >
                      {point.term}
                    </th>
                    <td className="p-[6px_8px] tabular-nums [border-bottom:1px_solid_var(--line)]">
                      {point.score.toFixed(2)}
                    </td>
                    <td className="p-[6px_8px] tabular-nums [border-bottom:1px_solid_var(--line)]">
                      {number(point.responses, locale)}
                    </td>
                    <td className="p-[6px_8px] tabular-nums [border-bottom:1px_solid_var(--line)]">
                      {point.responseRate === null
                        ? "—"
                        : `${point.responseRate.toFixed(0)}%`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}
function OfficialMiniScore({
  metric,
  instrument,
  locale,
}: {
  metric: EvaluationMetric | undefined;
  instrument: EvaluationMetric["instrument"];
  locale: Locale;
}) {
  const points = [...(metric?.trend ?? [])]
    .filter(
      (point) => Number.isFinite(point.score) && Number.isFinite(point.sortKey),
    )
    .sort((a, b) => a.sortKey - b.sortKey)
    .slice(-6);
  const first = points[0]?.sortKey ?? 0;
  const last = points.at(-1)?.sortKey ?? first;
  const x = (sortKey: number) =>
    last === first ? 52 : 6 + ((sortKey - first) / (last - first)) * 92;
  const y = (score: number) =>
    29 - ((Math.max(1, Math.min(5, score)) - 1) / 4) * 24;
  const coordinates = points
    .map((point) => `${x(point.sortKey)},${y(point.score)}`)
    .join(" ");
  const description = points
    .map((point) => `${point.term}: ${point.score.toFixed(2)}`)
    .join("; ");
  return (
    <span
      style={ratingPaint(instrument, !!metric)}
      className={`we-mini-official we-mini-official-${instrument.toLowerCase()}`}
    >
      <span className="we-mini-rating-heading">
        <span>{instrument}</span>
        <strong>{metric?.score.toFixed(2) ?? "—"}</strong>
        <small>/ 5</small>
      </span>
      {points.length > 0 ? (
        <svg
          className="we-mini-sparkline"
          viewBox="0 0 104 34"
          role="img"
          aria-label={`${instrument} ${text(locale, "term scores, 1–5 scale", "逐学期评分，1–5 分")}: ${description}`}
        >
          <title>{description}</title>
          <line
            x1="6"
            y1="29"
            x2="98"
            y2="29"
            className="we-mini-chart-baseline"
          />
          {points.length > 1 && (
            <>
              <polygon
                points={`6,29 ${coordinates} 98,29`}
                fill="currentColor"
                opacity=".1"
              />
              <polyline points={coordinates} fill="none" />
            </>
          )}
          {points.map((point) => (
            <circle
              key={`${point.term}:${point.sortKey}`}
              cx={x(point.sortKey)}
              cy={y(point.score)}
              r="2.6"
            />
          ))}
        </svg>
      ) : (
        <span className="we-mini-missing">
          {metric
            ? text(locale, "No term-level data", "暂无逐学期数据")
            : text(locale, "No published score", "暂无公开评分")}
        </span>
      )}
      <small>
        {metric
          ? `${number(metric.responseCount, locale)} ${text(locale, "responses", "份回答")} · ${metric.lastTerm}`
          : "—"}
      </small>
    </span>
  );
}

type OfficialInstructor = CourseEvaluationSummary["instructors"][number];

function exactMetrics(instructor: OfficialInstructor) {
  return instructor.match === "exact-email" && instructor.nameDotNumber
    ? instructor.metrics
    : [];
}

function SurveyPicker({
  metrics,
  value,
  onChange,
  locale,
}: {
  metrics: EvaluationMetric[];
  value: string;
  onChange: (value: string) => void;
  locale: Locale;
}) {
  if (metrics.length < 2)
    return (
      <span className="text-meta font-semibold text-success">{value}</span>
    );
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger
        className="we-select"
        size="sm"
        aria-label={text(locale, "Survey instrument", "问卷量表")}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="waho-eval we-select-popup">
        {metrics.map((metric) => (
          <SelectItem value={metric.instrument} key={metric.instrument}>
            {metric.instrument}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

type ScoreTone = "high" | "middle" | "low";

function SurveySummary({
  metric,
  locale,
  tone,
}: {
  metric: EvaluationMetric;
  locale: Locale;
  tone?: ScoreTone;
}) {
  const labels = copy[locale];
  const t = (en: string, zh: string) => text(locale, en, zh);
  return (
    <>
      <div className="we-summary-scope">
        <span
          style={{
            ...ratingPaint(metric.instrument),
            color: "var(--rating-ink)",
            background: "var(--rating-soft)",
          }}
          className="we-survey-badge"
        >
          {metric.instrument}
        </span>
        {labels[metric.instrument]}
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(8rem,100%),1fr))] gap-x-4 gap-y-3">
        <SurveyStat
          icon="shield-check"
          label={t("Teaching score", "教学评分")}
          value={metric.score.toFixed(2)}
          tone={tone}
          unit="/ 5"
          detail={[...new Set([metric.firstTerm, metric.lastTerm])]
            .map((term) => localizedTerm(term, locale))
            .join(" – ")}
        />
        <SurveyStat
          icon="message-square-text"
          label={t("Survey responses", "问卷回答")}
          value={number(metric.responseCount, locale)}
          unit={t("responses", "份")}
          detail={t(
            `${number(metric.termCount, locale)} terms`,
            `覆盖 ${number(metric.termCount, locale)} 个学期`,
          )}
        />
        <SurveyStat
          icon="users"
          label={labels.responseRate}
          value={metric.responseRate?.toFixed(1) ?? "—"}
          unit={metric.responseRate === null ? "" : "%"}
          detail={t(
            `${number(metric.invitedCount, locale)} invitations`,
            `${number(metric.invitedCount, locale)} 份邀请`,
          )}
        />
      </div>
      <div className="we-summary-scope mt-2 flex-wrap">
        <EvaluationSignalLabel signal={metric.recommendation} locale={locale} />{" "}
        {confidenceLabel(metric.confidence, locale)} ·{" "}
        {number(metric.sectionCount, locale)} {labels.sections}
      </div>
    </>
  );
}
function SurveyStat({
  icon,
  label,
  value,
  unit,
  detail,
  tone,
}: {
  icon: string;
  label: string;
  value: string;
  unit: string;
  detail: string;
  tone?: ScoreTone;
}) {
  return (
    <div
      className="we-stat"
      style={
        tone
          ? ratingPaint(
              tone === "high"
                ? "SSLE"
                : tone === "middle"
                  ? "difficulty"
                  : "caution",
            )
          : undefined
      }
    >
      <span className="we-stat-label">
        <Iconify
          iconify={`lucide:${icon}`}
          className="text-[var(--rating-line)]"
          size={15}
          aria-hidden="true"
        />
        {label}
      </span>
      <div
        className={cn(
          "we-stat-number whitespace-nowrap",
          tone && "text-[var(--rating-ink)]",
        )}
        data-score-tone={tone}
      >
        {value}
        {unit && <span>{unit}</span>}
      </div>
      <span className="we-stat-detail wrap-normal!">{detail}</span>
    </div>
  );
}
function InstructorIdentity({
  instructor,
  subject,
  locale,
}: {
  instructor: OfficialInstructor;
  subject?: string;
  locale: Locale;
}) {
  return (
    <InstructorDirectoryIdentity
      name={instructor.name}
      email={instructor.email}
      size={32}
      subject={subject}
      locale={locale}
      showUnknownLabel
      contentClassName="font-medium"
    />
  );
}

export function EvaluationPanel({
  courseId,
  summary,
  locale,
  term,
  subject,
  courseCode,
  campus,
  onRetry,
  className,
  selectedInstructor,
  onInstructorChange,
}: {
  summary?: CourseEvaluationSummary;
  locale: Locale;
  courseId: string;
  term: string;
  subject?: string;
  courseCode?: string;
  campus?: string;
  onRetry?: () => void;
  className?: string;
  selectedInstructor?: string | null;
  onInstructorChange?: (key: string | null) => void;
}) {
  const labels = copy[locale];
  const [localInstructor, setLocalInstructor] = useState<string | null>(null);
  const selectedKey =
    selectedInstructor === undefined ? localInstructor : selectedInstructor;
  const selectInstructor = onInstructorChange ?? setLocalInstructor;
  const rowPrefix = useId();
  const breadcrumb = useRef<HTMLButtonElement>(null);
  const comparison = useRef<HTMLDivElement>(null);
  const previousSelection = useRef(selectedKey);
  useEffect(() => {
    const previous = previousSelection.current;
    previousSelection.current = selectedKey;
    if (previous === selectedKey) return;
    const target = selectedKey
      ? breadcrumb.current
      : document.getElementById(rowPrefix + previous);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "nearest" });
  }, [rowPrefix, selectedKey]);
  const [courseSurvey, setCourseSurvey] = useCourseView("courseSurvey");
  const [instructorSurvey, setInstructorSurvey] =
    useCourseView("instructorSurvey");
  const importedDate = summary?.source.importedAt
    ? new Date(summary.source.importedAt)
    : null;
  const imported =
    importedDate && !Number.isNaN(importedDate.getTime())
      ? importedDate.toISOString().slice(0, 10)
      : null;
  const metrics = summary?.status === "available" ? summary.metrics : [];
  const courseMetric =
    metrics.find((item) => item.instrument === courseSurvey) ??
    metrics.find((item) => item.instrument === summary?.primary?.instrument) ??
    metrics[0];
  const instructors = (
    summary?.status === "unavailable" ? [] : (summary?.instructors ?? [])
  )
    .map((instructor) => ({
      instructor,
      key:
        instructor.nameDotNumber ??
        instructor.email ??
        "name:" + instructor.name,
    }))
    .sort(
      (a, b) =>
        Number(Boolean(exactMetrics(b.instructor).length)) -
          Number(Boolean(exactMetrics(a.instructor).length)) ||
        Number(b.instructor.currentlyListed) -
          Number(a.instructor.currentlyListed) ||
        (b.instructor.primary?.lastTermSortKey ?? 0) -
          (a.instructor.primary?.lastTermSortKey ?? 0),
    );
  const selected = instructors.find(
    (person) => person.key === selectedKey,
  )?.instructor;
  const teacherMetrics = selected ? exactMetrics(selected) : [];
  const detailMetric = selectedKey
    ? (teacherMetrics.find((item) => item.instrument === instructorSurvey) ??
      teacherMetrics.find(
        (item) => item.instrument === selected?.primary?.instrument,
      ) ??
      teacherMetrics[0])
    : courseMetric;
  const tone =
    detailMetric &&
    (detailMetric.score >= SCORING_POLICY.positiveThreshold
      ? "high"
      : detailMetric.score <= SCORING_POLICY.cautionThreshold
        ? "low"
        : "middle");
  return (
    <section className={cn("we-official", className)} aria-label={labels.title}>
      {term && <SSLEDetailNotice id={courseId} term={term} locale={locale} />}
      {selectedKey ? (
        <nav
          className="mb-3 flex min-w-0 flex-wrap items-center gap-2 text-control"
          aria-label={text(locale, "Evaluation navigation", "教学评价导航")}
        >
          <Button
            ref={breadcrumb}
            type="button"
            variant="outline"
            size="sm"
            className="min-h-10"
            onClick={() => selectInstructor(null)}
          >
            <Iconify iconify="lucide:arrow-left" size={15} aria-hidden="true" />
            {labels.instructors}
          </Button>
          {selected && (
            <>
              <Iconify
                iconify="lucide:chevron-right"
                size={14}
                aria-hidden="true"
                className="shrink-0 text-muted-foreground"
              />
              <span
                aria-current="page"
                className="min-w-0 font-medium break-words"
              >
                {selected.name}
              </span>
            </>
          )}
        </nav>
      ) : null}
      <div className="we-context-line">
        {selected?.nameDotNumber && selected.match === "exact-email" && (
          <Community
            compact
            target={{
              kind: "instructor",
              id: selected.nameDotNumber,
              label: selected.name,
            }}
          />
        )}
        <span>
          <strong>{courseCode}</strong>
          {campus && (
            <>
              <span className="we-dot">·</span>
              <CampusLabel value={campus} locale={locale} />
            </>
          )}
        </span>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {!selectedKey && instructors.length > 0 && (
            <button
              type="button"
              className="inline-flex min-h-9 items-center gap-1 text-[var(--we-blue)] underline underline-offset-4"
              onClick={() => {
                comparison.current?.focus({ preventScroll: true });
                comparison.current?.scrollIntoView({ block: "center" });
              }}
            >
              {text(locale, "Compare instructors", "对比教师")}
              <Iconify
                iconify="lucide:arrow-down"
                size={14}
                aria-hidden="true"
              />
            </button>
          )}
          {(["sei", "ssle", "scoring"] as const).map((topic) => (
            <span
              key={topic}
              className="inline-flex shrink-0 items-center whitespace-nowrap"
            >
              {topic === "scoring"
                ? text(locale, "Scoring", "评分计算")
                : topic.toUpperCase()}
              <ReferenceInfo topic={topic} locale={locale} />
            </span>
          ))}
        </div>
      </div>
      <section
        style={detailMetric ? ratingPaint(detailMetric.instrument) : undefined}
        className="border-t-2 border-[var(--rating-fill,var(--we-border))] pt-3"
        data-score-tone={tone}
        data-official-course-summary={selectedKey ? undefined : true}
        data-official-instructor={selectedKey ?? undefined}
      >
        <div className="we-section-heading">
          <h3>
            {selectedKey
              ? text(locale, "Instructor evaluations", "教师教学评价")
              : text(
                  locale,
                  "Course summary · All instructors",
                  "整门课程汇总 · 全部教师",
                )}
          </h3>
          {detailMetric && (
            <SurveyPicker
              metrics={selectedKey ? teacherMetrics : metrics}
              value={detailMetric.instrument}
              onChange={selectedKey ? setInstructorSurvey : setCourseSurvey}
              locale={locale}
            />
          )}
        </div>
        {selected && (
          <div className="mb-3">
            <InstructorIdentity
              instructor={selected}
              subject={subject}
              locale={locale}
            />
          </div>
        )}
        {detailMetric ? (
          <>
            <SurveySummary metric={detailMetric} locale={locale} tone={tone} />
            {detailMetric.trend.length > 0 && (
              <div className="mt-4 border-t border-border pt-3">
                <h4 className="mb-1 text-control font-semibold">
                  {selectedKey
                    ? text(
                        locale,
                        "Instructor results by term",
                        "教师逐学期评价",
                      )
                    : text(locale, "Course results by term", "课程逐学期评价")}
                </h4>
                <TrendChart
                  key={(selectedKey ?? "course") + detailMetric.instrument}
                  metric={detailMetric}
                  locale={locale}
                />
              </div>
            )}
          </>
        ) : (
          <div className="we-empty" role="status">
            <SceneMascot scene="no-results" size={40} />
            <h3>
              {summary?.status === "unavailable"
                ? labels.unavailable
                : selectedKey
                  ? selected
                    ? labels.noInstructorData
                    : labels.noInstructorMatch
                  : labels.noData}
            </h3>
            {summary?.status === "unavailable" && onRetry && (
              <Button variant="outline" className="we-button" onClick={onRetry}>
                {text(locale, "Try again", "重新读取")}
              </Button>
            )}
          </div>
        )}
      </section>
      {!selectedKey && instructors.length > 0 && (
        <section
          className="we-teacher-overview"
          aria-label={labels.instructors}
        >
          <div className="we-overview-heading">
            <h3>{labels.instructors}</h3>
          </div>
          <div
            className="we-teacher-matrix max-h-[min(44dvh,23rem)] [scrollbar-width:thin] overflow-y-auto!"
            role="region"
            aria-label={labels.instructors}
            tabIndex={0}
            ref={comparison}
            data-evaluation-instructors
          >
            {instructors.map(({ instructor, key }) => {
              const scores = exactMetrics(instructor);
              return (
                <div
                  key={key}
                  className="we-teacher-row we-teacher-row-official relative"
                >
                  <div className="we-overview-person">
                    <div className="pointer-events-none relative z-[1] min-w-0 [&_button]:pointer-events-auto">
                      <InstructorIdentity
                        instructor={instructor}
                        subject={subject}
                        locale={locale}
                      />
                      <small className="ml-10 block text-muted-foreground">
                        {instructor.currentlyListed
                          ? labels.currentOffering
                          : labels.pastOffering}
                      </small>
                    </div>
                  </div>
                  <span className="we-overview-official-scores">
                    {(["SEI", "SSLE"] as const).map((instrument) => (
                      <OfficialMiniScore
                        key={instrument}
                        instrument={instrument}
                        metric={scores.find(
                          (item) => item.instrument === instrument,
                        )}
                        locale={locale}
                      />
                    ))}
                  </span>
                  <button
                    className="we-overview-action cursor-pointer after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-ring"
                    type="button"
                    id={rowPrefix + key}
                    aria-label={text(
                      locale,
                      `View ${instructor.name}'s official evaluation trends`,
                      `查看 ${instructor.name} 的官方评价趋势`,
                    )}
                    onClick={() => selectInstructor(key)}
                  >
                    <span className="whitespace-nowrap">
                      {text(locale, "Details", "查看详情")}
                    </span>
                    <Iconify iconify="lucide:chevron-right" size={15} />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}
      {summary ? (
        <footer className="mt-4 flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-1 border-t border-border pt-3 text-meta leading-relaxed wrap-normal text-muted-foreground [&>*]:max-w-full">
          <span>
            {text(
              locale,
              "Source: OSU SEI & SSLE Scores Data",
              "来源：OSU SEI & SSLE Scores Data",
            )}
          </span>
          {summary.source.latestTerm ? (
            <span>
              {labels.latest}
              {locale === "zh" ? "：" : ": "}
              {localizedTerm(summary.source.latestTerm, locale)}
            </span>
          ) : null}
          {imported ? (
            <time dateTime={summary.source.importedAt ?? undefined}>
              {labels.imported}
              {locale === "zh" ? "：" : ": "}
              {imported}
            </time>
          ) : null}
          {summary.source.coverage ? (
            <span>{summary.source.coverage}</span>
          ) : null}
        </footer>
      ) : null}
    </section>
  );
}
export default EvaluationPanel;

"use client";
import { ratingPaint } from "@/lib/evaluations/rating-palette";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Iconify } from "@/components/ui/icons";
import type { CatalogCourse } from "@/lib/catalog/types";
import type { RmpInsight } from "@/lib/rmp/insights";
import { rmpPreviews } from "@/lib/rmp/preview-client";
import { nameDotNumberFromEmail } from "@/lib/evaluations/scoring";
import { text, type Locale } from "@/lib/i18n";
import { RmpWordCloud } from "./rmp-word-cloud";
export function RmpCoursePreview({
  course,
  locale,
  onOpen,
}: {
  course: CatalogCourse;
  locale: Locale;
  onOpen: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<{
    key: string;
    value: RmpInsight | null;
  } | null>(null);
  const usernames = [
    ...new Set([
      ...course.sections.flatMap((section) =>
        section.instructors.flatMap((instructor) => {
          const name = nameDotNumberFromEmail(instructor.email);
          return name ? [name] : [];
        }),
      ),
      ...(course.evaluation?.instructors.flatMap((item) =>
        item.nameDotNumber ? [item.nameDotNumber] : [],
      ) ?? []),
    ]),
  ]
    .sort()
    .slice(0, 120);
  const key = JSON.stringify({
    subject: course.subject,
    catalogNumber: course.catalogNumber,
    campus: course.campusCode,
    usernames,
    instructorScope: "course-history",
  });
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    let cancelled = false;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        const input = JSON.parse(key);
        void rmpPreviews.request(input).then((value) => {
          if (!cancelled) setState({ key, value });
        });
      },
      { rootMargin: "250px" },
    );
    observer.observe(element);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [key]);
  const insight = state?.key === key ? state.value : null;
  const difficulty = insight?.difficulty ?? null;
  const shareSample =
    !!insight &&
    insight.quality !== null &&
    difficulty !== null &&
    insight.difficultyPeriod === "recent" &&
    insight.qualityCount > 0 &&
    insight.qualityCount === insight.difficultyCount;
  return (
    <div
      className="grid min-w-0 gap-1.5 px-1 pt-0.5"
      ref={ref}
      data-rmp-preview
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 text-meta">
        <button
          type="button"
          onClick={onOpen}
          aria-haspopup="dialog"
          className="inline-flex items-center gap-1 rounded-sm text-control font-semibold hover:text-primary focus-visible:outline-2 focus-visible:outline-ring"
        >
          <Iconify
            iconify="lucide:message-square-text"
            style={ratingPaint("RMP")}
            className="text-[var(--rating-fill)]"
            size={16}
            aria-hidden="true"
          />
          {text(locale, "RMP student reviews", "RMP 学生评价")}
          <Iconify
            iconify="lucide:arrow-up-right"
            size={13}
            className="text-muted-foreground"
          />
        </button>
        {insight?.status === "available" && (
          <span className="text-muted-foreground">
            {text(
              locale,
              `${insight.reviewCount} ${insight.reviewCount === 1 ? "review" : "reviews"}`,
              `${insight.reviewCount} 条评价`,
            )}
          </span>
        )}
      </div>
      {insight?.status === "available" ? (
        <>
          {insight.identityBasis === "unconfirmed" ? (
            <p className="text-meta text-muted-foreground" data-rmp-unconfirmed>
              <Iconify
                iconify="lucide:alert-triangle"
                size={12}
                aria-hidden="true"
              />{" "}
              {text(
                locale,
                "Unconfirmed reviews · Excluded from course scores",
                "待确认评价 · 不计入课程评分",
              )}
            </p>
          ) : null}
          {insight.identityBasis === "verified" && (
            <div className="grid min-w-0 grid-cols-[repeat(2,minmax(0,max-content))] items-start justify-start gap-x-4 gap-y-0.5 empty:hidden [&>div:only-child]:col-span-full">
              {typeof insight.quality === "number" &&
                insight.qualityCount > 0 && (
                  <RmpMetric
                    kind="RMP"
                    label={text(locale, "Quality", "教学质量")}
                    value={insight.quality}
                    shared={shareSample}
                    count={insight.qualityCount}
                    locale={locale}
                    period="recent"
                  />
                )}
              {difficulty !== null && insight.difficultyCount > 0 && (
                <RmpMetric
                  kind="difficulty"
                  label={text(locale, "Difficulty", "课程难度")}
                  value={difficulty}
                  shared={shareSample}
                  count={insight.difficultyCount}
                  locale={locale}
                  period={insight.difficultyPeriod}
                />
              )}
              {shareSample && (
                <p className="col-span-full text-meta text-muted-foreground">
                  {text(
                    locale,
                    `${insight.qualityCount} ${insight.qualityCount === 1 ? "rating" : "ratings"} each · 2 years`,
                    `近两年 · 各 ${insight.qualityCount} 条评分`,
                  )}
                </p>
              )}
            </div>
          )}
          {insight.tags.length ? (
            <RmpWordCloud tags={insight.tags} locale={locale} seed={key} />
          ) : insight.identityBasis !== "unconfirmed" ? (
            <p className="text-meta text-muted-foreground">
              {text(locale, "No review tags yet", "暂无评价标签")}
            </p>
          ) : null}
        </>
      ) : (
        <div className="text-meta text-muted-foreground">
          <span>
            {" "}
            {state?.key !== key
              ? text(locale, "Loading student voices…", "正在汇总学生评价…")
              : insight?.status === "unavailable" ||
                  (state?.key === key && state.value === null)
                ? text(
                    locale,
                    "RMP reviews are temporarily unavailable",
                    "RMP 评价暂不可用",
                  )
                : text(locale, "No course reviews yet", "暂无课程评价")}
          </span>
          {state?.key === key && insight?.status !== "unavailable" ? (
            <Link
              className="mt-1.5 block w-[fit-content] text-meta text-primary underline [text-underline-offset:3px]"
              href={{
                pathname: "/rmp",
                query: {
                  q: `${course.subject}${course.catalogNumber}`,
                  campus: course.campusCode,
                },
              }}
            >
              {text(locale, "Search other RMP profiles", "查找其他 RMP 档案")}
            </Link>
          ) : null}
        </div>
      )}
    </div>
  );
}

function RmpMetric({
  kind,
  label,
  value,
  shared,
  count,
  locale,
  period,
}: {
  kind: "RMP" | "difficulty";
  label: string;
  value: number;
  shared: boolean;
  count: number;
  locale: Locale;
  period: RmpInsight["difficultyPeriod"];
}) {
  const sample = text(
    locale,
    `${count} ${count === 1 ? "rating" : "ratings"}`,
    `${count} 条评分`,
  );
  const scope =
    period === "historical"
      ? text(locale, "all-time · May be outdated", "历史 · 可能过时")
      : text(locale, "2 years", "近两年");
  return (
    <div
      data-period={period}
      style={ratingPaint(kind)}
      className="grid min-w-0 gap-0.5"
    >
      <p className="relative flex flex-wrap items-baseline gap-1 overflow-hidden rounded-md bg-[var(--rating-soft)] px-1.5 pb-0.5 text-meta text-[var(--rating-ink)]">
        <span className="font-medium">{label}</span>
        <strong className="text-card-title text-[var(--rating-ink)] tabular-nums">
          {value.toFixed(1)}
        </strong>
        <span className="text-muted-foreground">/ 5</span>
        <span
          aria-hidden="true"
          data-rating-fill=""
          className="absolute bottom-0 left-0 h-0.5 rounded-full bg-[var(--rating-fill)]"
          style={{ width: Math.min(100, Math.max(0, value * 20)) + "%" }}
        />
      </p>
      {!shared && (
        <p className="text-meta text-muted-foreground">
          {sample} · {scope}
        </p>
      )}
    </div>
  );
}

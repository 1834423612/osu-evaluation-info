"use client";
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
}: {
  course: CatalogCourse;
  locale: Locale;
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
  return (
    <div
      className="grid min-w-0 gap-1 border-t border-border pt-1 @min-[640px]/course:pt-2"
      ref={ref}
      data-rmp-preview
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-meta">
        <strong className="inline-flex items-center gap-1">
          <Iconify iconify="lucide:message-circle" size={13} /> RMP{" "}
          <span className="font-normal text-muted-foreground">
            {text(locale, "Student voices", "学生评价")}
          </span>
        </strong>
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
            <p
              className="filter-match-count m-[7px_0_0] text-meta leading-[1.6] text-muted-foreground"
              data-rmp-unconfirmed
            >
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
          <div className="grid min-w-0 gap-x-2 gap-y-1 empty:hidden @min-[320px]/course:@max-[640px]/course:grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))]">
            {insight.identityBasis === "verified" &&
              typeof insight.quality === "number" &&
              insight.qualityCount > 0 && (
                <p className="text-meta">
                  {text(locale, "Quality", "教学质量")}{" "}
                  <strong>{insight.quality.toFixed(1)} / 5</strong> ·{" "}
                  {text(
                    locale,
                    `${insight.qualityCount} ${insight.qualityCount === 1 ? "rating" : "ratings"} · 2 years`,
                    `近两年 ${insight.qualityCount} 条评分`,
                  )}
                </p>
              )}
            {insight.identityBasis === "verified" &&
            difficulty !== null &&
            insight.difficultyCount > 0 ? (
              <div
                className="flex flex-wrap items-center gap-x-1.5 text-meta text-muted-foreground"
                data-period={insight.difficultyPeriod}
              >
                <Iconify iconify="lucide:gauge" size={13} />{" "}
                {text(locale, "Difficulty", "课程难度")}{" "}
                <strong className="text-foreground">
                  {difficulty.toFixed(1)} / 5
                </strong>{" "}
                <span
                  aria-hidden="true"
                  className="h-1 w-14 overflow-hidden rounded bg-secondary @max-[640px]/course:hidden"
                >
                  <span
                    className="block h-full bg-[#9375b3]"
                    style={{ width: `${((difficulty - 1) / 4) * 100}%` }}
                  />
                </span>
                {insight.difficultyPeriod === "historical"
                  ? text(
                      locale,
                      `${insight.difficultyCount} all-time · May be outdated`,
                      `${insight.difficultyCount} 条历史 · 可能过时`,
                    )
                  : text(
                      locale,
                      `${insight.difficultyCount} ${insight.difficultyCount === 1 ? "rating" : "ratings"} · 2 years`,
                      `近两年 ${insight.difficultyCount} 条`,
                    )}
              </div>
            ) : null}
          </div>
          {insight.tags.length ? (
            <RmpWordCloud tags={insight.tags} locale={locale} seed={key} />
          ) : insight.identityBasis !== "unconfirmed" ? (
            <p className="filter-match-count m-[7px_0_0] text-meta leading-[1.6] text-muted-foreground">
              {text(locale, "No review tags yet", "暂无评价标签")}
            </p>
          ) : null}
        </>
      ) : (
        <div className="filter-match-count m-[7px_0_0] text-meta leading-[1.6] text-muted-foreground">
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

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
      className="min-w-0 p-[12px_24px_14px] [border-top:1px_solid_var(--line)] max-[640px]:p-[11px_16px_13px]"
      ref={ref}
      data-rmp-preview
    >
      <div className="filter-match-count flex flex-wrap items-center justify-between gap-[5px_10px] text-meta text-muted-foreground [&_>_span:first-child]:inline-flex [&_>_span:first-child]:items-center [&_>_span:first-child]:gap-[5px] [&_>_span:first-child]:font-semibold [&_>_span:first-child]:text-secondary-foreground [&_small]:text-meta [&_small]:font-normal [&_small]:text-muted-foreground">
        <span>
          <Iconify
            iconify="lucide:message-circle"
            size={12}
            aria-hidden="true"
          />
          RMP <small>{text(locale, "Student voices", "学生评价")}</small>
        </span>
        {insight?.status === "available" ? (
          <span className="filter-match-count text-meta font-normal text-muted-foreground">
            {insight.identityBasis === "unconfirmed"
              ? insight.profileCount
              : insight.matchedInstructorCount}{" "}
            {insight.identityBasis === "unconfirmed"
              ? text(locale, "profiles", "份档案")
              : text(locale, "instructors", "位教师")}{" "}
            · {insight.reviewCount} {text(locale, "reviews", "条评价")}
          </span>
        ) : null}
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
          {insight.identityBasis !== "unconfirmed" ? (
            <div
              className="mt-[9px] flex flex-wrap items-center gap-1.5 text-meta text-secondary-foreground [&_>_strong]:text-control [&_>_strong]:[color:#7655a1] [&_>_strong]:tabular-nums [&_small]:text-meta [&_small]:font-normal [&_small]:text-muted-foreground [&[data-period='historical']_>_small]:[color:#8a651d]"
              data-period={insight.difficultyPeriod}
            >
              <Iconify iconify="lucide:gauge" size={13} aria-hidden="true" />
              <span>{text(locale, "Difficulty", "课程难度")}</span>
              <strong>
                {difficulty === null ? "—" : difficulty.toFixed(1)}
                <small> / 5</small>
              </strong>
              <span
                className="block h-1 w-[65px] overflow-hidden rounded-[3px] [background:#eee7f4] [&_>_i]:block [&_>_i]:h-full [&_>_i]:rounded-[inherit] [&_>_i]:[background:#9375b3]"
                aria-hidden="true"
              >
                <i
                  style={{
                    width: `${difficulty === null ? 0 : ((difficulty - 1) / 4) * 100}%`,
                  }}
                />
              </span>
              <small>
                {difficulty === null
                  ? text(locale, "No recent ratings", "暂无近期评分")
                  : insight.difficultyPeriod === "historical"
                    ? text(
                        locale,
                        `${insight.difficultyCount} all-time · May be outdated`,
                        `${insight.difficultyCount} 条历史 · 可能过时`,
                      )
                    : text(
                        locale,
                        `${insight.difficultyCount} ratings · 2 years`,
                        `近两年 ${insight.difficultyCount} 条`,
                      )}
              </small>
            </div>
          ) : null}
          {insight.tags.length ? (
            <RmpWordCloud tags={insight.tags} locale={locale} seed={key} />
          ) : insight.identityBasis !== "unconfirmed" ? (
            <p className="filter-match-count m-[7px_0_0] text-meta leading-[1.6] text-muted-foreground">
              {text(locale, "No review tags yet", "暂无评价标签")}
            </p>
          ) : null}
          <p className="filter-match-count m-[7px_0_0] text-meta leading-[1.6] text-muted-foreground">
            {text(
              locale,
              "Student opinions · Not official OSU evaluations",
              "学生主观评价 · 非 OSU 官方教学评价",
            )}
          </p>
        </>
      ) : (
        <div className="filter-match-count m-[7px_0_0] text-meta leading-[1.6] text-muted-foreground">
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

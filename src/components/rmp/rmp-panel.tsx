"use client";
import Link from "next/link";
import { debugFetch } from "@/lib/debug/services";
import { useEffect, useRef, useState } from "react";
import { Iconify } from "@/components/ui/icons";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import type { CatalogCourse } from "@/lib/catalog/types";
import { groupCourseRmp } from "@/lib/rmp/course-groups";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import type { CourseRmpSummary } from "@/lib/rmp/types";
import { REVIEW_PAGE_SIZE, reviewPagination } from "@/lib/rmp/pagination";
import { nameDotNumberFromEmail } from "@/lib/evaluations/scoring";
import { text, type Locale } from "@/lib/i18n";
import { InstructorDirectoryIdentity } from "@/components/people/people-directory-lookup";
import { RmpReviewContent } from "./review-content";
import { SceneMascot } from "@/components/brand/scene-mascot";
import { DataSourceBadge } from "@/components/ui/data-source-badge";
import { RmpIdentityBadge } from "./library-shared";
function score(value: number | null) {
  return value === null ? "—" : `${value.toFixed(2)} / 5`;
}
function tagTone(tag: string) {
  if (/homework|workload|assignment|attendance|reading/i.test(tag))
    return "work";
  if (/test|exam|quiz|grade|grader/i.test(tag)) return "assessment";
  if (/tough|difficult|hard|strict/i.test(tag)) return "challenge";
  if (/helpful|caring|clear|amazing|respected/i.test(tag)) return "positive";
  return "neutral";
}
export default function RmpPanel({
  course,
  locale,
}: {
  course: CatalogCourse;
  locale: Locale;
}) {
  const usernames = [
    ...new Set(
      course.sections.flatMap((section) =>
        section.instructors.flatMap((instructor) => {
          const identity = nameDotNumberFromEmail(instructor.email);
          return identity ? [identity] : [];
        }),
      ),
    ),
  ]
    .sort()
    .slice(0, 120);
  const params = new URLSearchParams({
    subject: course.subject,
    catalog: course.catalogNumber,
    campus: course.campusCode,
    scope: "course-history",
  });
  for (const identity of usernames) params.append("instructor", identity);
  const query = params.toString();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    query: string;
    summary: CourseRmpSummary | null;
  } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await debugFetch("rmp", `/api/rmp/course?${query}`, {
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(15000),
          ]),
        });
        if (!response.ok) throw new Error("RMP unavailable");
        const summary: CourseRmpSummary = await response.json();
        if (!controller.signal.aborted) setResult({ query, summary });
      } catch {
        if (!controller.signal.aborted) setResult({ query, summary: null });
      }
    })();
    return () => controller.abort();
  }, [query, attempt]);
  const loaded = result?.query === query;
  const summary = loaded ? result.summary : null;
  const unavailable = loaded && (!summary || summary.status === "unavailable");
  const groups = groupCourseRmp(summary?.instructors ?? [], course);
  return (
    <section
      className="pt-3 text-foreground [border-top:1px_solid_var(--line)]"
      data-analytics-area="rmp_reviews"
      aria-label={text(locale, "Rate My Professors reviews", "RMP 学生评论")}
    >
      <div className="grid grid-cols-[auto_minmax(0,_1fr)_auto] items-center gap-[7px]">
        <h3 className="m-0 text-card-title font-semibold max-[480px]:text-card-title max-[480px]:whitespace-nowrap">
          Rate My Professors
        </h3>
        <span
          className="filter-match-count inline-flex items-center gap-1 text-meta leading-[1.4] whitespace-nowrap text-muted-foreground max-[480px]:text-meta"
          title={text(locale, "Synced", "定期同步")}
        >
          <Iconify iconify="lucide:refresh-cw" size={11} aria-hidden="true" />
          {text(locale, "Synced", "定期同步")}
        </span>
        <div
          className="ml-auto flex flex-wrap items-center justify-end gap-1.5 max-[480px]:min-w-0"
          title={text(locale, "Not official OSU data", "非 OSU 官方数据")}
        >
          <DataSourceBadge source="unofficial">
            <Iconify
              iconify="lucide:alert-triangle"
              size={14}
              aria-hidden="true"
            />
            <span className="max-[480px]:hidden">
              {text(locale, "Not official OSU data", "非 OSU 官方数据")}
            </span>
            <span className="hidden max-[480px]:inline">
              {text(locale, "Unofficial", "非官方")}
            </span>
          </DataSourceBadge>
        </div>
      </div>
      <p className="m-[10px_0] text-meta leading-[1.7] text-muted-foreground">
        {text(
          locale,
          `${course.subject} ${course.catalogNumber} · Recent ratings first; historical averages are labeled.`,
          `${course.subject} ${course.catalogNumber} · 近两年优先，历史均分单独标注。`,
        )}
      </p>
      <p className="flex items-start gap-2 rounded-[7px] p-[10px_12px] text-meta leading-[1.55] [color:#76510d] [background:#fff8e6] [border:1px_solid_#f0d294]">
        <Iconify
          className="mt-[1px] [flex:0_0_auto]"
          iconify="lucide:alert-triangle"
          size={15}
          aria-hidden="true"
        />
        {text(
          locale,
          "Unofficial student opinions from Rate My Professors.",
          "Rate My Professors 非官方学生主观评价。",
        )}
      </p>
      {course.sectionsPartial ? (
        <p className="m-[10px_0] text-meta leading-[1.7] text-muted-foreground">
          {text(
            locale,
            "Instructor coverage follows the loaded sections; some sections are not available.",
            "教师范围基于已加载班次，部分班次可能尚未获取。",
          )}
        </p>
      ) : null}
      {!loaded ? (
        <p className="flex items-center gap-2 text-meta" role="status">
          <Iconify
            iconify="lucide:loader-circle"
            size={15}
            className="[animation:spin_1s_linear_infinite] [@media_(prefers-reduced-motion:_reduce)]:[animation:none]!"
          />
          {text(locale, "Loading course reviews…", "正在读取课程评论…")}
        </p>
      ) : null}
      {unavailable ? (
        <p className="text-meta leading-[1.7]" role="status">
          {text(
            locale,
            "RMP data is temporarily unavailable.",
            "RMP 数据暂时无法读取。",
          )}{" "}
          <button
            className="text-primary underline"
            type="button"
            data-analytics-action="rmp_retry"
            onClick={() => {
              setResult(null);
              setAttempt((value) => value + 1);
            }}
          >
            {text(locale, "Retry", "重试")}
          </button>
        </p>
      ) : null}
      {summary && summary.status !== "unavailable" ? (
        <>
          {summary.status === "no-data" ? (
            <div
              className="mt-3 grid min-w-0 grid-cols-[72px_minmax(0,_1fr)_22px] items-center gap-3 rounded-[7px] p-[11px_13px] [background:var(--subtle-surface)] [border:1px_solid_var(--line)] max-[480px]:grid-cols-[60px_minmax(0,_1fr)_18px] max-[480px]:gap-2 max-[480px]:p-2.5 max-[360px]:grid-cols-[52px_minmax(0,_1fr)]"
              role="status"
            >
              <SceneMascot
                scene="rmp-empty"
                size={88}
                className="h-18 w-18 object-contain max-[480px]:h-15 max-[480px]:w-15 max-[360px]:h-13 max-[360px]:w-13"
              />
              <div className="min-w-0">
                <strong className="text-meta leading-[1.5] text-foreground">
                  {text(locale, "No course reviews", "暂无本课程评价")}
                </strong>
                <p className="m-[4px_0_0] text-meta leading-[1.65] text-muted-foreground">
                  {text(
                    locale,
                    "Browse the RMP library for other courses.",
                    "可前往 RMP 教师库查看其他课程。",
                  )}
                </p>
              </div>
              <Iconify
                className="[color:var(--accent)] max-[480px]:h-4.5 max-[480px]:w-4.5 max-[360px]:hidden"
                iconify="lucide:search-x"
                size={22}
                strokeWidth={1.5}
                aria-hidden="true"
              />
            </div>
          ) : null}
          {summary.status === "available" ? (
            <Tabs
              key={`${course.id}:${query}`}
              defaultValue={groups.current.length ? "current" : "history"}
              className="mt-4 gap-0"
            >
              <TabsList
                className="grid h-auto w-full grid-cols-[repeat(2,_minmax(0,_1fr))] rounded-[8px] p-1 [background:var(--subtle-surface)] [border:1px_solid_var(--line)]"
                aria-label={text(
                  locale,
                  "RMP instructor groups",
                  "RMP 教师分区",
                )}
              >
                <TabsTrigger
                  className="h-auto min-h-9 min-w-0 p-[7px_9px] text-meta whitespace-normal"
                  value="current"
                >
                  {text(locale, "This term’s teachers", "本学期教师")}
                  <span className="text-meta text-muted-foreground tabular-nums">
                    {groups.current.length}
                  </span>
                </TabsTrigger>
                <TabsTrigger
                  className="h-auto min-h-9 min-w-0 p-[7px_9px] text-meta whitespace-normal"
                  value="history"
                >
                  {text(locale, "Historical reviews", "历史评价")}
                  <span className="text-meta text-muted-foreground tabular-nums">
                    {groups.history.length}
                  </span>
                </TabsTrigger>
              </TabsList>
              {(["current", "history"] as const).map((period) => (
                <TabsContent
                  key={period}
                  value={period}
                  data-rmp-period={period}
                >
                  {groups[period].length ? (
                    groups[period].map((instructor) => (
                      <InstructorReviews
                        key={`${instructor.professorId}:${query}`}
                        instructor={instructor}
                        summary={summary}
                        locale={locale}
                        courseQuery={query}
                        subject={course.subject}
                      />
                    ))
                  ) : (
                    <p className="text-meta leading-[1.7]">
                      {period === "current"
                        ? text(
                            locale,
                            "No reviews for this term’s teachers.",
                            "本学期教师暂无评价。",
                          )
                        : text(
                            locale,
                            "No historical profiles.",
                            "暂无历史档案。",
                          )}
                    </p>
                  )}
                </TabsContent>
              ))}
            </Tabs>
          ) : null}
          <footer className="filter-match-count mt-3.5 text-meta leading-[1.7] text-muted-foreground">
            {text(
              locale,
              "Comments are ordered newest first.",
              "评论按日期从新到旧排列。",
            )}
            {summary.refreshedAt ? (
              <time dateTime={summary.refreshedAt}>
                {text(locale, " Data refreshed ", " 数据更新于 ")}
                {new Date(summary.refreshedAt).toLocaleDateString(
                  locale === "zh" ? "zh-CN" : "en-US",
                )}
              </time>
            ) : null}
          </footer>
        </>
      ) : null}
    </section>
  );
}
function InstructorReviews({
  instructor,
  summary,
  locale,
  courseQuery,
  subject,
}: {
  instructor: CourseRmpSummary["instructors"][number];
  summary: CourseRmpSummary;
  locale: Locale;
  courseQuery: string;
  subject: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const [showAllReviews, setShowAllReviews] = useState(false);
  const [pages, setPages] = useState<Record<number, typeof instructor.reviews>>(
    {},
  );
  const [loadedPages, setLoadedPages] = useState<number[]>([]);
  const [pageIndex, setPageIndex] = useState(0);
  const reviews = showAllReviews
    ? (pages[pageIndex] ?? [])
    : instructor.reviews;
  const [loadingPage, setLoadingPage] = useState(false);
  const [pageError, setPageError] = useState(false);
  const reviewViewportRef = useRef<HTMLDivElement>(null);
  const pageRequest = useRef<AbortController | null>(null);
  useEffect(() => () => pageRequest.current?.abort(), []);
  const historicalQuality =
    instructor.recentQuality === null && instructor.historicalQuality != null;
  const historicalDifficulty =
    instructor.recentDifficulty === null &&
    instructor.historicalDifficulty != null;
  const quality =
    instructor.recentQuality ?? instructor.historicalQuality ?? null;
  const difficulty =
    instructor.recentDifficulty ?? instructor.historicalDifficulty ?? null;
  const commonTags = instructor.topTags.slice(0, 5);
  const siblingProfiles = summary.instructors.filter(
    (item) =>
      !!instructor.nameDotNumber &&
      item.nameDotNumber === instructor.nameDotNumber,
  ).length;
  const { pageCount, reachableCount } = reviewPagination(
    instructor.reviewCount,
  );
  async function loadPage(targetPage: number) {
    if (loadingPage || targetPage < 0 || targetPage >= pageCount) return;
    setPageIndex(targetPage);
    reviewViewportRef.current?.scrollTo({ top: 0 });
    if (loadedPages.includes(targetPage)) return;
    const controller = new AbortController();
    pageRequest.current = controller;
    setLoadingPage(true);
    setPageError(false);
    try {
      const params = new URLSearchParams(courseQuery);
      params.set("professor", instructor.professorId);
      params.set("offset", String(targetPage * REVIEW_PAGE_SIZE));
      const response = await debugFetch(
        "rmp",
        `/api/rmp/course/reviews?${params}`,
        {
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(15000),
          ]),
        },
      );
      if (!response.ok) throw new Error("RMP review page unavailable");
      const page: {
        reviews: typeof instructor.reviews;
        total: number;
        nextOffset: number | null;
      } = await response.json();
      if (controller.signal.aborted) return;
      setPages((current) => ({ ...current, [targetPage]: page.reviews }));
      setLoadedPages((current) => [...current, targetPage]);
    } catch {
      if (!controller.signal.aborted) setPageError(true);
    } finally {
      if (!controller.signal.aborted) setLoadingPage(false);
    }
  }
  const visiblePages = new Set(
    [0, pageCount - 1, pageIndex - 1, pageIndex, pageIndex + 1].filter(
      (page) => page >= 0 && page < pageCount,
    ),
  );
  const pageSlots = [...visiblePages]
    .toSorted((a, b) => a - b)
    .flatMap((page, index, ordered) => {
      const previous = ordered[index - 1];
      return [
        ...(previous !== undefined && page - previous > 1
          ? [{ type: "ellipsis" as const, key: `ellipsis-${page}` }]
          : []),
        { type: "page" as const, page, key: `page-${page}` },
      ];
    });
  return (
    <Collapsible
      className="mt-3.5 cursor-pointer rounded-[8px] p-[13px_15px] [border:1px_solid_var(--line)] max-[480px]:p-[13px]"
      data-rmp-card
      data-professor-id={instructor.professorId}
      data-association={instructor.association}
      open={expanded}
      onOpenChange={setExpanded}
      onClick={(event) => {
        if (event.defaultPrevented || !(event.target instanceof Element))
          return;
        if (
          event.target.closest(
            "button, a, input, select, textarea, [role=button], [role=switch], [contenteditable=true], [data-directory-popover], [data-translation-popover], [data-rmp-review-content]",
          )
        )
          return;
        const selection = window.getSelection();
        if (
          selection &&
          !selection.isCollapsed &&
          selection.anchorNode &&
          event.currentTarget.contains(selection.anchorNode)
        )
          return;
        setExpanded((value) => !value);
      }}
      role="group"
      aria-label={text(
        locale,
        `${instructor.name}'s RMP reviews`,
        `${instructor.name} 的 RMP 评论`,
      )}
    >
      <div
        className="grid grid-cols-[minmax(0,_1fr)_auto] items-start gap-2.5 max-[480px]:gap-[9px]"
        data-rmp-heading
      >
        <div className="min-w-0">
          {instructor.nameDotNumber ? (
            <InstructorDirectoryIdentity
              triggerClassName="max-w-full"
              className="items-start"
              name={instructor.name}
              email={`${instructor.nameDotNumber}@osu.edu`}
              locale={locale}
              size={36}
              subject={subject}
            />
          ) : (
            <strong className="block text-control wrap-anywhere">
              {instructor.name}
            </strong>
          )}
        </div>
        <a
          className="inline-flex items-center gap-[3px] text-meta text-primary"
          href={instructor.profileUrl}
          target="_blank"
          rel="noreferrer"
        >
          RMP{" "}
          <Iconify
            iconify="lucide:arrow-up-right"
            size={13}
            aria-hidden="true"
          />
        </a>
      </div>
      <div
        className="filter-match-count mt-[9px] flex flex-wrap items-center gap-[4px_8px] text-meta text-muted-foreground"
        data-rmp-identity-status
      >
        <RmpIdentityBadge
          profile={{ username: instructor.nameDotNumber }}
          locale={locale}
        />
        {instructor.association === "unconfirmed" &&
        instructor.nameDotNumber ? (
          <span className="inline-flex min-w-0 items-center rounded-[4px] bg-accent p-[3px_6px] leading-[1.4] text-accent-foreground [border:1px_solid_var(--accent-border)]">
            {text(locale, "Teaching link unconfirmed", "任课关联待确认")}
          </span>
        ) : null}
        {instructor.nameDotNumber ? (
          <InstructorEmail
            locale={locale}
            username={instructor.nameDotNumber}
          />
        ) : null}
      </div>
      <CollapsibleTrigger
        className="group/rmp-disclosure flex w-full min-w-0 cursor-pointer items-center justify-between gap-3 rounded-[8px] bg-transparent p-[10px_0_0] text-left [border:0] [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[3px]"
        data-rmp-summary-toggle
        aria-label={text(
          locale,
          `${expanded ? "Hide" : "View"} ${instructor.name}'s reviews`,
          `${expanded ? "收起" : "查看"} ${instructor.name} 的评论`,
        )}
      >
        <span className="flex min-w-0 [flex:1_1_auto] flex-col items-start gap-[1px] text-left tabular-nums">
          <strong
            className="text-control text-secondary-foreground [&[data-tone='caution']]:[color:#b12f43] [&[data-tone='mixed']]:text-secondary-foreground [&[data-tone='positive']]:[color:#146a43]"
            data-tone={
              quality === null
                ? "none"
                : quality >= 4.2
                  ? "positive"
                  : quality <= 3.3
                    ? "caution"
                    : "mixed"
            }
          >
            {score(quality)}
          </strong>
          <small className="text-meta leading-[1.5] text-muted-foreground">
            {historicalQuality
              ? text(
                  locale,
                  `Historical · ${instructor.reviewCount} reviews`,
                  `历史评分 · ${instructor.reviewCount} 条`,
                )
              : text(
                  locale,
                  `${instructor.recentReviewCount} recent · ${instructor.reviewCount} total`,
                  `近两年 ${instructor.recentReviewCount} 条 · 总计 ${instructor.reviewCount} 条`,
                )}
          </small>
        </span>
        <span className="ui-components-rmp-rmp-panel-disclosureCue inline-flex min-h-7.5 [flex:0_0_auto] items-center justify-center gap-[5px] rounded-[999px] bg-accent p-[0_9px] text-meta font-semibold whitespace-nowrap text-accent-foreground [border:1px_solid_var(--accent-border)] [transition:color_160ms_ease,_border-color_160ms_ease,_background_160ms_ease] group-hover/rmp-disclosure:border-ring group-hover/rmp-disclosure:text-accent-foreground group-hover/rmp-disclosure:[background:var(--accent-selection)] group-focus-visible/rmp-disclosure:border-ring group-focus-visible/rmp-disclosure:text-accent-foreground group-focus-visible/rmp-disclosure:[background:var(--accent-selection)] max-[480px]:p-[0_8px] max-[480px]:text-meta">
          <span className="ui-components-rmp-rmp-panel-expandLabel group-data-[state=open]/rmp-disclosure:hidden">
            {text(locale, "View reviews", "查看评论")}
          </span>
          <span className="ui-components-rmp-rmp-panel-collapseLabel hidden group-data-[state=open]/rmp-disclosure:inline">
            {text(locale, "Hide reviews", "收起评论")}
          </span>
          <Iconify
            iconify="lucide:chevron-down"
            className="ui-components-rmp-rmp-panel-disclosureIcon [flex:0_0_auto] text-current [transition:transform_160ms_ease] group-data-[state=open]/rmp-disclosure:[transform:rotate(180deg)]"
            size={15}
            aria-hidden="true"
          />
        </span>
      </CollapsibleTrigger>
      {siblingProfiles > 1 ? (
        <p className="m-[10px_0] text-meta leading-[1.7] text-muted-foreground">
          {text(
            locale,
            `RMP #${instructor.professorId} · ${siblingProfiles} separate profiles for this verified instructor`,
            `RMP #${instructor.professorId} · 本教师关联 ${siblingProfiles} 个独立档案`,
          )}
        </p>
      ) : null}
      {commonTags.length ? (
        <ul
          className="m-[10px_0_0] flex flex-wrap gap-1.5 p-0 [list-style:none]"
          aria-label={text(locale, "Common course topics", "常见课程关键词")}
        >
          {commonTags.map(({ tag, count }) => (
            <li
              className="inline-flex max-w-full items-center gap-[7px] rounded-[5px] p-[4px_7px] text-meta leading-[1.2] [&[data-tone='assessment']]:[color:#a72d40] [&[data-tone='assessment']]:[background:#ffe7e9] [&[data-tone='challenge']]:[color:#633d9b] [&[data-tone='challenge']]:[background:#f0e8ff] [&[data-tone='neutral']]:bg-secondary [&[data-tone='neutral']]:text-secondary-foreground [&[data-tone='positive']]:[color:#17693f] [&[data-tone='positive']]:[background:#e0f5e8] [&[data-tone='work']]:[color:#8a4c00] [&[data-tone='work']]:[background:#fff0db]"
              key={tag}
              data-tone={tagTone(tag)}
            >
              <span className="wrap-anywhere">{tag}</span>
              <strong className="[flex:0_0_auto] text-meta opacity-[0.78]">
                {count}
              </strong>
            </li>
          ))}
        </ul>
      ) : null}
      <CollapsibleContent className="cursor-auto" data-rmp-review-content>
        <dl className="m-[17px_0_10px] grid grid-cols-[repeat(3,_minmax(0,_1fr))] gap-3.5 max-[480px]:gap-[9px]">
          <div>
            <dt className="text-meta text-muted-foreground max-[480px]:text-meta">
              {historicalQuality
                ? text(locale, "Historical quality", "历史教学评价")
                : text(locale, "Recent quality", "近期教学评价")}
            </dt>
            <dd className="m-[5px_0_0] text-card-title font-semibold tabular-nums max-[480px]:text-body">
              {score(quality)}
            </dd>
            <small className="text-meta leading-[1.7] text-muted-foreground max-[480px]:text-meta">
              n ={" "}
              {historicalQuality
                ? instructor.historicalQualityCount
                : instructor.recentQualityCount}
            </small>
          </div>
          <div>
            <dt className="text-meta text-muted-foreground max-[480px]:text-meta">
              {historicalDifficulty
                ? text(locale, "Historical difficulty", "历史难度")
                : text(locale, "Recent difficulty", "近期难度")}
            </dt>
            <dd className="m-[5px_0_0] text-card-title font-semibold tabular-nums max-[480px]:text-body">
              {score(difficulty)}
            </dd>
            <small className="text-meta leading-[1.7] text-muted-foreground max-[480px]:text-meta">
              n ={" "}
              {historicalDifficulty
                ? instructor.historicalDifficultyCount
                : instructor.recentDifficultyCount}
            </small>
          </div>
          <div>
            <dt className="text-meta text-muted-foreground max-[480px]:text-meta">
              {text(
                locale,
                "This instructor's course reviews",
                "该教师针对本课程的评论",
              )}
            </dt>
            <dd className="m-[5px_0_0] text-card-title font-semibold tabular-nums max-[480px]:text-body">
              {instructor.reviewCount}
            </dd>
            <small className="text-meta leading-[1.7] text-muted-foreground max-[480px]:text-meta">
              {text(
                locale,
                `${instructor.recentReviewCount} in past 2 years`,
                `近两年 ${instructor.recentReviewCount} 条`,
              )}
            </small>
          </div>
        </dl>
        {instructor.recentReviewCount > 0 &&
        instructor.recentReviewCount < 5 ? (
          <p className="m-[10px_0] text-meta leading-[1.7] text-muted-foreground">
            {text(
              locale,
              "Small recent sample; individual experiences may differ.",
              "近期样本较少，个人体验可能不同。",
            )}
          </p>
        ) : null}
        {instructor.reviewCount > 0 ? (
          <div className="mt-4.5">
            <h5 className="m-0 text-card-title font-semibold">
              {text(
                locale,
                `${instructor.name}'s course reviews`,
                `${instructor.name} 的课程评论`,
              )}
            </h5>
            <Link
              className="m-[8px_0] inline-flex items-center gap-[5px] text-meta text-primary"
              href={`/rmp/${instructor.professorId}`}
              target="_blank"
              rel="noopener"
            >
              {text(
                locale,
                "This teacher’s reviews across all courses",
                "查看该教师全部课程评价",
              )}{" "}
              <Iconify iconify="lucide:arrow-up-right" size={12} />
            </Link>
            <div
              className={
                showAllReviews
                  ? "max-h-[min(52vh,_430px)] min-w-0 [scrollbar-width:thin] [scrollbar-color:var(--ring)_var(--muted-surface)] [scrollbar-gutter:stable] overflow-y-auto [overscroll-behavior:contain] pr-[9px] [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[2px]"
                  : "min-w-0"
              }
              data-rmp-review-viewport={showAllReviews ? "true" : undefined}
              ref={reviewViewportRef}
              tabIndex={showAllReviews ? 0 : undefined}
              aria-label={text(
                locale,
                "Scrollable instructor reviews",
                "可滚动的教师评论",
              )}
            >
              {reviews.map((review) => (
                <div
                  className="mt-2.5 p-[14px_0_4px] [border-top:1px_solid_var(--line)]"
                  key={review.id}
                >
                  <div className="course-credits preview-summary-label helper-text flex flex-wrap gap-[4px_12px] text-meta text-muted-foreground">
                    {review.date ? (
                      <time
                        className="font-semibold text-primary tabular-nums"
                        dateTime={review.date}
                      >
                        {review.date}
                      </time>
                    ) : (
                      <span>
                        {text(locale, "Date unavailable", "日期未知")}
                      </span>
                    )}
                    {review.date && review.date < summary.recentSince ? (
                      <span className="filter-match-count rounded-[4px] p-[1px_5px] text-meta leading-[1.7] text-muted-foreground [background:var(--color-muted)] [border:1px_solid_var(--line)]">
                        {text(
                          locale,
                          "Older review · may be outdated",
                          "较早评论，可能已过时",
                        )}
                      </span>
                    ) : null}
                  </div>
                  <RmpReviewContent
                    review={review}
                    locale={locale}
                    commentClassName="m-[10px_0] text-meta leading-[1.8] wrap-anywhere whitespace-pre-wrap"
                  />
                </div>
              ))}
              {showAllReviews && loadingPage && !reviews.length ? (
                <p className="flex items-center gap-2 text-meta" role="status">
                  <Iconify
                    iconify="lucide:loader-circle"
                    size={15}
                    className="[animation:spin_1s_linear_infinite] [@media_(prefers-reduced-motion:_reduce)]:[animation:none]!"
                  />
                  {text(locale, "Loading reviews…", "正在加载评论…")}
                </p>
              ) : null}
              {showAllReviews && pageError && !reviews.length ? (
                <p
                  className="flex flex-wrap items-center gap-2 text-meta [color:#a34337]"
                  role="alert"
                >
                  {text(
                    locale,
                    "Couldn't load this page.",
                    "暂时无法加载这一页评论。",
                  )}
                  <button
                    className="cursor-pointer text-accent-foreground underline focus-visible:[outline:2px_solid_var(--ring)] focus-visible:outline-offset-[2px]"
                    type="button"
                    data-analytics-action="rmp_review_retry"
                    onClick={() => void loadPage(pageIndex)}
                  >
                    {text(locale, "Retry", "重试")}
                  </button>
                </p>
              ) : null}
            </div>
            {!showAllReviews && instructor.reviewCount > reviews.length ? (
              <button
                className="m-[10px_0_2px] inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[6px] bg-accent p-[7px_10px] text-meta font-semibold text-accent-foreground [border:1px_solid_var(--accent-border)] [transition:border-color_160ms_ease,_background_160ms_ease] [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[2px] [&:hover]:[border-color:var(--ring)] [&:hover]:[background:var(--accent-selection)]"
                type="button"
                data-analytics-action="rmp_reviews_expand"
                onClick={() => {
                  setShowAllReviews(true);
                  void loadPage(0);
                }}
              >
                {text(
                  locale,
                  reachableCount < instructor.reviewCount
                    ? `Browse ${reachableCount} reviews`
                    : `View all ${instructor.reviewCount} reviews`,
                  reachableCount < instructor.reviewCount
                    ? `浏览 ${reachableCount} 条评论`
                    : `查看全部 ${instructor.reviewCount} 条评论`,
                )}
                <Iconify
                  iconify="lucide:chevron-right"
                  size={15}
                  aria-hidden="true"
                />
              </button>
            ) : null}
            {showAllReviews ? (
              <button
                className="m-[10px_0_2px] inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[6px] bg-accent p-[7px_10px] text-meta font-semibold text-accent-foreground [border:1px_solid_var(--accent-border)] [transition:border-color_160ms_ease,_background_160ms_ease] [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[2px] [&:hover]:[border-color:var(--ring)] [&:hover]:[background:var(--accent-selection)]"
                type="button"
                data-analytics-action="rmp_reviews_collapse"
                onClick={() => {
                  setShowAllReviews(false);
                  setPageIndex(0);
                }}
              >
                {text(locale, "Show latest 3", "收起至最新 3 条")}
                <Iconify
                  iconify="lucide:chevron-down"
                  size={15}
                  aria-hidden="true"
                />
              </button>
            ) : null}
            {showAllReviews && pageCount > 1 ? (
              <div className="flex flex-wrap items-center justify-between gap-[7px] pt-3 max-[480px]:gap-1">
                <button
                  className="inline-flex min-h-8 items-center justify-center gap-1.5 rounded-[5px] p-[5px_8px] text-meta font-semibold text-secondary-foreground [background:var(--subtle-surface)] [border:1px_solid_var(--line)] focus-visible:[outline:2px_solid_var(--ring)] focus-visible:outline-offset-[2px] disabled:cursor-default disabled:opacity-[0.6] max-[480px]:gap-[3px] max-[480px]:p-[5px_6px] max-[480px]:text-meta"
                  type="button"
                  data-analytics-action="rmp_review_page_previous"
                  onClick={() => void loadPage(pageIndex - 1)}
                  disabled={loadingPage || pageIndex === 0}
                  title={text(locale, "Previous page", "上一页评论")}
                  aria-label={text(locale, "Previous page", "上一页评论")}
                >
                  <Iconify iconify="lucide:chevron-left" size={14} />
                  <span>{text(locale, "Previous", "上一页")}</span>
                </button>
                <nav
                  className="flex [flex:1_1_auto] items-center justify-center gap-1 max-[480px]:gap-0.5"
                  aria-label={text(locale, "Review pages", "评论页码")}
                >
                  {pageSlots.map((slot) =>
                    slot.type === "ellipsis" ? (
                      <span
                        className="p-[0_2px] text-meta text-muted-foreground"
                        key={slot.key}
                        aria-hidden="true"
                      >
                        …
                      </span>
                    ) : (
                      <button
                        className="inline-flex min-h-8 items-center justify-center gap-1.5 rounded-[5px] p-[5px_8px] text-meta font-semibold text-secondary-foreground [background:var(--subtle-surface)] [border:1px_solid_var(--line)] focus-visible:[outline:2px_solid_var(--ring)] focus-visible:outline-offset-[2px] disabled:cursor-default disabled:opacity-[0.6] max-[480px]:min-w-7 max-[480px]:p-[4px_5px] [&[aria-current='page']]:border-primary [&[aria-current='page']]:bg-primary [&[aria-current='page']]:text-white [&[aria-current='page']]:[box-shadow:0_2px_7px_color-mix(in_srgb,_var(--primary)_20%,_transparent)]"
                        key={slot.key}
                        type="button"
                        data-analytics-action="rmp_review_page_select"
                        aria-current={
                          slot.page === pageIndex ? "page" : undefined
                        }
                        aria-label={text(
                          locale,
                          `Page ${slot.page + 1}`,
                          `第 ${slot.page + 1} 页`,
                        )}
                        onClick={() => void loadPage(slot.page)}
                        disabled={loadingPage || slot.page === pageIndex}
                      >
                        {slot.page + 1}
                      </button>
                    ),
                  )}
                </nav>
                <span className="filter-match-count text-center text-meta text-muted-foreground tabular-nums max-[480px]:hidden">
                  {pageIndex + 1} / {pageCount}
                </span>
                <button
                  className="inline-flex min-h-8 items-center justify-center gap-1.5 rounded-[5px] p-[5px_8px] text-meta font-semibold text-secondary-foreground [background:var(--subtle-surface)] [border:1px_solid_var(--line)] focus-visible:[outline:2px_solid_var(--ring)] focus-visible:outline-offset-[2px] disabled:cursor-default disabled:opacity-[0.6] max-[480px]:gap-[3px] max-[480px]:p-[5px_6px] max-[480px]:text-meta"
                  type="button"
                  data-analytics-action="rmp_review_page_next"
                  onClick={() => void loadPage(pageIndex + 1)}
                  disabled={loadingPage || pageIndex >= pageCount - 1}
                  title={text(locale, "Next page", "下一页评论")}
                  aria-label={text(locale, "Next page", "下一页评论")}
                >
                  {loadingPage ? (
                    <Iconify
                      iconify="lucide:loader-circle"
                      size={14}
                      className="[animation:spin_1s_linear_infinite] [@media_(prefers-reduced-motion:_reduce)]:[animation:none]!"
                    />
                  ) : (
                    <Iconify iconify="lucide:chevron-right" size={14} />
                  )}
                  <span>{text(locale, "Next", "下一页")}</span>
                </button>
              </div>
            ) : null}
            {showAllReviews && !loadingPage && reviews.length ? (
              <p
                className="filter-match-count m-[6px_0_0] text-center text-meta text-muted-foreground tabular-nums"
                aria-live="polite"
              >
                {text(
                  locale,
                  `Showing ${pageIndex * REVIEW_PAGE_SIZE + 1}–${pageIndex * REVIEW_PAGE_SIZE + reviews.length} of ${instructor.reviewCount} reviews`,
                  `显示第 ${pageIndex * REVIEW_PAGE_SIZE + 1}–${pageIndex * REVIEW_PAGE_SIZE + reviews.length} 条，共 ${instructor.reviewCount} 条评论`,
                )}
              </p>
            ) : null}
            {showAllReviews && reachableCount < instructor.reviewCount ? (
              <p className="m-[10px_0] text-meta leading-[1.7] text-muted-foreground">
                {text(
                  locale,
                  `The first ${reachableCount} reviews are available here. Open the RMP profile for older reviews.`,
                  `这里可浏览前 ${reachableCount} 条评论，更早的评论可打开 RMP 教师页面查看。`,
                )}
              </p>
            ) : null}
          </div>
        ) : null}
      </CollapsibleContent>
    </Collapsible>
  );
}
function InstructorEmail({
  locale,
  username,
}: {
  locale: Locale;
  username: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <button
      className="m-0 inline-flex min-h-7 max-w-full cursor-pointer items-center gap-[5px] rounded-[5px] p-[4px_7px] text-left text-meta leading-[1.5] text-primary [background:var(--subtle-surface)] [border:1px_solid_var(--line)] max-[480px]:min-h-8 [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[2px]"
      type="button"
      data-analytics-action="instructor_email_reveal"
      aria-pressed={visible}
      onClick={() => setVisible((value) => !value)}
    >
      <Iconify
        className="[flex:0_0_auto]"
        iconify="lucide:mail"
        size={13}
        aria-hidden="true"
      />
      <span className="min-w-0 wrap-anywhere">
        {visible
          ? `${username}@osu.edu`
          : text(locale, "Show OSU email", "显示 OSU 邮箱")}
      </span>
    </button>
  );
}

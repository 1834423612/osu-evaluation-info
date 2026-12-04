"use client";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Toggle } from "@/components/ui/toggle";
import { debugFetch } from "@/lib/debug/services";
import { useEffect, useRef, useState } from "react";
import { Iconify } from "@/components/ui/icons";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import type { CatalogCourse } from "@/lib/catalog/types";
import { courseRmpRoster, groupCourseRmp } from "@/lib/rmp/course-groups";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import type { CourseRmpSummary } from "@/lib/rmp/types";
import { REVIEW_PAGE_SIZE, reviewPagination } from "@/lib/rmp/pagination";
import { CampusLabel } from "@/components/ui/campus-label";
import { CourseProfessorProfiles } from "./course-professor-profiles";
import { text, type Locale } from "@/lib/i18n";
import { InstructorDirectoryIdentity } from "@/components/people/people-directory-lookup";
import { RmpReviewContent } from "./review-content";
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
  const roster = courseRmpRoster(course);
  const usernames = roster
    .flatMap(({ username }) => (username ? [username] : []))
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
  const [scope, setScope] = useState<{ key: string; value: string } | null>(
    null,
  );
  const scopeKey = `${course.id}:${query}`;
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
  const total =
    summary?.instructors.reduce((sum, row) => sum + row.reviewCount, 0) ?? 0;
  function retry() {
    setResult(null);
    setAttempt((value) => value + 1);
  }
  return (
    <section
      className="min-w-0 border-t border-border pt-4 text-foreground"
      data-analytics-area="rmp_reviews"
      aria-label={text(locale, "Rate My Professors reviews", "RMP 学生评论")}
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="m-0 text-section-title font-semibold">
          Rate My Professors
        </h3>
        <DataSourceBadge source="unofficial">
          {text(locale, "Student reviews · Unofficial", "学生评价 · 非官方")}
        </DataSourceBadge>
      </header>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-meta text-muted-foreground">
        <span className="font-medium text-foreground">
          {course.subject} {course.catalogNumber}
        </span>
        <CampusLabel value={course.campusCode} locale={locale} />
        {loaded && !unavailable && (
          <span>
            {text(
              locale,
              total
                ? `${total} course ${total === 1 ? "review" : "reviews"}`
                : "No course reviews",
              total ? `本课程 ${total} 条评价` : "暂无本课程评价",
            )}
          </span>
        )}
      </div>
      {!loaded ? (
        <p className="mt-4 flex items-center gap-2 text-control" role="status">
          <Iconify
            iconify="lucide:loader-circle"
            size={15}
            className="animate-spin motion-reduce:animate-none"
          />
          {text(
            locale,
            "Loading reviews and profiles…",
            "正在读取课程评价与教师档案…",
          )}
        </p>
      ) : (
        <Tabs
          key={scopeKey}
          value={
            scope?.key === scopeKey
              ? scope.value
              : summary?.status === "no-data" && roster.length
                ? "profiles"
                : "course"
          }
          onValueChange={(value) => setScope({ key: scopeKey, value })}
          className="mt-4 min-w-0 gap-0"
        >
          <TabsList
            variant="sources"
            className="mx-0 max-w-lg"
            aria-label={text(locale, "RMP review scope", "RMP 评价范围")}
          >
            <TabsTrigger value="course">
              {text(locale, "Course reviews", "本课程评价")}
            </TabsTrigger>
            <TabsTrigger value="profiles">
              {text(locale, "Professor profiles", "教师全部课程")}
            </TabsTrigger>
          </TabsList>
          <TabsContent value="profiles" className="min-w-0 p-0">
            <CourseProfessorProfiles
              roster={roster}
              summary={summary}
              locale={locale}
              queried={new Set(usernames)}
              onRetry={retry}
            />
            {course.sectionsPartial && (
              <p className="mt-2 text-meta text-muted-foreground">
                {text(
                  locale,
                  "Some sections are unavailable. Only instructors in loaded sections are listed.",
                  "部分班次尚未加载，此处仅列出已加载班次的教师。",
                )}
              </p>
            )}
          </TabsContent>
          <TabsContent value="course" className="min-w-0 p-0">
            {unavailable ? (
              <p className="mt-4 text-control" role="status">
                {text(
                  locale,
                  "Course reviews are temporarily unavailable.",
                  "课程评价暂时无法读取。",
                )}{" "}
                <Button
                  variant="link"
                  size="sm"
                  type="button"
                  data-analytics-action="rmp_retry"
                  onClick={retry}
                >
                  {text(locale, "Retry", "重试")}
                </Button>
              </p>
            ) : summary?.status === "no-data" ? (
              <p className="mt-4 text-control text-muted-foreground">
                {text(
                  locale,
                  "No RMP reviews match this course at this campus.",
                  "暂无匹配本课程及校区的 RMP 评价。",
                )}
              </p>
            ) : (
              summary && (
                <Tabs
                  defaultValue={groups.current.length ? "current" : "history"}
                  className="mt-4 gap-0"
                >
                  <TabsList
                    variant="line"
                    className="mx-0 gap-3"
                    aria-label={text(
                      locale,
                      "RMP instructor groups",
                      "RMP 教师分区",
                    )}
                  >
                    <TabsTrigger value="current">
                      {text(locale, "This term", "本学期")}{" "}
                      <span className="tabular-nums">
                        {groups.current.length}
                      </span>
                    </TabsTrigger>
                    <TabsTrigger value="history">
                      {text(locale, "Other profiles", "其他档案")}{" "}
                      <span className="tabular-nums">
                        {groups.history.length}
                      </span>
                    </TabsTrigger>
                  </TabsList>
                  {(["current", "history"] as const).map((period) => (
                    <TabsContent
                      key={period}
                      value={period}
                      className="p-0"
                      data-rmp-period={period}
                    >
                      {groups[period].length ? (
                        groups[period].map((instructor) => (
                          <InstructorReviews
                            key={instructor.professorId}
                            instructor={instructor}
                            summary={summary}
                            locale={locale}
                            courseQuery={query}
                            subject={course.subject}
                          />
                        ))
                      ) : (
                        <p className="mt-3 text-meta text-muted-foreground">
                          {period === "current"
                            ? text(
                                locale,
                                "No course reviews linked to this term’s instructors.",
                                "暂无已关联到本学期教师的本课程评价。",
                              )
                            : text(
                                locale,
                                "No other profiles have reviews for this course.",
                                "暂无其他档案收录本课程评价。",
                              )}
                        </p>
                      )}
                    </TabsContent>
                  ))}
                </Tabs>
              )
            )}
            {summary?.refreshedAt && (
              <time
                className="mt-3 block text-meta text-muted-foreground"
                dateTime={summary.refreshedAt}
              >
                {text(locale, "Course reviews updated ", "课程评论更新于 ")}
                {new Date(summary.refreshedAt).toLocaleDateString(
                  locale === "zh" ? "zh-CN" : "en-US",
                )}
              </time>
            )}
          </TabsContent>
        </Tabs>
      )}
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
      className="mt-3 min-w-0 cursor-pointer rounded-lg border border-border bg-card p-3 sm:p-4"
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
        <Link
          href={`/rmp/${instructor.professorId}`}
          prefetch={false}
          target="_blank"
          rel="noopener"
          className="inline-flex min-h-8 items-center gap-1 text-meta text-primary underline-offset-4 hover:underline"
        >
          {text(locale, "Full profile", "完整档案")}
          <Iconify
            iconify="lucide:arrow-up-right"
            size={13}
            aria-hidden="true"
          />
        </Link>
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
                  `Historical · ${instructor.reviewCount} ${instructor.reviewCount === 1 ? "review" : "reviews"}`,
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
        <a
          href={instructor.profileUrl}
          target="_blank"
          rel="noreferrer"
          className="mt-3 inline-flex items-center gap-1 text-meta text-primary underline-offset-4 hover:underline"
        >
          {text(
            locale,
            "Source profile on Rate My Professors",
            "查看 Rate My Professors 原站档案",
          )}
          <Iconify
            iconify="lucide:external-link"
            size={13}
            aria-hidden="true"
          />
        </a>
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
                  <Button
                    variant="link"
                    size="sm"
                    type="button"
                    data-analytics-action="rmp_review_retry"
                    onClick={() => void loadPage(pageIndex)}
                  >
                    {text(locale, "Retry", "重试")}
                  </Button>
                </p>
              ) : null}
            </div>
            {!showAllReviews && instructor.reviewCount > reviews.length ? (
              <Button
                variant="outline"
                size="sm"
                className="mt-2"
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
                    ? `Browse ${reachableCount} ${reachableCount === 1 ? "review" : "reviews"}`
                    : `View all ${instructor.reviewCount} ${instructor.reviewCount === 1 ? "review" : "reviews"}`,
                  reachableCount < instructor.reviewCount
                    ? `浏览 ${reachableCount} 条评论`
                    : `查看全部 ${instructor.reviewCount} 条评论`,
                )}
                <Iconify
                  iconify="lucide:chevron-right"
                  size={15}
                  aria-hidden="true"
                />
              </Button>
            ) : null}
            {showAllReviews ? (
              <Button
                variant="outline"
                size="sm"
                className="mt-2"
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
              </Button>
            ) : null}
            {showAllReviews && pageCount > 1 ? (
              <div className="flex flex-wrap items-center justify-between gap-[7px] pt-3 max-[480px]:gap-1">
                <Button
                  variant="outline"
                  size="sm"
                  type="button"
                  data-analytics-action="rmp_review_page_previous"
                  onClick={() => void loadPage(pageIndex - 1)}
                  disabled={loadingPage || pageIndex === 0}
                  title={text(locale, "Previous page", "上一页评论")}
                  aria-label={text(locale, "Previous page", "上一页评论")}
                >
                  <Iconify iconify="lucide:chevron-left" size={14} />
                  <span>{text(locale, "Previous", "上一页")}</span>
                </Button>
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
                      <Button
                        variant={
                          slot.page === pageIndex ? "secondary" : "ghost"
                        }
                        size="icon-sm"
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
                      </Button>
                    ),
                  )}
                </nav>
                <span className="filter-match-count text-center text-meta text-muted-foreground tabular-nums max-[480px]:hidden">
                  {pageIndex + 1} / {pageCount}
                </span>
                <Button
                  variant="outline"
                  size="sm"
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
                </Button>
              </div>
            ) : null}
            {showAllReviews && !loadingPage && reviews.length ? (
              <p
                className="filter-match-count m-[6px_0_0] text-center text-meta text-muted-foreground tabular-nums"
                aria-live="polite"
              >
                {text(
                  locale,
                  `Showing ${pageIndex * REVIEW_PAGE_SIZE + 1}–${pageIndex * REVIEW_PAGE_SIZE + reviews.length} of ${instructor.reviewCount} ${instructor.reviewCount === 1 ? "review" : "reviews"}`,
                  `显示第 ${pageIndex * REVIEW_PAGE_SIZE + 1}–${pageIndex * REVIEW_PAGE_SIZE + reviews.length} 条，共 ${instructor.reviewCount} 条评论`,
                )}
              </p>
            ) : null}
            {showAllReviews && reachableCount < instructor.reviewCount ? (
              <p className="m-[10px_0] text-meta leading-[1.7] text-muted-foreground">
                {text(
                  locale,
                  `The first ${reachableCount} ${reachableCount === 1 ? "review" : "reviews"} are available here. Open the RMP profile for older reviews.`,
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
    <Toggle
      variant="outline"
      size="sm"
      className="h-auto max-w-full whitespace-normal"
      data-analytics-action="instructor_email_reveal"
      pressed={visible}
      onPressedChange={setVisible}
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
    </Toggle>
  );
}

"use client";

import { ratingPaint } from "@/lib/evaluations/rating-palette";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { AppShell } from "@/components/layout/app-shell";
import { EmptyResult } from "@/components/brand/empty-result";
import { Button } from "@/components/ui/button";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { Iconify } from "@/components/ui/icons";
import { Skeleton } from "@/components/ui/skeleton";
import { usePreferences } from "@/hooks/use-preferences";
import { useRmpResource } from "@/hooks/use-rmp-resource";
import { text } from "@/lib/i18n";
import type { RmpProfileDetail } from "@/lib/rmp/library-types";
import { profileTags } from "./faculty-feedback";
import { FacultyHeading } from "./faculty-heading";
import { RmpLibraryReviewCard, rating } from "./library-shared";
import { RmpWordCloud } from "./rmp-word-cloud";

const pageSize = 12;
export function RmpProfilePage({
  id,
  course = null,
  offset = 0,
}: {
  id: string;
  course?: string | null;
  offset?: number;
}) {
  const { locale } = usePreferences();
  const router = useRouter();
  const params = new URLSearchParams({ offset: String(offset) });
  if (course !== null) params.set("course", course);
  const { data, loading, error, retry } = useRmpResource<RmpProfileDetail>(
    `/api/rmp/professors/${id}?${params}`,
  );
  const profile = data?.profile;
  function link(code: string | null, next = 0) {
    const p = new URLSearchParams({ offset: String(next) });
    if (code !== null) p.set("course", code);
    return `/rmp/${id}?${p}` as const;
  }

  const [tagsVisible, setTagsVisible] = useState(false);
  const tagId = useId();
  const reviews = useRef<HTMLElement>(null);
  const userNavigation = useRef(false);
  const tags = profileTags(profile?.tags);
  const selected = data?.courses.find((item) => item.code === course);
  const unnamed = text(locale, "Course unspecified", "未注明课程");
  const allCourses = text(locale, "All courses", "全部课程");
  function showReviews() {
    setTagsVisible(false);
    userNavigation.current = true;
  }
  useEffect(() => {
    if (!data || !userNavigation.current || !reviews.current) return;
    userNavigation.current = false;
    reviews.current.focus({ preventScroll: true });
    reviews.current.scrollIntoView({ block: "start" });
  }, [data]);

  return (
    <>
      <AppHeader active="rmp" />
      <AppShell className="saved-shell explorer-shell">
        <Link
          href="/rmp"
          className="mb-3 inline-flex min-h-8 items-center gap-1.5 text-meta text-muted-foreground hover:text-primary"
        >
          <Iconify iconify="lucide:arrow-left" size={14} />
          {text(locale, "RMP faculty library", "RMP 教师库")}
        </Link>
        {loading ? (
          <div role="status" className="grid gap-4">
            <span className="sr-only">
              {text(locale, "Loading reviews…", "正在读取评价…")}
            </span>
            <Skeleton className="h-44 rounded-xl bg-[#d8e8e2]" />
            <Skeleton className="mt-6 h-5 w-1/3" />
            <Skeleton className="h-4 w-3/4" />
          </div>
        ) : error ? (
          <p role="alert">
            {text(locale, "Profile unavailable.", "档案暂不可用。")}{" "}
            <Button variant="link" size="sm" onClick={retry}>
              {text(locale, "Retry", "重试")}
            </Button>
          </p>
        ) : null}
        {data && profile && (
          <>
            <FacultyHeading profile={profile} locale={locale} />
            <div className="mt-2 grid min-w-0 items-start gap-x-6 gap-y-1 min-[650px]:mt-5 min-[650px]:grid-cols-[minmax(10rem,22%)_minmax(0,1fr)] min-[650px]:gap-y-4 lg:gap-x-8 xl:grid-cols-[14rem_minmax(0,1fr)_18rem]">
              <aside className="min-w-0 max-[649px]:flex max-[649px]:items-center max-[649px]:justify-between min-[650px]:sticky min-[650px]:top-[calc(var(--app-header-height)+1rem)] min-[650px]:row-span-2 min-[650px]:max-h-[calc(100dvh-var(--app-header-height)-2rem)] min-[650px]:[scrollbar-width:thin] min-[650px]:overflow-y-auto">
                <h2 className="mb-3 flex flex-wrap items-center gap-1.5 text-card-title font-semibold max-[649px]:sr-only">
                  <Iconify
                    iconify="lucide:book-open"
                    size={16}
                    className="text-[#145e55]"
                  />
                  {text(locale, "Courses reviewed", "有评价的课程")}
                  <small className="text-meta font-normal text-muted-foreground">
                    {data.courses.length}
                  </small>
                </h2>
                <ChoiceSelect
                  className="-ml-1.5 max-w-[60%] shrink border-0 bg-transparent text-card-title font-semibold text-[#145e55] min-[650px]:hidden"
                  aria-label={text(locale, "Courses reviewed", "有评价的课程")}
                  value={course === null ? "all" : `course:${course}`}
                  onValueChange={(value) => {
                    showReviews();
                    router.push(
                      link(
                        value === "all" ? null : value.slice("course:".length),
                      ),
                    );
                  }}
                >
                  <option value="all">
                    {allCourses} · {profile.storedReviewCount}
                  </option>
                  {data.courses.map((item) => (
                    <option key={item.code} value={`course:${item.code}`}>
                      {item.code || unnamed} · {item.count}
                    </option>
                  ))}
                </ChoiceSelect>
                {tags.length > 0 && (
                  <button
                    type="button"
                    aria-controls={tagId}
                    aria-expanded={tagsVisible}
                    className="inline-flex min-h-9 items-center gap-1 text-meta font-medium text-[#15564f] min-[650px]:hidden"
                    onClick={() => setTagsVisible(!tagsVisible)}
                  >
                    {text(locale, "RMP tags", "评价标签")}{" "}
                    <span className="tabular-nums">{tags.length}</span>
                    <Iconify
                      iconify={
                        tagsVisible
                          ? "lucide:chevron-up"
                          : "lucide:chevron-down"
                      }
                      size={15}
                    />
                  </button>
                )}
                <nav
                  className="grid min-w-0 gap-0.5 max-[649px]:hidden"
                  aria-label={text(
                    locale,
                    "Filter reviews by course",
                    "按课程筛选评价",
                  )}
                >
                  {[
                    { code: null, count: profile.storedReviewCount },
                    ...data.courses,
                  ].map((item) => (
                    <Link
                      className="flex min-h-10 items-center justify-between gap-2 border-l-[3px] border-transparent px-2.5 py-1.5 text-control wrap-anywhere text-muted-foreground hover:bg-[#e6f4ec] hover:text-[#114b49] focus-visible:-outline-offset-2 aria-[current=page]:border-[#18766d] aria-[current=page]:bg-[#e1f2eb] aria-[current=page]:font-semibold aria-[current=page]:text-[#114b49]"
                      key={item.code === null ? "all" : `course:${item.code}`}
                      href={link(item.code)}
                      prefetch={false}
                      onNavigate={() => {
                        if (course !== item.code || offset > 0) showReviews();
                      }}
                      aria-current={course === item.code ? "page" : undefined}
                    >
                      <span>
                        {item.code === null ? allCourses : item.code || unnamed}
                      </span>
                      <span className="shrink-0 text-meta tabular-nums">
                        {item.count}
                      </span>
                    </Link>
                  ))}
                </nav>
              </aside>
              {tags.length > 0 && (
                <section
                  id={tagId}
                  data-collapsed={!tagsVisible}
                  className="min-w-0 max-[649px]:data-[collapsed=true]:hidden xl:sticky xl:top-[calc(var(--app-header-height)+1rem)] xl:col-start-3 xl:row-start-1 xl:max-h-[calc(100dvh-var(--app-header-height)-2rem)] xl:[scrollbar-width:thin] xl:overflow-y-auto"
                  aria-label={text(
                    locale,
                    "RMP profile feedback",
                    "RMP 档案反馈",
                  )}
                >
                  <RmpWordCloud
                    tags={tags}
                    locale={locale}
                    seed={profile.id}
                    profile
                  />
                </section>
              )}
              <section
                ref={reviews}
                tabIndex={-1}
                className="min-w-0 scroll-mt-4 focus:outline-none max-[649px]:scroll-mt-14 min-[650px]:col-start-2 xl:row-start-1"
                aria-label={text(locale, "Student reviews", "学生评价")}
              >
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <h2 className="m-0 flex flex-wrap items-baseline gap-x-2 text-section-title font-semibold wrap-anywhere">
                    {course === null
                      ? text(locale, "All reviews", "全部评价")
                      : course || unnamed}
                    <span className="text-control font-normal text-muted-foreground tabular-nums">
                      {data.total.toLocaleString()}
                    </span>
                  </h2>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={retry}
                    className="text-meta text-muted-foreground"
                  >
                    <Iconify iconify="lucide:refresh-cw" size={14} />
                    {text(locale, "Reload", "重新读取")}
                  </Button>
                </div>
                {selected && (
                  <p className="my-2 flex flex-wrap gap-x-4 gap-y-1 text-control tabular-nums">
                    <span>
                      {text(locale, "Quality", "综合")}{" "}
                      <b
                        style={ratingPaint("RMP", selected.quality != null)}
                        className="text-[var(--rating-ink)]"
                      >
                        {rating(selected.quality)}
                      </b>
                    </span>
                    <span>
                      {text(locale, "Difficulty", "难度")}{" "}
                      <b
                        style={ratingPaint(
                          "difficulty",
                          selected.difficulty != null,
                        )}
                        className="text-[var(--rating-ink)]"
                      >
                        {rating(selected.difficulty)}
                      </b>
                    </span>
                    <span className="text-muted-foreground">
                      {text(
                        locale,
                        `${selected.activeCount} active ${selected.activeCount === 1 ? "review" : "reviews"}`,
                        `${selected.activeCount} 条未归档评价`,
                      )}
                    </span>
                  </p>
                )}
                <p className="mt-1 mb-3 text-meta text-muted-foreground">
                  {text(
                    locale,
                    `Profile total · ${profile.storedReviewCount} saved · ${profile.archivedReviewCount} archived`,
                    `档案共保存 ${profile.storedReviewCount} 条评价，其中 ${profile.archivedReviewCount} 条已归档`,
                  )}
                </p>
                {data.reviews.length ? (
                  data.reviews.map((review) => (
                    <RmpLibraryReviewCard
                      key={review.id}
                      review={review}
                      locale={locale}
                    />
                  ))
                ) : (
                  <EmptyResult>
                    {text(
                      locale,
                      "No saved reviews for this selection",
                      "此筛选下暂无已保存评价",
                    )}
                  </EmptyResult>
                )}
                {(offset > 0 || data.nextOffset !== null) && (
                  <nav
                    className="flex items-center justify-between gap-3 border-t border-border py-4 text-meta text-muted-foreground tabular-nums"
                    aria-label={text(locale, "Review pages", "评价分页")}
                  >
                    {offset > 0 ? (
                      <Button variant="ghost" asChild>
                        <Link
                          href={link(course, Math.max(0, offset - pageSize))}
                          onNavigate={showReviews}
                        >
                          <Iconify iconify="lucide:chevron-left" />
                          {text(locale, "Previous", "上一页")}
                        </Link>
                      </Button>
                    ) : (
                      <span />
                    )}
                    <span>
                      {Math.floor(offset / pageSize) + 1} /{" "}
                      {Math.max(1, Math.ceil(data.total / pageSize))}
                    </span>
                    {data.nextOffset !== null ? (
                      <Button variant="ghost" asChild>
                        <Link
                          href={link(course, data.nextOffset)}
                          onNavigate={showReviews}
                        >
                          {text(locale, "Next", "下一页")}
                          <Iconify iconify="lucide:chevron-right" />
                        </Link>
                      </Button>
                    ) : (
                      <span />
                    )}
                  </nav>
                )}
                {data.supplements?.length ? (
                  <details className="mt-4 border-t border-border py-4 text-control">
                    <summary className="cursor-pointer [color:#875c23]">
                      {text(
                        locale,
                        "Unverified historical supplements",
                        "未核验的历史补充",
                      )}{" "}
                      · {data.supplements.length}
                    </summary>
                    <p className="text-muted-foreground">
                      {text(
                        locale,
                        "Possible duplicates; excluded from review counts and averages.",
                        "重复关系待核实，不计入评价数量和均分。",
                      )}
                    </p>
                    {data.supplements.map((item) => (
                      <article
                        key={item.key}
                        className="mt-3 border-l-2 border-[#e3be65] pl-3"
                      >
                        <div className="course-credits preview-summary-label helper-text flex flex-wrap items-center gap-[7px_12px] text-meta text-muted-foreground">
                          <strong className="text-meta text-foreground">
                            {item.course ||
                              text(locale, "Course unspecified", "未注明课程")}
                          </strong>
                          <time>{item.date}</time>
                        </div>
                        <div className="course-credits preview-summary-label helper-text mt-3 flex flex-wrap items-center gap-[7px_14px] text-meta text-muted-foreground">
                          <span className="rounded-[4px] p-[3px_6px] [background:var(--subtle-surface)]">
                            {text(locale, "Recorded quality", "记录评分")}{" "}
                            {rating(item.quality)}
                          </span>
                          <span className="rounded-[4px] p-[3px_6px] [background:var(--subtle-surface)]">
                            {text(locale, "Difficulty", "难度")}{" "}
                            {rating(item.difficulty)}
                          </span>
                        </div>
                        <p className="m-[12px_0] text-meta leading-[1.85] wrap-anywhere whitespace-pre-wrap">
                          {item.comment}
                        </p>
                      </article>
                    ))}
                  </details>
                ) : null}
              </section>
            </div>
          </>
        )}
      </AppShell>
      <AppFooter />
    </>
  );
}

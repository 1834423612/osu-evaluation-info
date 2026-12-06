"use client";
import { useEffect, useRef, useState } from "react";
import { Iconify } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { debugFetch } from "@/lib/debug/services";
import { REVIEW_PAGE_SIZE, reviewPagination } from "@/lib/rmp/pagination";
import { text, type Locale } from "@/lib/i18n";
import type { RmpInstructor } from "@/lib/rmp/types";
import { CourseReviewEntry } from "./course-review-entry";

export function CourseReviewReader({
  instructor,
  locale,
  courseQuery,
  recent,
  since,
}: {
  instructor: RmpInstructor;
  locale: Locale;
  courseQuery: string;
  recent: boolean;
  since: string;
}) {
  const [showAllReviews, setShowAllReviews] = useState(false);
  const [pages, setPages] = useState<Record<number, typeof instructor.reviews>>(
    {},
  );
  const [pageTotal, setPageTotal] = useState<number | null>(null);
  const total =
    pageTotal ??
    (recent ? instructor.recentReviewCount : instructor.reviewCount);
  const [pageIndex, setPageIndex] = useState(0);
  const through = new Date().toISOString().slice(0, 10);
  const reviews = showAllReviews
    ? (pages[pageIndex] ?? [])
    : recent
      ? instructor.reviews.filter(
          (review) =>
            review.date && review.date >= since && review.date <= through,
        )
      : instructor.reviews;
  const [loadingPage, setLoadingPage] = useState(false);
  const [pageError, setPageError] = useState(false);
  const reviewViewportRef = useRef<HTMLDivElement>(null);
  const pageRequest = useRef<AbortController | null>(null);
  useEffect(() => () => pageRequest.current?.abort(), []);
  const { pageCount, reachableCount } = reviewPagination(total);
  async function loadPage(targetPage: number) {
    if (loadingPage || targetPage < 0 || targetPage >= pageCount) return;
    setPageIndex(targetPage);
    reviewViewportRef.current?.scrollTo({ top: 0 });
    setPageError(false);
    if (pages[targetPage]) return;
    const controller = new AbortController();
    pageRequest.current = controller;
    setLoadingPage(true);
    try {
      const params = new URLSearchParams(courseQuery);
      if (recent) params.set("period", "recent");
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
      setPageTotal(page.total);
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
    <section data-rmp-review-content>
      {total > 0 ? (
        <div className="mt-4.5">
          <div className="we-reviews-heading">
            <h3>
              {text(locale, "Review content", "评论内容")}
              <span>{total}</span>
            </h3>
            <small>{text(locale, "Newest first", "最新在前")}</small>
          </div>
          <div
            className="we-review-list max-h-[min(52dvh,30rem)] min-w-0 [scrollbar-width:thin] overflow-y-auto pr-1 focus-visible:outline-2 focus-visible:outline-ring"
            data-rmp-review-viewport="true"
            ref={reviewViewportRef}
            tabIndex={0}
            aria-label={text(
              locale,
              "Scrollable instructor reviews",
              "可滚动的教师评论",
            )}
          >
            {reviews.map((review) => (
              <CourseReviewEntry
                key={review.id}
                review={review}
                since={since}
                locale={locale}
              />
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
          {!showAllReviews && total > reviews.length ? (
            <Button
              variant="outline"
              size="sm"
              className="we-button mt-2"
              type="button"
              data-analytics-action="rmp_reviews_expand"
              onClick={() => {
                setShowAllReviews(true);
                void loadPage(0);
              }}
            >
              {text(
                locale,
                reachableCount < total
                  ? `Browse ${reachableCount} ${reachableCount === 1 ? "review" : "reviews"}`
                  : `View all ${total} ${total === 1 ? "review" : "reviews"}`,
                reachableCount < total
                  ? `浏览 ${reachableCount} 条评论`
                  : `查看全部 ${total} 条评论`,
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
              className="we-button mt-2"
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
                      variant={slot.page === pageIndex ? "secondary" : "ghost"}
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
                `Showing ${pageIndex * REVIEW_PAGE_SIZE + 1}–${pageIndex * REVIEW_PAGE_SIZE + reviews.length} of ${total} ${total === 1 ? "review" : "reviews"}`,
                `显示第 ${pageIndex * REVIEW_PAGE_SIZE + 1}–${pageIndex * REVIEW_PAGE_SIZE + reviews.length} 条，共 ${total} 条评论`,
              )}
            </p>
          ) : null}
          {showAllReviews && reachableCount < total ? (
            <p className="m-[10px_0] text-meta leading-[1.7] text-muted-foreground">
              {text(
                locale,
                `The first ${reachableCount} ${reachableCount === 1 ? "review" : "reviews"} are available here. Open the RMP profile for older reviews.`,
                `这里可浏览前 ${reachableCount} 条评论，更早的评论可打开 RMP 教师页面查看。`,
              )}
            </p>
          ) : null}
        </div>
      ) : (
        <p className="my-3 text-meta text-muted-foreground">
          {text(
            locale,
            "No reviews in this date range.",
            "此时间范围暂无评论。",
          )}
        </p>
      )}
    </section>
  );
}

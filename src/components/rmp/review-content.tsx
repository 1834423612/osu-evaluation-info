"use client";
import { ratingPaint } from "@/lib/evaluations/rating-palette";
import { Community } from "@/components/community/community";
import { cn } from "@/lib/utils";
import { Iconify } from "@/components/ui/icons";
import { TranslateText } from "@/components/translation/translate-text";
import { text, type Locale } from "@/lib/i18n";
import type { RmpReview } from "@/lib/rmp/types";
import { rmpReviewFact, rmpTextbookFact } from "@/lib/rmp/review-facts";
import { RmpFeedbackTag } from "./feedback-tag";
export function RmpReviewContent({
  review,
  locale,
  commentClassName,
}: {
  review: RmpReview;
  locale: Locale;
  commentClassName?: string;
}) {
  const yesNo = (value: boolean | null) =>
    typeof value !== "boolean"
      ? null
      : value
        ? text(locale, "Yes", "是")
        : text(locale, "No", "否");
  const facts = [
    [text(locale, "Grade", "课程成绩"), rmpReviewFact(review.grade, locale)],
    [
      text(locale, "Attendance", "出勤要求"),
      rmpReviewFact(review.attendance, locale),
    ],
    [
      text(locale, "Textbook use", "教材使用"),
      rmpTextbookFact(review.textbook, locale),
    ],
    [text(locale, "Online course", "线上课程"), yesNo(review.online)],
    [text(locale, "For credit", "计学分"), yesNo(review.forCredit)],
  ].filter(
    ([, value]) => value !== null && value !== undefined && value !== "",
  );
  return (
    <div className="min-w-0 wrap-anywhere" data-rmp-review={review.id}>
      <div className="my-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-meta">
        {(
          [
            [text(locale, "Quality", "综合"), review.quality, false],
            [text(locale, "Helpfulness", "帮助度"), review.helpfulness, false],
            [text(locale, "Clarity", "清晰度"), review.clarity, false],
            [text(locale, "Difficulty", "难度"), review.difficulty, true],
          ] as const
        ).map(([label, value, inverse]) =>
          typeof value === "number" ? (
            <span
              style={ratingPaint(inverse ? "difficulty" : "RMP")}
              className="inline-flex items-baseline gap-1 rounded-md bg-[var(--rating-soft)] px-1.5 text-[var(--rating-ink)]"
              key={label}
              data-tone={
                inverse
                  ? value >= 4
                    ? "caution"
                    : value < 2.5
                      ? "positive"
                      : "mixed"
                  : value >= 4
                    ? "positive"
                    : value < 3
                      ? "caution"
                      : "mixed"
              }
            >
              {label}{" "}
              <b className="font-semibold text-[var(--rating-ink)] tabular-nums">
                {value.toFixed(1)}
              </b>
              <small className="-ml-1 text-meta text-muted-foreground">
                /5
              </small>
            </span>
          ) : null,
        )}
        {typeof review.wouldTakeAgain === "boolean" ? (
          <span
            style={ratingPaint("again")}
            className="inline-flex items-baseline gap-1 text-[var(--rating-ink)]"
          >
            {text(locale, "Would take again", "愿意再选")}{" "}
            <b className="font-semibold text-current tabular-nums">
              {yesNo(review.wouldTakeAgain)}
            </b>
          </span>
        ) : null}
      </div>
      {review.comment ? (
        <TranslateText
          text={review.comment}
          locale={locale}
          className={cn(
            "m-0 text-meta leading-[1.7] text-secondary-foreground",
            commentClassName,
          )}
        />
      ) : (
        <p
          className={cn(
            "m-0 text-meta leading-[1.7] text-secondary-foreground",
            commentClassName,
          )}
        >
          {text(locale, "No written comment.", "未填写文字评论。")}
        </p>
      )}
      {review.tags.length ? (
        <ul
          className="filter-match-count m-[8px_0_0] flex flex-wrap gap-[4px_8px] p-0 text-meta text-muted-foreground [list-style:none]"
          aria-label={text(locale, "Review tags", "评论标签")}
        >
          {review.tags.map((tag) => (
            <li key={tag}>
              <RmpFeedbackTag tag={tag} />
            </li>
          ))}
        </ul>
      ) : null}
      {review.teacherReply?.comment ? (
        <blockquote className="mt-4 border-l-2 border-[#69ac98] bg-[#e6f4ec]/65 px-4 py-3 text-meta text-[#195851]">
          <header className="mb-1 flex flex-wrap gap-[4px_10px]">
            <strong>{text(locale, "Teacher response", "教师回复")}</strong>
            {review.teacherReply.date ? (
              <time>{review.teacherReply.date}</time>
            ) : null}
          </header>
          <TranslateText
            text={review.teacherReply.comment}
            locale={locale}
            className={commentClassName}
          />
        </blockquote>
      ) : null}
      <div className="mt-2.5 flex flex-wrap items-start justify-between gap-2.5">
        {facts.length ? (
          <details className="group/rmp-review-details course-credits preview-summary-label helper-text min-w-0 [flex:1_1_140px] text-meta text-muted-foreground">
            <summary
              className="flex min-h-9 w-fit max-w-full cursor-pointer list-none items-center gap-1.5 text-meta font-medium text-muted-foreground hover:text-primary focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden"
              data-rmp-review-details
            >
              <Iconify iconify="lucide:list" size={13} aria-hidden="true" />
              <span>{text(locale, "Review details", "评价详情")}</span>
              <Iconify
                iconify="lucide:chevron-down"
                size={13}
                className="ui-components-rmp-review-content-detailChevron ml-0.5 [flex:0_0_auto] [transition:transform_160ms_ease] group-open/rmp-review-details:[transform:rotate(180deg)]"
                aria-hidden="true"
              />
            </summary>
            <dl className="mt-1 grid grid-cols-[repeat(auto-fit,minmax(min(100%,7rem),1fr))] gap-x-3 gap-y-2 border-l-2 border-border py-1 pl-3">
              {facts.map(([label, value]) => (
                <div key={label}>
                  <dt className="mb-0.5">{label}</dt>
                  <dd className="m-0 text-foreground">{value}</dd>
                </div>
              ))}
            </dl>
          </details>
        ) : null}
        <Community
          compact
          target={{
            kind: "rmp-review",
            id: review.id,
            label: "RMP #" + review.id,
          }}
          official={{ up: review.thumbsUp, down: review.thumbsDown }}
        />
      </div>
    </div>
  );
}

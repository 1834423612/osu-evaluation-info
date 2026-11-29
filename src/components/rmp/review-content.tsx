"use client";
import { cn } from "@/lib/utils";
import { Iconify } from "@/components/ui/icons";
import { TranslateText } from "@/components/translation/translate-text";
import { text, type Locale } from "@/lib/i18n";
import type { RmpReview } from "@/lib/rmp/types";
import { rmpReviewFact, rmpTextbookFact } from "@/lib/rmp/review-facts";
import { rmpTagTone } from "@/lib/rmp/insights";
/** Source-only feedback: these are counts, never vote controls. */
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
      <div className="m-[8px_0_10px] flex flex-wrap items-center gap-[5px_7px] text-meta">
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
              className="rounded-[4px] p-[3px_6px] leading-[1.5] text-secondary-foreground [border:1px_solid_var(--line)] [&[data-tone='caution']]:[border-color:var(--accent-border)] [&[data-tone='caution']]:text-accent-foreground [&[data-tone='caution']]:[background:var(--accent-selection)] [&[data-tone='positive']]:[border-color:color-mix(in_srgb,_#418b67_22%,_var(--line))] [&[data-tone='positive']]:[color:#327454] [&[data-tone='positive']]:[background:color-mix(in_srgb,_#418b67_7%,_var(--surface))]"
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
              {label} <b className="tabular-nums">{value.toFixed(1)}</b>
              <small className="ml-[1px] text-muted-foreground">/5</small>
            </span>
          ) : null,
        )}
        {typeof review.wouldTakeAgain === "boolean" ? (
          <span className="rounded-[4px] p-[3px_6px] leading-[1.5] text-secondary-foreground [border:1px_solid_var(--line)]">
            {text(locale, "Would take again", "愿意再选")}{" "}
            <b className="tabular-nums">{yesNo(review.wouldTakeAgain)}</b>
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
            <li
              className="rounded-[3px] p-[2px_5px] [background:var(--subtle-surface)]"
              key={tag}
              data-tone={rmpTagTone(tag)}
            >
              {tag}
            </li>
          ))}
        </ul>
      ) : null}
      {review.teacherReply?.comment ? (
        <blockquote className="filter-match-count m-[10px_0_0] p-[8px_10px] text-meta leading-[1.6] text-muted-foreground [background:var(--subtle-surface)] [border-left:2px_solid_var(--line)]">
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
              className="flex min-h-8 w-[fit-content] max-w-full cursor-pointer items-center gap-[7px] rounded-[5px] p-[5px_9px] text-meta leading-[1.6] font-semibold text-secondary-foreground [background:var(--subtle-surface)] [border:1px_solid_var(--line)] [list-style:none] hover:[border-color:var(--ring)] hover:text-primary focus-visible:[outline:2px_solid_var(--ring)] focus-visible:outline-offset-[3px] [&::-webkit-details-marker]:hidden"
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
            <dl className="m-[9px_0_0] grid grid-cols-[repeat(auto-fit,_minmax(110px,_1fr))] gap-[7px_12px] rounded-[5px] p-2.5 [background:var(--subtle-surface)] [border:1px_solid_var(--line)]">
              {facts.map(([label, value]) => (
                <div key={label}>
                  <dt className="mb-0.5">{label}</dt>
                  <dd className="m-0 text-foreground">{value}</dd>
                </div>
              ))}
            </dl>
          </details>
        ) : null}
        <div
          className="filter-match-count ml-auto flex min-h-8 [flex:0_0_auto] items-center gap-3 text-meta text-muted-foreground tabular-nums"
          role="group"
          aria-label={text(
            locale,
            "Feedback recorded on RMP (read only)",
            "RMP 原站反馈（只读）",
          )}
          title={text(
            locale,
            "RMP counts · Read only",
            "RMP 原站数量 · 仅展示",
          )}
        >
          <span
            className="inline-flex items-center gap-1 leading-[1.7]"
            role="img"
            aria-label={text(
              locale,
              `Thumbs up: ${review.thumbsUp ?? "unknown"}`,
              `赞同：${review.thumbsUp ?? "未知"}`,
            )}
          >
            <Iconify iconify="lucide:thumbs-up" size={13} aria-hidden="true" />
            {review.thumbsUp ?? "—"}
          </span>
          <span
            className="inline-flex items-center gap-1 leading-[1.7]"
            role="img"
            aria-label={text(
              locale,
              `Thumbs down: ${review.thumbsDown ?? "unknown"}`,
              `不赞同：${review.thumbsDown ?? "未知"}`,
            )}
          >
            <Iconify
              iconify="lucide:thumbs-down"
              size={13}
              aria-hidden="true"
            />
            {review.thumbsDown ?? "—"}
          </span>
        </div>
      </div>
    </div>
  );
}

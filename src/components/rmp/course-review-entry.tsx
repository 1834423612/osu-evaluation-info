"use client";
import { ratingPaint } from "@/lib/evaluations/rating-palette";
import { Community } from "@/components/community/community";
import { useId, useState } from "react";
import { Iconify } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { TranslateText } from "@/components/translation/translate-text";
import { text, type Locale } from "@/lib/i18n";
import type { RmpReview } from "@/lib/rmp/types";
import { RmpFeedbackTag } from "./feedback-tag";
import { rmpReviewFact, rmpTextbookFact } from "@/lib/rmp/review-facts";

export function CourseReviewEntry({
  review,
  since,
  locale,
}: {
  review: RmpReview;
  since: string;
  locale: Locale;
}) {
  const t = (zh: string, en: string) => text(locale, en, zh);
  const missing = t("未提供", "Not provided");
  const tagsId = useId();
  const [allTags, setAllTags] = useState(false);
  const tags = [
    ...new Set(review.tags.map((tag) => tag.trim()).filter(Boolean)),
  ];
  const dateMatch = review.date?.slice(0, 10);
  const dateLabel =
    dateMatch?.replaceAll("-", ".") || t("日期未提供", "Date not provided");
  const number = (value: number | null) =>
    value != null && Number.isFinite(value) ? value.toFixed(1) : missing;
  const yesNo = (value: boolean | null) =>
    value == null ? missing : value ? t("是", "Yes") : t("否", "No");
  const facts = [
    [t("课程成绩", "Grade"), rmpReviewFact(review.grade, locale) ?? missing],
    [
      t("出勤要求", "Attendance"),
      rmpReviewFact(review.attendance, locale) ?? missing,
    ],
    [
      t("教材使用", "Textbook use"),
      rmpTextbookFact(review.textbook, locale) ?? missing,
    ],
    [t("线上课程", "Online course"), yesNo(review.online)],
    [t("计学分", "For credit"), yesNo(review.forCredit)],
  ];
  return (
    <article
      data-rmp-review={review.id}
      className="we-review"
      aria-label={t(`${dateLabel}的学生评论`, `Student review · ${dateLabel}`)}
    >
      <header className="we-review-header">
        <time className="we-review-date" dateTime={dateMatch}>
          {dateLabel}
        </time>
        {review.date && review.date < since && (
          <small className="we-quiet">{t("较早评论", "Older review")}</small>
        )}
        <div
          className="we-review-scores"
          aria-label={t("该条评论的评分", "Scores for this review")}
        >
          {(
            [
              [t("教学", "Quality"), review.quality, "lucide:star", "quality"],
              [
                t("难度", "Difficulty"),
                review.difficulty,
                "lucide:gauge",
                "difficulty",
              ],
            ] as const
          ).map(([label, value, icon, kind]) => (
            <span
              style={ratingPaint(
                kind === "quality" ? "RMP" : "difficulty",
                typeof value === "number" && Number.isFinite(value),
              )}
              className="we-review-score"
              data-kind={kind}
              key={kind}
            >
              <Iconify iconify={icon} size={13} aria-hidden="true" />
              <span>{label}</span>
              <strong>{number(value)}</strong>
              {typeof value === "number" && Number.isFinite(value) && (
                <small>/ 5</small>
              )}
            </span>
          ))}
        </div>
      </header>
      <div
        className="we-review-visible-facts"
        aria-label={t("更多评分", "Additional ratings")}
      >
        {(
          [
            [t("帮助度", "Helpfulness"), review.helpfulness],
            [t("清晰度", "Clarity"), review.clarity],
          ] as const
        ).map(([label, value]) => (
          <span key={label}>
            {label}
            <strong
              style={ratingPaint(
                "RMP",
                typeof value === "number" && Number.isFinite(value),
              )}
            >
              {number(value)}
            </strong>
            {typeof value === "number" && Number.isFinite(value) && (
              <small>/ 5</small>
            )}
          </span>
        ))}
        <span>
          {t("愿意再选", "Would take again")}
          <strong
            style={ratingPaint(
              review.wouldTakeAgain ? "again" : "caution",
              typeof review.wouldTakeAgain === "boolean",
            )}
            data-answer={
              typeof review.wouldTakeAgain !== "boolean"
                ? "unknown"
                : review.wouldTakeAgain
                  ? "yes"
                  : "no"
            }
          >
            {yesNo(review.wouldTakeAgain)}
          </strong>
        </span>
      </div>

      <div className="we-review-host-translation">
        {review.comment.trim() ? (
          <TranslateText
            text={review.comment}
            locale={locale}
            className="we-review-body"
          />
        ) : (
          <p className="we-review-body">
            {t("未填写文字评论。", "No written comment.")}
          </p>
        )}
      </div>
      {tags.length > 0 && (
        <div className="we-review-tagline">
          <ul
            id={tagsId}
            className="m-0 flex list-none flex-wrap items-center gap-1.5 p-0"
            aria-label={t("原文评论标签", "Original review tags")}
          >
            {(allTags ? tags : tags.slice(0, 3)).map((tag) => (
              <li key={tag}>
                <RmpFeedbackTag tag={tag} />
              </li>
            ))}
          </ul>
          {tags.length > 3 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="we-review-link we-review-tag-toggle"
              aria-expanded={allTags}
              aria-controls={tagsId}
              onClick={() => setAllTags(!allTags)}
            >
              {allTags ? t("收起", "Fewer tags") : `+${tags.length - 3}`}
            </Button>
          )}
        </div>
      )}

      <div className="we-review-footer">
        <details className="we-review-details">
          <summary data-rmp-review-details>
            <Iconify
              iconify="lucide:chevron-right"
              size={13}
              className="we-review-chevron"
            />
            {t("课程背景", "Course context")}
          </summary>
          <dl className="we-review-facts">
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </details>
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
      {review.teacherReply?.comment?.trim() && (
        <details className="we-review-reply">
          <summary>
            <Iconify
              iconify="lucide:chevron-right"
              size={13}
              className="we-review-chevron"
            />
            {t("教师回复", "Instructor response")}
          </summary>
          <blockquote>
            {review.teacherReply.date && (
              <time>{review.teacherReply.date.slice(0, 10)}</time>
            )}
            <TranslateText
              text={review.teacherReply.comment}
              locale={locale}
              className="we-review-body"
            />
          </blockquote>
        </details>
      )}
    </article>
  );
}

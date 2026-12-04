"use client";
import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";
import type { RmpLibraryReview, RmpProfile } from "@/lib/rmp/library-types";
import { RmpReviewContent } from "./review-content";
export {
  formatRmpRating as rating,
  formatRmpPercent as percentage,
  profileInitials,
  ratingTone,
} from "@/lib/rmp/display";
export function RmpIdentityBadge({
  profile,
  locale,
}: {
  profile: Pick<RmpProfile, "username">;
  locale: Locale;
}) {
  return (
    <span
      className={
        profile.username
          ? "inline-flex items-center gap-1 rounded-[4px] p-[3px_6px] text-meta leading-[1.4] font-medium [color:#3a6a4e] [background:#edf5ef]"
          : "inline-flex items-center gap-1 rounded-[4px] p-[3px_6px] text-meta leading-[1.4] font-medium [color:#8a5b20] [background:#fff2d8]"
      }
    >
      {profile.username ? (
        <Iconify iconify="lucide:badge-check" size={12} />
      ) : (
        <Iconify iconify="lucide:alert-triangle" size={12} />
      )}{" "}
      {profile.username
        ? text(locale, "Identity verified", "身份已确认")
        : text(locale, "Identity unconfirmed", "身份待确认")}
    </span>
  );
}
export function RmpProfileSource({
  profile,
  locale,
}: {
  profile: RmpProfile;
  locale: Locale;
}) {
  return (
    <div className="course-credits preview-summary-label helper-text mt-3.5 flex flex-wrap items-center gap-[8px_14px] text-meta text-muted-foreground [&_a]:flex [&_a]:items-center [&_a]:gap-1 [&_a]:[color:#446e60]">
      <a
        href={`https://www.ratemyprofessors.com/professor/${profile.id}`}
        target="_blank"
        rel="noreferrer"
      >
        RMP #{profile.id}
        <Iconify iconify="lucide:external-link" size={12} />
      </a>
      <span>
        {text(locale, "Synced", "同步于")}{" "}
        {new Date(profile.updatedAt).toLocaleString(
          locale === "zh" ? "zh-CN" : "en-US",
          { dateStyle: "medium", timeStyle: "short" },
        )}
      </span>
      {!profile.active ? (
        <span className="inline-flex items-center gap-1 rounded-[4px] p-[3px_6px] text-meta leading-[1.4] font-medium [color:#8a5b20] [background:#fff2d8]">
          {text(locale, "Source profile archived", "原站档案已归档")}
        </span>
      ) : null}
    </div>
  );
}
export function RmpLibraryReviewCard({
  review,
  locale,
  compact = false,
}: {
  review: RmpLibraryReview;
  locale: Locale;
  compact?: boolean;
}) {
  return (
    <article
      className={
        compact
          ? "mt-3 border-t border-border pt-3"
          : "mt-3 rounded-[10px] bg-card p-4 [border:1px_solid_var(--line)]"
      }
      data-library-review={review.id}
    >
      <div className="course-credits preview-summary-label helper-text flex flex-wrap items-center gap-[7px_12px] text-meta text-muted-foreground [&_strong]:text-meta [&_strong]:text-foreground">
        <strong>
          {review.course || text(locale, "Course unspecified", "未注明课程")}
        </strong>
        <time>{review.date ?? text(locale, "Date unknown", "日期未知")}</time>
        {!review.active ? (
          <span className="inline-flex items-center gap-1 rounded-[4px] p-[3px_6px] text-meta leading-[1.4] font-medium [color:#8a5b20] [background:#fff2d8]">
            {text(locale, "Archived source review", "原站已移除 · 留存")}
          </span>
        ) : null}
      </div>
      <RmpReviewContent review={review} locale={locale} />
    </article>
  );
}

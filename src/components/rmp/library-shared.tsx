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
      data-rmp-link={profile.username ? "linked" : "unlinked"}
      title={
        profile.username
          ? text(
              locale,
              "This RMP profile is linked to OSU username ",
              "此 RMP 档案关联的 OSU 用户名为 ",
            ) + profile.username
          : text(
              locale,
              "No OSU username is linked to this RMP profile.",
              "此 RMP 档案尚未关联 OSU 用户名。",
            )
      }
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
        ? text(locale, "RMP profile linked", "RMP 档案已关联")
        : text(locale, "RMP profile unlinked", "RMP 档案未关联")}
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
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-meta text-muted-foreground [&_a]:inline-flex [&_a]:min-h-8 [&_a]:items-center [&_a]:gap-1 [&_a]:font-medium [&_a]:text-[#195e53] [&_a]:hover:underline">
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
          : "border-t border-border py-5"
      }
      data-library-review={review.id}
    >
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-meta wrap-anywhere text-muted-foreground">
        <strong
          className={
            compact
              ? "text-meta text-foreground"
              : "text-card-title font-semibold text-[#15564f]"
          }
        >
          {review.course || text(locale, "Course unspecified", "未注明课程")}
        </strong>
        <time dateTime={review.date ?? undefined}>
          {review.date ?? text(locale, "Date unknown", "日期未知")}
        </time>
        {!review.active ? (
          <span className="inline-flex items-center gap-1 rounded-[4px] p-[3px_6px] text-meta leading-[1.4] font-medium [color:#8a5b20] [background:#fff2d8]">
            {text(locale, "Archived source review", "原站已移除 · 留存")}
          </span>
        ) : null}
      </div>
      <RmpReviewContent
        review={review}
        locale={locale}
        commentClassName={compact ? undefined : "text-body text-foreground"}
      />
    </article>
  );
}

import { ratingPaint } from "@/lib/evaluations/rating-palette";
import { useId, useState } from "react";
import Link from "next/link";
import { Iconify } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { useRmpResource } from "@/hooks/use-rmp-resource";
import { text, type Locale } from "@/lib/i18n";
import { formatRmpRating } from "@/lib/rmp/display";
import type { RmpRosterProfile } from "@/lib/rmp/types";
import type { RmpProfileDetail } from "@/lib/rmp/library-types";
import { RmpLibraryReviewCard } from "./library-shared";

export function ProfileCourseReviews({
  profile,
  locale,
}: {
  profile: RmpRosterProfile;
  locale: Locale;
}) {
  const [selected, setSelected] = useState<string | null | undefined>(
    undefined,
  );
  const readerId = useId();
  const toggle = (value: string | null) =>
    setSelected((current) => (current === value ? undefined : value));
  return (
    <div className="min-w-0">
      {profile.courses.length > 0 && (
        <table
          className="w-full table-fixed border-collapse text-left text-meta tabular-nums"
          data-rmp-profile-courses
        >
          <caption className="mb-1 text-left text-control font-semibold">
            {text(
              locale,
              "Most reviewed RMP course labels",
              "评论最多的 RMP 课程标注",
            )}
          </caption>
          <thead className="border-b border-border text-muted-foreground">
            <tr>
              <th scope="col" className="w-[40%] py-1 font-normal">
                {text(locale, "Course", "课程")}
              </th>
              <th scope="col" className="py-1 text-right font-normal">
                {text(locale, "Saved", "评论数")}
              </th>
              <th scope="col" className="py-1 text-right font-normal">
                {text(locale, "Quality", "教学评价")}
              </th>
              <th scope="col" className="py-1 text-right font-normal">
                {text(locale, "Difficulty", "难度")}
              </th>
            </tr>
          </thead>
          <tbody>
            {profile.courses.map(({ code, count, quality, difficulty }) => (
              <tr key={code} className="border-b border-border/70">
                <th scope="row" className="text-left font-normal">
                  <button
                    type="button"
                    aria-expanded={selected === code}
                    aria-controls={selected === code ? readerId : undefined}
                    onClick={() => toggle(code)}
                    className="inline-flex min-h-10 max-w-full items-center gap-1 rounded-sm pr-1 text-left font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <span className="min-w-0 wrap-anywhere">{code}</span>
                    <Iconify
                      iconify={
                        selected === code
                          ? "lucide:chevron-up"
                          : "lucide:chevron-down"
                      }
                      size={13}
                      className="shrink-0"
                      aria-hidden="true"
                    />
                  </button>
                </th>
                <td className="text-right">{count}</td>
                <td
                  style={ratingPaint("RMP", quality != null)}
                  className="text-right font-semibold text-[var(--rating-ink)]"
                >
                  {formatRmpRating(quality)}
                </td>
                <td
                  style={ratingPaint("difficulty", difficulty != null)}
                  className="text-right font-semibold text-[var(--rating-ink)]"
                >
                  {formatRmpRating(difficulty)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3">
        {profile.courses.length > 0 && (
          <p className="text-meta text-muted-foreground">
            {text(
              locale,
              "Averages use active reviews (out of 5).",
              "均分取自原站仍公开的评论，满分 5 分。",
            )}
          </p>
        )}
        <Button
          type="button"
          size="sm"
          variant="link"
          className="px-0"
          aria-expanded={selected === null}
          aria-controls={selected === null ? readerId : undefined}
          onClick={() => toggle(null)}
        >
          {text(locale, "Recent reviews across courses", "各课程最新评论")}
          <Iconify
            iconify={
              selected === null ? "lucide:chevron-up" : "lucide:chevron-down"
            }
            size={14}
            aria-hidden="true"
          />
        </Button>
      </div>
      {selected !== undefined && (
        <div id={readerId}>
          <ProfileReviewPreview
            key={selected ?? "all"}
            profileId={profile.id}
            course={selected}
            locale={locale}
          />
        </div>
      )}
    </div>
  );
}

function ProfileReviewPreview({
  profileId,
  course,
  locale,
}: {
  profileId: string;
  course: string | null;
  locale: Locale;
}) {
  const params = new URLSearchParams({ preview: "1" });
  if (course !== null) params.set("course", course);
  const { data, loading, error, retry } = useRmpResource<
    Pick<RmpProfileDetail, "reviews" | "total">
  >(`/api/rmp/professors/${profileId}?${params}`);
  return (
    <section
      className="mt-2 rounded-lg bg-muted/50 p-3"
      data-rmp-profile-preview
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h6 className="text-control font-semibold wrap-anywhere">
          {course === null
            ? text(locale, "Latest across all courses", "全部课程最新评论")
            : text(locale, `${course} reviews`, `${course} 评论`)}
        </h6>
        <Link
          prefetch={false}
          target="_blank"
          rel="noopener"
          href={{
            pathname: `/rmp/${profileId}`,
            query: course === null ? {} : { course },
          }}
          className="inline-flex items-center gap-1 text-meta text-primary underline underline-offset-4"
        >
          {data?.total
            ? text(
                locale,
                `View all ${data.total} ${data.total === 1 ? "review" : "reviews"}`,
                `查看全部 ${data.total} 条评论`,
              )
            : text(locale, "View in faculty library", "在教师库查看")}{" "}
          <Iconify
            iconify="lucide:arrow-up-right"
            size={13}
            aria-hidden="true"
          />
        </Link>
      </div>
      {loading ? (
        <p role="status" className="mt-2 text-meta">
          {text(locale, "Loading reviews…", "正在读取评论…")}
        </p>
      ) : error ? (
        <p role="alert" className="mt-2 text-meta">
          {text(locale, "Reviews could not be loaded.", "暂时无法读取评论。")}{" "}
          <Button type="button" size="sm" variant="link" onClick={retry}>
            {text(locale, "Retry", "重试")}
          </Button>
        </p>
      ) : data?.reviews.length ? (
        data.reviews.map((review) => (
          <RmpLibraryReviewCard
            compact
            key={review.id}
            review={review}
            locale={locale}
          />
        ))
      ) : (
        <p className="mt-2 text-meta text-muted-foreground">
          {text(
            locale,
            "No saved reviews for this selection.",
            "此筛选下暂无已保存的评论。",
          )}
        </p>
      )}
    </section>
  );
}

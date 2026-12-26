import { reviewBand } from "@/lib/evaluations/rating-palette";
import { useId, useState } from "react";
import { Iconify } from "@/components/ui/icons";
import { CampusLabel } from "@/components/ui/campus-label";
import { PageHeader } from "@/components/ui/page-header";
import { Community } from "@/components/community/community";
import { text, type Locale } from "@/lib/i18n";
import type { RmpProfile } from "@/lib/rmp/library-types";
import { FacultyMonogram } from "./faculty-art";
import { profileDistribution } from "./faculty-feedback";
import { FacultyScores } from "./faculty-scores";
import { RmpIdentityBadge, RmpProfileSource } from "./library-shared";
import { RmpSaveButton } from "./rmp-save-button";

export function FacultyHeading({
  profile,
  locale,
}: {
  profile: RmpProfile;
  locale: Locale;
}) {
  const [showDistribution, setShowDistribution] = useState(false);
  const chartId = useId();
  const distribution = profileDistribution(profile.distribution);
  return (
    <>
      <div className="relative isolate overflow-hidden rounded-xl bg-[#114b49] px-4 pt-4 pb-2 text-[#fff7e1] sm:p-5 sm:px-6 lg:px-8 lg:py-7">
        <svg
          aria-hidden="true"
          viewBox="0 0 460 242"
          fill="none"
          className="pointer-events-none absolute top-0 left-0 -z-10 h-full max-h-36 max-w-[90%] text-[#8cd5c1]"
          preserveAspectRatio="xMinYMid slice"
        >
          {Array.from({ length: 9 }, (_, i) => (
            <path
              key={i}
              d={`M-120 ${70 + i * 9}Q${i * 8} ${80 + i * 10} ${63 + i * 6} ${15 + i * 11}T${300 + i * 11} -80`}
              stroke="currentColor"
              strokeOpacity=".17"
            />
          ))}
          <path
            d="M23 39q0 9 9 9-9 0-9 9 0-9-9-9 9 0 9-9m99 142q0 7 7 7-7 0-7 7 0-7-7-7 7 0 7-7"
            fill="#ffda91"
          />
        </svg>
        <div className="grid min-w-0 items-center gap-3 sm:gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(29rem,50%)] xl:gap-10">
          <div className="flex min-w-0 items-start gap-3 sm:gap-5">
            <FacultyMonogram name={profile.name} id={profile.id} large />
            <div className="min-w-0 flex-1">
              <PageHeader
                title={profile.name}
                className="mb-0 sm:mb-0 [&_h1]:wrap-anywhere [&_h1]:text-[#fff7e1]"
              />
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-control wrap-anywhere text-[#d2f2e9] [&_svg]:text-current!">
                {profile.department && <span>{profile.department}</span>}
                <CampusLabel value={profile.campuses} locale={locale} />
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-meta wrap-anywhere">
                <RmpIdentityBadge profile={profile} locale={locale} />
                {profile.username && <span>{profile.username}</span>}
                {profile.username &&
                  profile.officialName &&
                  profile.officialName !== profile.name && (
                    <span>{profile.officialName}</span>
                  )}
              </div>
            </div>
          </div>
          <div className="grid min-w-0 items-center gap-1 border-white/20 max-lg:border-t max-lg:pt-3 sm:gap-4 sm:has-[figure]:grid-cols-[minmax(0,1.5fr)_minmax(10rem,1fr)] lg:gap-6">
            <div className="min-w-0">
              <FacultyScores profile={profile} locale={locale} heading />
              <div className="mt-1 flex flex-wrap items-center justify-between gap-x-1 text-meta text-[#c5e9df]">
                <span>
                  {text(
                    locale,
                    `${profile.sourceReviewCount.toLocaleString()} ${profile.sourceReviewCount === 1 ? "review" : "reviews"} on RMP`,
                    `RMP 原站共 ${profile.sourceReviewCount.toLocaleString()} 条评价`,
                  )}
                </span>
                {distribution && (
                  <button
                    type="button"
                    aria-controls={chartId}
                    aria-expanded={showDistribution}
                    className="inline-flex min-h-9 items-center gap-1 text-[#ffdb94] hover:underline focus-visible:outline-white sm:hidden"
                    onClick={() => setShowDistribution(!showDistribution)}
                  >
                    {text(locale, "Rating distribution", "评分分布")}{" "}
                    <Iconify
                      iconify={
                        showDistribution
                          ? "lucide:chevron-up"
                          : "lucide:chevron-down"
                      }
                      size={14}
                    />
                  </button>
                )}
              </div>
            </div>
            {distribution && (
              <figure
                id={chartId}
                className="min-w-0 text-meta tabular-nums max-sm:pb-2 max-sm:data-[collapsed=true]:hidden"
                data-collapsed={!showDistribution}
                data-rmp-distribution
              >
                <figcaption className="mb-1 flex flex-wrap justify-between gap-x-2 font-medium max-sm:justify-end">
                  <span className="max-sm:sr-only">
                    {text(locale, "Rating distribution", "评分分布")}
                  </span>
                  <span className="text-[#c5e9df]">
                    {text(
                      locale,
                      `${distribution.total.toLocaleString()} ratings`,
                      `${distribution.total.toLocaleString()} 条评分`,
                    )}
                  </span>
                </figcaption>
                <ol className="grid grid-cols-[1.6rem_minmax(0,1fr)_minmax(2rem,auto)] gap-x-1.5 gap-y-0.5">
                  {distribution.bins.map(({ score, count }) => (
                    <li
                      key={score}
                      className="col-span-full grid grid-cols-subgrid items-center"
                    >
                      <span className="inline-flex items-center gap-0.5">
                        {score}
                        <Iconify
                          iconify="lucide:star"
                          size={12}
                          fill="currentColor"
                          className="[&_path]:fill-current"
                          style={{ color: reviewBand(score) }}
                        />
                        <span className="sr-only">
                          {text(locale, " out of five, ", " 分，")}
                        </span>
                      </span>
                      <span
                        aria-hidden="true"
                        className="h-1.5 overflow-hidden rounded-full bg-white/15"
                      >
                        <span
                          data-rating-fill={score}
                          className="block h-full rounded-full"
                          style={{
                            backgroundColor: reviewBand(score),
                            width: (count / distribution.total) * 100 + "%",
                          }}
                        />
                      </span>
                      <span className="text-right">
                        {count.toLocaleString()}
                      </span>
                    </li>
                  ))}
                </ol>
              </figure>
            )}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 border-b border-border py-1.5 sm:py-3">
        <div className="flex max-w-full min-w-0 flex-wrap items-center gap-x-1 gap-y-1 sm:gap-x-3">
          <RmpSaveButton profile={profile} compact="mobile" />
          <Community
            target={{
              kind: "rmp-profile",
              id: profile.id,
              label: profile.name,
            }}
          />
        </div>
        <RmpProfileSource profile={profile} locale={locale} />
      </div>
      <p
        className="mt-2 flex items-start gap-1.5 text-meta text-muted-foreground data-[tone=warning]:text-warning"
        data-tone={profile.username ? "neutral" : "warning"}
      >
        <Iconify
          iconify={profile.username ? "lucide:info" : "lucide:alert-triangle"}
          size={15}
          className="mt-0.5 shrink-0"
        />
        {profile.username
          ? text(
              locale,
              "RMP student reviews · Course labels are not official teaching records.",
              "RMP 学生评价 · 课程代码不代表官方任课证明。",
            )
          : text(
              locale,
              "No OSU username linked · Profile and course labels come from RMP.",
              "未关联 OSU 用户名 · 档案及课程标注来自 RMP。",
            )}
      </p>
    </>
  );
}

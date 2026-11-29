"use client";
import { RmpSaveButton } from "./rmp-save-button";
import { ChoiceSelect } from "@/components/ui/choice-select";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Iconify } from "@/components/ui/icons";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { EmptyResult } from "@/components/brand/empty-result";
import { usePreferences } from "@/hooks/use-preferences";
import { useRmpResource } from "@/hooks/use-rmp-resource";
import { text } from "@/lib/i18n";
import type { RmpProfileDetail } from "@/lib/rmp/library-types";
import {
  RmpIdentityBadge,
  profileInitials,
  ratingTone,
  RmpProfileSource,
  RmpLibraryReviewCard,
  rating,
  percentage,
} from "./library-shared";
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
  return (
    <>
      <AppHeader active="rmp" />
      <main
        id="main-content"
        tabIndex={-1}
        className="saved-shell explorer-shell page-shell mx-auto w-full max-w-[1480px] flex-1 px-8 pt-9 pb-16 max-sm:px-4 max-sm:pt-6"
      >
        <Link
          href="/rmp"
          className="mb-5.5 inline-flex items-center gap-1.5 text-meta [color:#446e60]"
        >
          <Iconify iconify="lucide:arrow-left" size={14} />
          {text(locale, "RMP faculty library", "RMP 教师库")}
        </Link>
        {loading ? (
          <p role="status">
            {text(locale, "Loading reviews…", "正在读取评价…")}
          </p>
        ) : error ? (
          <p role="alert">
            {text(locale, "Profile unavailable.", "档案暂不可用。")}{" "}
            <button onClick={retry}>{text(locale, "Retry", "重试")}</button>
          </p>
        ) : null}
        {data && profile ? (
          <>
            <header className="flex items-center justify-between gap-6 rounded-[13px] bg-card p-6 [border:1px_solid_var(--line)] max-[900px]:flex-col max-[900px]:items-start max-[900px]:gap-4.5 max-[650px]:p-[17px]">
              <div className="flex min-w-0 items-start gap-3.5 max-[650px]:gap-2.5">
                <span
                  className="mt-1 grid h-13.5 w-13.5 [flex:0_0_auto] [place-items:center] rounded-full bg-accent text-card-title font-semibold text-accent-foreground [border:1px_solid_var(--accent-border)] max-[650px]:h-10 max-[650px]:w-10 max-[650px]:text-control"
                  aria-hidden="true"
                >
                  {profileInitials(profile.name)}
                </span>
                <div className="min-w-0">
                  <span className="flex flex-wrap items-center gap-[7px] text-meta font-semibold tracking-[0.04em] text-accent-foreground">
                    {profile.campuses.join(" / ")} · {profile.department}
                  </span>
                  <h1 className="m-[10px_0] text-page-title leading-[1.3] font-bold wrap-anywhere max-[650px]:text-page-title">
                    {profile.name}
                  </h1>
                  <div className="course-credits preview-summary-label helper-text flex flex-wrap items-center gap-2 text-meta text-muted-foreground">
                    <RmpIdentityBadge profile={profile} locale={locale} />
                    {profile.username ? (
                      <span className="wrap-anywhere">
                        {profile.officialName &&
                        profile.officialName !== profile.name
                          ? `${profile.officialName} · `
                          : ""}
                        {profile.username}
                      </span>
                    ) : null}
                  </div>
                  <RmpProfileSource profile={profile} locale={locale} />
                  <div className="mt-3">
                    <RmpSaveButton profile={profile} />
                  </div>
                </div>
              </div>
              <div className="grid min-w-0 grid-cols-[repeat(3,_minmax(0,_1fr))] gap-5 rounded-[9px] p-[15px_18px] [background:var(--subtle-surface)] [border:1px_solid_var(--line)] max-[900px]:gap-7 max-[650px]:w-full max-[650px]:min-w-0 max-[650px]:gap-3 max-[650px]:p-3">
                <div
                  className="group/rmp-profile-score grid gap-1.5"
                  data-tone={ratingTone(profile.quality)}
                >
                  <span className="text-meta text-muted-foreground">
                    {text(locale, "RMP overall", "RMP 原站均分")}
                  </span>
                  <b className="text-section-title font-semibold tabular-nums group-data-[tone=caution]/rmp-profile-score:text-accent-foreground group-data-[tone=positive]/rmp-profile-score:[color:#327454] max-[650px]:text-section-title">
                    {rating(profile.quality)}
                    <small className="text-meta text-muted-foreground">
                      /5
                    </small>
                  </b>
                </div>
                <div
                  className="group/rmp-profile-score grid gap-1.5"
                  data-tone={ratingTone(profile.difficulty, true)}
                >
                  <span className="text-meta text-muted-foreground">
                    {text(locale, "Difficulty", "难度")}
                  </span>
                  <b className="text-section-title font-semibold tabular-nums group-data-[tone=caution]/rmp-profile-score:text-accent-foreground group-data-[tone=positive]/rmp-profile-score:[color:#327454] max-[650px]:text-section-title">
                    {rating(profile.difficulty)}
                    <small className="text-meta text-muted-foreground">
                      /5
                    </small>
                  </b>
                </div>
                <div className="group/rmp-profile-score grid gap-1.5">
                  <span className="text-meta text-muted-foreground">
                    {text(locale, "Would take again", "愿意再选")}
                  </span>
                  <b className="text-section-title font-semibold tabular-nums group-data-[tone=caution]/rmp-profile-score:text-accent-foreground group-data-[tone=positive]/rmp-profile-score:[color:#327454] max-[650px]:text-section-title">
                    {percentage(profile.wouldTakeAgain)}
                  </b>
                </div>
              </div>
            </header>
            <p
              className="m-[14px_0_18px] block rounded-[7px] p-[10px_13px] text-meta leading-[1.7] [color:#7b6131] [background:#fffaf0] [border:1px_solid_#e8d8af] max-[650px]:text-meta [&[data-tone='neutral']]:border-border [&[data-tone='neutral']]:text-muted-foreground [&[data-tone='neutral']]:[background:var(--subtle-surface)]"
              data-tone={profile.username ? "neutral" : "warning"}
            >
              {profile.username
                ? text(
                    locale,
                    "RMP student reviews · Course labels are not official teaching records.",
                    "RMP 学生评价 · 课程代码不代表官方任课证明。",
                  )
                : text(
                    locale,
                    "Identity unconfirmed · Profile and course labels come from RMP.",
                    "身份待确认 · 档案及课程标注来自 RMP。",
                  )}
            </p>
            <div className="grid grid-cols-[220px_minmax(0,_1fr)] gap-7.5 max-[900px]:grid-cols-[190px_minmax(0,_1fr)] max-[900px]:gap-5 max-[650px]:grid-cols-[1fr] max-[650px]:gap-5">
              <aside className="sticky top-22 max-h-[calc(100dvh_-_112px)] [scrollbar-width:thin] self-start overflow-y-auto rounded-[10px] bg-card p-[15px] [border:1px_solid_var(--line)] max-[650px]:static max-[650px]:flex max-[650px]:max-h-[none] max-[650px]:flex-wrap max-[650px]:gap-[5px] max-[650px]:overflow-visible max-[650px]:p-3">
                <h2 className="m-[0_0_15px] flex items-center gap-[7px] text-section-title font-semibold max-[650px]:m-[0_0_6px] max-[650px]:[flex-basis:100%]">
                  <Iconify
                    iconify="lucide:book-open"
                    size={14}
                    aria-hidden="true"
                  />
                  {text(locale, "Courses reviewed", "有评价的课程")}{" "}
                  <small className="text-meta font-normal text-muted-foreground">
                    {data.courses.length}
                  </small>
                </h2>
                <ChoiceSelect
                  className="hidden max-[650px]:block max-[650px]:w-full max-[650px]:min-w-0 max-[650px]:rounded-[6px] max-[650px]:bg-card max-[650px]:p-[9px] max-[650px]:text-meta max-[650px]:text-foreground max-[650px]:[border:1px_solid_var(--line)]"
                  aria-label={text(locale, "Courses reviewed", "有评价的课程")}
                  value={course === null ? "all" : `course:${course}`}
                  onValueChange={(value) =>
                    router.push(
                      link(
                        value === "all" ? null : value.slice("course:".length),
                      ),
                    )
                  }
                >
                  <option value="all">
                    {text(locale, "All courses", "全部课程")} ·{" "}
                    {profile.storedReviewCount}
                  </option>
                  {data.courses.map((item) => (
                    <option key={item.code} value={`course:${item.code}`}>
                      {item.code ||
                        text(locale, "Course unspecified", "未注明课程")}{" "}
                      · {item.count}
                    </option>
                  ))}
                </ChoiceSelect>
                <Link
                  className="flex items-center justify-between gap-2 rounded-[5px] p-[9px_10px] text-meta wrap-anywhere max-[650px]:hidden [&[aria-current='page']]:font-semibold [&[aria-current='page']]:[color:#315f4c] [&[aria-current='page']]:[background:#edf5ef] max-[650px]:[&[aria-current='page']]:[border-color:#bfd5c7]"
                  href={link(null)}
                  aria-current={course === null ? "page" : undefined}
                >
                  {text(locale, "All courses", "全部课程")}
                  <span className="last:shrink-0 last:text-meta last:text-muted-foreground">
                    {profile.storedReviewCount}
                  </span>
                </Link>
                {data.courses.map((item) => (
                  <Link
                    className="flex items-center justify-between gap-2 rounded-[5px] p-[9px_10px] text-meta wrap-anywhere max-[650px]:hidden [&[aria-current='page']]:font-semibold [&[aria-current='page']]:[color:#315f4c] [&[aria-current='page']]:[background:#edf5ef] max-[650px]:[&[aria-current='page']]:[border-color:#bfd5c7]"
                    key={item.code}
                    href={link(item.code)}
                    aria-current={course === item.code ? "page" : undefined}
                  >
                    <span className="last:shrink-0 last:text-meta last:text-muted-foreground">
                      {item.code ||
                        text(locale, "Course unspecified", "未注明课程")}
                    </span>
                    <span className="last:shrink-0 last:text-meta last:text-muted-foreground">
                      {item.count}
                    </span>
                  </Link>
                ))}
              </aside>
              <section
                className="min-w-0"
                aria-label={text(locale, "Student reviews", "学生评价")}
              >
                <div className="ui-components-rmp-library-toolbar mt-0 mb-5 flex flex-wrap items-center justify-between gap-3 text-control text-muted-foreground">
                  <h2 className="m-0 text-section-title text-foreground">
                    <Iconify
                      iconify="lucide:message-square"
                      size={15}
                      aria-hidden="true"
                    />
                    {course === null
                      ? text(locale, "All reviews", "全部评价")
                      : course ||
                        text(locale, "Course unspecified", "未注明课程")}{" "}
                    <small>{data.total}</small>
                  </h2>
                  <button
                    className="inline-flex min-h-10 items-center gap-2 rounded-md border border-border bg-card px-3 text-control"
                    onClick={retry}
                  >
                    <Iconify iconify="lucide:refresh-cw" size={13} />
                    {text(locale, "Reload", "重新读取")}
                  </button>
                </div>
                <p className="course-credits preview-summary-label helper-text text-meta leading-[1.7] text-muted-foreground">
                  {text(
                    locale,
                    `${profile.sourceReviewCount} reported by RMP · ${profile.storedReviewCount} saved · ${profile.archivedReviewCount} archived`,
                    `原站 ${profile.sourceReviewCount} 条 · 已保存 ${profile.storedReviewCount} 条 · 其中归档 ${profile.archivedReviewCount} 条`,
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
                <nav
                  className="course-credits preview-summary-label helper-text m-[24px_0_0] flex items-center justify-between gap-3 text-meta text-muted-foreground"
                  aria-label={text(locale, "Review pages", "评价分页")}
                >
                  {offset > 0 ? (
                    <Link
                      className="rounded-[6px] bg-card p-[8px_14px] text-foreground [border:1px_solid_var(--line)]"
                      href={link(course, Math.max(0, offset - 12))}
                    >
                      {text(locale, "Previous", "上一页")}
                    </Link>
                  ) : (
                    <span />
                  )}
                  <span>
                    {Math.floor(offset / 12) + 1} /{" "}
                    {Math.max(1, Math.ceil(data.total / 12))}
                  </span>
                  {data.nextOffset !== null ? (
                    <Link
                      className="rounded-[6px] bg-card p-[8px_14px] text-foreground [border:1px_solid_var(--line)]"
                      href={link(course, data.nextOffset)}
                    >
                      {text(locale, "Next", "下一页")}
                    </Link>
                  ) : (
                    <span />
                  )}
                </nav>
                {data.supplements?.length ? (
                  <details className="mt-6 rounded-[8px] p-3.5 text-meta leading-[1.7] [border:1px_solid_var(--line)]">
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
                        className="mt-3 rounded-[10px] bg-card p-4 [border:1px_solid_var(--line)]"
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
        ) : null}
      </main>
      <AppFooter />
    </>
  );
}

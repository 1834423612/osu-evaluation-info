import { InstructorDirectoryIdentity } from "@/components/people/people-directory-lookup";
import Link from "next/link";
import { ProfileCourseReviews } from "./profile-course-reviews";
import { CampusLabel } from "@/components/ui/campus-label";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { MiniRatingScale } from "./mini-rating-scale";
import { text, type Locale } from "@/lib/i18n";
import type { courseRmpRoster } from "@/lib/rmp/course-groups";
import { formatRmpPercent } from "@/lib/rmp/display";
import type { CourseRmpSummary } from "@/lib/rmp/types";

type Props = {
  subject?: string;
  roster: ReturnType<typeof courseRmpRoster>;
  summary: CourseRmpSummary | null;
  queried: ReadonlySet<string>;
  locale: Locale;
  onRetry: () => void;
};

export function CourseProfessorProfiles({
  roster,
  subject,
  summary,
  queried,
  locale,
  onRetry,
}: Props) {
  const profiles = summary?.rosterProfiles;
  const unavailable =
    profiles === null ||
    (!profiles && (!summary || summary.status === "unavailable"));
  return (
    <section className="we-available-profiles" data-rmp-roster>
      <div className="we-overview-heading">
        <h3>
          {text(locale, "This term’s instructors", "本学期任课教师")}
          <span className="ml-2 text-meta font-normal text-muted-foreground tabular-nums">
            {roster.length}
          </span>
        </h3>
      </div>
      {!roster.length && (
        <p className="my-2 text-control text-muted-foreground">
          {text(
            locale,
            "No instructor is listed in the loaded sections.",
            "已加载的班次尚未列出任课教师。",
          )}
        </p>
      )}
      {unavailable && (
        <p className="my-2 text-control" role="status">
          {text(
            locale,
            "Professor profiles are temporarily unavailable.",
            "教师档案暂时无法读取。",
          )}{" "}
          <Button variant="link" size="sm" type="button" onClick={onRetry}>
            {text(locale, "Retry", "重试")}
          </Button>
        </p>
      )}
      <ul
        className="max-h-[min(58dvh,34rem)] [scrollbar-width:thin] overflow-y-auto px-1"
        aria-label={text(locale, "Instructors and profiles", "教师与档案")}
        tabIndex={0}
      >
        {roster.map(({ name, username }) => {
          const matches = username
            ? (profiles?.filter((profile) => profile.username === username) ??
              [])
            : [];
          return (
            <li
              className="we-roster-profile min-w-0 py-3"
              key={username ?? name}
            >
              <div role="heading" aria-level={5} aria-label={name}>
                <InstructorDirectoryIdentity
                  name={name}
                  email={username ? username + "@osu.edu" : null}
                  subject={subject}
                  locale={locale}
                  showUnknownLabel
                />
              </div>
              {username && (
                <p className="mt-0.5 text-meta wrap-anywhere text-muted-foreground">
                  {username}
                </p>
              )}
              {matches.map((profile) => (
                <div
                  key={profile.id}
                  data-roster-profile={profile.id}
                  className="mt-3 min-w-0 space-y-2.5"
                >
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-meta text-muted-foreground">
                    <Link
                      prefetch={false}
                      href={`/rmp/${profile.id}`}
                      target="_blank"
                      rel="noopener"
                      className="inline-flex items-center gap-1 font-semibold text-primary underline-offset-4 hover:underline"
                    >
                      {text(
                        locale,
                        "Full profile & reviews",
                        "查看完整档案与评论",
                      )}
                      <Iconify
                        iconify="lucide:arrow-up-right"
                        size={14}
                        aria-hidden="true"
                      />
                    </Link>
                    <span>
                      {text(
                        locale,
                        `Verified RMP #${profile.id}`,
                        `已核验 RMP #${profile.id}`,
                      )}
                    </span>
                    {profile.name !== name && (
                      <Link
                        prefetch={false}
                        target="_blank"
                        rel="noopener"
                        href={`/rmp/${profile.id}`}
                        className="text-primary underline"
                      >
                        {profile.name}
                      </Link>
                    )}
                    {profile.department && <span>{profile.department}</span>}
                    <CampusLabel value={profile.campuses} locale={locale} />
                    {!profile.active && (
                      <span>
                        {text(locale, "Archived profile", "已归档档案")}
                      </span>
                    )}
                  </div>
                  <div className="we-teacher-row we-teacher-row-rmp we-teacher-row-static">
                    <span className="we-overview-person">
                      <span>
                        <strong>
                          {text(locale, "All-course profile", "跨课程档案")}
                        </strong>
                        <small>
                          {text(
                            locale,
                            `${profile.sourceReviewCount} ratings on RMP`,
                            `RMP 原站 ${profile.sourceReviewCount} 条评分`,
                          )}
                        </small>
                      </span>
                    </span>
                    <span className="we-overview-rmp-scores">
                      <MiniRatingScale
                        label={text(locale, "Quality", "教学")}
                        value={profile.quality}
                        count={null}
                        tone="blue"
                        locale={locale}
                      />
                      <MiniRatingScale
                        label={text(locale, "Difficulty", "难度")}
                        value={profile.difficulty}
                        count={null}
                        tone="amber"
                        locale={locale}
                      />
                    </span>
                    <span className="we-overview-action">
                      <strong>
                        {formatRmpPercent(profile.wouldTakeAgain)}
                      </strong>
                      <span>
                        {text(locale, "Would take again", "愿意再选")}
                      </span>
                    </span>
                  </div>
                  <ProfileCourseReviews profile={profile} locale={locale} />
                </div>
              ))}
              {!matches.length && (
                <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-meta">
                  {(!username || (profiles && queried.has(username))) && (
                    <span className="text-muted-foreground">
                      {username
                        ? text(
                            locale,
                            "No verified RMP profile",
                            "暂无已核验的 RMP 档案",
                          )
                        : text(
                            locale,
                            "No OSU account listed",
                            "班次未提供 OSU 账号",
                          )}
                    </span>
                  )}
                  <Link
                    href={{
                      pathname: "/rmp",
                      query: {
                        q: name.replaceAll(",", " ").trim().slice(0, 100),
                      },
                    }}
                    prefetch={false}
                    target="_blank"
                    rel="noopener"
                    className="inline-flex items-center gap-1 text-primary underline underline-offset-4"
                  >
                    {text(locale, "Search profiles by name", "按姓名查找档案")}
                    <Iconify
                      iconify="lucide:arrow-up-right"
                      size={13}
                      aria-hidden="true"
                    />
                  </Link>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

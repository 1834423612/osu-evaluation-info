import { ratingPaint } from "@/lib/evaluations/rating-palette";
import { InstructorDirectoryIdentity } from "@/components/people/people-directory-lookup";
import Link from "next/link";
import { InstructorListBack } from "./instructor-list-back";
import { InstructorEmail } from "./instructor-email";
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
  selectedInstructor: string | null;
  onInstructorChange: (id: string | null) => void;
  locale: Locale;
  onRetry: () => void;
};

export function CourseProfessorProfiles({
  roster,
  subject,
  summary,
  queried,
  selectedInstructor,
  onInstructorChange,
  locale,
  onRetry,
}: Props) {
  const profiles = summary?.rosterProfiles;
  const unavailable =
    profiles === null ||
    (!profiles && (!summary || summary.status === "unavailable"));
  const rosterKey = ({ name, username }: Props["roster"][number]) =>
    `roster:${username ?? "name:" + name.toLowerCase()}`;
  const selected = roster.find((row) => rosterKey(row) === selectedInstructor);
  const matches = selected?.username
    ? (profiles?.filter((profile) => profile.username === selected.username) ??
      [])
    : [];
  return (
    <section className="we-available-profiles" data-rmp-roster>
      <div className="we-overview-heading">
        {selected ? (
          <InstructorListBack
            locale={locale}
            onClick={() => onInstructorChange(null)}
          />
        ) : (
          <h3>
            {text(locale, "This term’s instructors", "本学期任课教师")}
            <span className="ml-2 text-meta font-normal text-muted-foreground tabular-nums">
              {roster.length}
            </span>
          </h3>
        )}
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
      {!selected && roster.length > 0 && (
        <ul
          className="m-0 max-h-[min(48dvh,25rem)] [scrollbar-width:thin] list-none divide-y divide-border overflow-y-auto rounded-lg border border-border p-0"
          aria-label={text(locale, "Instructors and profiles", "教师与档案")}
          tabIndex={0}
        >
          {roster.map((row) => {
            const key = rosterKey(row);
            const count =
              row.username && profiles
                ? profiles.filter(
                    (profile) => profile.username === row.username,
                  ).length
                : 0;
            return (
              <li
                key={key}
                className="relative flex min-w-0 items-center gap-2 px-3 py-2.5 focus-within:bg-muted/50 hover:bg-muted/50"
              >
                <div className="pointer-events-none relative z-[1] min-w-0 flex-1 [&_button]:pointer-events-auto">
                  <InstructorDirectoryIdentity
                    name={row.name}
                    email={row.username ? row.username + "@osu.edu" : null}
                    subject={subject}
                    locale={locale}
                    showUnknownLabel
                    showUsername
                  />
                </div>
                <button
                  type="button"
                  data-rmp-open={key}
                  aria-label={text(
                    locale,
                    `View courses for ${row.name}`,
                    `查看 ${row.name} 的全部课程`,
                  )}
                  className="inline-flex min-h-9 shrink-0 items-center gap-1 text-meta font-medium text-primary after:absolute after:inset-0 focus-visible:after:rounded-sm focus-visible:after:outline-2 focus-visible:after:outline-ring"
                  onClick={() => onInstructorChange(key)}
                >
                  {count
                    ? text(
                        locale,
                        count === 1 ? "1 profile" : `${count} profiles`,
                        `${count} 个档案`,
                      )
                    : text(locale, "View", "查看")}
                  <Iconify iconify="lucide:chevron-right" size={15} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {selected && (
        <section
          className="min-w-0 py-2"
          data-rmp-roster-selected={rosterKey(selected)}
          aria-label={selected.name}
        >
          <div className="mb-3 flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
            <div
              role="heading"
              aria-level={4}
              aria-label={selected.name}
              className="min-w-0"
            >
              <InstructorDirectoryIdentity
                name={selected.name}
                email={
                  selected.username ? selected.username + "@osu.edu" : null
                }
                subject={subject}
                locale={locale}
                showUnknownLabel
                showUsername
              />
            </div>
            {selected.username && (
              <InstructorEmail
                key={selected.username}
                username={selected.username}
                locale={locale}
              />
            )}
          </div>
          {matches.map((profile) => (
            <div
              key={profile.id}
              data-roster-profile={profile.id}
              className="min-w-0 space-y-2.5 border-t border-border py-3"
            >
              <div className="grid justify-items-start gap-1.5 text-meta text-muted-foreground">
                <Link
                  prefetch={false}
                  href={`/rmp/${profile.id}`}
                  target="_blank"
                  rel="noopener"
                  className="inline-flex min-h-7 items-center gap-1.5 font-semibold text-primary underline-offset-4 hover:underline"
                >
                  <Iconify iconify="lucide:external-link" size={15} />
                  {text(locale, "Full profile & reviews", "查看完整档案与评论")}
                  {profile.name !== selected.name && (
                    <span> · {profile.name}</span>
                  )}
                </Link>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="inline-flex items-center gap-1.5">
                    <Iconify
                      iconify="lucide:badge-check"
                      size={15}
                      className="shrink-0 text-emerald-700"
                    />
                    {text(
                      locale,
                      `Verified RMP #${profile.id}`,
                      `已核验 RMP #${profile.id}`,
                    )}
                  </span>
                  {!profile.active && (
                    <span>
                      {text(locale, "Archived profile", "已归档档案")}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  {profile.department && (
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                      <Iconify
                        iconify="lucide:building2"
                        size={15}
                        className="shrink-0"
                      />
                      {profile.department}
                    </span>
                  )}
                  <CampusLabel value={profile.campuses} locale={locale} />
                </div>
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
                    kind="RMP"
                    locale={locale}
                  />
                  <MiniRatingScale
                    label={text(locale, "Difficulty", "难度")}
                    value={profile.difficulty}
                    count={null}
                    kind="difficulty"
                    locale={locale}
                  />
                </span>
                <span className="we-overview-action">
                  <strong
                    style={{
                      ...ratingPaint("again", profile.wouldTakeAgain != null),
                      color: "var(--rating-ink)",
                    }}
                  >
                    {formatRmpPercent(profile.wouldTakeAgain)}
                  </strong>
                  <span>{text(locale, "Would take again", "愿意再选")}</span>
                </span>
              </div>
              <ProfileCourseReviews profile={profile} locale={locale} />
            </div>
          ))}
          {!matches.length && (
            <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-meta">
              {(!selected.username ||
                (profiles && queried.has(selected.username))) && (
                <span className="text-muted-foreground">
                  {selected.username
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
                    q: selected.name.replaceAll(",", " ").trim().slice(0, 100),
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
        </section>
      )}
    </section>
  );
}

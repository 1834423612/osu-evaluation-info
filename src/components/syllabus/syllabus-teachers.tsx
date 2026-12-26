"use client";
import { ratingPaint } from "@/lib/evaluations/rating-palette";
import { RmpFeedbackTag } from "@/components/rmp/feedback-tag";
import { Iconify } from "@/components/ui/icons";
import { InstructorDirectoryIdentity } from "@/components/people/people-directory-lookup";
import { useSyllabusTeachers } from "@/hooks/use-syllabus-teachers";
import {
  syllabusTeacherKey,
  verifiedCourseInsight,
  teacherScoreTone,
  type SyllabusTeacherData,
  type SyllabusTeacherMap,
} from "@/lib/syllabus/teacher-data";
import { usePreferences } from "@/hooks/use-preferences";
import { nameDotNumberFromEmail } from "@/lib/evaluations/scoring";
import type { CatalogCourse, CatalogInstructor } from "@/lib/catalog/types";
import { text, type Locale } from "@/lib/i18n";
import { isInstructorSavedForCourse } from "@/lib/catalog/saved-instructor";
import { cn } from "@/lib/utils";
export function TeacherMiniScores({
  person,
  data,
  locale,
}: {
  person: CatalogInstructor;
  data: SyllabusTeacherData | undefined;
  locale: Locale;
}) {
  const insight = verifiedCourseInsight(data);
  return (
    <div
      className="dw-teacher-scores"
      aria-label={text(
        locale,
        `Scores for ${person.name}`,
        `${person.name} 的评分`,
      )}
    >
      {(["RMP", "SEI", "SSLE"] as const).map((source) => {
        const score =
          source === "RMP" ? insight?.quality : data?.[source]?.score;
        const count =
          source === "RMP"
            ? insight?.qualityCount
            : data?.[source]?.responseCount;
        const tone = teacherScoreTone(score);
        const valid = tone !== "unknown" && score != null && !!count;
        const period =
          source === "RMP" ? insight?.recentSince : data?.[source]?.lastTerm;
        return (
          <div
            key={source}
            style={ratingPaint(source, valid)}
            data-tone={valid ? tone : "unknown"}
            title={[
              source,
              text(locale, "This course", "本课程"),
              period,
              count != null
                ? text(locale, `${count} responses`, `${count} 份评价`)
                : null,
            ]
              .filter(Boolean)
              .join(" · ")}
            className={`dw-small-score dw-score-${source.toLowerCase()} relative`}
          >
            <span>{source}</span>
            <strong>{valid ? score.toFixed(2) : "—"}</strong>
            <small>/5</small>
            <span aria-hidden="true" className="dw-score-meter">
              {valid && <i style={{ width: `${(score / 5) * 100}%` }} />}
            </span>
          </div>
        );
      })}
    </div>
  );
}
function Teacher({
  person,
  course,
  locale,
  data,
  interactiveClassName,
}: {
  person: CatalogInstructor;
  course: CatalogCourse;
  locale: Locale;
  data: SyllabusTeacherData | undefined;
  interactiveClassName?: string;
}) {
  const { savedInstructors, toggleInstructor } = usePreferences();
  const identity = nameDotNumberFromEmail(person.email);
  const saved = isInstructorSavedForCourse(savedInstructors, course.id, person);
  const insight = verifiedCourseInsight(data);
  return (
    <div className="min-w-0" data-syllabus-teacher={person.name}>
      <div className="dw-syllabus-teacher">
        <div className="dw-person">
          <InstructorDirectoryIdentity
            className="dw-person-main min-w-0"
            contentClassName="flex-col items-start gap-1"
            triggerClassName={interactiveClassName}
            name={person.name}
            email={person.email}
            subject={course.subject}
            locale={locale}
            size={28}
            showUnknownLabel
          />
          <button
            type="button"
            className={cn("dw-icon-button", interactiveClassName)}
            aria-pressed={saved}
            aria-label={text(
              locale,
              `${saved ? "Unsave" : "Save"} teacher ${person.name}`,
              `${saved ? "取消收藏" : "收藏"}教师 ${person.name}`,
            )}
            onClick={() => toggleInstructor(course, person)}
          >
            <Iconify
              iconify="lucide:star"
              size={15}
              fill={saved ? "currentColor" : "none"}
            />
            <span className="sr-only">
              {text(
                locale,
                saved ? "Saved teacher" : "Save teacher",
                saved ? "已收藏教师" : "收藏教师",
              )}
            </span>
          </button>
        </div>
        <TeacherMiniScores person={person} data={data} locale={locale} />
        <span
          className="col-span-full flex flex-wrap items-center justify-start gap-1.5 text-meta text-muted-foreground"
          aria-label={text(
            locale,
            `RMP tags for ${person.name}`,
            `${person.name} 的 RMP 评价标签`,
          )}
        >
          <small className="text-meta">RMP</small>
          {insight?.tags.length ? (
            insight.tags
              .slice(0, 2)
              .map((tag) => (
                <RmpFeedbackTag
                  key={tag.tag}
                  tag={tag.tag}
                  count={tag.count}
                  showCount={false}
                  title={text(
                    locale,
                    `${tag.count} student mentions · Unofficial`,
                    `${tag.count} 次学生提及 · 非官方评价`,
                  )}
                />
              ))
          ) : (
            <small className="text-meta">
              {identity && data?.rmp === undefined
                ? text(locale, "Loading tags…", "正在读取标签…")
                : data?.rmp?.status === "unavailable" ||
                    (identity && data?.rmp === null)
                  ? text(locale, "Tags unavailable", "标签暂不可用")
                  : text(locale, "No review tags", "暂无评价标签")}
            </small>
          )}
        </span>
      </div>
    </div>
  );
}
export function SyllabusTeachers({
  people,
  course,
  locale,
  data,
  interactiveClassName,
}: {
  people: CatalogInstructor[];
  course: CatalogCourse;
  locale: Locale;
  data?: SyllabusTeacherMap;
  interactiveClassName?: string;
}) {
  const loaded = useSyllabusTeachers(course, people, data === undefined);
  const teachers = data ?? loaded;
  return (
    <div className="grid min-w-0">
      {people.length ? (
        people.map((person) => (
          <Teacher
            key={person.email ?? person.name}
            person={person}
            course={course}
            locale={locale}
            data={teachers[syllabusTeacherKey(person)]}
            interactiveClassName={interactiveClassName}
          />
        ))
      ) : (
        <span className="filter-match-count text-meta text-muted-foreground">
          {text(locale, "Instructor TBA", "授课教师待定")}
        </span>
      )}
    </div>
  );
}

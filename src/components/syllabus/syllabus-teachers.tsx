"use client";
import { Iconify } from "@/components/ui/icons";
import { InstructorDirectoryIdentity } from "@/components/people/people-directory-lookup";
import { useSyllabusTeachers } from "@/hooks/use-syllabus-teachers";
import {
  syllabusTeacherKey,
  teacherScoreTone,
  type SyllabusTeacherData,
  type SyllabusTeacherMap,
} from "@/lib/syllabus/teacher-data";
import { usePreferences } from "@/hooks/use-preferences";
import { nameDotNumberFromEmail } from "@/lib/evaluations/scoring";
import type { CatalogCourse, CatalogInstructor } from "@/lib/catalog/types";
import { text, type Locale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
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
  const saved = savedInstructors.some((item) =>
    identity
      ? (nameDotNumberFromEmail(item.email) ?? item.id) === identity
      : !item.email &&
        item.name.trim().toLowerCase() === person.name.trim().toLowerCase(),
  );
  const insight = data?.rmp;
  return (
    <div
      className="min-w-0 max-[600px]:not-first:border-t max-[600px]:not-first:border-dashed max-[600px]:not-first:border-border max-[600px]:not-first:pt-3"
      data-syllabus-teacher={person.name}
    >
      <div className="grid min-w-0 grid-cols-1 gap-2">
        <div className="flex min-w-0 flex-wrap items-start gap-2 text-meta font-semibold text-foreground">
          <InstructorDirectoryIdentity
            className="min-w-0 flex-[1_1_8rem]"
            contentClassName="flex-col items-start gap-1"
            triggerClassName={interactiveClassName}
            name={person.name}
            email={person.email}
            subject={course.subject}
            locale={locale}
            size={24}
            showUnknownLabel
          />
          <button
            type="button"
            className={cn(
              "inline-flex min-h-7.5 shrink-0 cursor-pointer items-center justify-center gap-1.25 rounded-[5px] border border-[#d4d8de] bg-card px-1.75 py-1 text-meta font-medium whitespace-nowrap text-secondary-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-pressed:border-[var(--accent-border)] aria-pressed:bg-accent aria-pressed:text-primary",
              interactiveClassName,
            )}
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
              size={12}
              fill={saved ? "currentColor" : "none"}
            />
            <span>
              {text(
                locale,
                saved ? "Saved teacher" : "Save teacher",
                saved ? "已收藏教师" : "收藏教师",
              )}
            </span>
          </button>
        </div>
        <div
          className="grid grid-cols-[repeat(3,_minmax(0,_1fr))] gap-1.5"
          aria-label={text(
            locale,
            `Scores for ${person.name}`,
            `${person.name} 的评分`,
          )}
        >
          {(["RMP", "SEI", "SSLE"] as const).map((source) => {
            const value =
              source === "RMP" ? insight?.quality : data?.[source]?.score;
            const count =
              source === "RMP"
                ? insight?.qualityCount
                : data?.[source]?.responseCount;
            return (
              <span
                key={source}
                className="flex items-baseline justify-center gap-1 rounded-[5px] p-[5px_4px] text-meta text-muted-foreground tabular-nums [background:#fafbfc] [border:1px_solid_var(--line)] [&[data-tone='caution']]:[border-color:var(--accent-border)] [&[data-tone='caution']]:bg-accent [&[data-tone='caution']]:text-primary [&[data-tone='mixed']]:[border-color:#e8d7ad] [&[data-tone='mixed']]:[color:#86600e] [&[data-tone='mixed']]:[background:#fcf7e9] [&[data-tone='positive']]:[border-color:var(--positive-border)] [&[data-tone='positive']]:[color:var(--positive)] [&[data-tone='positive']]:[background:var(--positive-soft)]"
                data-tone={teacherScoreTone(value)}
                title={text(
                  locale,
                  `${source} · Current course · ${source === "RMP" ? "Recent two years · Student reviews" : "Official response-weighted score"} · ${count ?? 0} responses`,
                  `${source} · 本课程 · ${source === "RMP" ? "近两年学生评价" : "官方按回答数量及时间加权"} · ${count ?? 0} 份回答`,
                )}
              >
                <span>{source}</span>
                <b className="text-meta font-semibold">
                  {value == null ? "—" : value.toFixed(2)}
                </b>
                <small className="text-meta opacity-80">/ 5</small>
              </span>
            );
          })}
        </div>
        <span
          className="filter-match-count flex flex-wrap items-center gap-1 text-meta leading-[1.5] text-muted-foreground"
          aria-label={text(
            locale,
            `RMP tags for ${person.name}`,
            `${person.name} 的 RMP 评价标签`,
          )}
        >
          <small className="text-meta">RMP</small>
          {insight?.tags.length ? (
            insight.tags.slice(0, 2).map((tag) => (
              <span
                key={tag.tag}
                className="rounded bg-[#f1f3f5] px-1.25 py-0.25 text-secondary-foreground"
                title={text(
                  locale,
                  `${tag.count} student mentions · Unofficial`,
                  `${tag.count} 次学生提及 · 非官方评价`,
                )}
              >
                {tag.tag}
              </span>
            ))
          ) : (
            <small className="text-meta">
              {identity && insight === undefined
                ? text(locale, "Loading tags…", "正在读取标签…")
                : insight?.status === "unavailable" || (identity && !insight)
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
    <div className="grid grid-cols-[repeat(auto-fit,_minmax(min(240px,_100%),_1fr))] gap-3 p-3 max-[600px]:gap-3 max-[600px]:p-2.5">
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

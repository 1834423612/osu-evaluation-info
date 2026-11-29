import { unpostedMeetingLabel } from "@/lib/catalog/presentation";
import { InstructorAvatar } from "@/components/people/instructor-avatar";
import type { ReactNode } from "react";
import type {
  CatalogCourse,
  CatalogMeeting,
  CatalogSection,
} from "@/lib/catalog/types";
import { localizedTerm, text, type Locale } from "@/lib/i18n";

export function CourseSummary({
  identity,
  official,
  feedback,
  meetings,
}: {
  identity: ReactNode;
  official: ReactNode;
  feedback: ReactNode;
  meetings: ReactNode;
}) {
  return (
    <>
      <div className="course-main grid min-w-0 gap-3 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_11rem] sm:gap-5 sm:px-5 sm:py-4">
        {identity}
        {official}
      </div>
      {feedback}
      <div className="course-preview grid min-w-0 gap-1 border-t border-border bg-[var(--subtle-surface)] px-4 py-2.5 sm:px-5">
        {meetings}
      </div>
    </>
  );
}

const weekdays = {
  en: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
  zh: ["周一", "周二", "周三", "周四", "周五", "周六", "周日"],
};
function MeetingDays({ days, locale }: { days: number[]; locale: Locale }) {
  if (!days.length) return null;
  return (
    <span
      role="img"
      aria-label={weekdays[locale]
        .filter((_, i) => days.includes(i))
        .join(", ")}
      className="preview-week grid w-full max-w-md grid-cols-7 gap-1"
    >
      {weekdays[locale].map((label, index) => (
        <span
          key={index}
          aria-hidden="true"
          data-active={days.includes(index)}
          className="preview-day inline-flex min-h-6 min-w-0 items-center justify-center rounded-md border border-border bg-secondary text-meta font-medium text-muted-foreground data-[active=true]:border-primary data-[active=true]:bg-accent data-[active=true]:font-bold data-[active=true]:text-primary data-[active=true]:shadow-[inset_0_2px_0_var(--primary)]"
        >
          {label}
        </span>
      ))}
    </span>
  );
}

function dateRange(meeting: CatalogMeeting) {
  if (!meeting.startDate && !meeting.endDate) return "";
  return meeting.startDate && meeting.startDate === meeting.endDate
    ? meeting.startDate
    : [meeting.startDate ?? "?", meeting.endDate ?? "?"].join(" – ");
}

function meetingGroups(section: CatalogSection) {
  // Only identical day/time/location records within this section can share a date disclosure.
  const groups = new Map<
    string,
    { meeting: CatalogMeeting; dates: Set<string> }
  >();
  for (const meeting of section.meetings) {
    const key = JSON.stringify([
      [...new Set(meeting.days)].sort((a, b) => a - b),
      meeting.startTime,
      meeting.endTime,
      meeting.location,
    ]);
    const group = groups.get(key) ?? { meeting, dates: new Set<string>() };
    group.dates.add(dateRange(meeting));
    groups.set(key, group);
  }
  return [...groups.values()];
}

function SectionSchedule({
  section,
  locale,
}: {
  section: CatalogSection;
  locale: Locale;
}) {
  const groups = meetingGroups(section);
  const renderInstructor = (
    person: CatalogSection["instructors"][number],
    index: number,
  ) => (
    <li
      key={person.email ?? `${person.name}-${index}`}
      className="inline-flex min-w-0 items-center gap-1.5 text-muted-foreground"
    >
      <span className="inline-flex shrink-0 whitespace-nowrap">
        <InstructorAvatar name={person.name} email={person.email} size={30} />
      </span>
      <span>{person.name}</span>
    </li>
  );
  return (
    <li
      className="grid min-w-0 gap-y-0.5 text-meta wrap-anywhere"
      data-summary-section={section.id}
    >
      <div className="flex flex-wrap items-baseline gap-x-1.5">
        <strong>
          {[
            section.component,
            section.section || section.classNumber || section.id,
          ]
            .filter(Boolean)
            .join(" ")}
        </strong>
        <span className="text-muted-foreground">{section.instructionMode}</span>
      </div>
      {groups.length ? (
        groups.map(({ meeting, dates }, index) => {
          const [firstDate, ...otherDates] = [...dates].filter(Boolean).sort();
          return (
            <div
              key={index}
              className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums"
            >
              <MeetingDays days={meeting.days} locale={locale} />
              <span className="font-medium">
                {meeting.startTime || meeting.endTime
                  ? [meeting.startTime ?? "?", meeting.endTime ?? "?"].join("–")
                  : unpostedMeetingLabel(
                      locale,
                      section.instructionMode,
                      meeting,
                    )}
              </span>
              {firstDate && (
                <span className="text-muted-foreground">{firstDate}</span>
              )}
              {firstDate && dates.has("") && (
                <span className="text-muted-foreground">
                  {text(
                    locale,
                    "Additional dates not posted",
                    "另有日期未公布",
                  )}
                </span>
              )}
              {otherDates.length > 0 && (
                <details className="text-meta">
                  <summary className="cursor-pointer text-primary">
                    {text(
                      locale,
                      `+${otherDates.length} ${otherDates.length === 1 ? "date range" : "date ranges"}`,
                      `+${otherDates.length} 个日期范围`,
                    )}
                  </summary>
                  <ul>
                    {otherDates.map((date) => (
                      <li key={date}>{date}</li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          );
        })
      ) : (
        <p>{unpostedMeetingLabel(locale, section.instructionMode)}</p>
      )}
      {section.instructors.length > 0 && (
        <ul
          aria-label={text(locale, "Section instructors", "班次教师")}
          className="order-first flex flex-wrap items-center gap-x-3 gap-y-1"
        >
          {section.instructors.slice(0, 2).map(renderInstructor)}
        </ul>
      )}
      {section.instructors.length > 2 && (
        <details>
          <summary className="w-fit cursor-pointer py-1 text-meta text-primary">
            {text(
              locale,
              `+${section.instructors.length - 2} more ${section.instructors.length === 3 ? "instructor" : "instructors"}`,
              `另有 ${section.instructors.length - 2} 位教师`,
            )}
          </summary>
          <ul className="grid gap-1">
            {section.instructors.slice(2).map(renderInstructor)}
          </ul>
        </details>
      )}
    </li>
  );
}

export function MeetingPreview({
  course,
  locale,
  availability,
}: {
  course: CatalogCourse;
  availability: ReactNode;
  locale: Locale;
}) {
  const hasPostedTime = (section: CatalogSection) =>
    section.meetings.some(
      (meeting) =>
        meeting.days.length > 0 && meeting.startTime && meeting.endTime,
    );
  const sections = [...course.sections].sort(
    (a, b) =>
      Number(hasPostedTime(b)) - Number(hasPostedTime(a)) ||
      a.section.localeCompare(b.section, "en", { numeric: true }) ||
      a.classNumber.localeCompare(b.classNumber, "en", { numeric: true }) ||
      a.id.localeCompare(b.id, "en"),
  );
  const count = 1;
  const render = (section: CatalogSection) => (
    <SectionSchedule key={section.id} section={section} locale={locale} />
  );
  return (
    <section className="preview-schedule grid gap-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <h3 className="text-control font-semibold">
          {localizedTerm(course.term, locale)}
        </h3>
        {availability}
      </div>
      {sections.length ? (
        <>
          <ul className="grid gap-2">{sections.slice(0, count).map(render)}</ul>
          {sections.length > count && (
            <details>
              <summary className="w-fit cursor-pointer py-1 text-meta text-primary">
                {text(
                  locale,
                  `+${sections.length - count} ${sections.length - count === 1 ? "section" : "sections"}`,
                  `+${sections.length - count} 个班次`,
                )}
              </summary>
              <ul className="grid gap-2">
                {sections.slice(count).map(render)}
              </ul>
            </details>
          )}
        </>
      ) : (
        <p className="text-meta">
          {course.sectionsPartial
            ? text(locale, "Sections not loaded", "班次尚未加载")
            : text(locale, "No sections listed", "暂无已公布班次")}
        </p>
      )}
      {course.sectionsPartial && sections.length > 0 && (
        <p className="text-meta text-muted-foreground">
          {text(
            locale,
            `${sections.length} sections loaded · Partial list`,
            `已加载 ${sections.length} 个班次 · 部分列表`,
          )}
        </p>
      )}
    </section>
  );
}

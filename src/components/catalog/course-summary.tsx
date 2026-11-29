import { unpostedMeetingLabel } from "@/lib/catalog/presentation";
import type { ReactNode } from "react";
import type { CatalogCourse, CatalogSection } from "@/lib/catalog/types";
import { localizedTerm, text, type Locale } from "@/lib/i18n";

export function CourseSummary({
  identity,
  feedback,
  meetings,
}: {
  identity: ReactNode;
  feedback: ReactNode;
  meetings: ReactNode;
}) {
  return (
    <div className="course-main grid min-w-0 gap-2 px-4 py-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,1fr)] lg:p-5">
      <div className="min-w-0 sm:max-lg:col-span-2">{identity}</div>
      <div className="min-w-0 border-t border-border pt-2 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-4">
        {feedback}
      </div>
      <div className="min-w-0 border-t border-border pt-2 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-4">
        {meetings}
      </div>
    </div>
  );
}

function SectionSchedule({
  section,
  locale,
}: {
  section: CatalogSection;
  locale: Locale;
}) {
  const days =
    locale === "zh"
      ? ["周一", "周二", "周三", "周四", "周五", "周六", "周日"]
      : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  return (
    <li className="min-w-0 text-meta wrap-anywhere">
      <div className="font-semibold">
        {[
          section.component,
          section.section || section.classNumber || section.id,
          section.instructionMode,
        ]
          .filter(Boolean)
          .join(" · ")}
      </div>
      {section.meetings.length ? (
        section.meetings.map((meeting, index) => (
          <div key={index} className="tabular-nums">
            {[
              meeting.days.map((day) => days[day]).join("/"),
              meeting.startTime || meeting.endTime
                ? [meeting.startTime ?? "?", meeting.endTime ?? "?"].join("–")
                : unpostedMeetingLabel(
                    locale,
                    section.instructionMode,
                    meeting,
                  ),
            ]
              .filter(Boolean)
              .join(" ")}
            {(meeting.startDate || meeting.endDate) && (
              <span className="ml-1 text-muted-foreground">
                {" "}
                {[meeting.startDate ?? "?", meeting.endDate ?? "?"].join(" – ")}
              </span>
            )}
          </div>
        ))
      ) : (
        <div>{unpostedMeetingLabel(locale, section.instructionMode)}</div>
      )}
      {section.instructors.length > 0 && (
        <span className="text-muted-foreground">
          {section.instructors.map((i) => i.name).join(", ")}
        </span>
      )}
    </li>
  );
}

export function MeetingPreview({
  course,
  locale,
}: {
  course: CatalogCourse;
  locale: Locale;
}) {
  const sections = [...course.sections].sort(
    (a, b) =>
      a.section.localeCompare(b.section, "en", { numeric: true }) ||
      a.classNumber.localeCompare(b.classNumber, "en", { numeric: true }) ||
      a.id.localeCompare(b.id, "en"),
  );
  const count = Math.min(sections.length, 2);
  const render = (section: CatalogSection) => (
    <SectionSchedule key={section.id} section={section} locale={locale} />
  );
  return (
    <section className="preview-schedule grid gap-1">
      <h3 className="text-control font-semibold">
        {localizedTerm(course.term, locale)}
      </h3>
      {sections.length ? (
        <>
          <ul className="grid gap-2">{sections.slice(0, count).map(render)}</ul>
          {sections.length > count && (
            <details>
              <summary className="w-fit cursor-pointer py-1 text-meta text-primary">
                {text(
                  locale,
                  `Other sections (${sections.length - count})`,
                  `其余班次（${sections.length - count}）`,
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

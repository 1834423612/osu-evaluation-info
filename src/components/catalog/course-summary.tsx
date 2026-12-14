import { useId, useRef, useState, type ReactNode } from "react";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { WeekdayStrip } from "./meeting-strip";
import { Iconify } from "@/components/ui/icons";
import { unpostedMeetingLabel } from "@/lib/catalog/presentation";
import type {
  CatalogCourse,
  CatalogMeeting,
  CatalogSection,
} from "@/lib/catalog/types";
import { text, type Locale } from "@/lib/i18n";

export function CourseSummary({
  compact = false,
  identity,
  official,
  feedback,
  overview,
  meetings,
}: {
  compact?: boolean;
  identity: ReactNode;
  official: ReactNode;
  feedback: ReactNode;
  overview: ReactNode;
  meetings: ReactNode;
}) {
  if (compact)
    return <div className="course-main min-w-0 px-4 py-2">{identity}</div>;
  return (
    <div className="course-main min-w-0 rounded-[inherit]">
      <div className="min-w-0 px-4 pt-3 pb-2 @min-[640px]/course:px-5 @min-[640px]/course:pt-3">
        {identity}
      </div>
      <div className="mx-4 grid min-w-0 gap-y-3 border-t border-dashed border-border py-3 @min-[640px]/course:mx-5 @min-[640px]/course:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] @min-[640px]/course:gap-x-5">
        <div className="course-feedback grid min-w-0 content-start gap-2">
          {official}
          {feedback}
        </div>
        <div className="min-w-0 border-t border-dashed border-border pt-3 @min-[640px]/course:border-t-0 @min-[640px]/course:border-l @min-[640px]/course:pt-0 @min-[640px]/course:pl-5">
          {overview}
        </div>
      </div>
      <div className="min-w-0 rounded-b-[inherit] border-t border-[#e6decf] bg-[#faf7f0] px-4 py-2.5 @min-[640px]/course:px-5">
        {meetings}
      </div>
    </div>
  );
}

function dateRange(meeting: CatalogMeeting) {
  if (!meeting.startDate && !meeting.endDate) return "";
  return meeting.startDate && meeting.startDate === meeting.endDate
    ? meeting.startDate
    : [meeting.startDate ?? "?", meeting.endDate ?? "?"].join(" – ");
}

type Arrangement = {
  section: CatalogSection;
  meeting?: CatalogMeeting;
  dates: Set<string>;
  otherSections?: string[];
};

function scheduleArrangements(sections: CatalogSection[]) {
  const hasPostedTime = (section: CatalogSection) =>
    section.meetings.some(
      (meeting) => meeting.days.length && meeting.startTime && meeting.endTime,
    );
  const ordered = [...sections].sort(
    (a, b) =>
      Number(hasPostedTime(b)) - Number(hasPostedTime(a)) ||
      a.section.localeCompare(b.section, "en", { numeric: true }) ||
      a.classNumber.localeCompare(b.classNumber, "en", { numeric: true }) ||
      a.id.localeCompare(b.id, "en"),
  );
  const rows: Arrangement[] = ordered.flatMap((section) => {
    const groups = new Map<string, Arrangement>();
    for (const meeting of section.meetings) {
      const key = JSON.stringify([
        [...new Set(meeting.days)].sort(),
        meeting.startTime,
        meeting.endTime,
        meeting.location,
      ]);
      const group = groups.get(key) ?? {
        section,
        meeting,
        dates: new Set<string>(),
      };
      group.dates.add(dateRange(meeting));
      groups.set(key, group);
    }
    if (!groups.size) return [{ section, dates: new Set<string>() }];
    return [...groups.values()].sort(
      (a, b) =>
        Number(
          Boolean(
            b.meeting?.days.length && b.meeting.startTime && b.meeting.endTime,
          ),
        ) -
        Number(
          Boolean(
            a.meeting?.days.length && a.meeting.startTime && a.meeting.endTime,
          ),
        ),
    );
  });
  // Different locations, attendance modes or date ranges remain separate choices.
  const arrangements = new Map<string, Arrangement>();
  for (const row of rows) {
    const { section, meeting } = row;
    const key = JSON.stringify([
      section.component,
      section.instructionMode,
      section.sessionCode,
      [...(meeting?.days ?? [])].sort(),
      meeting?.startTime,
      meeting?.endTime,
      meeting?.location,
      [...row.dates].sort(),
    ]);
    const existing = arrangements.get(key);
    // Unposted meetings cannot establish a shared timetable.
    if (!meeting || !existing)
      arrangements.set(meeting ? key : section.id, row);
    else
      (existing.otherSections ??= []).push(
        section.section || section.classNumber || section.id,
      );
  }
  return [...arrangements.values()];
}

function ScheduleRow({
  arrangement,
  locale,
}: {
  arrangement: Arrangement;
  locale: Locale;
}) {
  const { section, meeting, dates } = arrangement;
  const [first, ...rest] = [...dates].filter(Boolean).sort();
  const identity = [
    section.component,
    section.section || section.classNumber || section.id,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <li
      data-summary-section={section.id}
      className="grid min-w-0 content-start gap-x-4 gap-y-1 py-2 first:pt-0 last:pb-0 @min-[680px]/course:grid-cols-[minmax(16rem,1fr)_minmax(10rem,0.8fr)_minmax(12rem,1fr)] @min-[680px]/course:items-baseline"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        {!!meeting?.days.length && (
          <WeekdayStrip days={meeting.days} locale={locale} />
        )}
        <strong className="text-meta text-foreground tabular-nums">
          {meeting?.startTime || meeting?.endTime
            ? [meeting.startTime ?? "?", meeting.endTime ?? "?"].join("–")
            : unpostedMeetingLabel(locale, section.instructionMode, meeting)}
        </strong>
      </div>
      <div className="min-w-0 text-meta wrap-anywhere text-muted-foreground">
        <span className="font-medium text-foreground">{identity}</span>
        {meeting?.location || section.instructionMode
          ? ` · ${meeting?.location || section.instructionMode}`
          : ""}
        {arrangement.otherSections && (
          <details>
            <summary className="w-fit cursor-pointer text-primary hover:underline">
              {text(
                locale,
                `+${arrangement.otherSections.length} ${arrangement.otherSections.length === 1 ? "section" : "sections"}`,
                `另有 ${arrangement.otherSections.length} 个班次`,
              )}
            </summary>
            <span>
              {arrangement.otherSections.join(locale === "zh" ? "、" : ", ")}
            </span>
          </details>
        )}
      </div>
      {first && (
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-meta text-muted-foreground tabular-nums">
          <span>{first}</span>
          {dates.has("") && (
            <span>
              {text(locale, "Additional dates not posted", "另有日期未公布")}
            </span>
          )}
          {!!rest.length && (
            <details>
              <summary className="w-fit cursor-pointer text-primary hover:underline">
                {text(
                  locale,
                  `+${rest.length} ${rest.length === 1 ? "date range" : "date ranges"}`,
                  `+${rest.length} 个日期范围`,
                )}
              </summary>
              <ul className="grid gap-1 py-1">
                {rest.map((date) => (
                  <li key={date}>{date}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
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
  const [expanded, setExpanded] = useState(false);
  const [page, setPage] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const arrangements = scheduleArrangements(course.sections);
  const batchSize = 6;
  const pages = Math.ceil(arrangements.length / batchSize);
  const currentPage = Math.max(0, Math.min(page, pages - 1));
  const firstIndex = currentPage * batchSize;
  const changePage = (next: number) => {
    setPage(next);
    if (listRef.current) listRef.current.scrollTop = 0;
  };
  const previewCount = 2;
  const remaining = arrangements.length - previewCount;
  const moreLabel = (count: number) =>
    text(
      locale,
      `+${count} ${count === 1 ? "arrangement" : "arrangements"}`,
      `+${count} 个安排`,
    );
  const row = (arrangement: Arrangement, index: number) => (
    <ScheduleRow
      key={`${arrangement.section.id}-${index}`}
      arrangement={arrangement}
      locale={locale}
    />
  );
  return (
    <section className="preview-schedule grid min-w-0 gap-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h3 className="inline-flex items-center gap-2 text-control font-bold">
          <Iconify
            iconify="lucide:calendar-days"
            className="text-primary"
            size={16}
            aria-hidden="true"
          />
          {text(locale, "Meeting times", "上课安排")}
        </h3>
        {arrangements.length > 1 && (
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={listId}
            onClick={() => {
              setExpanded(!expanded);
              changePage(0);
            }}
            className={`inline-flex min-h-7 items-center gap-1 rounded-sm text-meta font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring ${remaining === 0 ? "@min-[640px]/course:hidden" : ""}`}
          >
            {expanded ? (
              text(locale, "Show fewer", "收起安排")
            ) : (
              <>
                <span className="@min-[640px]/course:hidden">
                  {moreLabel(remaining + 1)}
                </span>
                <span className="hidden @min-[640px]/course:inline">
                  {moreLabel(remaining)}
                </span>
              </>
            )}
            <Iconify
              iconify={expanded ? "lucide:chevron-up" : "lucide:chevron-down"}
              size={14}
            />
          </button>
        )}
      </div>
      {arrangements.length ? (
        <div data-card-interactive={expanded || undefined}>
          <div
            ref={listRef}
            id={listId}
            role={expanded ? "region" : undefined}
            tabIndex={expanded ? 0 : undefined}
            aria-label={
              expanded
                ? text(
                    locale,
                    "Course meeting arrangements",
                    "课程上课安排列表",
                  )
                : undefined
            }
            data-schedule-window={expanded || undefined}
            className={
              expanded
                ? "max-h-[min(44dvh,18rem)] cursor-auto overflow-y-auto overscroll-contain rounded-sm pr-1.5 focus-visible:outline-2 focus-visible:outline-ring"
                : undefined
            }
          >
            <ul
              data-expanded={expanded}
              className="grid min-w-0 divide-y divide-border/70 @max-[640px]/course:data-[expanded=false]:[&>li:nth-child(2)]:hidden"
            >
              {(expanded
                ? arrangements.slice(firstIndex, firstIndex + batchSize)
                : arrangements.slice(0, previewCount)
              ).map(row)}
            </ul>
          </div>
          {expanded && pages > 1 && (
            <nav
              aria-label={text(
                locale,
                "Browse meeting arrangements",
                "浏览上课安排",
              )}
              className="mt-2 flex min-w-0 cursor-auto flex-wrap items-center justify-between gap-1 border-t border-border pt-1.5 text-meta"
            >
              <button
                type="button"
                disabled={!currentPage}
                onClick={() => changePage(currentPage - 1)}
                aria-controls={listId}
                className="inline-flex min-h-8 items-center gap-1 rounded-sm px-1 text-primary hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring disabled:text-muted-foreground disabled:opacity-50"
              >
                <Iconify iconify="lucide:chevron-left" size={14} />
                {text(locale, "Previous", "上一页")}
              </button>
              <ChoiceSelect
                aria-label={text(locale, "Arrangement range", "选择安排范围")}
                value={currentPage}
                onValueChange={(value) => changePage(Number(value))}
                className="min-h-8 rounded-md border border-border bg-card px-1.5 text-meta tabular-nums focus-visible:outline-2 focus-visible:outline-ring"
              >
                {Array.from({ length: pages }, (_, i) => (
                  <option key={i} value={i}>
                    {i * batchSize + 1}–
                    {Math.min((i + 1) * batchSize, arrangements.length)} /{" "}
                    {arrangements.length}
                  </option>
                ))}
              </ChoiceSelect>
              <button
                type="button"
                disabled={currentPage >= pages - 1}
                onClick={() => changePage(currentPage + 1)}
                aria-controls={listId}
                className="inline-flex min-h-8 items-center gap-1 rounded-sm px-1 text-primary hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring disabled:text-muted-foreground disabled:opacity-50"
              >
                {text(locale, "Next", "下一页")}
                <Iconify iconify="lucide:chevron-right" size={14} />
              </button>
            </nav>
          )}
        </div>
      ) : (
        <p className="text-meta text-muted-foreground">
          {course.sectionsPartial
            ? text(locale, "Sections not loaded", "班次尚未加载")
            : text(locale, "No sections listed", "暂无已公布班次")}
        </p>
      )}
    </section>
  );
}

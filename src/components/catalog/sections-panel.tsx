"use client";
import { cn } from "@/lib/utils";

import { ReferenceInfo } from "@/components/reference/reference-info";
import { EmptyResult } from "@/components/brand/empty-result";
import {
  type ComponentProps,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Iconify } from "@/components/ui/icons";
import type {
  CatalogFee,
  CatalogCourse,
  CatalogInstructor,
  CatalogMeeting,
  CatalogSection,
} from "@/lib/catalog/types";
import { FeePills } from "./course-facts";
import {
  getSectionFilterOptions,
  rankSectionsForFilters,
  type SectionFilterState,
} from "@/lib/catalog/section-filters";
import { usePreferences } from "@/hooks/use-preferences";
import { nameDotNumberFromEmail } from "@/lib/evaluations/scoring";
import {
  isOnlineMeeting,
  unpostedMeetingLabel,
} from "@/lib/catalog/presentation";
import { text, type Locale } from "@/lib/i18n";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MeetingStrip } from "./meeting-strip";
import { InstructorDirectoryIdentity } from "@/components/people/people-directory-lookup";
import { SectionAvailabilityView } from "./section-availability";
const DAYS = {
  en: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
  zh: ["周一", "周二", "周三", "周四", "周五", "周六", "周日"],
};
function emptyFilters(): SectionFilterState {
  return {
    components: new Set(),
    instructionModes: new Set(),
    days: new Set(),
    excludeEarly: false,
    excludeLate: false,
    excludeWeekends: false,
    earlyCutoffMinute: 9 * 60,
    lateCutoffMinute: 18 * 60,
  };
}

function componentLabel(value: string, locale: Locale) {
  return value.trim() || text(locale, "Section", "班次");
}
function formatCutoff(minute: number, locale: Locale) {
  const hour = Math.floor(minute / 60);
  const mins = String(minute % 60).padStart(2, "0");
  if (locale === "zh") return `${String(hour).padStart(2, "0")}:${mins}`;
  const suffix = hour >= 12 ? "PM" : "AM";
  return `${hour % 12 || 12}:${mins} ${suffix}`;
}
const QUARTER_HOURS = Array.from({ length: 24 * 4 }, (_, index) => index * 15);
function SectionFilterChoice({
  className,
  ...props
}: ComponentProps<typeof ToggleGroupItem>) {
  return (
    <ToggleGroupItem
      className={cn(
        "min-h-8 max-w-full px-2 py-0.5 text-meta leading-tight wrap-anywhere shadow-none data-[state=on]:border-primary data-[state=on]:font-semibold max-sm:min-h-8",
        className,
      )}
      {...props}
    />
  );
}
function TimeCutoffSelect({
  value,
  label,
  locale,
  onChange,
}: {
  value: number;
  label: string;
  locale: Locale;
  onChange: (minute: number) => void;
}) {
  return (
    <Select
      value={String(value)}
      onValueChange={(value) => onChange(Number(value))}
    >
      <SelectTrigger
        size="sm"
        className="w-max shrink-0 gap-1 px-2 py-1 text-meta tabular-nums data-[size=sm]:min-h-8"
        aria-label={label}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper" className="max-h-72">
        <SelectGroup>
          {QUARTER_HOURS.map((minute) => (
            <SelectItem value={String(minute)} key={minute}>
              {formatCutoff(minute, locale)}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}
function meetingLabel(
  meeting: CatalogMeeting,
  locale: Locale,
  instructionMode: string,
) {
  const days = meeting.days.flatMap((day) =>
    DAYS[locale][day] ? [DAYS[locale][day]] : [],
  );
  const time = meeting.startTime
    ? `${meeting.startTime}–${meeting.endTime ?? "?"}`
    : unpostedMeetingLabel(locale, instructionMode, meeting);
  return `${days.join(locale === "zh" ? "、" : "/")} ${time}`.trim();
}
function instructorIdentity(instructor: CatalogInstructor) {
  return (
    nameDotNumberFromEmail(instructor.email) ?? instructor.name.toLowerCase()
  );
}
function SectionRow({
  section,
  locale,
  subject,
  matches,
  highlighted,
  savedFocus,
  saved,
  savedInstructors,
  onSave,
  onSaveInstructor,
  watch,
  watched,
  onToggleWatch,
  onRefresh,
  commonFees,
  compact,
}: {
  section: CatalogSection;
  locale: Locale;
  subject: string;
  matches: boolean;
  highlighted: boolean;
  savedFocus: boolean;
  saved: boolean;
  savedInstructors: ReadonlySet<string>;
  onSave: () => void;
  onSaveInstructor: (instructor: CatalogInstructor) => void;
  watch: boolean;
  watched: boolean;
  onToggleWatch: () => void;
  onRefresh: () => void;
  commonFees: CatalogFee[];
  compact: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const detailId = useId();
  return (
    <li
      className={`@container/section min-w-0 ${compact ? "p-2.5" : ""} rounded-[7px] px-2 [border-left:3px_solid_transparent] [border-top:1px_solid_var(--line)] [transition:opacity_150ms_ease] [&[data-saved-focus='true']]:relative [&[data-saved-focus='true']]:z-[1] [&[data-saved-focus='true']]:[scroll-margin-block:24px] [&[data-saved-focus='true']]:rounded-[6px] [&[data-saved-focus='true']]:[outline:2px_solid_#b76b13] [&[data-saved-focus='true']]:outline-offset-[3px] [&[data-saved-focus='true']]:[background:#fff9ed] [&[data-saved-focus='true']]:[transition:outline-color_180ms_ease,_background-color_180ms_ease] ${matches ? (highlighted ? "[border-left-color:#15a286] [background:#edf8f7]" : "") : "opacity-[0.48] [&:focus-within]:opacity-[0.8]"}`}
      data-matches={matches}
      data-class-number={section.classNumber}
      data-saved-focus={savedFocus ? "true" : undefined}
    >
      <div className="grid min-h-18.5 grid-cols-[minmax(130px,_0.9fr)_minmax(165px,_1.1fr)_minmax(150px,_1fr)_130px_64px] items-start gap-x-3 gap-y-2 py-3 @max-[640px]/section:min-h-0 @max-[640px]/section:grid-cols-[minmax(0,_1fr)_auto] @max-[640px]/section:gap-x-2 @max-[640px]/section:gap-y-2 @max-[640px]/section:py-3 @max-[380px]/section:grid-cols-[minmax(0,_1fr)_auto] @min-[640px]/section:@max-[850px]/section:grid-cols-[minmax(150px,_1fr)_minmax(174px,_1.05fr)_minmax(105px,0.62fr)_auto]">
        <div className="flex min-w-0 items-start gap-1.5 @max-[640px]/section:col-[1] @max-[640px]/section:row-[1] @min-[640px]/section:@max-[850px]/section:col-start-1 @min-[640px]/section:@max-[850px]/section:row-start-1">
          {watch ? (
            <input
              className="mt-0.5 h-5.5 w-5.5 [flex:0_0_auto] [accent-color:var(--primary)]"
              type="checkbox"
              checked={watched}
              onChange={onToggleWatch}
              aria-label={text(
                locale,
                `Watch section ${section.section} (#${section.classNumber})`,
                `监控班次 ${section.section}（#${section.classNumber}）`,
              )}
            />
          ) : null}
          <button
            className="flex min-w-0 cursor-pointer items-start gap-[5px] text-left"
            type="button"
            onClick={() => setExpanded((value) => !value)}
            aria-expanded={expanded}
            aria-controls={detailId}
            aria-label={text(
              locale,
              `${expanded ? "Collapse" : "Expand"} ${section.component} ${section.section} details`,
              `${expanded ? "收起" : "展开"}${componentLabel(section.component, locale)} ${section.section}详情`,
            )}
          >
            {expanded ? (
              <Iconify
                className="mt-0.5 shrink-0 text-muted-foreground"
                iconify="lucide:chevron-down"
                size={15}
              />
            ) : (
              <Iconify
                className="mt-0.5 shrink-0 text-muted-foreground"
                iconify="lucide:chevron-right"
                size={15}
              />
            )}
            <span className="flex min-w-0 flex-col gap-0.5">
              <strong className="text-control font-semibold wrap-anywhere text-foreground">
                {componentLabel(section.component, locale)} {section.section}
              </strong>
              <span className="text-meta leading-[18px] wrap-anywhere text-muted-foreground">
                #{section.classNumber} · {section.instructionMode}
              </span>
            </span>
          </button>
        </div>
        <div className="flex min-w-0 flex-col gap-1.5 @max-[640px]/section:col-[1_/_-1] @max-[640px]/section:row-[2] @min-[640px]/section:@max-[850px]/section:col-start-1 @min-[640px]/section:@max-[850px]/section:row-start-2">
          {section.instructors.length ? (
            section.instructors.map((instructor) => {
              const isSaved = savedInstructors.has(
                instructorIdentity(instructor),
              );
              return (
                <div
                  className="relative flex min-w-0 items-center gap-2"
                  key={instructor.email ?? instructor.name}
                >
                  <InstructorDirectoryIdentity
                    className="min-w-0 flex-1"
                    contentClassName="[&>span:first-child]:font-medium [&>span:first-child]:text-foreground"
                    name={instructor.name}
                    email={instructor.email}
                    locale={locale}
                    size={30}
                    subject={subject}
                  />
                  <button
                    className={cn(
                      `inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center gap-[3px] rounded-[5px] bg-transparent p-0 p-[0_5px] text-meta [color:#96702b] text-muted-foreground [border:1px_solid_transparent] @max-[640px]/section:min-h-7.5 @max-[640px]/section:min-w-7.5 [&:hover]:[border-color:var(--accent-border)] [&:hover]:bg-accent [&:hover]:text-accent-foreground ${isSaved ? "text-primary" : ""}`,
                      "static h-7 w-auto",
                    )}
                    type="button"
                    aria-pressed={isSaved}
                    data-analytics-action="instructor_course_favorite"
                    data-analytics-label="instructor_course"
                    aria-label={text(
                      locale,
                      isSaved
                        ? `Remove ${instructor.name}'s saved course link`
                        : `Save ${instructor.name} with this course`,
                      isSaved
                        ? `取消收藏教师与课程的关联：${instructor.name}`
                        : `收藏教师与课程的关联：${instructor.name}`,
                    )}
                    title={text(
                      locale,
                      isSaved
                        ? "Remove saved instructor-course link"
                        : "Save instructor with this course",
                      isSaved
                        ? "取消教师与课程的关联收藏"
                        : "收藏教师与课程关联",
                    )}
                    onClick={() => onSaveInstructor(instructor)}
                  >
                    <Iconify
                      iconify="lucide:star"
                      size={14}
                      fill={isSaved ? "currentColor" : "none"}
                    />
                    <span>{text(locale, "Instructor", "教师")}</span>
                  </button>
                </div>
              );
            })
          ) : (
            <span className="ui-components-catalog-sections-panel-muted filter-match-count text-meta leading-[1.45] font-normal text-muted-foreground">
              {text(locale, "Instructor TBA", "教师待定")}
            </span>
          )}
        </div>
        <div
          className={`flex min-w-0 flex-col ${compact ? "flex-wrap" : ""} gap-2 text-meta leading-[1.45] tabular-nums @max-[640px]/section:col-[1_/_-1] @max-[640px]/section:row-[3] @max-[640px]/section:gap-2 @max-[640px]/section:pl-0 @max-[640px]/section:text-meta @min-[640px]/section:@max-[850px]/section:col-[2] @min-[640px]/section:@max-[850px]/section:row-[1_/_3]`}
        >
          {section.meetings.length ? (
            section.meetings.map((meeting, index) => (
              <div
                className="flex flex-col gap-0.5 @max-[640px]/section:grid @max-[640px]/section:grid-cols-[minmax(0,_1fr)]"
                key={index}
              >
                <MeetingStrip
                  detail
                  meeting={meeting}
                  instructionMode={section.instructionMode}
                  locale={locale}
                  compact
                />
                {meeting.location &&
                !(
                  isOnlineMeeting(meeting, section.instructionMode) &&
                  !meeting.startTime &&
                  /^(?:online|distance learning)$/i.test(
                    meeting.location.trim(),
                  )
                ) ? (
                  <span
                    className="max-w-full text-meta leading-[18px] wrap-anywhere text-muted-foreground"
                    title={meeting.location}
                  >
                    {meeting.location}
                  </span>
                ) : null}
              </div>
            ))
          ) : isOnlineMeeting(undefined, section.instructionMode) ? (
            <MeetingStrip
              detail
              instructionMode={section.instructionMode}
              locale={locale}
              compact
            />
          ) : (
            <span className="ui-components-catalog-sections-panel-muted filter-match-count text-meta leading-[1.45] font-normal text-muted-foreground">
              {unpostedMeetingLabel(locale, section.instructionMode)}
            </span>
          )}
          <FeePills
            fees={(section.fees ?? []).filter(
              (fee) =>
                !commonFees.some(
                  (common) => common.description === fee.description,
                ),
            )}
            locale={locale}
          />
        </div>
        <div className="flex flex-col items-start gap-[3px] @max-[640px]/section:col-[1_/_-1] @max-[640px]/section:row-[4] @max-[640px]/section:items-start @max-[640px]/section:pt-2 @max-[640px]/section:[border-top:1px_dashed_var(--line)] @max-[380px]/section:col-[1_/_-1] @max-[380px]/section:row-[4] @max-[380px]/section:items-stretch @min-[640px]/section:@max-[850px]/section:col-[3] @min-[640px]/section:@max-[850px]/section:row-[1_/_3]">
          <SectionAvailabilityView
            section={section}
            locale={locale}
            onRefresh={onRefresh}
          />
        </div>
        <button
          className={`inline-flex h-7 w-7 w-auto shrink-0 cursor-pointer items-center justify-center gap-[3px] rounded-[5px] bg-transparent p-0 p-[0_5px] text-meta whitespace-nowrap text-muted-foreground text-primary [border:1px_solid_transparent] @max-[640px]/section:col-[2] @max-[640px]/section:row-[1] @max-[640px]/section:min-h-7.5 @max-[640px]/section:min-w-7.5 @max-[640px]/section:min-w-13 @max-[640px]/section:self-start @max-[640px]/section:border-border @max-[380px]/section:col-[2] @min-[640px]/section:@max-[850px]/section:col-[4] @min-[640px]/section:@max-[850px]/section:row-[1_/_3] [&:hover]:[border-color:var(--accent-border)] [&:hover]:bg-accent [&:hover]:text-accent-foreground ${saved ? "text-primary" : ""}`}
          type="button"
          aria-pressed={saved}
          data-analytics-action="section_favorite"
          data-analytics-label="section"
          data-analytics-value={section.section}
          aria-label={text(
            locale,
            `${saved ? "Unsave" : "Save"} section ${section.section}`,
            `${saved ? "取消收藏" : "收藏"}班次 ${section.section}`,
          )}
          title={text(
            locale,
            saved ? "Unsave section" : "Save section",
            saved ? "取消收藏班次" : "收藏班次",
          )}
          onClick={onSave}
        >
          <Iconify
            iconify="lucide:bookmark"
            size={16}
            fill={saved ? "currentColor" : "none"}
          />
          <span>{text(locale, "Section", "班次")}</span>
        </button>
      </div>
      {expanded ? (
        <div
          id={detailId}
          className="m-[0_0_10px_20px] p-[13px_14px_15px_21px] [background:var(--subtle-surface)] [border-left:2px_solid_var(--line)] @max-[640px]/section:ml-5 @max-[640px]/section:pl-3"
        >
          {section.fees?.length ? (
            <ul className="m-[0_0_10px] flex flex-wrap gap-[4px_10px] p-0 text-meta leading-[1.6] [color:#805c1b] [list-style:none]">
              {section.fees.map((fee) => (
                <li key={fee.description}>{fee.description}</li>
              ))}
            </ul>
          ) : null}
          <dl className="m-0 flex flex-wrap gap-[10px_28px]">
            <div className="flex flex-col gap-1">
              <dt className="text-meta text-muted-foreground">
                {text(locale, "Session", "学期时段")}
              </dt>
              <dd className="m-0 text-meta text-secondary-foreground">
                {section.session ||
                  section.sessionCode ||
                  text(locale, "Not posted", "未公布")}
              </dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="text-meta text-muted-foreground">
                {text(locale, "Class number", "班次编号")}
              </dt>
              <dd className="m-0 text-meta text-secondary-foreground">
                {section.classNumber}
              </dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="text-meta text-muted-foreground">
                {text(locale, "Instruction mode", "授课方式")}
                <ReferenceInfo topic="instruction-modes" locale={locale} />
              </dt>
              <dd className="m-0 text-meta text-secondary-foreground">
                {section.instructionMode ||
                  text(locale, "Not posted", "未公布")}
              </dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="text-meta text-muted-foreground">
                {text(locale, "Waitlist", "候补")}
              </dt>
              <dd className="m-0 text-meta text-secondary-foreground">
                {section.availability?.waitlistTotal ?? "—"} /{" "}
                {section.availability?.waitlistCapacity ?? "—"}
              </dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="text-meta text-muted-foreground">
                {text(locale, "Course code", "课程代码")}
              </dt>
              <dd className="m-0 text-meta text-secondary-foreground">
                {section.courseId || "—"}
              </dd>
            </div>
          </dl>
          {section.meetings.length ? (
            <div className="mt-3 flex flex-col gap-[9px] pt-2.5 [border-top:1px_solid_var(--line)]">
              {section.meetings.map((meeting, index) => (
                <div
                  className="flex flex-wrap gap-[5px_15px] text-meta text-muted-foreground"
                  key={index}
                >
                  <strong className="font-medium text-secondary-foreground">
                    {meetingLabel(meeting, locale, section.instructionMode)}
                  </strong>
                  <span>
                    {meeting.location ||
                      (isOnlineMeeting(meeting, section.instructionMode)
                        ? text(locale, "Online class", "线上课")
                        : text(locale, "Location not posted", "地点未公布"))}
                  </span>
                  <span>
                    {meeting.startDate
                      ? `${meeting.startDate}${meeting.endDate ? ` – ${meeting.endDate}` : ""}`
                      : text(locale, "Dates not posted", "日期未公布")}
                  </span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
export default function SectionsPanel({
  course,
  locale,
  focusClassNumber = null,
  watch = false,
  selected = [],
  onSelect = () => {},
  onRefreshSection = () => {},
  onRefresh = () => {},
  refreshing = false,
  compact = false,
}: {
  course: CatalogCourse;
  locale: Locale;
  focusClassNumber?: string | null;
  watch?: boolean;
  selected?: readonly string[];
  onSelect?: (ids: string[]) => void;
  onRefreshSection?: (classNumber: string) => void;
  onRefresh?: () => void;
  refreshing?: boolean;
  compact?: boolean;
}) {
  const refreshTargets = course.sections.filter(
    (s) => !watch || selected.includes(s.classNumber),
  );
  const refreshedCount = refreshTargets.filter(
    (s) => s.availabilityState === "ready",
  ).length;
  const [filters, setFilters] = useState<SectionFilterState>(emptyFilters);
  const listRef = useRef<HTMLUListElement>(null);
  const id = useId();
  const { savedSections, savedInstructors, toggleSection, toggleInstructor } =
    usePreferences();
  const options = useMemo(
    () => getSectionFilterOptions(course.sections),
    [course.sections],
  );
  const rankedSections = useMemo(
    () => rankSectionsForFilters(course.sections, filters),
    [course.sections, filters],
  );
  const matchCount = rankedSections.filter(({ matches }) => matches).length;
  const savedSectionIds = new Set(savedSections.map((section) => section.id));
  const savedInstructorIds = new Set(
    savedInstructors
      .filter((instructor) =>
        instructor.courses.some((related) => related.id === course.id),
      )
      .map(
        (instructor) =>
          nameDotNumberFromEmail(instructor.id || instructor.email) ??
          instructor.id.toLowerCase(),
      ),
  );
  const activeCount =
    filters.components.size +
    filters.instructionModes.size +
    filters.days.size +
    Number(filters.excludeEarly) +
    Number(filters.excludeLate) +
    Number(filters.excludeWeekends);
  const savedFocusFound = course.sections.some(
    (section) => section.classNumber === focusClassNumber,
  );
  const focusAnnouncement = !focusClassNumber
    ? ""
    : savedFocusFound
      ? text(
          locale,
          `Saved class ${focusClassNumber} highlighted.`,
          `已定位并标亮收藏的班次 ${focusClassNumber}。`,
        )
      : course.sectionsPartial
        ? ""
        : text(
            locale,
            `Saved class ${focusClassNumber} is not in the current course listing.`,
            `当前课程列表中未找到收藏的班次 ${focusClassNumber}。`,
          );
  useEffect(() => {
    if (!focusClassNumber) return;
    const target = [
      ...(listRef.current?.querySelectorAll<HTMLElement>(
        "[data-class-number]",
      ) ?? []),
    ].find((row) => row.dataset.classNumber === focusClassNumber);
    if (!target) return;
    target.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
      block: "center",
    });
    target
      .querySelector<HTMLButtonElement>("button")
      ?.focus({ preventScroll: true });
  }, [course.id, course.sections, focusClassNumber]);
  return (
    <div className="min-w-0 text-foreground">
      <details
        className="group/filter @container/filters rounded-lg border border-border bg-card px-3"
        data-section-filter-disclosure
      >
        <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 text-control font-medium [&::-webkit-details-marker]:hidden">
          <Iconify iconify="lucide:sliders-horizontal" size={14} />
          {text(locale, "Refine sections", "筛选班次")}
          {activeCount ? (
            <span className="text-meta text-muted-foreground">
              ({activeCount})
            </span>
          ) : null}
          <Iconify
            iconify="lucide:chevron-down"
            size={14}
            className="ml-auto text-muted-foreground group-open/filter:rotate-180"
          />
        </summary>
        <div className="border-t border-border py-2.5">
          <div className="flex justify-end">
            {activeCount ? (
              <button
                className="filter-match-count inline-flex items-center gap-1 text-meta font-medium text-muted-foreground focus-visible:[outline:2px_solid_var(--ring)] focus-visible:outline-offset-[3px]"
                type="button"
                onClick={() => setFilters(emptyFilters())}
              >
                <Iconify iconify="lucide:x" size={13} />
                {text(locale, "Clear filters", "清除筛选")} ({activeCount})
              </button>
            ) : null}
          </div>
          <div className="grid min-w-0 gap-x-4 gap-y-2 @min-[18rem]/filters:grid-cols-2 @min-[42rem]/filters:grid-cols-[auto_auto_minmax(0,1fr)]">
            {options.components.length ? (
              <fieldset className="m-0 min-w-0 border-0 p-0">
                <legend className="mb-1 text-meta font-semibold text-secondary-foreground">
                  {text(locale, "Component", "班次类型")}
                  <ReferenceInfo topic="components" locale={locale} />
                </legend>
                <ToggleGroup
                  type="multiple"
                  size="sm"
                  variant="outline"
                  spacing={1}
                  aria-label={text(locale, "Component", "班次类型")}
                  className="flex max-w-full flex-wrap justify-start"
                  value={[...filters.components]}
                  onValueChange={(values) =>
                    setFilters((current) => ({
                      ...current,
                      components: new Set(
                        options.components.filter((component) =>
                          values.includes(component),
                        ),
                      ),
                    }))
                  }
                >
                  {options.components.map((component) => (
                    <SectionFilterChoice
                      key={component}
                      value={String(component)}
                      data-analytics-action="section_filter"
                      data-analytics-label="component"
                      data-analytics-value={component}
                    >
                      {componentLabel(component, locale)}
                    </SectionFilterChoice>
                  ))}
                </ToggleGroup>
              </fieldset>
            ) : null}
            {options.instructionModes.length ? (
              <fieldset className="m-0 min-w-0 border-0 p-0">
                <legend className="mb-1 text-meta font-semibold text-secondary-foreground">
                  {text(locale, "Instruction mode", "授课方式")}
                  <ReferenceInfo topic="instruction-modes" locale={locale} />
                </legend>
                <ToggleGroup
                  type="multiple"
                  size="sm"
                  variant="outline"
                  spacing={1}
                  aria-label={text(locale, "Instruction mode", "授课方式")}
                  className="flex max-w-full flex-wrap justify-start"
                  value={[...filters.instructionModes]}
                  onValueChange={(values) =>
                    setFilters((current) => ({
                      ...current,
                      instructionModes: new Set(values),
                    }))
                  }
                >
                  {options.instructionModes.map((mode) => (
                    <SectionFilterChoice
                      key={mode}
                      value={String(mode)}
                      data-analytics-action="section_filter"
                      data-analytics-label="instruction_mode"
                      data-analytics-value={mode}
                    >
                      {mode}
                    </SectionFilterChoice>
                  ))}
                </ToggleGroup>
              </fieldset>
            ) : null}
            {options.days.length ? (
              <fieldset className="m-0 min-w-0 border-0 p-0 @min-[18rem]/filters:@max-[42rem]/filters:col-span-2">
                <legend className="mb-1 text-meta font-semibold text-secondary-foreground">
                  {text(locale, "Meeting days", "上课日期")}
                </legend>
                <ToggleGroup
                  type="multiple"
                  size="sm"
                  variant="outline"
                  spacing={1}
                  aria-label={text(locale, "Meeting days", "上课日期")}
                  className="flex w-full flex-wrap justify-start"
                  value={[...filters.days].map(String)}
                  onValueChange={(values) =>
                    setFilters((current) => ({
                      ...current,
                      days: new Set(values.map(Number)),
                    }))
                  }
                >
                  {options.days.map((day) => (
                    <SectionFilterChoice
                      className="w-[2.5em] shrink-0 px-0 whitespace-nowrap"
                      key={day}
                      value={String(day)}
                      data-analytics-action="section_filter"
                      data-analytics-label="meeting_day"
                      data-analytics-value={DAYS[locale][day]}
                    >
                      {DAYS[locale][day]}
                    </SectionFilterChoice>
                  ))}
                </ToggleGroup>
              </fieldset>
            ) : null}
          </div>
          {options.hasTimedMeetings ||
          options.hasLateMeetings ||
          options.hasWeekendMeetings ? (
            <fieldset className="mt-2.5 min-w-0 border-0 border-t border-border p-0">
              <legend className="float-left mb-1 w-full pt-2 text-meta font-semibold text-secondary-foreground">
                {text(locale, "Schedule preferences", "时间偏好")}
              </legend>
              <div
                className={cn(
                  "clear-both grid min-w-0 gap-x-2 gap-y-1 @min-[40rem]/filters:flex @min-[40rem]/filters:flex-wrap",
                  locale === "zh"
                    ? "@min-[19rem]/filters:grid-cols-2"
                    : "@min-[31rem]/filters:grid-cols-2",
                )}
              >
                {options.hasTimedMeetings ? (
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-1 gap-y-1">
                    <label
                      className="inline-flex min-h-8 cursor-pointer items-center gap-2 text-meta text-secondary-foreground"
                      htmlFor={`${id}-early`}
                    >
                      <input
                        className="size-4 shrink-0 [accent-color:var(--primary)] focus-visible:[outline:2px_solid_var(--ring)] focus-visible:outline-offset-[3px]"
                        id={`${id}-early`}
                        type="checkbox"
                        checked={filters.excludeEarly}
                        onChange={(event) =>
                          setFilters((current) => ({
                            ...current,
                            excludeEarly: event.target.checked,
                          }))
                        }
                      />
                      {text(locale, "No classes before", "排除早于")}
                    </label>
                    <TimeCutoffSelect
                      value={filters.earlyCutoffMinute ?? 9 * 60}
                      label={text(locale, "Early class cutoff", "最早上课时间")}
                      locale={locale}
                      onChange={(minute) =>
                        setFilters((current) => ({
                          ...current,
                          earlyCutoffMinute: minute,
                          excludeEarly: true,
                        }))
                      }
                    />
                  </div>
                ) : null}
                {options.hasTimedMeetings ? (
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-1 gap-y-1">
                    <label
                      className="inline-flex min-h-8 cursor-pointer items-center gap-2 text-meta text-secondary-foreground"
                      htmlFor={`${id}-late`}
                    >
                      <input
                        className="size-4 shrink-0 [accent-color:var(--primary)] focus-visible:[outline:2px_solid_var(--ring)] focus-visible:outline-offset-[3px]"
                        id={`${id}-late`}
                        type="checkbox"
                        checked={filters.excludeLate}
                        onChange={(event) =>
                          setFilters((current) => ({
                            ...current,
                            excludeLate: event.target.checked,
                          }))
                        }
                      />
                      {text(locale, "No classes after", "排除晚于")}
                    </label>
                    <TimeCutoffSelect
                      value={filters.lateCutoffMinute ?? 18 * 60}
                      label={text(locale, "Late class cutoff", "最晚下课时间")}
                      locale={locale}
                      onChange={(minute) =>
                        setFilters((current) => ({
                          ...current,
                          lateCutoffMinute: minute,
                          excludeLate: true,
                        }))
                      }
                    />
                  </div>
                ) : null}
                {options.hasWeekendMeetings ? (
                  <label
                    className="inline-flex min-h-8 cursor-pointer items-center gap-2 text-meta text-secondary-foreground"
                    htmlFor={`${id}-weekends`}
                  >
                    <input
                      className="size-4 shrink-0 [accent-color:var(--primary)] focus-visible:[outline:2px_solid_var(--ring)] focus-visible:outline-offset-[3px]"
                      id={`${id}-weekends`}
                      type="checkbox"
                      checked={filters.excludeWeekends}
                      onChange={(event) =>
                        setFilters((current) => ({
                          ...current,
                          excludeWeekends: event.target.checked,
                        }))
                      }
                    />
                    {text(locale, "No weekends", "排除周末")}
                  </label>
                ) : null}
              </div>
            </fieldset>
          ) : null}
        </div>
      </details>
      <div className="m-[15px_0_5px] flex items-center justify-between gap-2.5 text-meta max-[640px]:gap-1 max-[380px]:items-start">
        <p
          className="m-0 font-semibold text-secondary-foreground max-[380px]:pt-[7px] max-[380px]:text-meta"
          role="status"
          aria-live="polite"
          title={
            course.sectionsPartial
              ? text(
                  locale,
                  "Counts reflect loaded sections",
                  "仅统计已加载班次",
                )
              : undefined
          }
        >
          {text(
            locale,
            `${matchCount} match · ${course.sections.length - matchCount} don't match`,
            `${matchCount} 个符合 · ${course.sections.length - matchCount} 个不符合`,
          )}
        </p>
        <div
          className="ml-auto flex [flex:0_0_auto] items-center gap-[7px] max-[380px]:grid max-[380px]:[justify-items:end] max-[380px]:gap-0.5"
          data-section-refresh-controls
        >
          <small className="text-meta whitespace-nowrap text-muted-foreground tabular-nums max-[380px]:row-[2]">
            {text(
              locale,
              `${refreshedCount}/${refreshTargets.length} updated`,
              `已刷新 ${refreshedCount}/${refreshTargets.length}`,
            )}
          </small>
          <button
            className="inline-flex min-h-7 items-center justify-center gap-[5px] rounded-[5px] p-[4px_7px] text-meta whitespace-nowrap text-secondary-foreground [border:1px_solid_var(--line)] hover:[border-color:var(--accent-border)] hover:bg-accent focus-visible:[outline:2px_solid_var(--ring)] focus-visible:outline-offset-[3px] disabled:cursor-default disabled:opacity-[0.5] max-[380px]:row-[1]"
            type="button"
            onClick={onRefresh}
            disabled={refreshing || (watch && !selected.length)}
          >
            <Iconify
              iconify="lucide:refresh-cw"
              size={12}
              className={
                refreshing
                  ? "[animation:spin_1s_linear_infinite] [@media_(prefers-reduced-motion:_reduce)]:[animation:none]!"
                  : undefined
              }
              aria-hidden="true"
            />
            {refreshing
              ? text(locale, "Refreshing…", "刷新中…")
              : watch
                ? text(locale, "Refresh selected", "刷新已选")
                : text(locale, "Refresh seats", "刷新空位")}
          </button>
        </div>
      </div>
      {course.sections.length && matchCount === 0 ? (
        <EmptyResult size={40}>
          {text(
            locale,
            "No sections match the filters. All sections remain below.",
            "没有符合筛选的班次，全部班次仍保留在下方。",
          )}
        </EmptyResult>
      ) : null}
      {course.sections.length ? (
        <ul className="m-0 list-none p-0" ref={listRef}>
          {rankedSections.map(({ section, matches }) => (
            <SectionRow
              key={section.id}
              section={section}
              locale={locale}
              compact={compact}
              subject={course.subject}
              matches={matches}
              highlighted={activeCount > 0}
              savedFocus={focusClassNumber === section.classNumber}
              saved={savedSectionIds.has(`${course.id}:${section.classNumber}`)}
              savedInstructors={savedInstructorIds}
              watch={watch}
              watched={selected.includes(section.classNumber)}
              onToggleWatch={() =>
                onSelect(
                  selected.includes(section.classNumber)
                    ? selected.filter((id) => id !== section.classNumber)
                    : [...selected, section.classNumber],
                )
              }
              onRefresh={() => onRefreshSection(section.classNumber)}
              commonFees={course.fees ?? []}
              onSave={() => {
                toggleSection(course, section);
              }}
              onSaveInstructor={(instructor) => {
                toggleInstructor(course, instructor);
              }}
            />
          ))}
        </ul>
      ) : (
        <EmptyResult>
          <strong>
            {course.sectionsPartial
              ? text(locale, "Section data is not loaded", "班次资料尚未加载")
              : text(locale, "No sections have been posted", "暂无已公布班次")}
          </strong>
        </EmptyResult>
      )}
      {focusAnnouncement ? (
        <p
          className="filter-match-count m-[8px_0_0] text-meta leading-[1.5] text-muted-foreground"
          role="status"
          aria-live="polite"
        >
          {focusAnnouncement}
        </p>
      ) : null}
    </div>
  );
}

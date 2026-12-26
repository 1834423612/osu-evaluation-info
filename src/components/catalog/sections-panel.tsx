"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { ReferenceInfo } from "@/components/reference/reference-info";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useCourseView } from "@/hooks/use-course-view";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Iconify } from "@/components/ui/icons";
import type { CatalogCourse } from "@/lib/catalog/types";
import {
  getSectionFilterOptions,
  rankSectionsForFilters,
  type SectionFilterState,
} from "@/lib/catalog/section-filters";
import { usePreferences } from "@/hooks/use-preferences";
import {
  instructorKey,
  isInstructorSavedForCourse,
} from "@/lib/catalog/saved-instructor";
import { useSyllabusTeachers } from "@/hooks/use-syllabus-teachers";
import { text, type Locale } from "@/lib/i18n";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SectionRow } from "./section-row";
import { Button } from "@/components/ui/button";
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

const QUARTER_HOURS = Array.from({ length: 96 }, (_, index) => index * 15);

function TimeCutoffSelect({
  value,
  label,
  onChange,
  disabled,
}: {
  value: number;
  label: string;
  onChange: (minute: number) => void;
  disabled: boolean;
}) {
  const id = useId();
  return (
    <div className="dw-field dw-inline-field">
      <label htmlFor={id}>{label}</label>
      <Select
        value={String(value)}
        disabled={disabled}
        onValueChange={(value) => onChange(Number(value))}
      >
        <SelectTrigger
          id={id}
          className="dw-select"
          size="sm"
          aria-label={label}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent
          position="popper"
          className="waho-detail dw-select-popup"
          collisionPadding={10}
          sideOffset={4}
        >
          <SelectGroup>
            {QUARTER_HOURS.map((minute) => (
              <SelectItem
                className="dw-option"
                value={String(minute)}
                key={minute}
              >
                {`${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </div>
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
}) {
  const refreshTargets = course.sections.filter(
    (s) => !watch || selected.includes(s.classNumber),
  );
  const refreshedCount = refreshTargets.filter(
    (s) => s.availabilityState === "ready",
  ).length;
  const [filters, setFilters] = useState<SectionFilterState>(emptyFilters);
  const [filterView, setFilterView] = useCourseView("sectionFilters");
  const filtersOpen = filterView === "open";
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
  const people = useMemo(
    () => [
      ...new Map(
        course.sections.flatMap((section) =>
          section.instructors.map(
            (person) =>
              [instructorKey(person.email || person.name), person] as const,
          ),
        ),
      ).values(),
    ],
    [course.sections],
  );
  const teachers = useSyllabusTeachers(course, people);
  const savedSectionIds = new Set(savedSections.map((section) => section.id));
  const savedInstructorIds = useMemo(
    () =>
      new Set(
        people
          .filter((person) =>
            isInstructorSavedForCourse(savedInstructors, course.id, person),
          )
          .map((person) => instructorKey(person.email || person.name)),
      ),
    [course.id, people, savedInstructors],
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
          `Class ${focusClassNumber} highlighted.`,
          `已定位并标亮班次 ${focusClassNumber}。`,
        )
      : course.sectionsPartial
        ? ""
        : text(
            locale,
            `Class ${focusClassNumber} is not in the current course listing.`,
            `当前课程列表中未找到班次 ${focusClassNumber}。`,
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
      // Expanded rows can exceed the drawer height. Keep the disclosure in view.
      block: "start",
    });
    target
      .querySelector<HTMLButtonElement>("button")
      ?.focus({ preventScroll: true });
  }, [course.id, savedFocusFound, focusClassNumber]);
  return (
    <section
      className="dw-sections"
      aria-label={text(locale, "Course sections", "开课班次")}
    >
      <div
        className="dw-filter-box mb-3 border-b border-border"
        data-section-filter-disclosure
      >
        <div className="dw-filter-heading px-0!">
          <Button
            type="button"
            variant="ghost"
            className="dw-text-button max-w-full pl-0! text-left text-control! leading-snug! whitespace-normal text-primary!"
            aria-expanded={filtersOpen}
            aria-controls={id}
            onClick={() => setFilterView(filtersOpen ? "closed" : "open")}
          >
            <Iconify iconify="lucide:sliders-horizontal" size={15} />
            {text(locale, "Section preferences", "筛选班次")}
            {activeCount > 0 && <span className="dw-count">{activeCount}</span>}
            <Iconify
              iconify={
                filtersOpen ? "lucide:chevron-up" : "lucide:chevron-down"
              }
              size={14}
            />
          </Button>
          <span className="dw-filter-note text-meta!">
            {text(
              locale,
              "Matches first; other sections remain",
              "符合的优先显示，其余保留",
            )}
          </span>
          {activeCount > 0 && (
            <Button
              type="button"
              variant="ghost"
              className="dw-text-button"
              onClick={() => setFilters(emptyFilters())}
            >
              {text(locale, "Reset", "重置")}
            </Button>
          )}
        </div>
        <div
          className="dw-filter-content @max-[16rem]/details:grid-cols-1!"
          id={id}
          hidden={!filtersOpen}
        >
          {(
            [
              {
                key: "components",
                title: text(locale, "Type", "班次类型"),
                topic: "components",
                values: options.components,
              },
              {
                key: "instructionModes",
                title: text(locale, "Delivery", "授课方式"),
                topic: "instruction-modes",
                values: options.instructionModes,
              },
              {
                key: "days",
                title: text(locale, "Days", "上课日期"),
                topic: null,
                values: options.days,
              },
            ] as const
          ).map((group) => (
            <div
              key={group.key}
              className={
                group.key === "days"
                  ? "dw-filter-line col-span-full"
                  : "dw-filter-line"
              }
            >
              <div
                className="dw-filter-label min-w-0 flex-wrap text-meta! font-semibold whitespace-normal!"
                id={`${id}-${group.key}`}
              >
                {group.title}
                {group.topic && (
                  <ReferenceInfo topic={group.topic} locale={locale} />
                )}
              </div>
              <ToggleGroup
                spacing={2}
                size="sm"
                type="multiple"
                role="group"
                className={
                  group.key === "days"
                    ? "dw-choices min-w-0 gap-1"
                    : "dw-choices min-w-0 gap-1.5"
                }
                aria-labelledby={`${id}-${group.key}`}
                value={Array.from<string | number>(filters[group.key]).map(
                  String,
                )}
                onValueChange={(values) =>
                  setFilters((current) => ({
                    ...current,
                    [group.key]:
                      group.key === "days"
                        ? new Set(values.map(Number))
                        : new Set(values),
                  }))
                }
              >
                {group.values.map((value) => (
                  <ToggleGroupItem
                    key={value}
                    value={String(value)}
                    className={
                      group.key === "days"
                        ? "dw-choice dw-day-choice min-h-8 min-w-9 border border-transparent bg-secondary px-0.5 text-meta! hover:bg-card aria-pressed:bg-foreground aria-pressed:text-background"
                        : "dw-choice min-h-8 max-w-full border border-[var(--dw-line)] bg-card px-2 py-1 text-meta! wrap-anywhere hover:border-primary hover:bg-[var(--dw-brand-soft)] hover:text-primary aria-pressed:border-primary aria-pressed:bg-[var(--dw-brand-soft)] aria-pressed:font-semibold! aria-pressed:text-primary aria-pressed:inset-ring-1 aria-pressed:inset-ring-primary"
                    }
                    data-analytics-action="section_filter"
                    data-analytics-label={
                      {
                        components: "component",
                        instructionModes: "instruction_mode",
                        days: "meeting_day",
                      }[group.key]
                    }
                    data-analytics-value={
                      typeof value === "number" ? DAYS[locale][value] : value
                    }
                  >
                    {typeof value === "number" ? DAYS[locale][value] : value}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
          ))}
          <div className="dw-time-preferences">
            {(["early", "late"] as const).map((time) => {
              const early = time === "early";
              const toggle = early ? "excludeEarly" : "excludeLate";
              const cutoff = early ? "earlyCutoffMinute" : "lateCutoffMinute";
              return (
                <div key={time} className="dw-time-control">
                  <label className="dw-check">
                    <Checkbox
                      checked={filters[toggle]}
                      onCheckedChange={(nextChecked) =>
                        setFilters({
                          ...filters,
                          [toggle]: nextChecked,
                        })
                      }
                    />
                    {early
                      ? text(locale, "Exclude before", "排除早于")
                      : text(locale, "Exclude after", "排除晚于")}
                  </label>
                  <TimeCutoffSelect
                    disabled={!filters[toggle]}
                    label={
                      early
                        ? text(locale, "Earliest start", "最早上课时间")
                        : text(locale, "Latest end", "最晚下课时间")
                    }
                    value={filters[cutoff] ?? (early ? 9 * 60 : 18 * 60)}
                    onChange={(minute) =>
                      setFilters((current) => ({
                        ...current,
                        [cutoff]: minute,
                      }))
                    }
                  />
                </div>
              );
            })}
            {options.hasWeekendMeetings && (
              <label className="dw-check">
                <Checkbox
                  checked={filters.excludeWeekends}
                  onCheckedChange={(nextChecked) =>
                    setFilters({
                      ...filters,
                      excludeWeekends: nextChecked,
                    })
                  }
                />
                {text(locale, "Exclude weekends", "排除周末")}
              </label>
            )}
          </div>
        </div>
      </div>
      <div className="dw-list-heading">
        <span role="status">
          <strong>{matchCount}</strong>
          {text(locale, matchCount === 1 ? " match" : " matches", " 个符合")}
          {matchCount !== rankedSections.length && (
            <span className="dw-muted">
              {" "}
              · {rankedSections.length - matchCount}{" "}
              {text(locale, "other", "个不符合")}
            </span>
          )}
          {course.sectionsPartial && (
            <span className="dw-status dw-status-amber">
              {text(locale, "Partial roster", "部分班次")}
            </span>
          )}
        </span>
        <div className="dw-inline" data-section-refresh-controls>
          <small className="dw-muted">
            {text(
              locale,
              `Checked ${refreshedCount}/${refreshTargets.length}`,
              `已刷新 ${refreshedCount}/${refreshTargets.length}`,
            )}
          </small>
          <Button
            type="button"
            variant="outline"
            className="dw-button"
            disabled={refreshing || !refreshTargets.length}
            onClick={onRefresh}
          >
            <Iconify iconify="lucide:refresh-cw" size={13} />
            {refreshing
              ? text(locale, "Checking", "刷新中")
              : watch
                ? text(locale, "Refresh selected", "刷新已选")
                : text(locale, "Refresh seats", "刷新空位")}
          </Button>
        </div>
      </div>
      <ul className="dw-section-list" ref={listRef}>
        {rankedSections.map(({ section, matches }) => (
          <SectionRow
            termCode={course.termCode}
            key={`${section.id || section.classNumber}:${focusClassNumber === section.classNumber}`}
            section={section}
            locale={locale}
            subject={course.subject}
            matches={matches}
            savedFocus={focusClassNumber === section.classNumber}
            saved={savedSectionIds.has(`${course.id}:${section.classNumber}`)}
            savedInstructors={savedInstructorIds}
            teachers={teachers}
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
      {!rankedSections.length && (
        <div className="dw-empty">
          <Iconify iconify="lucide:calendar-days" size={22} />
          <strong>
            {text(locale, "No published sections", "暂无已公布班次")}
          </strong>
          <p>
            {course.sectionsPartial
              ? text(
                  locale,
                  "The roster is still loading. Try again shortly.",
                  "目录仍在补全，请稍后刷新。",
                )
              : text(
                  locale,
                  "No section information was returned for this term.",
                  "当前学期未返回班次信息。",
                )}
          </p>
        </div>
      )}
      {focusAnnouncement && (
        <p className="dw-muted dw-small" role="status">
          {focusAnnouncement}
        </p>
      )}
    </section>
  );
}

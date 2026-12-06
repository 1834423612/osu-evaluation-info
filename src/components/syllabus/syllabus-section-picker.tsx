"use client";
import { cn } from "@/lib/utils";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { useId, useState } from "react";
import { EmptyResult } from "@/components/brand/empty-result";
import { Iconify } from "@/components/ui/icons";

import { useSavedSyllabi } from "@/hooks/use-saved-syllabi";
import type { useSyllabusDocuments } from "@/hooks/use-syllabus-documents";
import { useSyllabusTeachers } from "@/hooks/use-syllabus-teachers";
import {
  DEFAULT_SYLLABUS_FILTERS,
  syllabusChoices,
  type SyllabusChoiceFilters,
} from "@/lib/syllabus/choices";
import { syllabusHasUpdate } from "@/lib/syllabus/saved";
import { formatSyllabusTime } from "@/lib/syllabus/time";
import type { CatalogCourse, CatalogSection } from "@/lib/catalog/types";
import type { SyllabusEntry } from "@/lib/syllabus/types";
import { text, type Locale } from "@/lib/i18n";
import { SyllabusTeachers } from "./syllabus-teachers";
import { unpostedMeetingLabel } from "@/lib/catalog/presentation";
import { ReferenceInfo } from "@/components/reference/reference-info";
export function SyllabusSectionPicker({
  items,
  value,
  onChange,
  locale,
  course,
  documentState,
}: {
  items: {
    entry: SyllabusEntry;
    section: CatalogSection;
  }[];
  value: string;
  onChange: (value: string) => void;
  locale: Locale;
  course: CatalogCourse;
  documentState: ReturnType<typeof useSyllabusDocuments>;
}) {
  const { savedSyllabi, toggle } = useSavedSyllabi();
  const { documents, missing, unavailable } = documentState;
  const teachers = useSyllabusTeachers(
    course,
    course.sections.flatMap((section) => section.instructors),
  );
  const [filters, setFilters] = useState<SyllabusChoiceFilters>(
    DEFAULT_SYLLABUS_FILTERS,
  );
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersId = useId();
  const rows = syllabusChoices(
    items,
    course.sections,
    teachers,
    unavailable,
    filters,
  );
  const readable = rows.filter(
    ({ entry }) => entry && documents[entry.code]?.data.components.length,
  ).length;
  const checking = rows.filter(
    ({ entry }) => entry && documents[entry.code] === undefined,
  ).length;
  const active =
    filters.role !== "all" || filters.minimum > 0 || filters.sort !== "default";
  return (
    <section
      className="dw-syllabus"
      aria-label={text(locale, "Syllabus", "教学大纲")}
    >
      <div className="dw-syllabus-heading">
        <div className="dw-inline">
          <Iconify iconify="lucide:file-text" size={17} />
          <strong>
            {text(
              locale,
              `${readable} available syllabi`,
              `${readable} 份可用大纲`,
            )}
          </strong>
          <span className="dw-muted">
            · {rows.length} {text(locale, "sections", "个班次")}
            {checking
              ? text(
                  locale,
                  ` · ${checking} checking`,
                  ` · ${checking} 份核验中`,
                )
              : ""}
          </span>
          <ReferenceInfo topic="scoring" locale={locale} />
        </div>
        <button
          type="button"
          className="dw-button"
          aria-controls={filtersId}
          aria-expanded={filtersOpen}
          data-active={active}
          onClick={() => setFiltersOpen(!filtersOpen)}
        >
          <Iconify iconify="lucide:sliders-horizontal" size={14} />
          {text(locale, "Filter & sort", "筛选与排序")}
        </button>
      </div>
      {filtersOpen ? (
        <div id={filtersId} className="dw-syllabus-filters">
          <div className="dw-syllabus-filter-fields">
            <label className="dw-field">
              {text(locale, "Staff type", "员工类型")}
              <ChoiceSelect
                className="dw-select"
                aria-label={text(locale, "Filter staff type", "筛选员工类型")}
                value={filters.role}
                onValueChange={(value) =>
                  setFilters({ ...filters, role: value })
                }
              >
                {[
                  ["all", "All types", "全部类型"],
                  ["faculty", "Faculty", "教授／讲师"],
                  ["assistant", "Assistants", "助教／助理"],
                  ["research", "Research", "科研人员"],
                  ["emeritus", "Emeritus", "荣休教师"],
                  ["staff", "Other staff", "其他员工"],
                  ["unknown", "Unverified", "身份未确认"],
                ].map(([value, en, zh]) => (
                  <option key={value} value={value}>
                    {text(locale, en, zh)}
                  </option>
                ))}
              </ChoiceSelect>
            </label>
            <label className="dw-field">
              {text(locale, "Score source", "评分来源")}
              <ChoiceSelect
                className="dw-select"
                aria-label={text(locale, "Rating source", "评分来源")}
                value={filters.source}
                onValueChange={(value) =>
                  setFilters({
                    ...filters,
                    source: value as SyllabusChoiceFilters["source"],
                  })
                }
              >
                {["RMP", "SEI", "SSLE"].map((source) => (
                  <option key={source}>{source}</option>
                ))}
              </ChoiceSelect>
            </label>
            <label className="dw-field">
              {text(locale, "Minimum score", "最低评分")}
              <ChoiceSelect
                className="dw-select"
                aria-label={text(locale, "Minimum score", "最低评分")}
                value={filters.minimum}
                onValueChange={(value) =>
                  setFilters({ ...filters, minimum: Number(value) })
                }
              >
                <option value={0}>
                  {text(locale, "Any score", "不限评分")}
                </option>
                {[3, 3.5, 4, 4.5].map((score) => (
                  <option key={score} value={score}>
                    ≥ {score} / 5
                  </option>
                ))}
              </ChoiceSelect>
            </label>
            <label className="dw-field">
              {text(locale, "Order", "排序")}
              <ChoiceSelect
                className="dw-select"
                aria-label={text(locale, "Syllabus order", "大纲排序")}
                value={filters.sort}
                onValueChange={(value) =>
                  setFilters({
                    ...filters,
                    sort: value as SyllabusChoiceFilters["sort"],
                  })
                }
              >
                <option value="default">
                  {text(locale, "Default order", "默认顺序")}
                </option>
                <option value="desc">
                  {text(locale, "Score: high to low", "评分从高到低")}
                </option>
                <option value="asc">
                  {text(locale, "Score: low to high", "评分从低到高")}
                </option>
              </ChoiceSelect>
            </label>
            {active ? (
              <button
                type="button"
                className="cursor-pointer justify-self-start text-meta text-primary"
                onClick={() => setFilters(DEFAULT_SYLLABUS_FILTERS)}
              >
                {text(locale, "Reset", "重置")}
              </button>
            ) : null}
          </div>
          <p>
            {text(
              locale,
              "Team-taught sections use the mean of available teacher scores from the selected source. Missing scores stay unknown. Nonmatches stay below.",
              "合授班次按所选来源的有效教师评分取均值；缺失评分不补零，不符合条件的卡片保留在下方。",
            )}
          </p>
        </div>
      ) : null}
      {active && !rows.some((row) => row.available && row.matches) ? (
        <EmptyResult size={40}>
          {text(
            locale,
            "No matching published syllabi. All sections are still listed below.",
            "没有符合条件的已发布大纲，所有班次仍保留在下方。",
          )}
        </EmptyResult>
      ) : null}
      <div
        className={cn(
          "dw-syllabus-choices",
          rows.length > 4 && "dw-many-choices",
        )}
        role="radiogroup"
        tabIndex={0}
        aria-label={text(locale, "Choose a section syllabus", "选择班次大纲")}
        data-native-syllabus-scroll
      >
        {rows.map(({ entry, section, available, matches }) => {
          const key = entry?.code ?? `unpublished-${section.classNumber}`;
          const selected = Boolean(entry && value === entry.code);
          const saved =
            entry && savedSyllabi.find((item) => item.id === entry.code);
          const result = entry ? documents[entry.code] : undefined;
          return (
            <div
              key={key}
              className="dw-syllabus-choice"
              data-syllabus-card={key}
              data-selected={selected}
              data-matches={matches}
              data-filter-match={matches}
              data-available={available}
            >
              <div className="dw-syllabus-choice-top">
                <label className="dw-syllabus-radio">
                  <input
                    type="radio"
                    name={`syllabus-${course.id}`}
                    checked={selected}
                    disabled={!available}
                    onChange={() => onChange(key)}
                    aria-label={text(
                      locale,
                      `Read syllabus #${section.classNumber}`,
                      `阅读大纲 #${section.classNumber}`,
                    )}
                  />
                  <strong>
                    {section.component} {section.section}
                  </strong>
                  <span>#{section.classNumber}</span>
                </label>
                <div className="dw-inline">
                  {!available ? (
                    <span className="dw-status dw-status-amber">
                      {entry && !missing.has(entry.code)
                        ? text(locale, "Temporarily unavailable", "暂无法读取")
                        : text(
                            locale,
                            "No published syllabus found",
                            "未找到已发布大纲",
                          )}
                    </span>
                  ) : (
                    !result && (
                      <span className="dw-status">
                        {text(locale, "Checking document", "正在核验文档")}
                      </span>
                    )
                  )}
                  {saved && syllabusHasUpdate(saved) && (
                    <span className="dw-status dw-status-amber">
                      {text(locale, "Source updated", "来源版本更新")}
                    </span>
                  )}
                  <button
                    type="button"
                    className="dw-icon-button"
                    aria-pressed={Boolean(saved)}
                    disabled={!saved && !available}
                    aria-label={text(
                      locale,
                      `${saved ? "Unsave" : "Save"} syllabus #${section.classNumber}`,
                      `${saved ? "取消收藏" : "收藏"}大纲 #${section.classNumber}`,
                    )}
                    onClick={() =>
                      entry &&
                      toggle(course, section, entry, result ?? undefined)
                    }
                  >
                    <Iconify iconify="lucide:bookmark" size={15} />
                  </button>
                </div>
              </div>
              <SyllabusTeachers
                people={section.instructors}
                course={course}
                locale={locale}
                data={teachers}
              />
              <div className="dw-syllabus-choice-bottom">
                <span>{section.instructionMode}</span>
                <ReferenceInfo topic="instruction-modes" locale={locale} />
              </div>
              <div className="dw-syllabus-meetings">
                {section.meetings.map((meeting, index) => (
                  <span data-section-meeting key={index}>
                    {meeting.days
                      .map((day) =>
                        locale === "zh"
                          ? `周${["一", "二", "三", "四", "五", "六", "日"][day]}`
                          : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][
                              day
                            ],
                      )
                      .join("/")}{" "}
                    {meeting.startTime
                      ? `${meeting.startTime}–${meeting.endTime ?? "—"}`
                      : unpostedMeetingLabel(
                          locale,
                          section.instructionMode,
                          meeting,
                        )}
                    {meeting.location && ` · ${meeting.location}`}
                    {(meeting.startDate || meeting.endDate) &&
                      ` · ${meeting.startDate ?? "—"} – ${meeting.endDate ?? "—"}`}
                  </span>
                ))}
              </div>
              {result && (
                <span className="dw-syllabus-choice-date">
                  {result.source === "backup"
                    ? text(
                        locale,
                        "Archived · source updated",
                        "历史备份 · 官方更新",
                      )
                    : text(locale, "Source updated", "官方更新")}{" "}
                  <time dateTime={result.data.modifiedAt ?? undefined}>
                    {formatSyllabusTime(result.data.modifiedAt, locale) ||
                      text(locale, "Not provided", "未提供")}
                  </time>
                </span>
              )}
              {!matches && (
                <span className="dw-not-match">
                  {text(
                    locale,
                    "Outside current preferences",
                    "不符合当前筛选",
                  )}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

"use client";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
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
import { SectionMeetings } from "@/components/catalog/section-meetings";
import { ReferenceInfo } from "@/components/reference/reference-info";
const filterRow =
  "flex min-w-0 flex-wrap items-center justify-between gap-x-3 text-control text-muted-foreground";
const filterChoice =
  "min-h-11 max-w-full gap-2 rounded-none border-0 bg-transparent px-1 font-semibold text-[var(--dw-blue)] hover:bg-[var(--dw-surface)]";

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
              `${readable} available ${readable === 1 ? "syllabus" : "syllabi"}`,
              `${readable} 份可用大纲`,
            )}
          </strong>
          <span className="dw-muted">
            · {rows.length}{" "}
            {text(locale, rows.length === 1 ? "section" : "sections", "个班次")}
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
          className="inline-flex min-h-10 items-center gap-2 font-semibold text-primary hover:underline aria-expanded:underline"
          aria-controls={filtersId}
          aria-expanded={filtersOpen}
          data-active={active}
          onClick={() => setFiltersOpen(!filtersOpen)}
        >
          <Iconify iconify="lucide:sliders-horizontal" size={14} />
          {text(locale, "Filter & sort", "筛选与排序")}
          <Iconify
            iconify={filtersOpen ? "lucide:chevron-up" : "lucide:chevron-down"}
            size={14}
          />
        </button>
      </div>
      {filtersOpen ? (
        <div
          id={filtersId}
          className="mb-4 grid gap-3 border-t border-[var(--dw-line)] pt-2 @min-[42rem]/details:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] @min-[42rem]/details:gap-8"
        >
          <div className="divide-y divide-[var(--dw-line)]">
            <label className={filterRow}>
              {text(locale, "Staff type", "员工类型")}
              <ChoiceSelect
                className={filterChoice}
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
            <label className={filterRow}>
              {text(locale, "Score source", "评分来源")}
              <ChoiceSelect
                className={filterChoice}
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
            <label className={filterRow}>
              {text(locale, "Minimum score", "最低评分")}
              <ChoiceSelect
                className={filterChoice}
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
            <label className={filterRow}>
              {text(locale, "Order", "排序")}
              <ChoiceSelect
                className={filterChoice}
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
                className="min-h-10 w-full cursor-pointer text-left text-control font-semibold text-primary hover:underline"
                onClick={() => setFilters(DEFAULT_SYLLABUS_FILTERS)}
              >
                {text(locale, "Reset", "重置")}
              </button>
            ) : null}
          </div>
          <p className="text-meta leading-5 text-muted-foreground @min-[42rem]/details:pt-3">
            {text(
              locale,
              "Team-taught sections use the mean of available teacher scores from the selected source. Missing scores stay unknown. Nonmatches stay below.",
              "合授班次按所选来源的有效教师评分取均值。缺失评分不补零，不符合条件的班次保留在下方。",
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
      <RadioGroup
        value={value ?? ""}
        name={`syllabus-${course.id}`}
        onValueChange={onChange}
        className={cn(
          "dw-syllabus-choices block gap-0",
          rows.length > 4 && "dw-many-choices",
        )}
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
              className="dw-syllabus-choice relative isolate min-w-0 border-b border-[var(--dw-line)] p-2.5 last:border-b-0 hover:bg-[var(--dw-surface)] data-[selected=true]:bg-[var(--dw-amber-soft)] data-[selected=true]:shadow-[inset_3px_0_0_var(--dw-brand)] @min-[38rem]/details:px-4"
              data-syllabus-card={key}
              data-selected={selected}
              data-matches={matches}
              data-filter-match={matches}
              data-available={available}
            >
              <div className="dw-syllabus-choice-top">
                <label className="dw-syllabus-radio">
                  <RadioGroupItem
                    value={key}
                    disabled={!available}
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
              <div className="grid min-w-0 gap-2 @min-[54rem]/details:grid-cols-[minmax(0,1.85fr)_minmax(0,1fr)] @min-[54rem]/details:gap-6">
                <SyllabusTeachers
                  people={section.instructors}
                  course={course}
                  locale={locale}
                  data={teachers}
                />
                <div className="grid min-w-0 content-start gap-2 border-t border-[var(--dw-line)] pt-2 @min-[54rem]/details:border-t-0 @min-[54rem]/details:border-l @min-[54rem]/details:pl-5">
                  {section.instructionMode && (
                    <div className="flex w-fit items-center gap-1 text-meta font-medium text-secondary-foreground">
                      {section.instructionMode}
                      <ReferenceInfo
                        topic="instruction-modes"
                        locale={locale}
                      />
                    </div>
                  )}
                  <div className="dw-section-meetings">
                    <SectionMeetings section={section} locale={locale} />
                  </div>
                </div>
              </div>
              {result && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-border pt-2 text-meta text-muted-foreground">
                  <Iconify iconify="lucide:history" size={12} />
                  {result.source === "backup"
                    ? text(
                        locale,
                        "Archived · source updated",
                        "历史备份 · 官方更新",
                      )
                    : text(locale, "Source updated", "官方更新")}
                  <time dateTime={result.data.modifiedAt ?? undefined}>
                    {formatSyllabusTime(result.data.modifiedAt, locale) ||
                      text(locale, "Not provided", "未提供")}
                  </time>
                </div>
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
      </RadioGroup>
    </section>
  );
}

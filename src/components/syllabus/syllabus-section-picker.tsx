"use client";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { useId, useState } from "react";
import { EmptyResult } from "@/components/brand/empty-result";
import { Iconify } from "@/components/ui/icons";
import { RadioGroup } from "radix-ui";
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
  const active =
    filters.role !== "all" || filters.minimum > 0 || filters.sort !== "default";
  const days =
    locale === "zh"
      ? ["一", "二", "三", "四", "五", "六", "日"]
      : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  return (
    <div className="m-[10px_0_18px] rounded-[12px] p-3 [background:#f1f3f5] [border:1px_solid_#c9ced5] max-[600px]:p-2">
      <div className="mb-2.5 flex items-center gap-[7px] text-meta text-secondary-foreground max-[600px]:flex-wrap max-[600px]:gap-1.5 max-[600px]:text-meta">
        <Iconify iconify="lucide:file-text" size={13} />
        <strong className="font-semibold">
          {text(
            locale,
            `${rows.filter((row) => row.available).length} available syllabi · ${rows.length} sections`,
            `${rows.filter((row) => row.available).length} 份可用大纲 · ${rows.length} 个班次`,
          )}
        </strong>
        <ReferenceInfo topic="scoring" locale={locale} />
        <button
          type="button"
          className="ml-auto inline-flex min-h-7.5 shrink-0 cursor-pointer items-center gap-[5px] rounded-[6px] bg-card p-[4px_8px] text-meta text-secondary-foreground [border:1px_solid_#c9ced5] max-[600px]:text-meta [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[2px] [&[data-active='true']]:[border-color:var(--accent-border)] [&[data-active='true']]:text-primary"
          aria-expanded={filtersOpen}
          aria-controls={filtersId}
          data-active={active}
          onClick={() => setFiltersOpen(!filtersOpen)}
        >
          <Iconify iconify="lucide:sliders-horizontal" size={12} />
          {text(locale, "Filter & sort", "筛选与排序")}
          {active ? " ·" : ""}
        </button>
      </div>
      {filtersOpen ? (
        <div
          id={filtersId}
          className="mb-3 grid grid-cols-[repeat(4,_minmax(0,_1fr))] items-end gap-2.5 rounded-[8px] bg-card p-3 [border:1px_solid_#c9ced5] max-[600px]:grid-cols-[repeat(2,_minmax(0,_1fr))] max-[600px]:p-2.5"
        >
          <label className="grid gap-1.25 text-meta text-secondary-foreground">
            {text(locale, "Staff type", "员工类型")}
            <ChoiceSelect
              className="min-h-8 w-full min-w-0 rounded-[5px] border border-[#c9ced5] bg-[#fafbfc] px-1.75 py-1 text-meta text-foreground"
              aria-label={text(locale, "Filter staff type", "筛选员工类型")}
              value={filters.role}
              onValueChange={(value) => setFilters({ ...filters, role: value })}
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
          <label className="grid gap-1.25 text-meta text-secondary-foreground">
            {text(locale, "Score source", "评分来源")}
            <ChoiceSelect
              className="min-h-8 w-full min-w-0 rounded-[5px] border border-[#c9ced5] bg-[#fafbfc] px-1.75 py-1 text-meta text-foreground"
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
          <label className="grid gap-1.25 text-meta text-secondary-foreground">
            {text(locale, "Minimum score", "最低评分")}
            <ChoiceSelect
              className="min-h-8 w-full min-w-0 rounded-[5px] border border-[#c9ced5] bg-[#fafbfc] px-1.75 py-1 text-meta text-foreground"
              aria-label={text(locale, "Minimum score", "最低评分")}
              value={filters.minimum}
              onValueChange={(value) =>
                setFilters({ ...filters, minimum: Number(value) })
              }
            >
              <option value={0}>{text(locale, "Any score", "不限评分")}</option>
              {[3, 3.5, 4, 4.5].map((score) => (
                <option key={score} value={score}>
                  ≥ {score} / 5
                </option>
              ))}
            </ChoiceSelect>
          </label>
          <label className="grid gap-1.25 text-meta text-secondary-foreground">
            {text(locale, "Order", "排序")}
            <ChoiceSelect
              className="min-h-8 w-full min-w-0 rounded-[5px] border border-[#c9ced5] bg-[#fafbfc] px-1.75 py-1 text-meta text-foreground"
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
          <p className="col-span-full m-0 text-meta leading-[1.6] text-muted-foreground">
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
      <RadioGroup.Root
        className="grid max-h-90 [scrollbar-width:thin] [scrollbar-gutter:stable] grid-cols-[minmax(0,_1fr)] gap-2.5 overflow-y-auto [overscroll-behavior-y:auto] p-0.5 content-[start] max-[600px]:max-h-90"
        data-native-syllabus-scroll
        value={value}
        onValueChange={onChange}
        aria-label={text(locale, "Choose a section syllabus", "选择班次大纲")}
      >
        {rows.map(({ entry, section, available, matches }) => {
          const saved = entry
            ? savedSyllabi.find((item) => item.id === entry.code)
            : undefined;
          const result = entry ? documents[entry.code] : undefined;
          const updated = saved && syllabusHasUpdate(saved);
          const meeting = section.meetings[0];
          const schedule = meeting?.startTime
            ? `${meeting.days.length ? `${locale === "zh" ? "周" : ""}${meeting.days.map((day) => days[day]).join(locale === "zh" ? "、" : "/")} · ` : ""}${meeting.startTime}–${meeting.endTime ?? "?"}`
            : /online|distance/i.test(section.instructionMode)
              ? text(locale, "Online · flexible schedule", "线上 · 弹性时间")
              : text(locale, "Time TBA", "上课时间待定");
          return (
            <div
              key={entry?.code ?? `unpublished-${section.classNumber}`}
              className="relative isolate min-w-0 rounded-[9px] border border-[#cdd2d8] bg-card shadow-[0_1px_2px_#18223205] has-[[role=radio]:focus-visible]:outline-2 has-[[role=radio]:focus-visible]:outline-offset-2 has-[[role=radio]:focus-visible]:outline-ring data-[available=false]:border-[#d6c8a5] data-[available=false]:bg-[#fffdf8] data-[filter-match=false]:data-[available=true]:border-dashed data-[filter-match=false]:data-[available=true]:opacity-[0.68] data-[selected=true]:border-[#b85b6b] data-[selected=true]:shadow-[0_0_0_1px_#ba0c2f16]"
              data-selected={Boolean(entry && value === entry.code)}
              data-syllabus-card={
                entry?.code ?? `unpublished-${section.classNumber}`
              }
              data-available={available}
              data-filter-match={matches}
            >
              <div
                className={`flex items-center gap-2 rounded-t-lg border-b border-border px-3 py-2.25 max-[600px]:gap-1.25 max-[600px]:px-2.25 max-[600px]:py-1.75 ${entry && value === entry.code ? "bg-[#fbf4f5]" : !available ? "[background:repeating-linear-gradient(_135deg,_#faf5e9,_#faf5e9_12px,_#f3ead6_12px,_#f3ead6_14px_)]" : "bg-[#f8f9fa]"}`}
              >
                <RadioGroup.Item
                  value={entry?.code ?? `unpublished-${section.classNumber}`}
                  disabled={!available}
                  className="flex min-h-7.5 min-w-0 flex-1 cursor-pointer flex-wrap items-center gap-1.5 text-left text-meta text-secondary-foreground [&:not(:disabled)::after]:absolute [&:not(:disabled)::after]:inset-0 [&:not(:disabled)::after]:z-[1] [&:not(:disabled)::after]:rounded-[9px] [&:not(:disabled)::after]:content-['']"
                  aria-label={text(
                    locale,
                    `Read syllabus #${section.classNumber}`,
                    `阅读大纲 #${section.classNumber}`,
                  )}
                >
                  <span
                    className={`grid size-4 flex-[0_0_16px] place-items-center rounded-full border text-white ${entry && value === entry.code ? "border-primary bg-primary" : "border-[#b8bfc8] bg-card"}`}
                    aria-hidden="true"
                  >
                    {entry && value === entry.code ? (
                      <Iconify iconify="lucide:check" size={11} />
                    ) : null}
                  </span>
                  <span className="text-meta font-semibold text-foreground tabular-nums">
                    #{section.classNumber}
                  </span>
                  <span>
                    {section.component} {section.section}
                  </span>
                  {updated ? (
                    <span className="rounded-[4px] bg-accent p-[2px_5px] text-meta font-semibold text-primary [&::before]:mr-1 [&::before]:[display:inline-block] [&::before]:h-[5px] [&::before]:w-[5px] [&::before]:rounded-full [&::before]:bg-current [&::before]:[content:'']">
                      {text(locale, "Source updated", "来源版本更新")}
                    </span>
                  ) : null}
                  {!available ? (
                    <span className="text-meta [color:#86600e]">
                      {text(
                        locale,
                        entry && !missing.has(entry.code)
                          ? "Temporarily unavailable"
                          : "No published syllabus found",
                        entry && !missing.has(entry.code)
                          ? "暂无法读取"
                          : "未找到已发布大纲",
                      )}
                    </span>
                  ) : !matches ? (
                    <span className="text-meta [color:#86600e]">
                      {text(locale, "Outside filters", "不符合筛选")}
                    </span>
                  ) : null}
                </RadioGroup.Item>
                <button
                  type="button"
                  className="relative z-2 inline-flex min-h-7.5 shrink-0 cursor-pointer items-center justify-center gap-[5px] rounded-[5px] bg-card p-[4px_7px] text-meta font-medium whitespace-nowrap text-secondary-foreground [border:1px_solid_#d4d8de] max-[600px]:px-[5px] max-[600px]:text-meta [&:disabled]:cursor-default [&:disabled]:opacity-[0.4] [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[2px] [&:hover]:bg-secondary [&:hover]:text-foreground [&[aria-pressed='true']]:[border-color:var(--accent-border)] [&[aria-pressed='true']]:bg-accent [&[aria-pressed='true']]:text-primary"
                  disabled={!available}
                  aria-pressed={Boolean(saved)}
                  aria-label={text(
                    locale,
                    `${saved ? "Unsave" : "Save"} syllabus #${section.classNumber}`,
                    `${saved ? "取消收藏" : "收藏"}大纲 #${section.classNumber}`,
                  )}
                  onClick={() =>
                    entry && toggle(course, section, entry, result ?? undefined)
                  }
                >
                  <Iconify
                    iconify="lucide:bookmark"
                    size={14}
                    fill={saved ? "currentColor" : "none"}
                  />
                  <span>
                    {text(
                      locale,
                      saved ? "Saved syllabus" : "Save syllabus",
                      saved ? "已收藏大纲" : "收藏大纲",
                    )}
                  </span>
                </button>
              </div>
              <SyllabusTeachers
                interactiveClassName="relative z-2"
                people={section.instructors}
                course={course}
                locale={locale}
                data={teachers}
              />
              <div className="flex flex-wrap items-center gap-[4px_10px] p-[8px_12px_0] text-meta leading-[1.6] text-secondary-foreground [border-top:1px_solid_var(--line)] max-[600px]:px-2.5">
                <Iconify iconify="lucide:clock3" size={11} />
                <span>{schedule}</span>
                <span>{section.instructionMode}</span>
                <span className="relative z-2 inline-flex">
                  <ReferenceInfo topic="instruction-modes" locale={locale} />
                </span>
              </div>
              <div className="filter-match-count p-[3px_12px_9px] text-meta leading-[1.6] text-muted-foreground max-[600px]:px-2.5">
                {!entry ? (
                  text(
                    locale,
                    "The official index has no matching published document for this section yet.",
                    "官方索引暂未收录此班次的已发布文档。",
                  )
                ) : result ? (
                  <>
                    {result.source === "backup"
                      ? text(
                          locale,
                          "Archived · official update",
                          "历史备份 · 官方更新",
                        )
                      : text(locale, "Official update", "官方更新")}{" "}
                    {formatSyllabusTime(result.data.modifiedAt, locale) ? (
                      <time
                        dateTime={result.data.modifiedAt!}
                        title={result.data.modifiedAt!}
                      >
                        {formatSyllabusTime(result.data.modifiedAt, locale)}
                      </time>
                    ) : (
                      text(locale, "Not provided", "未提供")
                    )}
                  </>
                ) : result === null ? (
                  text(locale, "Update time unavailable", "更新时间暂不可用")
                ) : (
                  text(locale, "Checking update time…", "正在核验更新时间…")
                )}
              </div>
            </div>
          );
        })}
      </RadioGroup.Root>
    </div>
  );
}

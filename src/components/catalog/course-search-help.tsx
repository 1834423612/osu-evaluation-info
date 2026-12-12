"use client";
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { FILTER_KEYS } from "@/lib/catalog/filter-keys";
import { CourseFieldCombobox } from "./course-field-combobox";
import {
  parseCourseQuery,
  removeCourseQueryFilter,
  formatCourseQuery,
  type CourseQueryField,
  type CourseQuery,
} from "@/lib/catalog/course-query";

const fields = [
  [
    "prereq",
    "Prerequisite",
    "先修课程",
    "MATH 1151",
    "Find courses that mention this in their catalog prerequisite text.",
    "查找课程目录中将这门课列入先修要求的课程。",
  ],
  [
    "instructor",
    "Instructor",
    "教师姓名",
    "Alex Riverstone",
    "Enter part of a name or use * for missing letters, as in Al* Ri*.",
    "可输入部分姓名，也可用 * 代替不确定的字母，如 Al* Ri*。",
  ],
  [
    "title",
    "Course title",
    "课程标题",
    "Software Components",
    "Enter one or more words from the title in any order.",
    "输入英文标题中的一个或多个关键词，顺序不限。",
  ],
  [
    "subject",
    "Subject",
    "科目代码",
    "CSE",
    "Use a subject code or name, such as CSE or Computer Science.",
    "输入科目代码或英文名称，如 CSE 或 Computer Science。",
  ],
  [
    "number",
    "Course number",
    "课程号",
    "2221",
    "Use the full course number, including any decimal or letter suffix.",
    "输入完整课程号，保留小数部分和字母后缀。",
  ],
] as const;

function AdvancedFields({
  field,
  onChoose,
  locale,
  parsed,
  scope,
  onSearch,
}: {
  field: CourseQueryField;
  onChoose: (field: CourseQueryField) => void;
  locale: Locale;
  parsed?: CourseQuery;
  scope: string;
  onSearch?: (query: string) => void;
}) {
  const [, en, zh, example, hintEn, hintZh] = fields.find(
    ([name]) => name === field,
  )!;
  const hintId = useId();
  const [error, setError] = useState("");
  const [draft, setDraft] = useState(() =>
    Object.fromEntries(
      fields.map(([field]) => [
        field,
        parsed?.filters.find((filter) => filter.field === field)?.value ?? "",
      ]),
    ),
  );
  function editedQuery(skip?: CourseQueryField) {
    if (!parsed) return null;
    const filters = [...parsed.filters];
    for (const [field] of fields) {
      const index = filters.findIndex((filter) => filter.field === field);
      const value = field === skip ? "" : draft[field].trim();
      if (index >= 0)
        filters.splice(index, 1, ...(value ? [{ field, value }] : []));
      else if (value) filters.push({ field, value });
    }
    return formatCourseQuery({ text: parsed.text, filters });
  }
  function suggestionScope(field: CourseQueryField) {
    try {
      const query = editedQuery(field);
      if (query === null) return null;
      const current = new URLSearchParams(scope);
      const params = new URLSearchParams();
      for (const key of ["term", "campus", "subject", ...FILTER_KEYS]) {
        const value = current.get(key);
        if (value) params.set(key, value);
      }
      params.set("q", query);
      return params.toString();
    } catch {
      return null;
    }
  }
  return (
    <form
      className="grid min-w-0 items-start gap-3 border-y border-border bg-[#fffdf8] px-3 py-2 @min-[40rem]/query:grid-cols-[minmax(12rem,0.38fr)_minmax(0,1fr)] @min-[40rem]/query:gap-5 @min-[40rem]/query:px-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!parsed) return;
        try {
          const next = editedQuery();
          if (next === null) return;
          setError("");
          onSearch?.(next);
        } catch (cause) {
          setError(
            cause instanceof Error
              ? cause.message
              : text(locale, "Invalid search filter.", "搜索字段无效。"),
          );
        }
      }}
    >
      <div
        className="flex min-w-0 flex-wrap gap-x-3 @min-[40rem]/query:grid @min-[40rem]/query:gap-0 @min-[40rem]/query:border-r @min-[40rem]/query:border-border @min-[40rem]/query:pr-4"
        role="group"
        aria-label={text(locale, "Choose a field to edit", "选择要编辑的字段")}
      >
        {fields.map(([name, english, chinese]) => (
          <button
            key={name}
            type="button"
            data-search-field-choice={name}
            onClick={() => onChoose(name)}
            aria-pressed={field === name}
            className="flex min-h-9 min-w-0 items-center gap-1.5 border-b-2 border-transparent text-left text-meta text-muted-foreground hover:text-primary focus-visible:outline-2 focus-visible:outline-ring aria-pressed:border-primary aria-pressed:font-bold aria-pressed:text-primary max-sm:min-h-11 @min-[40rem]/query:border-b @min-[40rem]/query:border-border/70 @min-[40rem]/query:last:border-0"
          >
            <span className="shrink-0">{text(locale, english, chinese)}</span>
            {draft[name].trim() && (
              <>
                <Iconify
                  iconify="lucide:check"
                  size={14}
                  className="shrink-0 text-[#16715c]"
                />
                <span className="sr-only truncate font-normal @min-[40rem]/query:not-sr-only @min-[40rem]/query:truncate">
                  {draft[name]}
                </span>
              </>
            )}
            {field === name && (
              <Iconify
                iconify="lucide:chevron-right"
                size={15}
                className="ml-auto hidden shrink-0 @min-[40rem]/query:block"
              />
            )}
          </button>
        ))}
      </div>
      <div className="grid min-w-0 gap-3 @min-[40rem]/query:py-2">
        <CourseFieldCombobox
          key={field}
          locale={locale}
          field={field}
          label={text(locale, en, zh)}
          placeholder={text(locale, `e.g. ${example}`, `如 ${example}`)}
          descriptionId={hintId}
          value={draft[field]}
          onChange={(value) =>
            setDraft((previous) => ({ ...previous, [field]: value }))
          }
          scope={suggestionScope(field)}
        />
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <p
            id={hintId}
            className="min-w-0 text-meta text-pretty text-muted-foreground"
          >
            {text(locale, hintEn, hintZh)}
            {Object.values(draft).filter((value) => value.trim()).length > 1 &&
              text(locale, " All fields must match.", "多个字段须同时匹配。")}
          </p>
          {/* Keep the inline suggestions from collapsing between pointer down and click. */}
          <div
            className="ml-auto flex flex-wrap items-center gap-2"
            onMouseDown={(event) => {
              if ((event.target as Element).closest("button"))
                event.preventDefault();
            }}
          >
            {parsed?.filters.length ? (
              <Button
                variant="ghost"
                size="sm"
                type="button"
                onClick={() => onSearch?.(parsed.text)}
              >
                {text(locale, "Clear field filters", "清除字段筛选")}
              </Button>
            ) : null}
            <Button type="submit" size="sm" disabled={!parsed || !onSearch}>
              {text(locale, "Apply filters", "应用筛选")}
            </Button>
          </div>
        </div>
        {!parsed || error ? (
          <p role="alert" className="text-control text-destructive">
            {error ||
              text(
                locale,
                "Fix the search syntax in the search box before editing filters.",
                "请先在搜索框中修正字段语法，再编辑筛选。",
              )}
          </p>
        ) : null}
      </div>
    </form>
  );
}

export function CourseSearchHelp({
  locale,
  query = "",
  scope = "",
  onSearch,
  children,
}: {
  locale: Locale;
  query?: string;
  scope?: string;
  onSearch?: (query: string) => void;
  children?: ReactNode;
}) {
  const panelId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const [field, setField] = useState<CourseQueryField>("instructor");
  function focusField() {
    const input = panel.current?.querySelector<HTMLInputElement>("input");
    input?.focus();
    input?.select();
  }
  function chooseField(name: CourseQueryField) {
    if (open && field === name) {
      focusField();
      return;
    }
    setField(name);
    setOpen(true);
  }
  useLayoutEffect(() => {
    if (open) focusField();
    else if (opener.current) {
      opener.current.focus();
      opener.current = null;
    }
  }, [open, field]);
  function closeFields() {
    setOpen(false);
  }
  let parsed: CourseQuery | undefined;
  try {
    parsed = parseCourseQuery(query);
  } catch {
    /* The submitted query stays available for correction in the main search box. */
  }
  function apply(next: string) {
    closeFields();
    onSearch?.(next);
  }
  return (
    <div
      className="@container/query relative grid min-w-0 gap-1.5"
      data-course-search-help
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2.5">
        {children}
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5">
        <Button
          type="button"
          variant="ghost"
          ref={trigger}
          aria-label={text(locale, "Advanced search", "高级搜索")}
          aria-expanded={open}
          aria-controls={panelId}
          className="h-auto min-h-9 gap-1.5 px-0 text-meta font-semibold hover:bg-transparent hover:text-primary has-[>svg]:px-0 aria-expanded:text-primary max-sm:px-0"
          onClick={(event) => {
            opener.current = event.currentTarget;
            if (open) closeFields();
            else chooseField(field);
          }}
        >
          <Iconify
            iconify="lucide:sliders-horizontal"
            size={16}
            className="@max-[21rem]/query:hidden"
          />
          <span className="hidden @min-[28rem]/query:inline">
            {text(locale, "Advanced search", "高级搜索")}
          </span>
          <span className="@min-[28rem]/query:hidden" aria-hidden="true">
            {text(locale, "Advanced", "高级")}
          </span>
          <Iconify
            iconify="lucide:chevron-down"
            size={14}
            className={open ? "rotate-180" : ""}
          />
        </Button>
        <div
          role="group"
          hidden={open}
          aria-label={text(locale, "Common search fields", "常用搜索字段")}
          className="hidden:hidden flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-meta @min-[26rem]/query:gap-x-3"
        >
          <span className="hidden items-center gap-1.5 text-muted-foreground @min-[34rem]/query:inline-flex">
            <Iconify
              iconify="lucide:corner-down-right"
              size={14}
              className="hidden sm:block"
            />
            {text(locale, "Search by", "按字段搜索")}
          </span>
          {(["instructor", "title", "prereq"] as const).map((field) => {
            const [, en, zh] = fields.find(([name]) => name === field)!;
            return (
              <Button
                key={field}
                type="button"
                variant="link"
                size="sm"
                aria-controls={panelId}
                className="h-auto min-h-8 px-0 text-meta font-medium text-primary max-sm:px-0"
                onClick={(event) => {
                  opener.current = event.currentTarget;
                  chooseField(field);
                }}
              >
                {text(locale, en, zh)}
              </Button>
            );
          })}
        </div>
      </div>
      <div
        id={panelId}
        ref={panel}
        hidden={!open}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.stopPropagation();
            closeFields();
          }
        }}
      >
        <AdvancedFields
          field={field}
          onChoose={chooseField}
          key={JSON.stringify(parsed?.filters)}
          locale={locale}
          scope={scope}
          parsed={parsed}
          onSearch={onSearch ? apply : undefined}
        />
      </div>
      {parsed?.filters.length ? (
        <div
          className="flex min-w-0 flex-wrap gap-1.5"
          role="group"
          aria-label={text(locale, "Active search fields", "当前字段筛选")}
        >
          {parsed.filters.map(({ field, value }, index) => {
            const [, en, zh] = fields.find(([name]) => name === field)!;
            return (
              <Button
                key={`${field}:${index}`}
                variant="outline"
                size="sm"
                type="button"
                className="h-auto min-h-8 max-w-full gap-1.5 rounded-md py-1 text-meta"
                aria-label={text(
                  locale,
                  `Remove ${field}: ${value}`,
                  `移除 ${zh}：${value}`,
                )}
                onClick={() => apply(removeCourseQueryFilter(query, index))}
              >
                <span className="truncate">
                  {text(locale, en, zh)}: {value}
                </span>
                <Iconify iconify="lucide:x" size={14} aria-hidden="true" />
              </Button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

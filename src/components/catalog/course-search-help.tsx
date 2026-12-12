"use client";
import { useId, useRef, useState, type ReactNode } from "react";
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
  ["prereq", "Prerequisite", "先修课程", "MATH 1151"],
  ["instructor", "Instructor", "教师姓名", "Ja* Sm*"],
  ["title", "Course title", "课程标题", "Software"],
  ["subject", "Subject", "科目代码", "CSE"],
  ["number", "Course number", "课程号", "2221"],
] as const;

function AdvancedFields({
  locale,
  parsed,
  scope,
  onSearch,
}: {
  locale: Locale;
  parsed?: CourseQuery;
  scope: string;
  onSearch?: (query: string) => void;
}) {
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
      className="grid gap-3 rounded-xl border border-border bg-[#fffdf8] p-3 sm:p-4"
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
      <div className="grid min-w-0 grid-cols-2 gap-x-3 gap-y-2.5 @min-[50rem]/query:grid-cols-[1.3fr_1.3fr_1.3fr_1fr_1fr]">
        {fields.map(([field, en, zh, example]) => (
          <CourseFieldCombobox
            key={field}
            locale={locale}
            field={field}
            label={text(locale, en, zh)}
            placeholder={example}
            value={draft[field]}
            onChange={(value) =>
              setDraft((previous) => ({ ...previous, [field]: value }))
            }
            scope={suggestionScope(field)}
          />
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <p className="min-w-0 text-meta text-muted-foreground">
          {text(
            locale,
            "All fields must match. Prerequisites match the published catalog text.",
            "各字段须同时匹配。先修课程按目录中的要求文字匹配。",
          )}
        </p>
        <div className="ml-auto flex flex-wrap items-center gap-2">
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
  function closeFields() {
    setOpen(false);
    (opener.current ?? trigger.current)?.focus();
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
        <Button
          type="button"
          variant="outline"
          ref={trigger}
          aria-expanded={open}
          aria-controls={panelId}
          className="min-h-10 gap-1.5 border-[#d7ccbb] bg-[#fffdf8] aria-expanded:border-primary/50 aria-expanded:bg-accent"
          onClick={(event) => {
            opener.current = event.currentTarget;
            setOpen(!open);
          }}
        >
          <Iconify
            iconify="lucide:sliders-horizontal"
            size={16}
            className="@max-[21rem]/query:hidden"
          />
          {text(locale, "Advanced search", "高级搜索")}
          <Iconify
            iconify="lucide:chevron-down"
            size={14}
            className={open ? "rotate-180" : ""}
          />
        </Button>
      </div>
      <div
        role="group"
        aria-label={text(locale, "Common search fields", "常用搜索字段")}
        className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-0.5 text-meta"
      >
        <span className="mr-1 inline-flex items-center gap-1.5 text-muted-foreground max-[375px]:sr-only">
          <Iconify iconify="lucide:corner-down-right" size={14} className="hidden sm:block" />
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
              className="h-auto min-h-8 rounded-md px-2 text-meta font-semibold text-primary hover:bg-[#ffedbd] hover:no-underline"
              onClick={(event) => {
                opener.current = event.currentTarget;
                setOpen(true);
                requestAnimationFrame(() =>
                  panel.current
                    ?.querySelector<HTMLInputElement>(`input[name="${field}"]`)
                    ?.focus(),
                );
              }}
            >
              {text(locale, en, zh)}
            </Button>
          );
        })}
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

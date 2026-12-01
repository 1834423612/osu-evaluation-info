"use client";
import { useId, useRef, useState, type ReactNode } from "react";
import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import {
  parseCourseQuery,
  setCourseQueryFilter,
  removeCourseQueryFilter,
  type CourseQuery,
} from "@/lib/catalog/course-query";

const fields = [
  ["prereq", "Prerequisite", "先修课程", "MATH 1151"],
  ["instructor", "Instructor", "教师姓名", "Jane Smith"],
  ["title", "Course title", "课程标题", "Software"],
  ["subject", "Subject", "科目代码", "CSE"],
  ["number", "Course number", "课程号", "2221"],
] as const;

function AdvancedFields({
  locale,
  query,
  parsed,
  onSearch,
}: {
  locale: Locale;
  query: string;
  parsed?: CourseQuery;
  onSearch?: (query: string) => void;
}) {
  const [error, setError] = useState("");
  return (
    <form
      className="grid gap-3 rounded-lg border border-border bg-card p-3 sm:p-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!parsed) return;
        try {
          const data = new FormData(event.currentTarget);
          let next = query;
          for (const [field] of fields) {
            const value = String(data.get(field) ?? "");
            const previous =
              parsed.filters.find((filter) => filter.field === field)?.value ??
              "";
            if (value !== previous)
              next = setCourseQueryFilter(next, field, value);
          }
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
          <label
            key={field}
            className="grid min-w-0 gap-1 text-meta font-semibold text-foreground first:col-span-2 @min-[50rem]/query:first:col-span-1"
          >
            {text(locale, en, zh)}
            <SearchField
              appearance="field"
              name={field}
              className="min-h-10 rounded-md border-muted-foreground/45 px-2.5 py-1.5 font-normal placeholder:text-muted-foreground"
              defaultValue={
                parsed?.filters.find((filter) => filter.field === field)
                  ?.value ?? ""
              }
              maxLength={160}
              placeholder={example}
            />
          </label>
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
  onSearch,
  children,
}: {
  locale: Locale;
  query?: string;
  onSearch?: (query: string) => void;
  children?: ReactNode;
}) {
  const panelId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  let parsed: CourseQuery | undefined;
  try {
    parsed = parseCourseQuery(query);
  } catch {
    /* The submitted query stays available for correction in the main search box. */
  }
  function apply(next: string) {
    setOpen(false);
    trigger.current?.focus();
    onSearch?.(next);
  }
  return (
    <div
      className="@container/query grid min-w-0 gap-2"
      data-course-search-help
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {children}
        <Button
          type="button"
          variant="outline"
          ref={trigger}
          aria-expanded={open}
          aria-controls={panelId}
          className="min-h-10 gap-1.5 aria-expanded:border-primary/50 aria-expanded:bg-accent"
          onClick={() => setOpen(!open)}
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
        id={panelId}
        hidden={!open}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.stopPropagation();
            setOpen(false);
            trigger.current?.focus();
          }
        }}
      >
        <AdvancedFields
          key={query}
          locale={locale}
          query={query}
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

"use client";
import { useState } from "react";
import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import {
  parseCourseQuery,
  setCourseQueryFilter,
  removeCourseQueryFilter,
  type CourseQueryField,
  type CourseQuery,
} from "@/lib/catalog/course-query";
const fields = [
  ["prereq", "Prerequisite", "先修课程", "MATH 1151"],
  ["instructor", "Instructor", "教师姓名", "Jane Smith"],
  ["title", "Course title", "课程标题", "Software"],
  ["subject", "Subject", "科目代码", "CSE"],
  ["number", "Course number", "课程号", "2221"],
] as const;
export function CourseSearchHelp({
  locale,
  query = "",
  onSearch,
}: {
  locale: Locale;
  query?: string;
  onSearch?: (query: string) => void;
}) {
  let parsed: CourseQuery | undefined;
  try {
    parsed = parseCourseQuery(query);
  } catch {
    /* Keep invalid manual syntax visible. */
  }
  const [values, setValues] = useState(
    () =>
      Object.fromEntries(
        fields.map(([field]) => [
          field,
          parsed?.filters.find((filter) => filter.field === field)?.value ?? "",
        ]),
      ) as Record<CourseQueryField, string>,
  );
  const [error, setError] = useState("");
  return (
    <div
      className="min-w-0 flex-auto space-y-2 text-body has-[details[open]]:basis-full"
      data-course-search-help
    >
      {parsed?.filters.length ? (
        <div
          className="flex flex-wrap gap-2"
          aria-label={text(locale, "Active search fields", "当前字段筛选")}
        >
          {parsed.filters.map(({ field, value }, index) => (
            <Button
              key={`${field}:${index}`}
              variant="outline"
              size="sm"
              className="h-auto min-h-11 max-w-full gap-2 rounded-full text-control"
              aria-label={text(
                locale,
                `Remove ${field}: ${value}`,
                `移除 ${fields.find(([name]) => name === field)?.[2]}：${value}`,
              )}
              onClick={() => onSearch?.(removeCourseQueryFilter(query, index))}
            >
              <span className="truncate">
                {text(
                  locale,
                  fields.find(([name]) => name === field)![1],
                  fields.find(([name]) => name === field)![2],
                )}
                : {value}
              </span>
              <Iconify
                iconify="lucide:x"
                size={14}
                className="shrink-0"
                aria-hidden="true"
              />
            </Button>
          ))}
        </div>
      ) : null}
      <details className="group rounded-md open:border open:border-border open:bg-card open:p-3">
        <summary className="flex min-h-10 cursor-pointer items-center gap-2 text-control font-medium text-foreground">
          <Iconify
            iconify="lucide:sliders-horizontal"
            size={16}
            aria-hidden="true"
          />
          {text(locale, "Advanced search", "高级搜索")}
          {parsed?.filters.length ? (
            <span className="course-credits preview-summary-label helper-text text-meta text-muted-foreground">
              ({parsed.filters.length})
            </span>
          ) : null}
        </summary>
        <form
          className="mt-4 space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            try {
              let next = query;
              for (const [field] of fields) {
                const previous =
                  parsed?.filters.find((filter) => filter.field === field)
                    ?.value ?? "";
                if (values[field] !== previous)
                  next = setCourseQueryFilter(next, field, values[field]);
              }
              setError("");
              onSearch?.(next);
            } catch (cause) {
              setError(
                cause instanceof Error
                  ? cause.message
                  : "Invalid search filter.",
              );
            }
          }}
        >
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {fields.map(([field, en, zh, example]) => (
              <label
                key={field}
                className="grid gap-1.5 text-control text-foreground"
              >
                {text(locale, en, zh)}
                <SearchField
                  className="w-full min-w-0"
                  value={values[field]}
                  maxLength={160}
                  placeholder={example}
                  onValueChange={(value) =>
                    setValues((old) => ({ ...old, [field]: value }))
                  }
                />
              </label>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={!parsed || !onSearch}>
              {text(locale, "Apply filters", "应用筛选")}
            </Button>
            {parsed?.filters.length ? (
              <Button
                variant="ghost"
                type="button"
                onClick={() => onSearch?.(parsed.text)}
              >
                {text(locale, "Clear field filters", "清除字段筛选")}
              </Button>
            ) : null}
            <span className="course-credits preview-summary-label helper-text text-meta text-muted-foreground">
              {text(
                locale,
                "All fields must match. Keywords stay in the search box.",
                "各字段同时匹配，搜索框中的关键词会保留。",
              )}
            </span>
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
          <p className="course-credits preview-summary-label helper-text max-w-[75ch] text-meta text-muted-foreground">
            {text(
              locale,
              "Prerequisites match published catalog text; they do not determine enrollment eligibility.",
              "先修筛选匹配已发布目录的要求文字，不判断选课资格。",
            )}
          </p>
        </form>
      </details>
    </div>
  );
}

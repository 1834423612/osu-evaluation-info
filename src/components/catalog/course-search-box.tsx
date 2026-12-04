"use client";
import type { ReactNode } from "react";
import { text, type Locale } from "@/lib/i18n";
import { Iconify } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { CourseSearchHelp } from "./course-search-help";

export function CourseSearchBox({
  locale,
  query,
  scope,
  onChange,
  onSearch,
  label,
  children,
}: {
  locale: Locale;
  query: string;
  scope: string;
  onChange: (query: string) => void;
  onSearch: (query: string) => void;
  label?: string;
  children?: ReactNode;
}) {
  return (
    <CourseSearchHelp
      locale={locale}
      query={query}
      scope={scope}
      onSearch={onSearch}
    >
      <form
        className="search-bar flex w-full min-w-0 flex-1 basis-full items-center gap-2 rounded-lg border border-border bg-card p-1.5 transition-colors focus-within:border-primary max-sm:gap-2 sm:basis-48 [&_>svg]:ml-2 [&_>svg]:shrink-0 [&_>svg]:text-muted-foreground [&_button]:h-11 [&_button]:px-6 max-sm:[&_button]:h-9 max-sm:[&_button]:px-3 [&_input]:min-h-11 [&_input]:min-w-0 [&_input]:flex-1 [&_input]:border-0 [&_input]:bg-transparent [&_input]:px-1 [&_input]:text-control [&_input]:outline-none max-sm:[&_input]:min-h-9 sm:[&_input]:text-body"
        onSubmit={(event) => {
          event.preventDefault();
          onSearch(
            String(new FormData(event.currentTarget).get("q") ?? "").trim(),
          );
        }}
      >
        <Iconify iconify="lucide:search" size={20} />
        <SearchField
          name="q"
          aria-label={label ?? text(locale, "Search courses and instructors", "搜索课程与教师")}
          placeholder={text(locale, "Course, topic or instructor…", "课程、关键词或教师姓名…")}
          value={query}
          onValueChange={onChange}
        />
        <Button type="submit">{text(locale, "Search", "搜索")}</Button>
      </form>
      {children}
    </CourseSearchHelp>
  );
}

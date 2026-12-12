"use client";
import { useEffect, useRef, type ReactNode } from "react";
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
  shortcut = false,
  children,
}: {
  locale: Locale;
  query: string;
  scope: string;
  onChange: (query: string) => void;
  onSearch: (query: string) => void;
  shortcut?: boolean;
  label?: string;
  children?: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!shortcut) return;
    function focusSearch(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.altKey ||
        event.shiftKey ||
        !(event.ctrlKey || event.metaKey) ||
        event.key.toLowerCase() !== "k" ||
        document.querySelector(
          '[aria-modal="true"], [role="dialog"], [role="menu"], [role="listbox"], dialog[open]',
        ) ||
        input.current?.closest('[inert], [aria-hidden="true"]')
      )
        return;
      event.preventDefault();
      input.current?.scrollIntoView({ block: "center" });
      input.current?.focus({ preventScroll: true });
      input.current?.select();
    }
    document.addEventListener("keydown", focusSearch);
    return () => document.removeEventListener("keydown", focusSearch);
  }, [shortcut]);
  return (
    <CourseSearchHelp
      locale={locale}
      query={query}
      scope={scope}
      onSearch={onSearch}
    >
      <form
        className="search-bar flex w-full min-w-0 flex-1 basis-full items-center gap-2 rounded-xl border-[1.5px] border-[#55465a] bg-card pr-1 shadow-[0_3px_0_#e3c990] transition-colors focus-within:border-primary focus-within:ring-3 focus-within:ring-primary/15 max-sm:gap-2 sm:basis-48 [&_button]:h-11 [&_button]:px-6 max-sm:[&_button]:h-9 max-sm:[&_button]:px-3 [&_input]:min-h-11 [&_input]:min-w-0 [&_input]:flex-1 [&_input]:border-0 [&_input]:bg-transparent [&_input]:px-1 [&_input]:text-base [&_input]:outline-none sm:[&_input]:text-body"
        onSubmit={(event) => {
          event.preventDefault();
          onSearch(
            String(new FormData(event.currentTarget).get("q") ?? "").trim(),
          );
        }}
      >
        <label className="flex min-h-11 min-w-0 flex-1 cursor-text items-center gap-2 self-stretch pl-3 sm:min-h-[52px]">
          <Iconify iconify="lucide:search" size={20} className="shrink-0" />
          <SearchField
            ref={input}
            className="text-ellipsis"
            aria-keyshortcuts={shortcut ? "Control+K Meta+K" : undefined}
            name="q"
            aria-label={
              label ??
              text(locale, "Search courses and instructors", "搜索课程与教师")
            }
            placeholder={text(
              locale,
              "Course or instructor",
              "课程、关键词或教师",
            )}
            value={query}
            onValueChange={onChange}
          />
          {shortcut && (
            <kbd
              aria-hidden="true"
              className="hidden rounded border border-border bg-muted px-1.5 py-0.5 font-sans text-meta text-muted-foreground @min-[46rem]/query:inline-block"
            >
              Ctrl / ⌘ K
            </kbd>
          )}
        </label>
        <Button className="rounded-lg font-semibold" type="submit">
          {text(locale, "Search", "搜索")}
        </Button>
      </form>
      {children}
    </CourseSearchHelp>
  );
}

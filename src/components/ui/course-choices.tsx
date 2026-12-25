"use client";
import type { ReactNode } from "react";
import { text, type Locale } from "@/lib/i18n";
import { Iconify } from "./icons";
import { SearchField } from "./search-field";
import { SheetTrigger } from "./sheet";
export function CourseChoiceButton({
  label,
  children,
  count,
}: {
  label: string;
  children: ReactNode;
  count: number;
}) {
  return (
    <SheetTrigger asChild>
      <button
        type="button"
        className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg px-1 text-meta font-semibold text-[#584193] hover:bg-violet-50"
        aria-label={label}
      >
        <Iconify iconify="lucide:arrow-left-right" size={15} />
        {children}{" "}
        {count > 0 && (
          <span className="rounded-md bg-violet-50 px-1.5 tabular-nums">
            {count}
          </span>
        )}
      </button>
    </SheetTrigger>
  );
}
export function CourseChoiceTools({
  count,
  query,
  search,
  filters,
  mode,
  filter,
  more,
  locale,
}: {
  count: number;
  query: string;
  search: (s: string) => void;
  filters: string[][];
  mode: string;
  filter: (s: string) => void;
  more: (n: number) => void;
  locale: Locale;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  return (
    <>
      {count > 6 && (
        <SearchField
          appearance="field"
          className="mt-1"
          value={query}
          onValueChange={(s) => {
            search(s);
            more(20);
          }}
          placeholder={t("Code or course title", "搜索课号或名称")}
          aria-label={t("Find an alternative", "搜索备选课")}
        />
      )}
      {filters.length > 1 && (
        <div
          className="mt-1 flex flex-wrap gap-x-3"
          role="group"
          aria-label={t("Filter choices", "筛选方案")}
        >
          {filters.map(([id, name]) => (
            <button
              key={id}
              type="button"
              className="min-h-9 border-b-2 border-transparent px-1 text-meta font-medium text-muted-foreground hover:text-primary aria-pressed:border-primary aria-pressed:text-primary"
              aria-pressed={id === mode}
              onClick={() => {
                filter(id);
                more(20);
              }}
            >
              {name}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

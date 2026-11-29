"use client";
import { cn } from "@/lib/utils";
import { SearchField } from "@/components/ui/search-field";
import { useId, useState } from "react";
import {
  Iconify,
  BookOpen,
  Building2,
  CalendarDays,
  Clock3,
  GraduationCap,
  Layers3,
  ListFilter,
  MonitorPlay,
  SlidersHorizontal,
  Sparkles,
  UsersRound,
  type LucideIcon,
} from "@/components/ui/icons";
import type { CatalogFacet } from "@/lib/catalog/types";
import { campusOptions, facetLabels, text, type Locale } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { activeCatalogFilters } from "@/lib/catalog/active-filters";
import { ReferenceInfo } from "@/components/reference/reference-info";
const PRIMARY = [
  "subject",
  "campus",
  "gen-categories",
  "academic-career",
  "instruction-mode",
  "enrollment-status",
];
const ICONS: Record<string, LucideIcon> = {
  subject: BookOpen,
  campus: Building2,
  "gen-categories": GraduationCap,
  "academic-career": GraduationCap,
  "instruction-mode": MonitorPlay,
  "enrollment-status": UsersRound,
  "catalog-number": ListFilter,
  "class-session": CalendarDays,
  component: Layers3,
  "meeting-days": CalendarDays,
  "academic-program": Sparkles,
  "class-attribute": Sparkles,
  "class-attribute-value": Sparkles,
  evening: Clock3,
};
type FilterItem = CatalogFacet["items"][number];
function FilterFacet({
  facet,
  items,
  selected,
  label,
  locale,
  onChange,
}: {
  facet: CatalogFacet;
  items: FilterItem[];
  selected: string;
  label: string;
  locale: Locale;
  onChange: (key: string, value: string) => void;
}) {
  const id = useId();
  const [search, setSearch] = useState("");
  const Icon = ICONS[facet.slug] ?? SlidersHorizontal;
  const searchable =
    facet.slug === "subject" ||
    facet.slug === "gen-categories" ||
    items.length > 8;
  const orderedItems = searchable
    ? items.toSorted(
        (a, b) => b.count - a.count || a.label.localeCompare(b.label),
      )
    : items;
  const normalizedSearch = search.trim().toLocaleLowerCase();
  const matchingItems = normalizedSearch
    ? orderedItems.filter(
        (item) =>
          item.label.toLocaleLowerCase().includes(normalizedSearch) ||
          item.value.toLocaleLowerCase().includes(normalizedSearch),
      )
    : orderedItems;
  const allValue = facet.slug === "campus" ? "all" : "";
  return (
    <fieldset
      data-filter-facet={facet.slug}
      className="filter-field m-0 min-w-0 border-0 p-0"
    >
      <legend
        id={`${id}-label`}
        className="mb-2.5 flex max-w-full items-center gap-2 p-0 text-control font-semibold text-foreground"
      >
        <Icon className="size-4 shrink-0 text-primary" aria-hidden="true" />
        <span className="min-w-0 break-words">{label}</span>
        {facet.slug === "instruction-mode" || facet.slug === "component" ? (
          <ReferenceInfo
            topic={
              facet.slug === "component" ? "components" : "instruction-modes"
            }
            locale={locale}
          />
        ) : null}
      </legend>
      {searchable ? (
        <label
          className="filter-search mb-2 flex min-h-10 w-full min-w-0 items-center gap-2 rounded-md border border-border bg-[var(--subtle-surface)] px-2.5 text-meta text-muted-foreground focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/15"
          htmlFor={`${id}-search`}
        >
          <Iconify
            iconify="lucide:search"
            className="size-3.5 shrink-0"
            aria-hidden="true"
          />
          <SearchField
            id={`${id}-search`}
            className="h-9 w-full min-w-0 border-0 bg-transparent p-0 text-meta text-foreground outline-none placeholder:text-muted-foreground focus-visible:outline-none"
            value={search}
            onChange={(event) => setSearch(event.currentTarget.value)}
            placeholder={text(
              locale,
              `Search ${label.toLocaleLowerCase()}…`,
              `搜索${label}…`,
            )}
          />
          {normalizedSearch ? (
            <span
              className="shrink-0 text-meta tabular-nums"
              aria-live="polite"
            >
              {matchingItems.length}
            </span>
          ) : null}
        </label>
      ) : null}
      <div
        className="filter-option-group flex min-w-0 flex-col gap-2"
        role="group"
        aria-labelledby={`${id}-label`}
      >
        <div className="filter-all-option min-w-0 border-b border-dashed border-border pb-2">
          <FilterOption
            label={
              facet.slug === "campus"
                ? text(locale, "All campuses", "全部校区")
                : text(locale, "All", "全部")
            }
            active={selected === allValue}
            facet={facet.slug}
            value="all"
            locale={locale}
            all
            onClick={() => onChange(facet.slug, allValue)}
          />
        </div>
        <div className="filter-chip-list flex max-h-[min(190px,34dvh)] w-full min-w-0 flex-col gap-1 overflow-x-hidden overflow-y-auto overscroll-y-contain rounded-lg bg-[var(--subtle-surface)] p-1">
          {matchingItems.map((item) => (
            <FilterOption
              key={item.value}
              label={item.label}
              count={item.count}
              active={selected === item.value}
              facet={facet.slug}
              value={item.value}
              locale={locale}
              onClick={() =>
                onChange(
                  facet.slug,
                  selected === item.value ? allValue : item.value,
                )
              }
            />
          ))}
          {!matchingItems.length ? (
            <span className="filter-no-matches px-1 py-2 text-meta text-muted-foreground">
              {text(locale, "No matches", "没有匹配项")}
            </span>
          ) : null}
        </div>
      </div>
    </fieldset>
  );
}

function FilterOption({
  label,
  count,
  active,
  facet,
  value,
  locale,
  all = false,
  onClick,
}: {
  label: string;
  count?: number;
  active: boolean;
  facet: string;
  value: string;
  locale: Locale;
  all?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      aria-pressed={active}
      title={label}
      data-analytics-action="filter_option"
      data-analytics-label={facet}
      data-analytics-value={value}
      onClick={onClick}
      className={cn(
        "filter-chip h-auto min-h-10 w-full min-w-0 justify-between gap-2 rounded-md border-transparent bg-transparent px-2.5 py-2 text-left text-meta leading-5 font-normal whitespace-normal text-secondary-foreground transition-colors hover:bg-accent hover:text-accent-foreground aria-pressed:border-[var(--accent-border)] aria-pressed:bg-accent aria-pressed:font-semibold aria-pressed:text-accent-foreground [@media_(pointer:_coarse)]:min-h-11",
        all && "font-semibold",
      )}
    >
      <span className="line-clamp-2 min-w-0 flex-1 text-left wrap-anywhere">
        {label}
      </span>
      {count != null && count > 0 ? (
        <span className="filter-chip-count shrink-0 text-meta tabular-nums opacity-80">
          {count.toLocaleString(locale === "zh" ? "zh-CN" : "en-US")}
        </span>
      ) : null}
    </Button>
  );
}

export function FilterPanel({
  facets,
  params,
  locale,
  onChange,
  onReset,
  className,
}: {
  facets: CatalogFacet[];
  params: URLSearchParams;
  locale: Locale;
  onChange: (key: string, value: string) => void;
  onReset: () => void;
  className?: string;
}) {
  const sourceCampus = facets.find((facet) => facet.slug === "campus");
  const available = [
    ...facets.filter(
      (facet) =>
        facet.slug !== "term" && facet.slug !== "campus" && facet.items.length,
    ),
    {
      slug: "campus",
      title: sourceCampus?.title ?? "Campus",
      items: sourceCampus?.items ?? [],
    },
  ];
  const ordered = [
    ...PRIMARY.flatMap((slug) =>
      available.filter((facet) => facet.slug === slug),
    ),
    ...available.filter((facet) => !PRIMARY.includes(facet.slug)),
  ];
  function labelFor(slug: string, fallback: string) {
    const labels = facetLabels[slug];
    return labels ? labels[locale === "en" ? 0 : 1] : fallback;
  }
  function campusItems(facet: CatalogFacet) {
    const items = new Map<string, FilterItem>(
      campusOptions.map((campus) => [
        campus.value,
        {
          value: campus.value,
          label: campus[locale],
          count: 0,
          selected: false,
        },
      ]),
    );
    for (const item of facet.items) {
      const value = item.value.toLowerCase();
      if (value === "all") continue;
      const known = items.get(value);
      items.set(value, {
        value,
        label: known?.label ?? item.label,
        count: item.count,
        selected: item.selected,
      });
    }
    return [...items.values()];
  }
  return (
    <div className={cn("min-w-0 p-0", className)} data-filter-panel>
      <div className="filters-title mb-5 flex min-w-0 items-center justify-between gap-2 text-card-title font-semibold text-foreground">
        <span className="flex min-w-0 items-center gap-2">
          <SlidersHorizontal className="size-4 shrink-0" aria-hidden="true" />
          {text(locale, "All filters", "全部筛选")}
          {activeCatalogFilters(params).length
            ? ` (${activeCatalogFilters(params).length})`
            : ""}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-10 shrink-0"
          onClick={onReset}
          aria-label={text(locale, "Reset filters", "重置筛选")}
          title={text(locale, "Reset filters", "重置筛选")}
        >
          <Iconify iconify="lucide:rotate-ccw" className="size-4" />
        </Button>
      </div>
      <div className="grid gap-6">
        {ordered.map((facet) => {
          const items =
            facet.slug === "campus" ? campusItems(facet) : facet.items;
          return (
            <FilterFacet
              key={facet.slug}
              facet={facet}
              items={items}
              selected={
                params.get(facet.slug) ?? (facet.slug === "campus" ? "col" : "")
              }
              label={labelFor(facet.slug, facet.title)}
              locale={locale}
              onChange={onChange}
            />
          );
        })}
      </div>
      <div className="filter-footnote mt-5 flex items-start gap-2 border-t border-border pt-4 text-meta leading-relaxed text-muted-foreground">
        <span className="mt-1.5 size-[7px] shrink-0 rounded-full bg-primary" />
        {text(locale, "Ohio State class search", "俄亥俄州立大学官方课程")}
      </div>
    </div>
  );
}

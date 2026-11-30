"use client";
import { CampusIcon } from "@/components/ui/campus-label";
import { cn } from "@/lib/utils";
import { SearchField } from "@/components/ui/search-field";
import { useId, useState } from "react";
import { Iconify } from "@/components/ui/icons";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
        className="mb-2 flex max-w-full items-center gap-2 p-0 text-card-title font-semibold text-foreground"
      >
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
          className="filter-search mb-2 flex min-h-10 w-full min-w-0 items-center gap-2 rounded-md border border-muted-foreground/45 bg-card px-2.5 text-control text-muted-foreground focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/20"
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
            aria-label={text(
              locale,
              `Search ${label.toLocaleLowerCase()}`,
              `搜索${label}`,
            )}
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
        className="filter-option-group min-w-0 overflow-hidden rounded-md border border-border"
        role="group"
        aria-labelledby={`${id}-label`}
      >
        <div className="filter-all-option min-w-0 border-b border-border bg-muted/50">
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
        <div className="filter-chip-list grid max-h-[min(38dvh,17rem)] min-w-0 [scrollbar-gutter:stable] content-start overflow-y-auto overscroll-contain md:grid-cols-2 xl:grid-cols-3">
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
            <span className="filter-no-matches col-span-full px-3 py-2 text-meta text-muted-foreground">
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
      variant="ghost"
      size="sm"
      aria-pressed={active}
      title={label}
      data-analytics-action="filter_option"
      data-analytics-label={facet}
      data-analytics-value={value}
      onClick={onClick}
      className={cn(
        "filter-chip h-auto min-h-10 w-full min-w-0 justify-between gap-2 rounded-none border-0 border-b border-border/70 bg-transparent px-3 py-2 text-left text-control font-normal whitespace-normal text-foreground hover:bg-muted focus-visible:-outline-offset-2 aria-pressed:bg-accent aria-pressed:font-semibold aria-pressed:text-accent-foreground md:border-r [@media_(pointer:_coarse)]:min-h-11",
        all && "border-0 font-semibold",
      )}
    >
      {facet === "campus" && <CampusIcon />}
      <span className="line-clamp-2 min-w-0 flex-1 text-left wrap-anywhere">
        {label}
      </span>
      {active ? (
        <Iconify
          iconify="lucide:check"
          className="size-4 shrink-0 text-primary"
        />
      ) : null}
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
  sheet,
}: {
  facets: CatalogFacet[];
  params: URLSearchParams;
  locale: Locale;
  onChange: (key: string, value: string) => void;
  onReset: () => void;
  sheet: boolean;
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
  const [category, setCategory] = useState("subject");
  const current =
    ordered.find((facet) => facet.slug === category) ?? ordered[0];
  const categoryId = useId();
  const active = new Set(activeCatalogFilters(params).map(([key]) => key));
  const options = (
    <FilterFacet
      key={current.slug}
      facet={current}
      items={current.slug === "campus" ? campusItems(current) : current.items}
      selected={
        params.get(current.slug) ?? (current.slug === "campus" ? "col" : "")
      }
      label={labelFor(current.slug, current.title)}
      locale={locale}
      onChange={onChange}
    />
  );
  const reset = (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={onReset}
      aria-label={text(locale, "Reset filters", "重置筛选")}
      className="text-meta text-muted-foreground"
    >
      <Iconify iconify="lucide:rotate-ccw" size={14} />
      {text(locale, "Reset", "重置")}
    </Button>
  );
  return (
    <div
      className="min-w-0"
      data-filter-panel
      data-analytics-area="course_filters"
    >
      {sheet ? (
        <>
          <div className="mb-3">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={categoryId}
                className="text-meta font-semibold text-muted-foreground"
              >
                {text(locale, "Filter by", "筛选类别")}
              </label>
              {reset}
            </div>
            <ChoiceSelect
              id={categoryId}
              value={current.slug}
              onValueChange={setCategory}
            >
              {ordered.map((facet) => (
                <option key={facet.slug} value={facet.slug}>
                  {labelFor(facet.slug, facet.title)}
                </option>
              ))}
            </ChoiceSelect>
          </div>
          {options}
        </>
      ) : (
        <Tabs
          orientation="vertical"
          value={current.slug}
          onValueChange={setCategory}
          className="grid min-w-0 grid-cols-[minmax(10rem,14rem)_minmax(0,1fr)] gap-0"
        >
          <div className="min-w-0 rounded-tl-lg border-r border-border bg-muted/50 p-3">
            <div className="mb-1 flex items-center justify-between gap-1">
              <span className="px-2 text-meta font-semibold text-muted-foreground">
                {text(locale, "Filter by", "筛选类别")}
              </span>
              {reset}
            </div>
            <TabsList
              aria-label={text(locale, "Filter category", "筛选类别")}
              className="max-h-[min(40dvh,18rem)] w-full flex-nowrap justify-start gap-0.5 overflow-y-auto overscroll-contain rounded-none bg-transparent p-0.5"
            >
              {ordered.map((facet) => (
                <TabsTrigger
                  key={facet.slug}
                  value={facet.slug}
                  className="min-h-9 flex-none justify-between px-2 py-1.5 text-left data-[state=active]:border-border data-[state=active]:shadow-none"
                >
                  <span className="min-w-0 flex-1 wrap-anywhere">
                    {labelFor(facet.slug, facet.title)}
                  </span>
                  {active.has(facet.slug) ? (
                    <Iconify
                      iconify="lucide:check"
                      className="size-3.5 text-primary"
                      aria-label={text(locale, "Filter applied", "已筛选")}
                      aria-hidden={false}
                    />
                  ) : null}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
          <TabsContent value={current.slug} className="min-w-0 p-4">
            {options}
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}

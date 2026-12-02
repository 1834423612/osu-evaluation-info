"use client";
import { CampusIcon, CampusOptionText } from "@/components/ui/campus-label";
import { cn } from "@/lib/utils";
import { SearchField } from "@/components/ui/search-field";
import { useId, useRef, useState, useLayoutEffect } from "react";
import { Iconify } from "@/components/ui/icons";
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
const facetGroups = [
  {
    en: "Courses and students",
    zh: "课程与学生",
    keys: [
      "subject",
      "campus",
      "academic-career",
      "academic-program",
      "catalog-number",
    ],
  },
  {
    en: "Requirements and designations",
    zh: "要求与标记",
    keys: ["gen-categories", "class-attribute", "class-attribute-value"],
  },
  {
    en: "Sections and times",
    zh: "班次与时间",
    keys: [
      "component",
      "instruction-mode",
      "class-session",
      "enrollment-status",
      "meeting-days",
      "evening",
    ],
  },
];

function officialTitle(facet: CatalogFacet) {
  return facet.title && facet.title !== facet.slug
    ? facet.title
    : (facetLabels[facet.slug]?.[0] ?? facet.title ?? facet.slug);
}

function FacetHeading({
  facet,
  locale,
}: {
  facet: CatalogFacet;
  locale: Locale;
}) {
  const title = officialTitle(facet);
  const translation = locale === "zh" && facetLabels[facet.slug]?.[1];
  return (
    <span className="grid min-w-0 gap-0.5 text-left whitespace-normal">
      <span
        data-facet-title
        className="leading-tight font-medium wrap-anywhere"
      >
        {title}
      </span>
      {translation && translation !== title && (
        <span
          data-facet-description
          className="text-meta font-normal text-muted-foreground"
        >
          {translation}
        </span>
      )}
    </span>
  );
}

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
        <FacetHeading facet={facet} locale={locale} />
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
      {facet === "campus" && <CampusIcon value={value} />}
      <span className="min-w-0 flex-1 text-left wrap-anywhere">
        {facet === "campus" ? (
          <CampusOptionText value={value} locale={locale} fallback={label} />
        ) : (
          <span className="line-clamp-2">{label}</span>
        )}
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

  function campusItems(facet: CatalogFacet) {
    const items = new Map<string, FilterItem>(
      campusOptions.map((campus) => [
        campus.value,
        {
          value: campus.value,
          label: campus.en,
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
        label: item.label || known?.label || item.value,
        count: item.count,
        selected: item.selected,
      });
    }
    return [...items.values()];
  }
  const [category, setCategory] = useState("subject");
  const current =
    ordered.find((facet) => facet.slug === category) ?? ordered[0];
  const [mobileDetail, setMobileDetail] = useState(false);
  const focusAfterSwitch = useRef(false);
  const back = useRef<HTMLButtonElement>(null);
  const categoryButtons = useRef(new Map<string, HTMLButtonElement>());
  useLayoutEffect(() => {
    if (sheet && focusAfterSwitch.current) {
      (mobileDetail
        ? back.current
        : categoryButtons.current.get(category)
      )?.focus({ preventScroll: true });
      focusAfterSwitch.current = false;
    }
  }, [mobileDetail, sheet, category]);
  function openCategory(slug: string) {
    setCategory(slug);
    focusAfterSwitch.current = true;
    setMobileDetail(true);
  }
  const active = new Set(activeCatalogFilters(params).map(([key]) => key));
  const options = (
    <FilterFacet
      key={current.slug}
      facet={current}
      items={current.slug === "campus" ? campusItems(current) : current.items}
      selected={
        params.get(current.slug) ?? (current.slug === "campus" ? "col" : "")
      }
      label={
        locale === "zh"
          ? (facetLabels[current.slug]?.[1] ?? officialTitle(current))
          : officialTitle(current)
      }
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
        mobileDetail ? (
          <>
            <Button
              ref={back}
              size="sm"
              variant="ghost"
              className="mb-2"
              onClick={() => {
                focusAfterSwitch.current = true;
                setMobileDetail(false);
              }}
            >
              <Iconify iconify="lucide:arrow-left" size={15} />
              {text(locale, "Filter categories", "筛选类别")}
            </Button>
            {options}
          </>
        ) : (
          <div
            className="space-y-3"
            aria-label={text(locale, "Filter categories", "筛选类别")}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-card-title font-semibold">
                {text(locale, "Filter by", "筛选类别")}
              </h3>
              {reset}
            </div>
            {[
              ...facetGroups,
              {
                en: "Other filters",
                zh: "其他条件",
                keys: ordered
                  .map((f) => f.slug)
                  .filter(
                    (slug) => !facetGroups.some((g) => g.keys.includes(slug)),
                  ),
              },
            ].map((group) => {
              const members = group.keys.flatMap((key) =>
                ordered.filter((facet) => facet.slug === key),
              );
              if (!members.length) return null;
              return (
                <section key={group.en} aria-label={group[locale]}>
                  <h4 className="mb-1 text-meta font-semibold text-muted-foreground">
                    {group[locale]}
                  </h4>
                  <div className="grid gap-1">
                    {members.map((facet) => {
                      const value =
                        params.get(facet.slug) ??
                        (facet.slug === "campus" ? "col" : "");
                      const items =
                        facet.slug === "campus"
                          ? campusItems(facet)
                          : facet.items;
                      const selection = items.find(
                        (item) =>
                          item.value.toLowerCase() === value.toLowerCase(),
                      )?.label;
                      return (
                        <Button
                          key={facet.slug}
                          ref={(node) => {
                            if (node)
                              categoryButtons.current.set(facet.slug, node);
                            else categoryButtons.current.delete(facet.slug);
                          }}
                          type="button"
                          size="sm"
                          variant="ghost"
                          data-filter-category={facet.slug}
                          className="flex h-auto min-h-10 w-full justify-start gap-2 rounded-md border border-border bg-card px-3 py-1.5 text-left text-control"
                          onClick={() => openCategory(facet.slug)}
                        >
                          <FacetHeading facet={facet} locale={locale} />
                          {selection && (
                            <span className="ml-auto truncate text-meta text-primary">
                              {selection}
                            </span>
                          )}
                          <Iconify
                            iconify="lucide:chevron-right"
                            size={14}
                            className={cn(
                              "shrink-0 text-muted-foreground",
                              !selection && "ml-auto",
                            )}
                          />
                        </Button>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        )
      ) : (
        <Tabs
          orientation="vertical"
          value={current.slug}
          onValueChange={setCategory}
          className="grid h-[min(28rem,62dvh)] min-w-0 grid-cols-[minmax(10rem,14rem)_minmax(0,1fr)] gap-0"
        >
          <div className="grid min-h-0 min-w-0 grid-rows-[auto_minmax(0,1fr)] rounded-tl-lg border-r border-border bg-muted/50 p-3">
            <div className="mb-1 flex items-center justify-between gap-1">
              <span className="px-2 text-meta font-semibold text-muted-foreground">
                {text(locale, "Filter by", "筛选类别")}
              </span>
              {reset}
            </div>
            <div className="relative min-h-0">
              <TabsList
                aria-label={text(locale, "Filter category", "筛选类别")}
                className="absolute inset-0 w-full flex-nowrap justify-start gap-1 overflow-y-auto overscroll-contain rounded-none bg-transparent p-0.5 group-data-[orientation=vertical]/tabs:h-full"
              >
                {ordered.map((facet) => (
                  <TabsTrigger
                    key={facet.slug}
                    value={facet.slug}
                    className="h-auto min-h-9 flex-none justify-between rounded-md border border-border bg-card px-2 py-1.5 text-left text-control hover:border-muted-foreground/60 data-[state=active]:border-primary/50 data-[state=active]:bg-accent data-[state=active]:text-accent-foreground data-[state=active]:shadow-none"
                  >
                    <span className="min-w-0 flex-1 wrap-anywhere">
                      <FacetHeading facet={facet} locale={locale} />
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
          </div>
          <TabsContent
            value={current.slug}
            className="min-h-0 min-w-0 overflow-y-auto overscroll-contain p-4"
          >
            {options}
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}

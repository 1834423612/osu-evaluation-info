"use client";
import { CourseSearchHelp } from "./course-search-help";
import { PageHeader } from "@/components/ui/page-header";
import { SearchField } from "@/components/ui/search-field";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  fetchCatalogFacets,
  searchCatalogWithRelated,
} from "@/lib/catalog/search-client";
import { Iconify } from "@/components/ui/icons";
import type {
  CatalogCourse,
  CatalogResponse,
  CatalogFacet,
} from "@/lib/catalog/types";
import {
  text,
  localizedCampus,
  localizedTerm,
  campusOptions,
} from "@/lib/i18n";
import { RecentSearches } from "@/components/history/recent-searches";
import { recordSearchHistory } from "@/lib/history/store";
import { usePreferences } from "@/hooks/use-preferences";
import { AppHeader } from "@/components/layout/app-header";
import { scrollPageToTop } from "@/lib/layout/scroll-to-top";
import { AppFooter } from "@/components/layout/app-footer";
import { BrandMascot } from "@/components/brand/brand-mascot";
import { SceneMascot } from "@/components/brand/scene-mascot";
import { activeCatalogFilters } from "@/lib/catalog/active-filters";
import { FilterPanel } from "./filter-panel";
import { SearchContext } from "./search-context";
import { trackUmamiEvent } from "@/components/analytics/umami-analytics";
import { courseSearchOutcome } from "@/lib/catalog/search-analytics";
import { debugServiceControlled } from "@/lib/debug/services";
import { recordProductEvents } from "@/lib/telemetry/client";
import { SharedCourseFallback } from "./shared-course-fallback";
import { CourseCard } from "./course-card";
import { EnrollmentWatchControl } from "./enrollment-watch-control";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetTrigger,
  SheetClose,
} from "@/components/ui/sheet";
import { browserStorage } from "@/lib/preferences/browser-storage";
import {
  CATALOG_PREFERENCES_KEY,
  catalogPreferences,
  restoreCatalogPreferences,
} from "@/lib/catalog/filter-preferences";
const PAGE_HISTORY_PARAM = "pageHistory";
const MAX_SAVED_PAGE_CURSORS = 20;
function catalogParams(value: string) {
  const params = new URLSearchParams(value);
  for (const key of [
    "filters",
    "course",
    "detailTab",
    "ratingSource",
    "focusSection",
    "relatedFrom",
    "via",
  ])
    params.delete(key);
  return params.toString();
}
function catalogFilterFacets(indexed: CatalogFacet[], live: CatalogFacet[]) {
  const labels = new Map(
    live.map((facet) => [
      facet.slug,
      new Map(facet.items.map((item) => [item.value, item.label])),
    ]),
  );
  const merged = new Map(live.map((facet) => [facet.slug, facet]));
  for (const facet of indexed)
    merged.set(facet.slug, {
      ...facet,
      items: facet.items.map((item) => ({
        ...item,
        label: labels.get(facet.slug)?.get(item.value) ?? item.label,
      })),
    });
  return [...merged.values()];
}
function restorePageState(history: string | null, cursor: string | null) {
  if (history) {
    try {
      const parsed: unknown = JSON.parse(history);
      if (
        typeof parsed === "object" &&
        parsed !== null &&
        "page" in parsed &&
        "cursors" in parsed &&
        typeof parsed.page === "number" &&
        Number.isSafeInteger(parsed.page) &&
        parsed.page >= 1 &&
        Array.isArray(parsed.cursors) &&
        parsed.cursors.length > 0 &&
        parsed.cursors.length ===
          Math.min(parsed.page, MAX_SAVED_PAGE_CURSORS) &&
        parsed.cursors.every(
          (value) =>
            value === null ||
            (typeof value === "string" && value.length <= 2048),
        ) &&
        parsed.cursors.at(-1) === cursor
      ) {
        return {
          cursors: parsed.cursors as (string | null)[],
          pageIndex: parsed.page - 1,
        };
      }
    } catch {
      // Ignore stale or malformed client-side pagination history.
    }
  }
  return cursor
    ? { cursors: [cursor], pageIndex: 0 }
    : { cursors: [null], pageIndex: 0 };
}
export function CourseExplorer() {
  const searchParams = useSearchParams();
  const query = searchParams.toString();
  const catalogQuery = catalogParams(query);
  const preferencesReady = searchParams.get("filters") === "1";
  useEffect(() => {
    let raw: string | null = null;
    try {
      raw = browserStorage().getItem(CATALOG_PREFERENCES_KEY);
    } catch {}
    const params = restoreCatalogPreferences(query, raw);
    const restored = params.toString();
    if (restored !== query)
      window.history.replaceState(null, "", `/?${params}`);
    try {
      browserStorage().setItem(
        CATALOG_PREFERENCES_KEY,
        JSON.stringify(catalogPreferences(params)),
      );
    } catch {}
  }, [query]);
  const {
    locale,
    saved,
    toggleSaved,
    enrollmentWatch,
    enrollmentWatchInterval,
    setEnrollmentWatch,
    setEnrollmentWatchInterval,
  } = usePreferences();
  const [result, setResult] = useState<CatalogResponse | null>(null);
  const [courses, setCourses] = useState<CatalogCourse[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [retry, setRetry] = useState(0);
  const [pageIndex, setPageIndex] = useState(0);
  const [pageCursors, setPageCursors] = useState<(string | null)[]>([null]);
  const [storageError, setStorageError] = useState(false);
  const [baseFacets, setBaseFacets] = useState<CatalogFacet[]>([]);
  const inflight = useRef(false);
  const generation = useRef(0);
  const requestController = useRef<AbortController | null>(null);
  const skipQueryFetch = useRef<string | null>(null);
  const renderedQuery = useRef<string | null>(null);
  const facetTerm = searchParams.get("term") ?? result?.terms[0]?.code ?? "";
  useEffect(() => {
    // A fast Back can precede Next's native-history state update. The URL then
    // equals the previous render although the manually loaded page has changed.
    const restore = () => {
      if (renderedQuery.current !== catalogParams(window.location.search))
        setRetry((value) => value + 1);
    };
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);
  useEffect(() => {
    if (!facetTerm) return;
    const controller = new AbortController();
    void fetchCatalogFacets(facetTerm)
      .then((filters) => {
        if (!controller.signal.aborted) setBaseFacets(filters);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [facetTerm]);
  function updateParam(key: string, value: string) {
    const params = new URLSearchParams(query);
    params.delete("cursor");
    params.delete(PAGE_HISTORY_PARAM);
    if (key === "q") params.delete("relatedFrom");
    if (key === "q" && !value && params.get("sort") === "relevance")
      params.delete("sort");
    if (value) params.set(key, value);
    else params.delete(key);
    if (params.toString() === query) {
      setRetry((value) => value + 1);
      return;
    }
    window.history.pushState(null, "", `/?${params}`);
  }
  function resetFilters(campus = "col") {
    const params = new URLSearchParams({ filters: "1", campus });
    if (searchParams.get("q")) params.set("q", searchParams.get("q")!);
    if (searchParams.get("term")) params.set("term", searchParams.get("term")!);
    if (campus === "all") params.set("campus", "all");
    window.history.pushState(null, "", `/?${params}`);
  }
  function chooseSearch(query: string, clearSubject = false) {
    if (query.trim()) recordProductEvents([{ type: "search", term: query }]);
    recordSearchHistory(query, searchParams.toString());
    if (!clearSubject) {
      updateParam("q", query);
      return;
    }
    const params = new URLSearchParams(searchParams.toString());
    for (const key of ["subject", "cursor", PAGE_HISTORY_PARAM, "relatedFrom"])
      params.delete(key);
    params.set("q", query);
    window.history.pushState(null, "", `/?${params}`);
  }
  useEffect(() => {
    if (!preferencesReady) return;
    const controller = new AbortController();
    if (skipQueryFetch.current === catalogQuery) {
      skipQueryFetch.current = null;
      requestController.current?.abort();
      requestController.current = controller;
      return () => controller.abort();
    }
    skipQueryFetch.current = null;
    requestController.current?.abort();
    requestController.current = controller;
    const current = ++generation.current;
    const params = new URLSearchParams(catalogQuery);
    const restoredPage = restorePageState(
      params.get(PAGE_HISTORY_PARAM),
      params.get("cursor"),
    );
    params.delete(PAGE_HISTORY_PARAM);
    inflight.current = false;
    async function load() {
      const started = performance.now();
      function trackOutcome(data: CatalogResponse | null) {
        if (debugServiceControlled("catalog")) return;
        const properties = courseSearchOutcome(
          params,
          data,
          performance.now() - started,
        );
        if (properties) {
          trackUmamiEvent("course_search_results", properties);
          recordProductEvents([
            {
              type: "search_result",
              term: properties.search_term,
              status: properties.status as
                | "matches"
                | "no_matches"
                | "continuation"
                | "filter_conflict"
                | "error",
              count: Math.max(0, properties.result_count),
              duration: properties.duration_ms,
            },
          ]);
        }
      }
      setLoading(true);
      setError(false);
      setSearchError("");
      setPageIndex(restoredPage.pageIndex);
      setPageCursors(restoredPage.cursors);
      setLoadingMore(false);
      try {
        const data = await searchCatalogWithRelated(`/api/catalog?${params}`, {
          signal: controller.signal,
        });
        if (current === generation.current) {
          renderedQuery.current = catalogQuery;
          setResult(data);
          setCourses(data.courses);
          trackOutcome(data);
        }
      } catch (error) {
        if (!controller.signal.aborted && current === generation.current) {
          setSearchError(error instanceof Error ? error.message : "");
          setError(true);
          setCourses([]);
          trackOutcome(null);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [catalogQuery, retry, preferencesReady]);
  const loadPage = useCallback(
    async (direction: "next" | "previous" | "current") => {
      if (inflight.current || loading) return;
      if (direction === "next" && !result?.nextCursor) return;
      if (direction === "previous" && pageIndex === 0) return;
      inflight.current = true;
      setLoadingMore(true);
      const current = generation.current;
      const params = new URLSearchParams(query);
      params.delete("cursor");
      params.delete(PAGE_HISTORY_PARAM);
      params.delete("course");
      params.delete("detailTab");
      params.delete("ratingSource");
      params.delete("focusSection");
      params.delete("relatedFrom");
      const targetIndex =
        direction === "next"
          ? pageIndex + 1
          : direction === "previous"
            ? pageIndex - 1
            : pageIndex;
      const historyOffset = pageIndex - (pageCursors.length - 1);
      const targetCursor =
        direction === "next"
          ? (result?.nextCursor ?? null)
          : (pageCursors[targetIndex - historyOffset] ?? null);
      if (targetCursor) params.set("cursor", targetCursor);
      try {
        const data = await searchCatalogWithRelated(`/api/catalog?${params}`, {
          signal: requestController.current?.signal,
        });
        if (current !== generation.current) return;
        setResult(data);
        setCourses(data.courses);
        setError(false);
        const switchedToMirror =
          direction !== "current" &&
          data.sourceMode === "mirror" &&
          result?.sourceMode !== "mirror";
        let nextCursors = pageCursors;
        let nextIndex = targetIndex;
        if (switchedToMirror) {
          nextCursors = [null];
          nextIndex = 0;
          setPageCursors(nextCursors);
          setPageIndex(nextIndex);
        } else if (direction === "next") {
          const currentCursorIndex = pageIndex - historyOffset;
          nextCursors = [
            ...pageCursors.slice(0, currentCursorIndex + 1),
            targetCursor,
          ].slice(-MAX_SAVED_PAGE_CURSORS);
          setPageCursors(nextCursors);
          setPageIndex(nextIndex);
        } else if (direction === "previous") {
          const targetCursorIndex = targetIndex - historyOffset;
          nextCursors = pageCursors.slice(0, targetCursorIndex + 1);
          setPageCursors(nextCursors);
          setPageIndex(nextIndex);
        } else {
          setPageIndex(targetIndex);
        }
        if (direction !== "current" || switchedToMirror) {
          const urlParams = new URLSearchParams(query);
          if (switchedToMirror) {
            urlParams.delete("cursor");
            urlParams.delete(PAGE_HISTORY_PARAM);
          } else {
            if (targetCursor) urlParams.set("cursor", targetCursor);
            else urlParams.delete("cursor");
            const pageHistory = {
              page: nextIndex + 1,
              cursors: nextCursors,
            };
            if (pageHistory.cursors.length > 1)
              urlParams.set(PAGE_HISTORY_PARAM, JSON.stringify(pageHistory));
            else urlParams.delete(PAGE_HISTORY_PARAM);
          }
          const nextQuery = urlParams.toString();
          renderedQuery.current = catalogParams(nextQuery);
          if (nextQuery !== query) {
            const fetchParams = new URLSearchParams(nextQuery);
            fetchParams.delete("course");
            fetchParams.delete("detailTab");
            fetchParams.delete("ratingSource");
            fetchParams.delete("focusSection");
            fetchParams.delete("relatedFrom");
            skipQueryFetch.current = fetchParams.toString();
            window.history.pushState(
              null,
              "",
              nextQuery ? `/?${nextQuery}` : "/",
            );
          }
        }
        requestAnimationFrame(scrollPageToTop);
      } catch {
        if (
          current === generation.current &&
          !requestController.current?.signal.aborted
        )
          setError(true);
      } finally {
        if (current === generation.current) {
          inflight.current = false;
          setLoadingMore(false);
        }
      }
    },
    [result, query, pageIndex, pageCursors, loading],
  );
  const activeFilters = activeCatalogFilters(searchParams);
  const filters = (
    <FilterPanel
      facets={
        result?.sourceMode === "index"
          ? catalogFilterFacets(result.filters, baseFacets)
          : baseFacets.length
            ? baseFacets
            : (result?.filters ?? [])
      }
      params={new URLSearchParams(query)}
      locale={locale}
      onChange={updateParam}
      onReset={() => resetFilters()}
    />
  );
  const selectedTerm = searchParams.get("term") ?? result?.terms[0]?.code ?? "";
  const count = result?.matchedSections ?? result?.totalItems;
  const selectedCampus = searchParams.get("campus") ?? "col";
  const campusLabel =
    selectedCampus === "all"
      ? text(locale, "All campuses", "所有校区")
      : localizedCampus(selectedCampus, locale);
  return (
    <>
      <AppHeader />
      <SharedCourseFallback courses={courses} />
      <main
        id="main-content"
        tabIndex={-1}
        className="saved-shell explorer-shell page-shell mx-auto w-full max-w-[1480px] flex-1 px-8 pt-9 pb-16 max-sm:px-4 max-sm:pt-6"
      >
        <PageHeader
          title={text(locale, "Search courses", "搜索课程")}
          description={text(
            locale,
            "Find Ohio State classes, compare sections, and review syllabi.",
            "查询 OSU 课程、比较班次与查看教学大纲。",
          )}
          actions={
            <>
              <div className="term-control flex min-w-44 flex-col gap-1.5 [&_[data-slot=select-trigger]]:min-h-10 [&_label]:text-control [&_label]:font-medium [&_label]:text-muted-foreground">
                <label htmlFor="term-select">
                  {text(locale, "Academic term", "开课学期")}
                </label>
                <Select
                  value={selectedTerm}
                  onValueChange={(value) => updateParam("term", value)}
                >
                  <SelectTrigger
                    id="term-select"
                    className="term-select min-h-9.5 rounded-[6px] border-border bg-white p-[0_10px] text-meta text-foreground [border:1px_solid_var(--line)]"
                  >
                    <SelectValue
                      placeholder={text(
                        locale,
                        "Loading terms…",
                        "正在获取学期…",
                      )}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {result?.terms.map((term) => (
                      <SelectItem key={term.code} value={term.code}>
                        {localizedTerm(term.label, locale)}
                        {term.sourceStatus === "not-listed"
                          ? text(locale, " · Archived", " · 归档")
                          : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </>
          }
        />
        <form
          className="search-bar surface-panel flex items-center gap-3 rounded-xl border border-border bg-card p-2.5 transition-colors focus-within:border-primary max-sm:gap-2 [&_>svg]:ml-2 [&_>svg]:shrink-0 [&_>svg]:text-muted-foreground [&_button]:h-11 [&_button]:px-6 max-sm:[&_button]:px-4 [&_input]:min-h-11 [&_input]:min-w-0 [&_input]:flex-1 [&_input]:border-0 [&_input]:bg-transparent [&_input]:px-1 [&_input]:text-body [&_input]:outline-none"
          onSubmit={(event) => {
            event.preventDefault();
            const value = String(
              new FormData(event.currentTarget).get("q") ?? "",
            ).trim();
            chooseSearch(value);
          }}
        >
          <Iconify iconify="lucide:search" size={20} />
          <SearchField
            key={searchParams.get("q") ?? ""}
            name="q"
            type="search"
            aria-label={text(locale, "Search courses", "搜索课程")}
            placeholder={text(
              locale,
              "Search a course, subject, or topic…",
              "搜索课程编号、学科或关键词…",
            )}
            defaultValue={searchParams.get("q") ?? ""}
          />
          <span className="search-shortcut mr-[5px] flex h-[23px] w-[23px] items-center justify-center rounded-[4px] [color:var(--placeholder)] [border:1px_solid_var(--line)] [@media_(max-width:_540px)]:hidden">
            ↵
          </span>
          <Button type="submit">{text(locale, "Search", "搜索")}</Button>
        </form>
        <CourseSearchHelp
          key={searchParams.get("q") ?? ""}
          locale={locale}
          query={searchParams.get("q") ?? ""}
          onSearch={chooseSearch}
        />
        <div className="catalog-campus-context mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-control text-muted-foreground [&_[data-slot=select-trigger]]:min-h-9 [&_[data-slot=select-trigger]]:w-auto [&_label]:font-medium [&_small]:ml-auto [&_small]:text-meta max-sm:[&_small]:hidden [&_svg]:size-4">
          <Iconify iconify="lucide:map-pin" size={19} aria-hidden="true" />
          <label htmlFor="search-campus">
            {text(locale, "Search campus", "当前查询校区")}
          </label>
          <Select
            value={selectedCampus}
            onValueChange={(value) => updateParam("campus", value)}
          >
            <SelectTrigger id="search-campus">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {campusOptions.map((campus) => (
                <SelectItem key={campus.value} value={campus.value}>
                  {campus.en} · {campus.zh}
                </SelectItem>
              ))}
              <SelectItem value="all">
                {text(locale, "All campuses", "全部校区")}
              </SelectItem>
            </SelectContent>
          </Select>
          <small>
            {text(
              locale,
              "Filters saved on this device",
              "已记住此设备的筛选设置",
            )}
          </small>
        </div>
        <RecentSearches locale={locale} />
        <div className="workspace-layout mt-6 grid grid-cols-[236px_minmax(0,1fr)] items-start gap-6 max-lg:grid-cols-1">
          <aside className="desktop-filters surface-panel sticky top-24 rounded-xl border border-border bg-card p-5 max-lg:hidden">
            {filters}
          </aside>
          <section
            className="results-area"
            aria-label={text(locale, "Course results", "课程结果")}
          >
            <div className="results-toolbar mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="result-summary flex flex-wrap items-center gap-[7px] gap-y-[5px] text-control text-muted-foreground [&_strong]:text-section-title [&_strong]:font-semibold [&_strong]:tracking-[0] [&_strong]:text-foreground [@media_(max-width:_540px)]:gap-[6px_12px] [@media_(max-width:_600px)]:[flex:1_1_100%] [@media_(max-width:_600px)]:gap-[6px_12px]">
                <span className="result-count inline-flex items-baseline gap-[5px] whitespace-nowrap">
                  <strong>
                    {loading
                      ? "…"
                      : (
                          result?.totalCourses ?? courses.length
                        ).toLocaleString()}
                  </strong>
                  <span>
                    {result?.totalCourses === null
                      ? text(locale, "courses on this page", "门课程（本页）")
                      : text(locale, "courses", "门课程")}
                  </span>
                </span>
                <span className="count-divider m-[0_4px] h-[11px] w-[1px] bg-border [@media_(max-width:_540px)]:hidden" />
                {result?.searchInfo && !result.searchInfo.complete ? (
                  <span className="results-campus course-credits preview-summary-label helper-text text-meta text-muted-foreground [@media_(max-width:_540px)]:hidden">
                    {text(locale, "Matches on this page", "展示本页匹配")}
                  </span>
                ) : (
                  <span className="result-count inline-flex items-baseline gap-[5px] whitespace-nowrap">
                    <strong>
                      {loading ? "…" : (count?.toLocaleString() ?? "—")}
                      {!loading &&
                      result?.capped &&
                      result.matchedSections === null
                        ? "+"
                        : ""}
                    </strong>
                    <span>{text(locale, "class results", "条班次结果")}</span>
                  </span>
                )}
                <span className="count-divider m-[0_4px] h-[11px] w-[1px] bg-border [@media_(max-width:_540px)]:hidden" />
                <span className="results-campus course-credits preview-summary-label helper-text text-meta text-muted-foreground [@media_(max-width:_540px)]:hidden">
                  {campusLabel}
                </span>
              </div>
              <div className="result-controls flex flex-wrap items-center gap-2.5 [@media_(max-width:_540px)]:gap-2 [@media_(max-width:_540px)]:[&_button]:h-[29px] [@media_(max-width:_540px)]:[&_button]:p-[0_9px] [@media_(max-width:_540px)]:[&_button]:text-meta [@media_(max-width:_600px)]:w-full [@media_(max-width:_600px)]:justify-end [@media_(max-width:_640px)]:[&_button]:min-h-9.5 [@media_(max-width:_640px)]:[&_button]:text-meta">
                <Sheet>
                  <SheetTrigger asChild>
                    <Button
                      className="mobile-filter-trigger hidden [@media_(max-width:_640px)]:min-h-11 [@media_(max-width:_640px)]:text-control [@media_(max-width:_800px)]:inline-flex"
                      variant="outline"
                      size="sm"
                    >
                      <Iconify
                        iconify="lucide:sliders-horizontal"
                        data-icon="inline-start"
                      />
                      {text(locale, "Filters", "筛选")}
                      {activeFilters.length ? ` (${activeFilters.length})` : ""}
                    </Button>
                  </SheetTrigger>
                  <SheetContent
                    side="left"
                    className="mobile-filter-sheet w-[min(430px,_92vw)] gap-0 overflow-hidden overflow-y-auto border-border bg-white pb-[env(safe-area-inset-bottom)] [&_.filters-content]:p-[5px_22px] [&_>_[data-slot='button']]:m-[12px_18px_calc(12px_+_env(safe-area-inset-bottom))] [&_>_[data-slot='button']]:min-h-11 [&_>_[data-slot='sheet-header']]:p-[20px_58px_12px_22px] [&_>_[data-slot='sheet-header']_[data-slot='sheet-description']]:text-control [&_>_[data-slot='sheet-header']_[data-slot='sheet-description']]:text-muted-foreground [&_>_[data-slot='sheet-header']_[data-slot='sheet-title']]:text-card-title [&_>_[data-slot='sheet-header']_[data-slot='sheet-title']]:text-foreground"
                  >
                    <SheetHeader>
                      <SheetTitle>
                        {text(locale, "Refine your results", "筛选课程")}
                      </SheetTitle>
                      <SheetDescription>
                        {text(
                          locale,
                          "Changes apply immediately.",
                          "修改后立即更新结果。",
                        )}
                      </SheetDescription>
                    </SheetHeader>
                    <div className="mobile-filter-panel min-h-0 [flex:1] overflow-y-auto [overscroll-behavior:contain] p-[0_18px] [&_.filters-content]:p-0 [@media_(max-width:_640px)]:[&_.filter-chip]:min-h-10 [@media_(max-width:_640px)]:[&_.filters-title_button]:h-10 [@media_(max-width:_640px)]:[&_.filters-title_button]:w-10">
                      {filters}
                    </div>
                    <SheetClose asChild>
                      <Button className="mx-5 mb-5">
                        {text(locale, "Show results", "查看结果")}
                      </Button>
                    </SheetClose>
                  </SheetContent>
                </Sheet>
                <label htmlFor="sort-select" className="sr-only">
                  {text(locale, "Sort results", "结果排序")}
                </label>
                <Select
                  value={
                    searchParams.get("sort") === "relevance" &&
                    !searchParams.get("q")
                      ? "subject"
                      : (searchParams.get("sort") ??
                        (searchParams.get("q") ? "relevance" : "subject"))
                  }
                  onValueChange={(value) => updateParam("sort", value)}
                >
                  <SelectTrigger
                    id="sort-select"
                    className="sort-select min-h-8.5 max-w-47.5 rounded-[6px] border-border bg-white p-[0_10px] text-meta text-foreground [border:1px_solid_var(--line)]"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {searchParams.get("q") ? (
                      <SelectItem value="relevance">
                        {text(locale, "Most relevant", "相关度优先")}
                      </SelectItem>
                    ) : null}
                    <SelectItem value="subject">
                      {text(locale, "Subject A–Z", "学科 A–Z")}
                    </SelectItem>
                    <SelectItem value="-subject">
                      {text(locale, "Subject Z–A", "学科 Z–A")}
                    </SelectItem>
                    <SelectItem value="catalogNumber">
                      {text(locale, "Course number ↑", "课程编号升序")}
                    </SelectItem>
                    <SelectItem value="-catalogNumber">
                      {text(locale, "Course number ↓", "课程编号降序")}
                    </SelectItem>
                  </SelectContent>
                </Select>
                <EnrollmentWatchControl
                  enabled={enrollmentWatch}
                  intervalSeconds={enrollmentWatchInterval}
                  locale={locale}
                  onEnabledChange={setEnrollmentWatch}
                  onIntervalChange={setEnrollmentWatchInterval}
                />
              </div>
            </div>
            {activeFilters.length ? (
              <div className="active-filters mb-4.5 flex flex-wrap gap-[7px] [&_.clear-filters]:bg-transparent [&_.clear-filters]:text-muted-foreground [&_button]:flex [&_button]:items-center [&_button]:gap-2 [&_button]:rounded-[5px] [&_button]:[border-width:thin] [&_button]:bg-accent [&_button]:p-[5px_8px] [&_button]:text-meta [&_button]:text-accent-foreground">
                {activeFilters.map(([key, value]) => (
                  <button
                    key={key}
                    onClick={() =>
                      updateParam(key, key === "campus" ? "all" : "")
                    }
                  >
                    {key === "campus" && value === "all"
                      ? text(locale, "All campuses", "所有校区")
                      : key === "campus"
                        ? localizedCampus(value, locale) +
                          (!searchParams.get("campus")
                            ? text(locale, " · default", " · 默认")
                            : "")
                        : (result?.filters
                            .find((facet) => facet.slug === key)
                            ?.items.find((item) => item.value === value)
                            ?.label ?? value)}
                    <Iconify iconify="lucide:x" size={12} />
                  </button>
                ))}
                <button
                  onClick={() => resetFilters("all")}
                  className="[transition-property:color,_background-color,_border-color,_opacity,_transform] [transition-duration:var(--motion-fast)] [transition-timing-function:var(--ease-out-ui)]"
                >
                  {text(locale, "Clear filters", "清除筛选")}
                </button>
              </div>
            ) : null}
            {!loading && !error && result?.searchInfo ? (
              <SearchContext
                result={result}
                locale={locale}
                onChoose={chooseSearch}
                onClearSubject={() => updateParam("subject", "")}
                onSwitchMode={(mode) =>
                  updateParam("searchMode", mode === "live" ? "live" : "")
                }
                liveMode={searchParams.get("searchMode") === "live"}
              />
            ) : null}
            <div className="results-context course-credits preview-summary-label helper-text mb-3 flex items-center justify-between gap-3 text-meta text-muted-foreground">
              <span className="offerings-label flex flex-wrap items-baseline gap-[3px] [&_>_small]:text-meta [&_>_small]:font-normal">
                {text(locale, "CURRENT OFFERINGS", "当前开课信息")}
                {!loading && result?.fetchedAt ? (
                  <small>
                    {" "}
                    ·{" "}
                    {text(
                      locale,
                      result.sourceMode !== "official" ? "Synced" : "Fetched",
                      result.sourceMode !== "official" ? "同步于" : "获取于",
                    )}{" "}
                    {new Date(
                      result.snapshotAt ?? result.fetchedAt,
                    ).toLocaleString(locale === "zh" ? "zh-CN" : "en-US", {
                      month: "short",
                      day: "numeric",
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </small>
                ) : null}
              </span>
              <span className="source-status course-credits preview-summary-label helper-text flex items-center gap-1.5 text-meta tracking-[0] text-muted-foreground [@media_(max-width:_540px)]:text-meta">
                <span className="[display:inline-block] h-[7px] w-[7px] shrink-0 rounded-full [background:var(--accent)]" />
                {result?.sourceMode === "index"
                  ? text(locale, "Synced catalog index", "已同步课程目录索引")
                  : result?.sourceMode === "mirror"
                    ? `${text(locale, "OSU snapshot", "OSU 快照")} · ${new Date(result.snapshotAt ?? result.fetchedAt).toLocaleDateString(locale === "zh" ? "zh-CN" : "en-US", { month: "short", day: "numeric" })}`
                    : text(locale, "Official OSU data", "OSU 官方数据")}
              </span>
            </div>
            {!loading && result?.capped ? (
              <p className="query-limit-note m-[0_0_15px] flex items-start gap-2 rounded-[7px] border-border p-[12px_15px] text-meta leading-[1.7] text-secondary-foreground [background:var(--subtle-surface)] [border:1px_solid_var(--line)]">
                <Iconify iconify="lucide:circle-alert" size={15} />
                <span>
                  {text(
                    locale,
                    "This official query is limited to 10,000 class results. Select a subject or add filters to see the complete matching set.",
                    "官方接口对此查询最多返回 10,000 条班次。请选择学科或细化筛选，以获取完整匹配结果。",
                  )}
                </span>
              </p>
            ) : null}
            {storageError ? (
              <p
                role="alert"
                className="inline-error p-[12px_0] text-meta leading-[1.7] text-accent-foreground [&_button]:underline"
              >
                {text(
                  locale,
                  "Browser storage is unavailable. This course could not be saved.",
                  "浏览器存储不可用，暂时无法收藏。",
                )}
              </p>
            ) : null}
            {loading ? (
              <div
                className="grid gap-4"
                aria-label={text(locale, "Loading courses", "正在加载课程")}
                aria-busy="true"
              >
                <div
                  className="mascot-loading filter-match-count flex min-h-16 items-center gap-3 text-meta text-muted-foreground"
                  role="status"
                >
                  <BrandMascot expression="tired-typing" size={64} eager />
                  <span>
                    {text(locale, "Looking up your courses…", "正在查找课程…")}
                  </span>
                </div>
                {[1, 2, 3].map((i) => (
                  <div
                    className="course-skeleton flex h-54 flex-col gap-[17px] rounded-[10px] bg-white p-[25px] [border:1px_solid_var(--line)]"
                    key={i}
                  >
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-6 w-3/5" />
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-8 w-4/5" />
                  </div>
                ))}
              </div>
            ) : courses.length ? (
              <div className="grid gap-4">
                {courses.map((course) => (
                  <CourseCard
                    key={course.id}
                    course={course}
                    showSearchMatch
                    locale={locale}
                    saved={saved.some((item) => item.id === course.id)}
                    enrollmentWatch={enrollmentWatch}
                    enrollmentWatchInterval={enrollmentWatchInterval}
                    onEnrollmentWatchChange={setEnrollmentWatch}
                    onEnrollmentWatchIntervalChange={setEnrollmentWatchInterval}
                    onSave={(item) => setStorageError(!toggleSaved(item))}
                  />
                ))}
              </div>
            ) : !error ? (
              <div className="empty-results flex flex-col items-center rounded-[8px] border-border bg-white p-[75px_15px] text-center text-muted-foreground [border:1px_solid_var(--line)] [&_.brand-eyebrow]:m-[18px_0_0] [&_.empty-result-illustration_+_h2]:max-w-155 [&_.empty-result-illustration_+_h2]:text-balance [&_h2]:m-[20px_0_0] [&_h2]:text-section-title [&_h2]:text-foreground [&_p]:m-[10px_0_20px] [&_p]:text-meta [@media_(prefers-reduced-motion:_no-preference)]:[animation:surface-fade-in_var(--motion-ui)_ease_both]">
                <div
                  className="empty-result-illustration flex min-h-32 items-end justify-center gap-2"
                  aria-hidden="true"
                >
                  <SceneMascot scene="no-results" size={128} />
                  <span className="empty-result-line-art m-[0_0_8px_-16px] grid h-10.5 w-10.5 [flex:0_0_42px] [place-items:center] rounded-full bg-white [color:var(--accent)] [border:1px_solid_var(--accent-border)]">
                    <Iconify
                      iconify="lucide:search-x"
                      size={30}
                      strokeWidth={1.4}
                    />
                  </span>
                </div>
                <h2>
                  {searchParams.get("subject")
                    ? text(
                        locale,
                        `No classes found for ${searchParams.get("subject")}`,
                        `暂未找到 ${searchParams.get("subject")} 科目的课程`,
                      )
                    : text(locale, "No matching classes", "未找到匹配课程")}
                </h2>
                <p>
                  {text(
                    locale,
                    result?.hasMore && result.searchInfo
                      ? "No close matches in this group. Continue to the next group or refine your query."
                      : "No matching offering under this term and these filters. Try the suggestions, another term, or broader filters.",
                    result?.hasMore && result.searchInfo
                      ? "本组暂未找到相关课程，可继续查找下一组，或调整搜索词。"
                      : "当前学期与筛选下未找到匹配开课信息，可尝试上方建议、其他学期或放宽筛选。",
                  )}
                </p>
                <Button variant="outline" onClick={() => resetFilters()}>
                  {text(locale, "Reset filters", "重置筛选")}
                </Button>
              </div>
            ) : null}
            {error ? (
              <div
                className="error-state mt-[15px] flex items-center gap-[15px] rounded-[9px] [border-color:var(--accent-border)] bg-accent p-[25px] text-accent-foreground [border:1px_solid_#ead9c8] [&_button]:ml-auto [&_p]:m-[6px_0_0] [&_p]:text-meta [&_strong]:text-meta [&_strong]:font-medium [@media_(max-width:_540px)]:flex-wrap [@media_(max-width:_540px)]:items-start [@media_(max-width:_540px)]:gap-2.5 [@media_(max-width:_540px)]:p-4.5 [@media_(max-width:_540px)]:[&_>_div]:[flex:1] [@media_(max-width:_540px)]:[&_button]:ml-7.5 [@media_(prefers-reduced-motion:_no-preference)]:[animation:surface-fade-in_var(--motion-ui)_ease_both]"
                role="alert"
              >
                <SceneMascot scene="error" size={64} />
                <div>
                  <strong>
                    {text(
                      locale,
                      "Course data is temporarily unavailable",
                      "课程数据暂时无法获取",
                    )}
                  </strong>
                  {searchError && <p>{searchError}</p>}
                  <p>
                    {text(
                      locale,
                      "Course search could not be completed. Your query and filters are preserved.",
                      "课程搜索暂未完成，你的搜索条件已保留。",
                    )}
                  </p>
                </div>
                <Button
                  variant="outline"
                  onClick={() =>
                    searchParams.get("cursor")
                      ? updateParam("q", searchParams.get("q") ?? "")
                      : courses.length
                        ? void loadPage("current")
                        : setRetry((value) => value + 1)
                  }
                >
                  {searchParams.get("cursor")
                    ? text(locale, "Restart search", "重新搜索")
                    : text(locale, "Retry", "重试")}
                </Button>
              </div>
            ) : null}
            {!loading &&
            result &&
            (courses.length > 0 || result.hasMore || pageIndex > 0) ? (
              <nav
                className="course-pagination m-[24px_0_10px] flex items-center justify-center gap-3.5 [border-top-color:var(--line)] pt-4.5 [border-top:1px_solid_var(--line)] [&_>_span]:min-w-17 [&_>_span]:text-center [&_>_span]:text-meta [&_>_span]:text-muted-foreground [&_>_span]:tabular-nums [&_[data-slot='button']]:min-w-26 [&_[data-slot='button']]:rounded-[6px] [&_[data-slot='button']:disabled]:[color:var(--placeholder)] [@media_(max-width:_540px)]:gap-2 [@media_(max-width:_540px)]:[&_[data-slot='button']]:min-w-0 [@media_(max-width:_640px)]:gap-2 [@media_(max-width:_640px)]:[&_[data-slot='button']]:min-w-0"
                aria-label={text(locale, "Course result pages", "课程结果分页")}
              >
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    scrollPageToTop();
                    void loadPage("previous");
                  }}
                  disabled={pageCursors.length < 2 || loadingMore}
                >
                  <Iconify
                    iconify="lucide:chevron-left"
                    data-icon="inline-start"
                  />
                  {text(locale, "Previous", "上一页")}
                </Button>
                <span aria-live="polite">
                  {text(
                    locale,
                    `Page ${pageIndex + 1}`,
                    `第 ${pageIndex + 1} 页`,
                  )}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    scrollPageToTop();
                    void loadPage("next");
                  }}
                  disabled={!result.hasMore || loadingMore}
                >
                  {loadingMore ? (
                    <Iconify
                      iconify="lucide:loader-circle"
                      data-icon="inline-end"
                      className="[animation:spin_1s_linear_infinite] [@media_(prefers-reduced-motion:_reduce)]:[animation:none]!"
                    />
                  ) : (
                    <Iconify
                      iconify="lucide:chevron-right"
                      data-icon="inline-end"
                    />
                  )}
                  {loadingMore
                    ? text(locale, "Loading…", "加载中…")
                    : text(locale, "Next", "下一页")}
                </Button>
              </nav>
            ) : null}
          </section>
        </div>
      </main>
      <AppFooter />
    </>
  );
}

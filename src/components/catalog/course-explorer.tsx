"use client";
import { CampusSelect } from "@/components/ui/campus-select";
import { FacultySearchResults } from "./faculty-search-results";
import { CatalogIllustration } from "./catalog-illustration";
import { CourseSearchBox } from "./course-search-box";
import { CampusIcon, CampusLabel } from "@/components/ui/campus-label";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/ui/page-header";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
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
} from "@/lib/i18n";
import { RecentSearches } from "@/components/history/recent-searches";
import { lastSearchHref, recordSearchHistory } from "@/lib/history/store";
import Link from "next/link";
import { SSLEDirectoryProvider } from "@/components/ssle/provider";
import { usePreferences } from "@/hooks/use-preferences";
import { AppHeader } from "@/components/layout/app-header";
import { scrollPageToTop } from "@/lib/layout/scroll-to-top";
import { AppFooter } from "@/components/layout/app-footer";
import { BrandMascot } from "@/components/brand/brand-mascot";
import { SceneMascot } from "@/components/brand/scene-mascot";
import { hasCourseFields } from "@/lib/catalog/course-query";
import { parseExactCourseQuery } from "@/lib/catalog/exact-search";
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
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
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
import { clearDetailParams } from "@/lib/preferences/detail-route";
const PAGE_HISTORY_PARAM = "pageHistory";
const MAX_SAVED_PAGE_CURSORS = 20;
function catalogParams(value: string) {
  const params = new URLSearchParams(value);
  clearDetailParams(params);
  for (const key of [
    "filters",
    "course",
    "detailTab",
    "ratingSource",
    "ratingInstructor",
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
      title: merged.get(facet.slug)?.title || facet.title,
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
const filterSheetQuery = "(max-width: 767px)";
function subscribeFilterViewport(change: () => void) {
  const media = window.matchMedia(filterSheetQuery);
  media.addEventListener("change", change);
  return () => media.removeEventListener("change", change);
}
function focusFilterPanel(node: HTMLElement | null) {
  node?.focus({ preventScroll: true });
}
function isFilterSheetViewport() {
  return window.matchMedia(filterSheetQuery).matches;
}
export function CourseExplorer() {
  const searchParams = useSearchParams();
  const query = searchParams.toString();
  const catalogQuery = catalogParams(query);
  const keyword = searchParams.get("q") ?? "";
  const [draft, setDraft] = useState({ source: catalogQuery, value: keyword });
  if (draft.source !== catalogQuery) setDraft({ source: catalogQuery, value: keyword });
  const preferencesReady = searchParams.get("filters") === "1";
  useEffect(() => {
    let raw: string | null = null;
    try {
      raw = browserStorage().getItem(CATALOG_PREFERENCES_KEY);
    } catch {}
    if (
      window.location.pathname !== "/" ||
      new URLSearchParams(window.location.search).toString() !== query
    )
      return;
    const params = restoreCatalogPreferences(
      query || lastSearchHref()?.slice(2) || "",
      raw,
    );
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
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterTriggerRef = useRef<HTMLButtonElement>(null);
  const filterSheet = useSyncExternalStore(
    subscribeFilterViewport,
    isFilterSheetViewport,
    () => false,
  );
  function closeFilters() {
    setFiltersOpen(false);
    filterTriggerRef.current?.focus({ preventScroll: true });
  }
  const [view, setView] = useState<"list" | "grid">("list");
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
  const selectedTerm = searchParams.get("term") ?? result?.terms?.[0]?.code ?? "";
  const detailOpen = searchParams.has("course");
  useEffect(() => {
    if (!preferencesReady || detailOpen) return;
    const params = new URLSearchParams(catalogQuery);
    // The previous result remains visible while a different search is loading.
    const term = params.get("term") ||
      (renderedQuery.current === catalogQuery ? result?.terms?.[0]?.code : "");
    if (term) recordSearchHistory(params, term);
  }, [preferencesReady, detailOpen, result, retry, catalogQuery]);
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
    if (!selectedTerm) return;
    const controller = new AbortController();
    void fetchCatalogFacets(selectedTerm)
      .then((filters) => {
        if (!controller.signal.aborted) setBaseFacets(filters);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [selectedTerm]);
  function applySearch(params: URLSearchParams, keyword: string) {
    const q = keyword.trim();
    if (hasCourseFields(q) && params.get("searchMode") === "live")
      params.delete("searchMode");
    if (q) params.set("q", q);
    else params.delete("q");
    if (!q && params.get("sort") === "relevance") params.delete("sort");
    if (q !== searchParams.get("q")) params.delete("relatedFrom");
    params.delete("cursor");
    params.delete(PAGE_HISTORY_PARAM);
    params.set("filters", "1");
    const next = params.toString();
    setDraft({ source: catalogQuery, value: q });
    if (next === query) setRetry((value) => value + 1);
    else window.history.pushState(null, "", "/?" + next);
  }
  function updateParam(key: string, value: string) {
    const params = new URLSearchParams(window.location.search);
    if (value) params.set(key, value);
    else params.delete(key);
    applySearch(params, draft.value);
  }
  function resetFilters(campus = "col") {
    const params = new URLSearchParams({ campus });
    if (selectedTerm) params.set("term", selectedTerm);
    applySearch(params, draft.value);
  }
  function chooseSearch(keyword: string, clearSubject = false) {
    if (keyword.trim()) recordProductEvents([{ type: "search", term: keyword }]);
    const params = new URLSearchParams(window.location.search);
    if (clearSubject) params.delete("subject");
    applySearch(params, keyword);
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
      clearDetailParams(params);
      params.delete("course");
      params.delete("detailTab");
      params.delete("ratingSource");
      params.delete("ratingInstructor");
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
            clearDetailParams(fetchParams);
            fetchParams.delete("course");
            fetchParams.delete("detailTab");
            fetchParams.delete("ratingSource");
            fetchParams.delete("ratingInstructor");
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
      sheet={filterSheet}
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
  const filterTrigger = (
    <Button
      type="button"
      ref={filterTriggerRef}
      className="mobile-filter-trigger min-h-10 border-0 bg-transparent text-foreground shadow-none hover:bg-muted aria-expanded:bg-accent aria-expanded:text-primary max-[360px]:[&_svg]:hidden"
      variant="outline"
      size="sm"
      {...(!filterSheet && {
        "aria-expanded": filtersOpen,
        "aria-controls": "catalog-result-filters",
        onClick: () => setFiltersOpen(!filtersOpen),
      })}
    >
      <Iconify iconify="lucide:list-filter" size={16} />
      {text(locale, "Filters", "筛选")}
      {activeFilters.length ? ` (${activeFilters.length})` : ""}
    </Button>
  );
  const count = result?.matchedSections ?? result?.totalItems;
  const courseCount = result?.totalCourses ?? courses.length;
  const resultPreview = (
    <span data-result-preview aria-live="polite" className="text-meta font-medium tabular-nums">
      {loading
        ? "…"
        : error || !result
          ? null
          : result.totalCourses == null
            ? text(locale, `${courseCount} on this page`, `本页 ${courseCount} 门`)
            : text(locale, `${courseCount} ${courseCount === 1 ? "course" : "courses"}`, `${courseCount} 门课程`)}
    </span>
  );
  const singleCourse = courses.length === 1 ? courses[0] : null;
  const codeSearch = result?.searchInfo?.kind === "course";
  const requestedCode = parseExactCourseQuery(
    result?.sourceMode === "official"
      ? result.searchInfo?.interpretedQuery ?? searchParams.get("q")
      : searchParams.get("q"),
    searchParams.get("subject") ?? undefined,
  );
  const exactCourse = Boolean(
    requestedCode &&
    requestedCode.subject === singleCourse?.subject &&
    requestedCode.catalogNumber === singleCourse.catalogNumber,
  );
  const restrictPreviewSections =
    Boolean(searchParams.get("q")?.includes(":")) ||
    activeFilters.some(([key]) => key !== "campus" && key !== "subject") ||
    courses.length > 1 ||
    (result?.totalCourses ?? 0) > 1 ||
    Boolean(result?.relatedMatch) ||
    (codeSearch && !exactCourse) ||
    Boolean(singleCourse?.searchMatch && singleCourse.searchMatch.mode !== "exact");
  const hydrateSingleCourse =
    codeSearch && exactCourse && result?.totalCourses === 1 && !restrictPreviewSections;
  const selectedCampus = searchParams.get("campus") ?? "col";
  return (
    <SSLEDirectoryProvider term={selectedTerm} catalog={courses}>
      <AppHeader />
      <SharedCourseFallback courses={courses} />
      <AppShell className="saved-shell explorer-shell pt-0 sm:pt-0">
        <PageHeader
          className="relative isolate mb-3 gap-y-3 pt-4 text-[#fffdf8] before:absolute before:inset-x-0 before:top-0 before:-bottom-9 before:-z-10 before:bg-[#30263d] before:shadow-[0_0_0_100vmax_#30263d] before:[clip-path:inset(0_-100vmax)] sm:mb-3 sm:pt-5 lg:pt-6 [&_h1]:font-bold [&_h1]:text-balance [&_h1]:text-[#fffdf8] max-sm:[&_h1]:pr-24 max-sm:[&>div:last-child]:w-full"
          title={
            <span className="lg:relative">
              {text(locale, "Search courses and instructors", "搜索课程与教师")}
              <span className={locale === "zh" ? "sm:max-lg:hidden" : "sm:max-[1150px]:hidden"}>
                <CatalogIllustration />
              </span>
            </span>
          }
          actions={
            <>
              <div className="term-control flex min-w-0 flex-col gap-1.5 [&_[data-slot=select-trigger]]:min-h-10 [&_label]:text-control [&_label]:font-medium [&_label]:text-muted-foreground">
                <label className="sr-only" htmlFor="term-select">
                  {text(locale, "Academic term", "开课学期")}
                </label>
                <Select
                  value={selectedTerm}
                  onValueChange={(value) => updateParam("term", value)}
                >
                  <SelectTrigger
                    id="term-select"
                    className="term-select min-h-10 border-0 bg-transparent px-0 font-semibold text-[#fffdf8] shadow-none hover:underline hover:underline-offset-4 max-sm:px-0 [&_svg]:text-[#ffd68e]!"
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
                    {result?.terms?.map((term) => (
                      <SelectItem key={term.code} value={term.code} leadingIcon={<Iconify iconify="lucide:calendar-days" data-term-icon="" size={15} />}>
                        {localizedTerm(term.label, locale)}
                        {term.sourceStatus === "not-listed"
                          ? text(locale, " · Archived", " · 归档")
                          : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="catalog-campus-context flex min-w-0 items-center gap-2 before:h-4 before:w-px before:shrink-0 before:bg-white/25">
                <label className="sr-only" htmlFor="search-campus">
                  {text(locale, "Search campus", "查询校区")}
                </label>
                <CampusSelect
                  id="search-campus"
                  locale={locale}
                  className="min-h-10 border-0 bg-transparent px-0 font-semibold text-[#fffdf8] shadow-none hover:underline hover:underline-offset-4 max-sm:px-0 [&_svg]:text-[#a5e3d2]!"
                  includeAll
                  lowercase
                  value={selectedCampus}
                  onValueChange={(value) => updateParam("campus", value)}
                />
              </div>
              <Link
                href="/ssle"
                aria-label={text(locale, "SSLE dates & classes", "SSLE 日程与班次")}
                className="ml-auto inline-flex min-h-10 items-center gap-1.5 text-meta text-[#ffe4b1] hover:underline sm:ml-3"
              >
                <span className="hidden md:inline">{text(locale, "SSLE dates & classes", "SSLE 日程与班次")}</span>
                <span className="md:hidden">SSLE</span>
                <Iconify iconify="lucide:arrow-up-right" size={14} />
              </Link>
            </>
          }
        />
        <CourseSearchBox
          shortcut
          locale={locale}
          scope={catalogQuery}
          query={draft.value}
          onChange={(value) => setDraft({ source: catalogQuery, value })}
          onSearch={chooseSearch}
        />
        <RecentSearches
          locale={locale}
          onRestore={(href) => {
            const params = new URLSearchParams(href.slice(2));
            applySearch(params, params.get("q") ?? "");
          }}
        />
        {preferencesReady && keyword && (
          <FacultySearchResults locale={locale} query={keyword} campus={selectedCampus} />
        )}
        <div className="workspace-layout mt-1 min-w-0 sm:mt-2">
          <section
            className="results-area @container/results flex min-w-0 flex-wrap items-start gap-x-3 gap-y-1.5 [&>*]:basis-full"
            aria-label={text(locale, "Course results", "课程结果")}
          >
            <div className="results-toolbar flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-t border-border pt-2">
              <div className="result-summary flex flex-wrap items-center gap-x-2 gap-y-1 text-control text-muted-foreground max-[540px]:grid max-[540px]:gap-0 max-[540px]:text-meta max-[540px]:[&_strong]:text-control [&_strong]:text-section-title [&_strong]:font-semibold [&_strong]:tracking-[0] [&_strong]:text-foreground">
                <span className="result-count inline-flex items-baseline gap-[5px] whitespace-nowrap">
                  <strong>
                    {loading ? "…" : courseCount.toLocaleString()}
                  </strong>
                  <span>
                    {result?.totalCourses === null
                      ? text(
                          locale,
                          courseCount === 1
                            ? "course on this page"
                            : "courses on this page",
                          "门课程（本页）",
                        )
                      : text(
                          locale,
                          courseCount === 1 ? "course" : "courses",
                          "门课程",
                        )}
                  </span>
                </span>
                <span className="count-divider m-[0_4px] h-[11px] w-[1px] bg-border max-[540px]:hidden" />
                {result?.searchInfo && !result.searchInfo.complete ? (
                  <span className="results-campus course-credits preview-summary-label helper-text text-meta text-muted-foreground max-[540px]:hidden">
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
                    <span>
                      {text(
                        locale,
                        count === 1 ? "class result" : "class results",
                        "条班次结果",
                      )}
                    </span>
                  </span>
                )}
                <span className="count-divider m-[0_4px] h-[11px] w-[1px] bg-border max-[540px]:hidden" />
                <span className="results-campus course-credits preview-summary-label helper-text text-meta text-muted-foreground max-[540px]:hidden">
                  <CampusLabel value={selectedCampus} locale={locale} />
                </span>
              </div>
              <div className="result-controls flex min-w-0 flex-wrap items-center gap-2.5 max-[540px]:gap-2 max-[640px]:[&_button]:min-h-9.5 max-[640px]:[&_button]:text-meta max-[540px]:[&_button]:p-[0_9px] max-[360px]:[&_button]:gap-1 max-[360px]:[&_button]:px-1.5 max-[540px]:[&_button]:text-meta">
                <ToggleGroup
                  type="single"
                  value={view}
                  className="hidden @min-[50.75rem]/results:inline-flex"
                  aria-label={text(locale, "Results layout", "结果布局")}
                  onValueChange={(value) => {
                    if (value === "list" || value === "grid") setView(value);
                  }}
                >
                  <ToggleGroupItem
                    value="list"
                    aria-label={text(locale, "Course list", "课程列表")}
                    title={text(locale, "Course list", "课程列表")}
                  >
                    <Iconify iconify="lucide:list" size={15} />
                  </ToggleGroupItem>
                  <ToggleGroupItem
                    value="grid"
                    aria-label={text(locale, "Course grid", "课程网格")}
                    title={text(locale, "Course grid", "课程网格")}
                  >
                    <Iconify iconify="lucide:layout-grid" size={15} />
                  </ToggleGroupItem>
                </ToggleGroup>
                {filterSheet ? (
                  <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
                    <SheetTrigger asChild>{filterTrigger}</SheetTrigger>
                    <SheetContent
                      side="right"
                      className="mobile-filter-sheet max-[600px]:[&[data-slot='sheet-content']]:h-[min(88dvh,42rem)] w-[min(430px,92vw)] max-w-none gap-0 overflow-hidden bg-card pb-[env(safe-area-inset-bottom)]"
                    >
                      <SheetHeader className="shrink-0 border-b border-border px-4 pt-3 pr-14 pb-3">
                        <SheetTitle className="text-card-title">
                          {text(locale, "Filters", "筛选")}
                        </SheetTitle>
                        <SheetDescription className="text-meta">
                          {text(
                            locale,
                            "Changes apply immediately.",
                            "修改后立即更新结果。",
                          )}
                        </SheetDescription>
                      </SheetHeader>
                      <div className="mobile-filter-panel min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
                        {filters}
                      </div>
                      <div className="shrink-0 border-t border-border bg-[#fffdf8] p-3">
                        <SheetClose asChild>
                          <Button className="min-h-11 w-full">
                            {text(locale, "Show results", "查看结果")}
                            {resultPreview}
                          </Button>
                        </SheetClose>
                      </div>
                    </SheetContent>
                  </Sheet>
                ) : (
                  filterTrigger
                )}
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
                    className="sort-select min-h-9 max-w-47.5 border-0 bg-transparent px-1.5 text-meta text-foreground shadow-none hover:underline hover:underline-offset-4"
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
              </div>
            </div>
            {!filterSheet && filtersOpen && (
              <section
                id="catalog-result-filters"
                aria-label={text(locale, "Course filters", "课程筛选")}
                tabIndex={-1}
                ref={focusFilterPanel}
                onKeyDown={(event) => {
                  if (!event.defaultPrevented && event.key === "Escape") {
                    event.stopPropagation();
                    closeFilters();
                  }
                }}
                className="desktop-filters my-2 min-w-0 rounded-xl border border-border bg-card focus:outline-none"
              >
                {filters}
                <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-2.5">
                  <span className="text-meta text-muted-foreground">
                    {text(
                      locale,
                      "Changes apply immediately.",
                      "修改后立即更新结果。",
                    )}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={closeFilters}
                  >
                    {text(locale, "Show results", "查看结果")}
                    {resultPreview}
                  </Button>
                </div>
              </section>
            )}
            <EnrollmentWatchControl
              className={enrollmentWatch ? "border-y-0 py-0.5" : "w-fit basis-auto! border-y-0 py-0.5"}
              compact
              enabled={enrollmentWatch}
              intervalSeconds={enrollmentWatchInterval}
              locale={locale}
              onEnabledChange={setEnrollmentWatch}
              onIntervalChange={setEnrollmentWatchInterval}
            />
            {activeFilters.length ? (
              <div className="active-filters flex min-w-0 flex-1 basis-0! flex-wrap gap-1 max-[360px]:basis-full!">
                {activeFilters.map(([key, value]) => (
                  <button
                    className="inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-md bg-[#e2f3ed] px-2 py-1.5 text-left text-meta font-medium wrap-anywhere text-[#185b52] hover:bg-[#c8e9dc] focus-visible:outline-ring"
                    key={key}
                    onClick={() =>
                      updateParam(key, key === "campus" ? "all" : "")
                    }
                  >
                    {key === "campus" && <CampusIcon value={value} />}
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
                  aria-label={text(locale, "Clear filters", "清除筛选")}
                  className="inline-flex min-h-9 items-center rounded-md px-1.5 py-1.5 text-meta text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                >
                  <span className="hidden sm:inline">{text(locale, "Clear filters", "清除筛选")}</span>
                  <span className="sm:hidden">{text(locale, "Clear", "清除")}</span>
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
            <div className="results-context course-credits preview-summary-label helper-text mb-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-meta @min-[52rem]/results:ml-auto @min-[52rem]/results:min-h-9 @min-[52rem]/results:basis-auto! text-muted-foreground">
              <span className="offerings-label flex flex-wrap items-baseline gap-[3px] [&_>_small]:text-meta [&_>_small]:font-normal">
                {!loading && result?.fetchedAt ? (
                  <small>
                    {" "}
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
              {!loading && result && <span className="source-status course-credits preview-summary-label helper-text flex items-center gap-1.5 text-meta tracking-[0] text-muted-foreground max-[540px]:text-meta">
                <Iconify iconify="lucide:database" size={13} />
                {result?.sourceMode === "index"
                  ? text(locale, "Synced catalog index", "已同步课程目录索引")
                  : result?.sourceMode === "mirror"
                    ? `${text(locale, "OSU snapshot", "OSU 快照")} · ${new Date(result.snapshotAt ?? result.fetchedAt).toLocaleDateString(locale === "zh" ? "zh-CN" : "en-US", { month: "short", day: "numeric" })}`
                    : text(locale, "Official OSU data", "OSU 官方数据")}
              </span>}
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
              <div
                data-course-results-view={view}
                className={
                  view === "grid"
                    ? "grid min-w-0 gap-3 sm:gap-4 @min-[50.75rem]/results:grid-cols-[repeat(auto-fill,minmax(25rem,1fr))] @min-[50.75rem]/results:items-start"
                    : "grid min-w-0 grid-cols-1 gap-3 sm:gap-4"
                }
              >
                {courses.map((course) => (
                  <CourseCard
                    key={course.id}
                    course={course}
                    showSearchMatch
                    restrictPreviewSections={restrictPreviewSections}
                    refreshPreview={
                      hydrateSingleCourse && course.sectionsPartial
                    }
                    locale={locale}
                    saved={saved.some((item) => item.id === course.id)}
                    enrollmentWatch={enrollmentWatch}
                    enrollmentWatchInterval={enrollmentWatchInterval}
                    onEnrollmentWatchChange={setEnrollmentWatch}
                    onEnrollmentWatchIntervalChange={setEnrollmentWatchInterval}
                    onSave={(item) =>
                      toggleSaved(item).then((ok) => setStorageError(!ok))
                    }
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
                className="error-state mt-[15px] flex items-center gap-[15px] rounded-[9px] [border-color:var(--accent-border)] bg-accent p-[25px] text-accent-foreground [border:1px_solid_#ead9c8] max-[540px]:flex-wrap max-[540px]:items-start max-[540px]:gap-2.5 max-[540px]:p-4.5 max-[540px]:[&_>_div]:[flex:1] [&_button]:ml-auto max-[540px]:[&_button]:ml-7.5 [&_p]:m-[6px_0_0] [&_p]:text-meta [&_strong]:text-meta [&_strong]:font-medium [@media_(prefers-reduced-motion:_no-preference)]:[animation:surface-fade-in_var(--motion-ui)_ease_both]"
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
                className="course-pagination m-[24px_0_10px] flex flex-wrap items-center justify-center gap-3.5 [border-top-color:var(--line)] pt-4.5 [border-top:1px_solid_var(--line)] max-[640px]:gap-2 max-[540px]:gap-2 [&_>_span]:min-w-17 [&_>_span]:text-center [&_>_span]:text-meta [&_>_span]:text-muted-foreground [&_>_span]:tabular-nums [&_[data-slot='button']]:min-w-26 [&_[data-slot='button']]:rounded-[6px] max-[640px]:[&_[data-slot='button']]:min-w-0 max-[540px]:[&_[data-slot='button']]:min-w-0 [&_[data-slot='button']:disabled]:[color:var(--placeholder)]"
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
      </AppShell>
      <AppFooter />
    </SSLEDirectoryProvider>
  );
}

"use client";
import { Button } from "@/components/ui/button";
import { SearchMatch } from "@/components/catalog/search-match";
import { SearchContext } from "@/components/catalog/search-context";
import { useEffect, useRef, useState } from "react";
import { Iconify } from "@/components/ui/icons";
import { searchCatalogWithRelated } from "@/lib/catalog/search-client";
import { CourseSearchBox } from "@/components/catalog/course-search-box";
import type { CatalogResponse } from "@/lib/catalog/types";
import { creditLabel } from "@/lib/planning/course-catalog";
import { text, type Locale } from "@/lib/i18n";
import { requirementSearch } from "@/lib/planning/requirement-search";
import { usePlanningCatalog } from "./course-catalog";
type PlanningSearchProps = {
  locale: Locale;
  unavailable?: string[];
  initialQuery?: string;
  requirementLabel?: string;
  inspect: (code: { subject: string; number: string }) => void;
  add: (code: { subject: string; number: string }) => void;
};
export function PlanningSearch(props: PlanningSearchProps) {
  const context = usePlanningCatalog();
  const [query, setQuery] = useState(
    requirementSearch(props.initialQuery ?? "")
      ? ""
      : (props.initialQuery ?? ""),
  );
  return (
    <ScopedPlanningSearch
      {...props}
      key={context.campus + "|" + context.term}
      query={query}
      setQuery={setQuery}
    />
  );
}
function ScopedPlanningSearch({
  locale,
  inspect,
  add,
  initialQuery = "",
  requirementLabel,
  unavailable = [],
  query,
  setQuery,
}: PlanningSearchProps & {
  query: string;
  setQuery: (query: string) => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const context = usePlanningCatalog();
  const [scoped, setScoped] = useState(Boolean(initialQuery));
  const category = scoped ? requirementSearch(initialQuery) : null;
  const [result, setResult] = useState<CatalogResponse | null>(null);
  const [submitted, setSubmitted] = useState("");
  const results = result?.courses ?? [];
  const scope = new URLSearchParams({
    term: context.term,
    campus: context.campus.toLowerCase(),
    ...(category ? { "gen-categories": category } : {}),
  }).toString();
  const [searching, setSearching] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    if (query.trim() || category) void search();
    return () => request.current?.abort();
    // Each catalog scope remounts results and retries the preserved query.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  async function search(value = query, cursor?: string) {
    if (!value.trim() && !category) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setSearching(true);
    setFailed(false);
    setMessage("");
    if (!cursor) {
      setResult(null);
      setSubmitted(value);
    }
    try {
      const params = new URLSearchParams(scope);
      params.set("q", value.trim());
      params.set("limit", "12");
      // Planning compares all published variants, including when the base course also exists.
      params.set("searchMode", "index");
      if (cursor) params.set("cursor", cursor);
      const data = await searchCatalogWithRelated("/api/catalog?" + params, {
        signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        setResult((previous) =>
          cursor && previous
            ? {
                ...data,
                courses: [
                  ...new Map(
                    [...previous.courses, ...data.courses].map((course) => [
                      course.id,
                      course,
                    ]),
                  ).values(),
                ],
              }
            : data,
        );
        if (!data.courses?.length)
          setMessage(
            t(
              "No courses found for this catalog selection.",
              "当前目录条件下未找到课程。",
            ),
          );
      }
    } catch {
      if (!controller.signal.aborted) {
        setFailed(true);
        setMessage(
          t(
            "The catalog did not respond. Your search is still here.",
            "课程目录暂未响应，已保留你的搜索条件。",
          ),
        );
      }
    } finally {
      if (!controller.signal.aborted) setSearching(false);
    }
  }
  return (
    <div className="min-w-0" data-analytics-area="planning_search">
      {scoped && (
        <nav
          aria-label={t("Search path", "搜索路径")}
          className="mb-2 flex min-w-0 items-center gap-2 text-meta"
        >
          <button
            className="inline-flex min-h-9 shrink-0 items-center rounded-md border bg-card px-2 hover:bg-muted"
            type="button"
            onClick={() => {
              request.current?.abort();
              setScoped(false);
              setQuery("");
              setResult(null);
              setMessage("");
              setSearching(false);
              setFailed(false);
            }}
          >
            {t("All courses", "全部课程搜索")}
          </button>
          <span aria-hidden="true">/</span>
          <span
            className="min-w-0 wrap-anywhere text-muted-foreground"
            aria-current="page"
          >
            {category || initialQuery}
          </span>
        </nav>
      )}
      {requirementLabel && (
        <p className="mb-2 rounded-lg bg-success-soft px-2.5 py-2 text-meta wrap-anywhere text-success">
          {t("Replacing requirement", "替换要求占位项")} ·{" "}
          <strong>{requirementLabel}</strong>
        </p>
      )}
      <CourseSearchBox
        locale={locale}
        label={t("Course code or keyword", "课号或关键词")}
        scope={scope}
        query={query}
        onChange={(value) => {
          setQuery(value);
          if (value.trim() !== submitted.trim()) {
            request.current?.abort();
            setSearching(false);
            setMessage("");
            setFailed(false);
            setResult(null);
          }
        }}
        onSearch={(next) => {
          setQuery(next);
          void search(next);
        }}
      />
      {result?.searchInfo &&
        (result.searchInfo.suggestions.length > 0 ||
          result.searchInfo.fallbackReason) && (
          <SearchContext
            result={result}
            locale={locale}
            onChoose={(next) => {
              setQuery(next);
              void search(next);
            }}
          />
        )}
      <p className="text-meta text-muted-foreground empty:hidden" role="status">
        {searching ? t("Searching catalog…", "正在查询目录…") : message}
      </p>
      {failed && !results.length && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => void search(submitted)}
        >
          {t("Retry search", "重新搜索")}
        </Button>
      )}
      {results.map((c) => (
        <article key={c.id} className="min-w-0 border-b border-border py-2">
          <div className="flex min-w-0 items-center justify-between gap-2">
            <button
              className="grid min-h-10 min-w-0 flex-1 gap-0.5 rounded-md px-1 py-1 text-left wrap-anywhere hover:bg-muted"
              onClick={() =>
                inspect({ subject: c.subject, number: c.catalogNumber })
              }
            >
              <strong className="inline-flex items-center gap-[5px] text-control">
                {c.subject} {c.catalogNumber}{" "}
                <Iconify iconify="lucide:info" size={12} aria-hidden="true" />
              </strong>
              <span className="text-meta leading-[1.45] text-muted-foreground">
                {c.title}
              </span>

              <span className="text-meta text-muted-foreground">
                {creditLabel({ min: c.creditsMin, max: c.creditsMax })}{" "}
                {t("credits", "学分")}
              </span>
            </button>
            <button
              data-analytics-action="planning_course_add"
              disabled={unavailable.includes(`${c.subject} ${c.catalogNumber}`)}
              aria-label={`${t("Add", "添加")} ${c.subject} ${c.catalogNumber}`}
              onClick={() =>
                add({ subject: c.subject, number: c.catalogNumber })
              }
              className="inline-flex min-h-9 shrink-0 items-center justify-center gap-1 rounded-md border border-border px-2 text-meta text-primary hover:bg-accent disabled:bg-success-soft disabled:text-success"
            >
              <Iconify
                iconify={
                  unavailable.includes(c.subject + " " + c.catalogNumber)
                    ? "lucide:check"
                    : "lucide:plus"
                }
                size={15}
              />
              {unavailable.includes(`${c.subject} ${c.catalogNumber}`)
                ? t("On record", "已有修读记录")
                : t("Add", "添加")}
            </button>
          </div>
          <SearchMatch evidence={c.searchMatch} locale={locale} />
        </article>
      ))}
      {result?.hasMore && result.nextCursor && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={searching}
          onClick={() => void search(submitted, result.nextCursor ?? undefined)}
        >
          {t("Load more courses", "显示更多课程")}
        </Button>
      )}
      {!results.length && !searching && !failed && (
        <p className="course-credits preview-summary-label helper-text text-meta leading-[1.6] text-muted-foreground">
          {t(
            "Search by prefix, course number or title. Select a result for prerequisites and course details.",
            "可搜索课程前缀、课号或名称。选择结果可查看先修与课程详情。",
          )}
        </p>
      )}
    </div>
  );
}

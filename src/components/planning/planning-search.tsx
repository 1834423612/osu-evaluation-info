"use client";
import { SearchField } from "@/components/ui/search-field";
import { useEffect, useRef, useState } from "react";
import { Iconify } from "@/components/ui/icons";
import { searchCatalogWithRelated } from "@/lib/catalog/search-client";
import { CourseSearchHelp } from "@/components/catalog/course-search-help";
import type { CatalogCourse } from "@/lib/catalog/types";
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
  const [results, setResults] = useState<CatalogCourse[]>([]);
  const [searching, setSearching] = useState(false);
  const [message, setMessage] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    if (query.trim() || category) void search();
    return () => request.current?.abort();
    // Each catalog scope remounts results and retries the preserved query.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  async function search(value = query) {
    if (!value.trim() && !category) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setSearching(true);
    setMessage("");
    setResults([]);
    try {
      const data = await searchCatalogWithRelated(
        "/api/catalog?" +
          new URLSearchParams({
            q: value.trim(),
            term: context.term,
            campus: context.campus.toLowerCase(),
            limit: "12",
            ...(category ? { "gen-categories": category } : {}),
          }),
        { signal: controller.signal },
      );
      if (!controller.signal.aborted) {
        setResults(data.courses ?? []);
        if (!data.courses?.length)
          setMessage(
            t(
              "No courses found for this catalog selection.",
              "当前目录条件下未找到课程。",
            ),
          );
      }
    } catch (error) {
      if (!controller.signal.aborted)
        setMessage(
          error instanceof Error
            ? error.message
            : t(
                "Search unavailable. Try a full course code or retry.",
                "查询暂不可用，请尝试完整课号或重试。",
              ),
        );
    } finally {
      if (!controller.signal.aborted) setSearching(false);
    }
  }
  return (
    <div
      className="[&_>_p[role='status']]:text-meta [&_>_p[role='status']]:text-muted-foreground [&_>_p[role='status']:empty]:hidden [&_form]:mb-3.5 [&_form]:flex [&_form]:items-center [&_form]:gap-1 [&_form]:rounded-[0] [&_form]:bg-card [&_form]:p-[3px_4px_3px_12px] [&_form]:[border-bottom:1px_solid_var(--line)] [&_form]:[border:0] [&_form_button]:shrink-0 [&_form_button]:[background:var(--subtle-surface)] [&_form_input]:w-full [&_form_input]:min-w-0 [&_form_input]:bg-transparent [&_form_input]:p-[6px_0] [&_form_input]:text-control [&_form_input]:text-foreground [&_form_input]:[outline:0] [&_form_input]:[border:0] [&_form:focus-within]:border-primary [&_form:focus-within]:[box-shadow:0_1px_0_var(--primary)]"
      data-analytics-area="planning_search"
    >
      {scoped && (
        <nav
          aria-label={t("Search path", "搜索路径")}
          className="mb-2.5 flex min-w-0 items-baseline gap-2 text-meta [&_[aria-current]]:overflow-hidden [&_[aria-current]]:text-ellipsis [&_[aria-current]]:whitespace-nowrap [&_button]:cursor-pointer [&_button]:bg-transparent [&_button]:p-[4px_0] [&_button]:whitespace-nowrap [&_button]:text-primary [&_button]:[border:0]"
        >
          <button
            type="button"
            onClick={() => {
              request.current?.abort();
              setScoped(false);
              setQuery("");
              setResults([]);
              setMessage("");
              setSearching(false);
            }}
          >
            {t("All courses", "全部课程搜索")}
          </button>
          <span aria-hidden="true">/</span>
          <span aria-current="page">
            {requirementLabel || category || initialQuery}
          </span>
        </nav>
      )}
      {requirementLabel && scoped && (
        <p className="mb-3 rounded-[7px] p-2.5 text-meta [background:var(--subtle-surface)]">
          {t("Replacing requirement", "替换要求占位项")} · {requirementLabel}
        </p>
      )}
      {category && (
        <p className="mb-3 rounded-[7px] p-2.5 text-meta [background:var(--subtle-surface)]">
          {category}
        </p>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void search();
        }}
      >
        <Iconify iconify="lucide:search" size={16} aria-hidden="true" />
        <SearchField
          aria-label={t("Course code or keyword", "课号或关键词")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="CSE 2221"
          maxLength={120}
        />
        <button data-analytics-action="planning_search" disabled={searching}>
          {t("Search", "搜索")}
        </button>
      </form>
      <CourseSearchHelp
        key={query}
        locale={locale}
        query={query}
        onSearch={(next) => {
          setQuery(next);
          void search(next);
        }}
      />
      <p role="status">
        {searching ? t("Searching catalog…", "正在查询目录…") : message}
      </p>
      {results.map((c) => (
        <article
          key={c.id}
          className="flex items-center justify-between gap-2 p-[10px_0] [border-bottom:1px_solid_var(--line)] [&_.ui-components-planning-semester-board-resultTitle]:grid [&_.ui-components-planning-semester-board-resultTitle]:min-w-0 [&_.ui-components-planning-semester-board-resultTitle]:justify-start [&_.ui-components-planning-semester-board-resultTitle]:gap-1 [&_.ui-components-planning-semester-board-resultTitle]:bg-transparent [&_.ui-components-planning-semester-board-resultTitle]:p-0 [&_.ui-components-planning-semester-board-resultTitle]:text-left [&_.ui-components-planning-semester-board-resultTitle]:[border:0] [&_>_div]:flex [&_>_div]:shrink-0 [&_>_div]:items-center [&_>_div]:gap-1.5 [&_>_div]:text-meta [&_>_div]:text-muted-foreground"
        >
          <button
            className="ui-components-planning-semester-board-resultTitle [&_span]:text-meta [&_span]:leading-[1.45] [&_span]:text-muted-foreground [&_strong]:inline-flex [&_strong]:items-center [&_strong]:gap-[5px] [&_strong]:text-meta"
            onClick={() =>
              inspect({ subject: c.subject, number: c.catalogNumber })
            }
          >
            <strong>
              {c.subject} {c.catalogNumber}{" "}
              <Iconify iconify="lucide:info" size={12} aria-hidden="true" />
            </strong>
            <span>{c.title}</span>
          </button>
          <div>
            <span>
              {creditLabel({ min: c.creditsMin, max: c.creditsMax })}{" "}
              {t("credits", "学分")}
            </span>
            <button
              data-analytics-action="planning_course_add"
              disabled={unavailable.includes(`${c.subject} ${c.catalogNumber}`)}
              aria-label={`${t("Add", "添加")} ${c.subject} ${c.catalogNumber}`}
              onClick={() =>
                add({ subject: c.subject, number: c.catalogNumber })
              }
            >
              <Iconify iconify="lucide:plus" size={16} />
              {unavailable.includes(`${c.subject} ${c.catalogNumber}`)
                ? t("On record", "已有修读记录")
                : t("Add", "添加")}
            </button>
          </div>
        </article>
      ))}
      {!results.length && !searching && (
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

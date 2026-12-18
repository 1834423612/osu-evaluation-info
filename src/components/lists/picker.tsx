import { useEffect, useMemo, useRef, useState } from "react";
import { createLocalTextIndex } from "@/lib/search/local-text";
import { CourseSearchBox } from "@/components/catalog/course-search-box";
import { SearchContext } from "@/components/catalog/search-context";
import { SearchMatch } from "@/components/catalog/search-match";
import { CollectionIcon } from "@/components/saved/collection-icon";
import { readCollections } from "@/lib/saved/collections";
import { PREFERENCES_EVENT } from "@/lib/preferences/locale";
import { SYNC_EVENT } from "@/lib/sync/client";
import type { SavedCollection } from "@/lib/saved/collection-schema";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { Button } from "@/components/ui/button";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { CampusSelect } from "@/components/ui/campus-select";
import { Iconify } from "@/components/ui/icons";
import { SearchField } from "@/components/ui/search-field";
import { StateNotice } from "@/components/ui/workspace-panel";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useCourseDetails } from "@/hooks/use-course-details";
import { usePreferences } from "@/hooks/use-preferences";
import { searchCatalogWithRelated } from "@/lib/catalog/search-client";
import type {
  CatalogCourse,
  CatalogResponse,
  CatalogTerm,
} from "@/lib/catalog/types";
import { localizedTerm, text, type Locale } from "@/lib/i18n";
import {
  candidateKey,
  courseCandidate,
  favoriteSources,
  type Candidate,
} from "@/lib/lists/editor";
import type { ListGroup } from "@/lib/lists/model";
import { itemContext } from "./shared";

type Selection = {
  locale: Locale;
  existing: Set<string>;
  full: boolean;
  add: (candidate: Candidate) => void;
};

function AddItem({
  row,
  locale,
  existing,
  full,
  add,
}: { row: Candidate } & Selection) {
  const selected = existing.has(candidateKey(row));
  return (
    <Button
      type="button"
      variant="ghost"
      className={
        selected
          ? "min-h-11 gap-2 rounded-none text-[#1c5f48] disabled:opacity-100 max-sm:text-[0.9375rem]"
          : "min-h-11 gap-2 rounded-none text-primary max-sm:text-[0.9375rem]"
      }
      size="sm"
      disabled={selected || full}
      aria-label={[
        selected
          ? text(locale, "Added", "已添加")
          : text(locale, "Add", "添加"),
        row.subject,
        row.catalogNumber,
        itemContext(row, locale),
      ].join(" ")}
      onClick={() => add(row)}
    >
      <span
        className={
          selected
            ? "grid size-6 place-items-center rounded-full bg-[#d9eee3]"
            : "grid size-6 place-items-center rounded-full bg-[#fbe2e3]"
        }
      >
        <Iconify
          iconify={selected ? "lucide:check" : "lucide:plus"}
          strokeWidth={2.25}
        />
      </span>
      {selected ? text(locale, "Added", "已添加") : text(locale, "Add", "添加")}
    </Button>
  );
}

function Result({
  course,
  ...selection
}: { course: CatalogCourse } & Selection) {
  const { locale } = selection;
  const [open, setOpen] = useState(false);
  const details = useCourseDetails(
    course,
    open && course.sectionsPartial ? "detail" : "idle",
  );
  const row = courseCandidate(course);
  const sections = (details.course ?? course).sections;
  return (
    <li className="py-4">
      <div className="flex min-w-0 items-center justify-between gap-3">
        <div className="min-w-0 text-control wrap-anywhere">
          <strong className="text-card-title font-semibold">
            {course.subject} {course.catalogNumber}
          </strong>
          <div className="my-0.5 text-control">{course.title}</div>
          <div className="text-control text-muted-foreground">
            {itemContext(row, locale)}
          </div>
        </div>
        <AddItem row={row} {...selection} />
      </div>
      <SearchMatch evidence={course.searchMatch} locale={locale} />
      {(course.sectionsPartial || sections.length > 0) && (
        <Button
          type="button"
          size="sm"
          variant="link"
          className="mt-1 min-h-10 px-0! text-muted-foreground max-sm:text-[0.9375rem]"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {text(locale, "Sections", "班次")}
          <Iconify
            iconify={open ? "lucide:chevron-up" : "lucide:chevron-down"}
          />
        </Button>
      )}
      {open && (
        <div className="divide-y divide-[#d8d3cb] bg-[#f3efe8] px-3">
          {details.loading && (
            <p role="status">
              {text(locale, "Loading sections…", "正在读取班次…")}
            </p>
          )}
          {details.error && (
            <p role="alert">
              {text(
                locale,
                "Some sections could not be loaded.",
                "部分班次无法读取。",
              )}
            </p>
          )}
          {sections.map((section) => (
            <div
              key={section.id}
              className="flex items-center justify-between gap-3 py-1 text-control"
            >
              <span className="min-w-0 wrap-anywhere">
                #{section.classNumber} · {section.section} {section.component}
                <span className="block text-control text-muted-foreground">
                  {section.instructors.map((item) => item.name).join(", ")}
                </span>
              </span>
              <AddItem
                row={courseCandidate(course, section.classNumber)}
                {...selection}
              />
            </div>
          ))}
        </div>
      )}
    </li>
  );
}

export function CoursePicker({
  initialTerm,
  group,
  remaining,
  locale,
  add: append,
  close,
}: {
  group: ListGroup;
  initialTerm: string;
  remaining: number;
  locale: Locale;
  add: (rows: Candidate[]) => void;
  close: () => void;
}) {
  const { saved, savedSections } = usePreferences();
  const [source, setSource] = useState("search");
  const [folder, setFolder] = useState("all");
  const [kind, setKind] = useState("all");
  const [folders, setFolders] = useState<SavedCollection[] | null>([]);
  useEffect(() => {
    if (source !== "saved") return;
    function refresh() {
      try {
        setFolders(readCollections());
      } catch {
        setFolders(null);
      }
    }
    refresh();
    const events = [PREFERENCES_EVENT, SYNC_EVENT, "storage"];
    events.forEach((e) => window.addEventListener(e, refresh));
    return () => events.forEach((e) => window.removeEventListener(e, refresh));
  }, [source]);
  const [query, setQuery] = useState("");
  const [term, setTerm] = useState(initialTerm);
  const [campus, setCampus] = useState("col");
  const [terms, setTerms] = useState<CatalogTerm[]>([]);
  const [response, setResponse] = useState<CatalogResponse>();
  const courses = response?.courses;
  const next = response?.nextCursor;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  function clear() {
    request.current?.abort();
    setBusy(false);
    setResponse(undefined);
    setError(false);
  }
  function submit(value: string) {
    setQuery(value);
    void search(undefined, value);
  }
  async function search(cursor?: string, value = query) {
    if (!value.trim()) {
      clear();
      return;
    }
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError(false);
    if (!cursor) setResponse(undefined);
    const params = new URLSearchParams({
      q: value.trim(),
      campus,
      searchMode: "index",
      ...(term ? { term } : {}),
      ...(cursor ? { cursor } : {}),
    });
    try {
      const result = await searchCatalogWithRelated("/api/catalog?" + params, {
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(22000),
        ]),
      });
      if (controller.signal.aborted) return;
      setResponse((old) =>
        !old || !cursor
          ? result
          : {
              ...result,
              searchInfo: old.searchInfo,
              courses: Array.from(
                new Map(
                  [...old.courses, ...result.courses].map((c) => [c.id, c]),
                ).values(),
              ),
            },
      );
      if (result.terms?.length) setTerms(result.terms);
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  const selection = {
    locale,
    add: (row: Candidate) => append([row]),
    full: remaining <= 0,
    existing: new Set(group.items.map(candidateKey)),
  };
  const t = (en: string, zh: string) => text(locale, en, zh);
  const sources = useMemo(
    () => favoriteSources(saved, savedSections, folders ?? []),
    [saved, savedSections, folders],
  );
  const folderLabel = (id: string, name: string) =>
    id === "all"
      ? t("All saved items", "全部收藏")
      : id === "unfiled"
        ? t("Unfiled", "未归类")
        : name;
  const selected = sources.find((option) => option.id === folder);
  const savedIndex = useMemo(
    () =>
      source === "saved" && selected
        ? createLocalTextIndex(selected.rows, (row) => [
            row.subject + " " + row.catalogNumber,
            row.title,
            itemContext(row, locale),
          ])
        : null,
    [source, selected, locale],
  );
  const local = (savedIndex?.filter(query) ?? []).filter(
    (row) =>
      kind === "all" || (row.classNumber ? "section" : "course") === kind,
  );
  const addable = local.filter(
    (row) => !selection.existing.has(candidateKey(row)),
  );
  return (
    <WorkspaceDialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={text(locale, "Add courses", "添加课程")}
      description={
        text(locale, "Group · ", "分区 · ") +
        (group.title || text(locale, "Untitled", "未命名"))
      }
      className="w-[min(680px,calc(100vw-32px))] rounded-lg bg-[#fffdf8] [&>div.relative]:flex [&>div.relative]:flex-wrap [&>div.relative]:items-center [&>div.relative]:gap-x-2 [&>div.relative]:py-4 [&>div.relative>h2]:mr-2 [&>div.relative>p]:mt-0 [&>div.relative>p]:mr-10 [&>div.relative>p]:line-clamp-1"
      closeLabel={text(locale, "Close", "关闭")}
      detectFormChanges={false}
    >
      <ToggleGroup
        type="single"
        spacing={1}
        className="flex w-full flex-nowrap gap-4 rounded-none border-b border-[#d8d3cb] [&>button]:min-h-11 [&>button]:rounded-none [&>button]:border-b-2 [&>button]:border-transparent [&>button]:px-0 max-sm:[&>button]:text-[0.9375rem] [&>button[data-state=on]]:border-primary [&>button[data-state=on]]:bg-transparent"
        value={source}
        onValueChange={(next) => {
          if (next) {
            setSource(next);
            setQuery("");
            clear();
          }
        }}
        aria-label={text(locale, "Source", "来源")}
      >
        <ToggleGroupItem value="search">
          <Iconify iconify="lucide:library-big" />
          {text(locale, "Catalog", "课程目录")}
        </ToggleGroupItem>
        <ToggleGroupItem value="saved">
          <Iconify iconify="lucide:bookmark" />
          {text(locale, "Saved items", "我的收藏")}
        </ToggleGroupItem>
      </ToggleGroup>
      {source === "saved" && (
        <div
          data-telemetry-private
          className="mt-3 grid min-w-0 items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto]"
        >
          <div className="grid min-w-0 gap-1">
            <span className="text-meta font-semibold text-[#5e5564]">
              {t("Saved folder", "收藏夹")}
            </span>
            <ChoiceSelect
              aria-label={t("Saved folder", "收藏夹")}
              className="min-h-11! w-full min-w-0 justify-between border-[#bdb4a9] bg-white text-control"
              value={selected ? folder : ""}
              onValueChange={setFolder}
              renderOption={(id) => {
                const source = sources.find((entry) => entry.id === id);
                if (!source) return t("Choose a folder", "重新选择收藏夹");
                return (
                  <span className="flex min-w-0 items-center gap-2 whitespace-normal">
                    {id === "all" || id === "unfiled" ? (
                      <Iconify
                        iconify={
                          id === "all" ? "lucide:book-marked" : "lucide:inbox"
                        }
                        size={16}
                      />
                    ) : (
                      <CollectionIcon icon={source.icon} size={16} />
                    )}
                    <span className="min-w-0 wrap-anywhere">
                      {folderLabel(id, source.name)}
                    </span>
                    <span className="shrink-0 whitespace-nowrap tabular-nums">
                      · {source.rows.length}
                    </span>
                  </span>
                );
              }}
            >
              {!selected && (
                <option disabled value="">
                  {t("Choose a folder", "重新选择收藏夹")}
                </option>
              )}
              {sources.map(({ id, name, rows }) => (
                <option key={id} value={id}>
                  {folderLabel(id, name) + " · " + rows.length}
                </option>
              ))}
            </ChoiceSelect>
          </div>
          <ToggleGroup
            type="single"
            className="grid w-full grid-cols-3 gap-1 rounded-lg bg-[#eeeae3] p-1 sm:w-auto [&>button]:min-h-9 [&>button]:rounded-md [&>button]:px-3 [&>button[data-state=on]]:bg-white [&>button[data-state=on]]:text-[#302637] [&>button[data-state=on]]:shadow-xs"
            value={kind}
            aria-label={t("Item type", "收藏类型")}
            onValueChange={(v) => {
              if (v) setKind(v);
            }}
          >
            <ToggleGroupItem value="all">{t("All", "全部")}</ToggleGroupItem>
            <ToggleGroupItem value="course">
              {t("Courses", "课程")}
            </ToggleGroupItem>
            <ToggleGroupItem value="section">
              {t("Sections", "班次")}
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      )}
      {source === "search" ? (
        <div className="mt-3" data-draft-ignore>
          <CourseSearchBox
            locale={locale}
            label={t("Course code or topic", "课程代码或主题")}
            query={query}
            scope={new URLSearchParams({
              campus,
              ...(term ? { term } : {}),
            }).toString()}
            onChange={(value) => {
              clear();
              setQuery(value);
            }}
            onSearch={submit}
          />
        </div>
      ) : (
        <div
          className="mt-3 flex items-center gap-2 rounded-lg border border-[#bcb3a7] bg-white py-1 pr-1 pl-3 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15"
          data-draft-ignore
        >
          <Iconify
            iconify="lucide:search"
            className="shrink-0 text-muted-foreground"
          />
          <SearchField
            className="h-11 min-w-0 flex-1 bg-transparent text-body focus-visible:outline-none sm:text-course-title"
            value={query}
            onValueChange={(value) => {
              clear();
              setQuery(value);
            }}
            placeholder={text(locale, "Course code or topic", "课程代码或主题")}
            aria-label={text(locale, "Course code or topic", "课程代码或主题")}
          />
        </div>
      )}
      {source === "search" && (
        <div className="mt-1 flex flex-wrap gap-x-5 gap-y-1">
          <CampusSelect
            className="min-h-11 border-none bg-transparent px-0 text-muted-foreground max-sm:text-[0.9375rem]"
            locale={locale}
            includeAll
            lowercase
            aria-label={text(locale, "Campus", "校区")}
            value={campus}
            onValueChange={(value) => {
              clear();
              setCampus(value);
            }}
          />
          {(terms.length > 0 || term) && (
            <ChoiceSelect
              className="min-h-11 border-none bg-transparent px-0 text-muted-foreground max-sm:text-[0.9375rem]"
              aria-label={text(locale, "Term", "学期")}
              value={term}
              onValueChange={(value) => {
                clear();
                setTerm(value);
              }}
            >
              <option value="">
                {text(locale, "Default term", "默认学期")}
              </option>
              {term && !terms.some((o) => o.code === term) && (
                <option value={term}>{term}</option>
              )}
              {terms.map((option) => (
                <option key={option.code} value={option.code}>
                  {localizedTerm(option.label, locale)}
                </option>
              ))}
            </ChoiceSelect>
          )}
        </div>
      )}
      {source === "saved" && !!folders && !!selected && local.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 text-meta text-muted-foreground">
          <span role="status">
            {local.length} {t("matching items", "项匹配")} ·{" "}
            {local.length - addable.length} {t("added", "项已添加")}
          </span>
          {addable.length > 1 &&
            (addable.length <= remaining ? (
              <Button
                variant="link"
                className="min-h-10 px-0"
                type="button"
                onClick={() => append(addable)}
              >
                <Iconify iconify="lucide:list-plus" />
                {t("Add remaining", "添加剩余") + " (" + addable.length + ")"}
              </Button>
            ) : (
              <span>
                {t("Room for ", "还可添加 ") + remaining + t(" items", " 项")}
              </span>
            ))}
        </div>
      )}
      <div className="mt-1 max-h-[38dvh] overflow-y-auto overscroll-contain">
        {source === "search" ? (
          <>
            {!error && !courses && !busy && (
              <div className="flex flex-col items-center justify-center gap-3 py-5 text-center text-control text-muted-foreground">
                <svg
                  width="100"
                  height="56"
                  viewBox="0 0 100 56"
                  aria-hidden="true"
                  fill="none"
                  stroke="#252231"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                >
                  <path d="M9 49h82" />
                  <path fill="#efb94e" d="M18 12h11v37H18z" />
                  <path d="M18 17h11m-11 25h11m-6-20v10" />
                  <path fill="#fffcf1" d="M29 6h15v43H29z" />
                  <path d="M29 11h15m-15 31h15M34 17v12m5-12v8" />
                  <path fill="#ba0c2f" d="m44 45 9-34 10 3-9 35z" />
                  <path stroke="#fffdf8" d="m52 18 7 2m-13 20 7 2" />
                  <circle cx="71" cy="25" r="11" fill="#f9dedc" />
                  <path d="m79 33 10 11M67 25h8m-4-4v8" strokeWidth="2" />
                </svg>
                <p className="text-pretty">
                  {text(
                    locale,
                    "Search for a course, then expand it to choose a section.",
                    "搜索课程后，展开班次即可单独添加。",
                  )}
                </p>
              </div>
            )}
            {error && (
              <StateNotice tone="error">
                {text(
                  locale,
                  "Search unavailable. Try again or add saved courses.",
                  "搜索失败，请重试或从收藏添加。",
                )}
              </StateNotice>
            )}
            {response?.searchInfo &&
              (response.searchInfo.suggestions.length > 0 ||
                response.searchInfo.fallbackReason) && (
                <SearchContext
                  result={response}
                  locale={locale}
                  onChoose={submit}
                />
              )}
            {courses?.length === 0 && (
              <StateNotice>
                {text(locale, "No courses match.", "未找到匹配的课程。")}
              </StateNotice>
            )}
            <ul className="divide-y divide-[#dedbd5]">
              {courses?.map((course) => (
                <Result key={course.id} course={course} {...selection} />
              ))}
            </ul>
            {busy ? (
              <StateNotice>{text(locale, "Searching…", "搜索中…")}</StateNotice>
            ) : (
              next && (
                <Button variant="outline" onClick={() => void search(next)}>
                  {text(locale, "More results", "更多结果")}
                </Button>
              )
            )}
          </>
        ) : !folders ? (
          <StateNotice tone="error">
            {t(
              "Can’t read saved folders on this device.",
              "无法读取此设备上的收藏夹。",
            )}
          </StateNotice>
        ) : !selected ? (
          <StateNotice>
            {t(
              "That folder was removed. Pick another.",
              "收藏夹已删除，请重新选择。",
            )}
          </StateNotice>
        ) : local.length ? (
          <ul className="divide-y divide-[#dedbd5]">
            {local.map((row) => (
              <li
                key={candidateKey(row)}
                className="flex items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0 text-control wrap-anywhere">
                  <strong>
                    {row.subject} {row.catalogNumber}
                  </strong>{" "}
                  {row.title}
                  <div className="text-control text-muted-foreground">
                    {itemContext(row, locale)}
                  </div>
                </div>
                <AddItem row={row} {...selection} />
              </li>
            ))}
          </ul>
        ) : (
          <StateNotice>
            {!selected.rows.length
              ? t(
                  "No saved courses or sections here.",
                  "这里没有已收藏的课程或班次。",
                )
              : t("Nothing matches these filters.", "没有符合筛选条件的收藏。")}
            {query || kind !== "all" ? (
              <Button
                variant="link"
                type="button"
                onClick={() => {
                  setQuery("");
                  setKind("all");
                }}
              >
                {t("Clear filters", "清除筛选")}
              </Button>
            ) : folder !== "all" ? (
              <Button
                type="button"
                variant="link"
                onClick={() => setFolder("all")}
              >
                {t("Show all saved items", "查看全部收藏")}
              </Button>
            ) : null}
          </StateNotice>
        )}
      </div>
      <div className="sticky bottom-0 mt-3 flex items-center justify-between gap-3 border-t border-[#d8d3cb] bg-[#fffdf8] pt-3">
        <span
          className="inline-flex items-center gap-2 text-control text-muted-foreground tabular-nums"
          role="status"
        >
          <Iconify iconify="lucide:list-checks" className="shrink-0" />
          {remaining
            ? text(
                locale,
                group.items.length + " in this group",
                "分区内共 " + group.items.length + " 项",
              )
            : text(locale, "300-item limit reached", "已达 300 项上限")}
        </span>
        <Button
          className="min-h-11 min-w-24 max-sm:text-[0.9375rem]"
          onClick={close}
        >
          {text(locale, "Done", "完成")}
        </Button>
      </div>
    </WorkspaceDialog>
  );
}

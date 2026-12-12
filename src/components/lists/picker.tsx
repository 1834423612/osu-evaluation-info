import { useEffect, useRef, useState } from "react";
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
import type { CatalogCourse, CatalogTerm } from "@/lib/catalog/types";
import { localizedTerm, text, type Locale } from "@/lib/i18n";
import {
  candidateKey,
  courseCandidate,
  savedCandidates,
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
      variant={selected ? "secondary" : "outline"}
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
      <Iconify iconify={selected ? "lucide:check" : "lucide:plus"} />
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
    <li className="py-3">
      <div className="flex min-w-0 items-center justify-between gap-3">
        <div className="min-w-0 text-control wrap-anywhere">
          <strong>
            {course.subject} {course.catalogNumber}
          </strong>
          <div>{course.title}</div>
          <div className="text-meta text-muted-foreground">
            {itemContext(row, locale)}
          </div>
        </div>
        <AddItem row={row} {...selection} />
      </div>
      {(course.sectionsPartial || sections.length > 0) && (
        <Button
          type="button"
          size="sm"
          variant="link"
          className="px-0"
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
        <div className="space-y-1 border-l-2 border-border pl-3">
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
                <span className="block text-meta text-muted-foreground">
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
  group,
  remaining,
  locale,
  add,
  close,
}: {
  group: ListGroup;
  remaining: number;
  locale: Locale;
  add: (row: Candidate) => void;
  close: () => void;
}) {
  const { saved, savedSections } = usePreferences();
  const [source, setSource] = useState("search");
  const [query, setQuery] = useState("");
  const [term, setTerm] = useState("");
  const [campus, setCampus] = useState("col");
  const [terms, setTerms] = useState<CatalogTerm[]>([]);
  const [courses, setCourses] = useState<CatalogCourse[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [next, setNext] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  function clear() {
    request.current?.abort();
    setBusy(false);
    setCourses(undefined);
    setError(false);
    setNext(null);
  }
  async function search(cursor?: string) {
    if (!query.trim()) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError(false);
    if (!cursor) {
      setCourses(undefined);
      setNext(null);
    }
    const params = new URLSearchParams({
      q: query.trim(),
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
      setCourses((old) =>
        Array.from(
          new Map(
            [...(cursor ? (old ?? []) : []), ...result.courses].map((c) => [
              c.id,
              c,
            ]),
          ).values(),
        ),
      );
      setNext(result.nextCursor);
      if (result.terms?.length) setTerms(result.terms);
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  const selection = {
    locale,
    add,
    full: remaining <= 0,
    existing: new Set(group.items.map(candidateKey)),
  };
  const local = savedCandidates(saved, savedSections).filter((row) =>
    [row.subject + " " + row.catalogNumber, row.title, itemContext(row, locale)]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <WorkspaceDialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={text(locale, "Add courses", "添加课程")}
      description={group.title}
      closeLabel={text(locale, "Close", "关闭")}
      detectFormChanges={false}
    >
      <ToggleGroup
        type="single"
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
          {text(locale, "Catalog", "课程目录")}
        </ToggleGroupItem>
        <ToggleGroupItem value="saved">
          {text(locale, "Saved items", "我的收藏")}
        </ToggleGroupItem>
      </ToggleGroup>
      <form
        className="mt-3 flex items-center gap-2"
        data-draft-ignore
        onSubmit={(e) => {
          e.preventDefault();
          if (source === "search") void search();
        }}
      >
        <SearchField
          appearance="field"
          value={query}
          onValueChange={(value) => {
            clear();
            setQuery(value);
          }}
          placeholder={text(locale, "Course code or topic", "课程代码或主题")}
          aria-label={text(locale, "Course code or topic", "课程代码或主题")}
        />
        {source === "search" && (
          <Button type="submit" disabled={busy || !query.trim()}>
            {text(locale, "Search", "搜索")}
          </Button>
        )}
      </form>
      {source === "search" && (
        <div className="mt-2 flex flex-wrap gap-2">
          <CampusSelect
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
          {terms.length > 0 && (
            <ChoiceSelect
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
              {terms.map((option) => (
                <option key={option.code} value={option.code}>
                  {localizedTerm(option.label, locale)}
                </option>
              ))}
            </ChoiceSelect>
          )}
        </div>
      )}
      <div className="mt-2 max-h-[40dvh] overflow-y-auto overscroll-contain">
        {source === "search" ? (
          <>
            {error && (
              <StateNotice tone="error">
                {text(
                  locale,
                  "Search unavailable. Try again or add saved courses.",
                  "搜索失败，请重试或从收藏添加。",
                )}
              </StateNotice>
            )}
            {courses?.length === 0 && (
              <StateNotice>
                {text(locale, "No courses match.", "未找到匹配的课程。")}
              </StateNotice>
            )}
            <ul className="divide-y divide-border">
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
        ) : local.length ? (
          <ul className="divide-y divide-border">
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
                  <div className="text-meta text-muted-foreground">
                    {itemContext(row, locale)}
                  </div>
                </div>
                <AddItem row={row} {...selection} />
              </li>
            ))}
          </ul>
        ) : (
          <StateNotice>
            {text(
              locale,
              "No matching saved courses or sections.",
              "没有符合条件的收藏课程或班次。",
            )}
          </StateNotice>
        )}
      </div>
      <div className="mt-3 flex items-center justify-between gap-3 border-t border-border pt-3">
        <span className="text-control text-muted-foreground" role="status">
          {remaining
            ? text(
                locale,
                group.items.length + " in this group",
                "分区内共 " + group.items.length + " 项",
              )
            : text(locale, "300-item limit reached", "已达 300 项上限")}
        </span>
        <Button onClick={close}>{text(locale, "Done", "完成")}</Button>
      </div>
    </WorkspaceDialog>
  );
}

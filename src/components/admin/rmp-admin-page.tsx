"use client";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { AppHeader } from "@/components/layout/app-header";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableHead,
  TableHeader,
  TableBody,
  TableRow,
  TableCell,
} from "@/components/ui/table";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Database,
  ExternalLink,
  Layers,
  ListFilter,
  LockKeyhole,
  Pencil,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Users,
  X,
} from "@/components/ui/icons";
import { useDraftGuard } from "@/components/forms/draft-guard";
import { useAdminAccess } from "@/hooks/use-admin-access";
import { usePreferences } from "@/hooks/use-preferences";
import { localizedCampus } from "@/lib/i18n";
import type { AdminFilters } from "@/lib/rmp/admin-input";
import type { BatchIssue } from "@/lib/rmp/admin-batch";
import type { RmpAdminRow, RmpAdminResult } from "@/lib/rmp/admin-types";
import {
  GRID_LIMIT,
  decisionItem,
  draftIssue,
  editedFields,
  gridError,
  gridFields,
  gridKey,
  gridStates,
  gridReviewStates,
  updateFields,
  type GridDraft,
  type GridFields,
} from "@/lib/rmp/admin-draft";
import { cn } from "@/lib/utils";
import { RmpGridRow } from "./rmp-grid-row";
import { FillRows, SaveGridDialog } from "./rmp-grid-dialogs";

const Inspector = dynamic(() => import("./rmp-grid-inspector"));
const AiWorkspace = dynamic(() =>
  import("./rmp-assistance-panel").then((m) => m.RmpAssistancePanel),
);
type View = "records" | "changes" | "ai";
type Filters = {
  q: string;
  course: string;
  professor: string;
  keyword: string;
  status: string;
  review: string;
  campus: string;
  page: number;
  pageSize: number;
  sort: string;
  direction: string;
};
const emptyRows: RmpAdminRow[] = [];
const filterClass =
  "h-9 max-w-full rounded-md border border-input bg-card px-2 text-sm text-foreground focus-visible:outline-primary";
function params(filters: Filters) {
  const result = new URLSearchParams();
  for (const [k, v] of Object.entries(filters))
    if (v !== "") result.set(k, String(v));
  if (filters.sort === "priority" && filters.direction === "asc") {
    result.delete("sort");
    result.delete("direction");
  }
  return result;
}
export function RmpAdminPage({
  initialFilters,
}: {
  initialFilters: AdminFilters | null;
}) {
  const access = useAdminAccess(),
    { locale } = usePreferences(),
    zh = locale === "zh";
  return (
    <>
      <AppHeader active="rmp" />
      <AppShell className="max-w-none pb-4 2xl:max-w-[1920px]">
        <PageHeader
          className="mb-3 sm:mb-4"
          title={zh ? "RMP 绑定工作台" : "RMP binding workspace"}
          actions={
            <>
              <Button asChild variant="ghost" size="sm">
                <Link href="/rmp">
                  <ExternalLink />
                  {zh ? "教师库" : "Faculty library"}
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link href="/admin/users">
                  <Users />
                  {zh ? "账号与权限" : "Access"}
                </Link>
              </Button>
            </>
          }
        />
        {access.loading ? (
          <p role="status">{zh ? "正在检查权限…" : "Checking access…"}</p>
        ) : !access.admin ? (
          <section className="grid justify-items-start gap-3 rounded-lg border border-border bg-card p-5">
            <LockKeyhole />
            <h2 className="text-section-title font-semibold">
              {zh ? "需要管理员权限" : "Administrator access required"}
            </h2>
            <p>
              {zh
                ? "请使用已验证的管理员账号登录。"
                : "Sign in with a verified administrator account."}
            </p>
            <div className="flex gap-2">
              <Button asChild>
                <Link href="/account">{zh ? "账号" : "Account"}</Link>
              </Button>
              <Button variant="outline" onClick={access.refresh}>
                {zh ? "检查权限" : "Check access"}
              </Button>
            </div>
          </section>
        ) : !initialFilters ? (
          <section className="grid justify-items-start gap-3">
            <p role="alert">
              {zh
                ? "链接中的筛选条件无效。"
                : "This link contains an invalid filter."}
            </p>
            <Button asChild variant="outline">
              <Link href="/admin/rmp">
                {zh ? "重置筛选条件" : "Reset filters"}
              </Link>
            </Button>
          </section>
        ) : (
          <BindingWorkspace
            key={access.accountId ?? "dev"}
            initial={initialFilters}
            zh={zh}
            development={access.development}
          />
        )}
      </AppShell>
    </>
  );
}
function BindingWorkspace({
  initial,
  zh,
  development,
}: {
  initial: AdminFilters;
  zh: boolean;
  development: boolean;
}) {
  const t = (en: string, cn: string) => (zh ? cn : en);
  const [filters, setFilters] = useState<Filters>(initial);
  const [query, setQuery] = useState(filters.q),
    [advanced, setAdvanced] = useState(
      Boolean(initial.course || initial.professor || initial.keyword),
    );
  const [fetchId, refresh] = useState(0),
    [result, setResult] = useState<{
      key: string;
      data: RmpAdminResult;
    } | null>(null),
    [loadError, setLoadError] = useState("");
  const [view, setView] = useState<View>("records"),
    [selection, setSelection] = useState<Map<string, RmpAdminRow>>(new Map());
  const [drafts, setDrafts] = useState<Map<string, GridDraft>>(new Map()),
    draftRef = useRef(drafts);
  const [issues, setIssues] = useState<Map<string, string>>(new Map()),
    [notice, setNotice] = useState("");
  const [inspected, setInspected] = useState<RmpAdminRow | null>(null),
    [dialog, setDialog] = useState<"fill" | "save" | null>(null);
  const [saving, setSaving] = useState(false),
    saveLock = useRef(false),
    [saved, setSaved] = useState(0);
  const [lookupTerm, setLookup] = useState({ campus: "", q: "" }),
    [catalog, setCatalog] = useState<{ key: string; title: string }[]>([]);
  const [devPreview, setDevPreview] = useState<boolean | null>(null);
  const searchKey = params(filters).toString(),
    requestKey = searchKey + "#" + fetchId;
  const data = result?.key === requestKey ? result.data : null;
  const selectedRows = useMemo(
    () => Array.from(selection.values()),
    [selection],
  );
  const draftList = useMemo(() => Array.from(drafts.values()), [drafts]);
  const rows = useMemo(
    () =>
      view === "changes"
        ? draftList.map((d) => d.row)
        : (data?.items ?? emptyRows),
    [view, draftList, data],
  );
  const allSelected =
    rows.length > 0 && rows.every((r) => selection.has(gridKey(r)));
  useDraftGuard(drafts.size > 0);
  const changeFilters = useCallback((patch: Partial<Filters>) => {
    setFilters((old) => ({ ...old, page: 1, ...patch }));
    setLoadError("");
  }, []);
  useEffect(() => {
    if (query === filters.q) return;
    const timer = setTimeout(() => changeFilters({ q: query.trim() }), 260);
    return () => clearTimeout(timer);
  }, [query, filters.q, changeFilters]);
  useEffect(() => {
    const ctrl = new AbortController();
    const url = new URL(window.location.href);
    url.search = searchKey;
    window.history.replaceState(window.history.state, "", url);
    fetch("/api/admin/rmp?" + searchKey, {
      cache: "no-store",
      signal: ctrl.signal,
    })
      .then(async (res) => {
        if (!res.ok)
          throw Error(res.status === 403 ? "forbidden" : "unavailable");
        return res.json() as Promise<RmpAdminResult>;
      })
      .then((value) => {
        if (!ctrl.signal.aborted) {
          setResult({ key: requestKey, data: value });
          setLoadError("");
        }
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) setLoadError(e.message);
      });
    return () => ctrl.abort();
  }, [searchKey, requestKey]);
  useEffect(() => {
    if (!development) return;
    const ctrl = new AbortController();
    fetch("/api/admin/rmp?access=1", { cache: "no-store", signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((v) => {
        if (v && !ctrl.signal.aborted) setDevPreview(!!v.developmentCourseView);
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [development]);
  useEffect(() => {
    if (lookupTerm.q.trim().length < 2) return;
    const ctrl = new AbortController(),
      timer = setTimeout(() => {
        fetch(
          "/api/admin/rmp?" +
            new URLSearchParams({
              catalog: lookupTerm.q,
              campus: lookupTerm.campus,
            }),
          { signal: ctrl.signal, cache: "no-store" },
        )
          .then((r) => (r.ok ? r.json() : { items: [] }))
          .then((v) => {
            if (!ctrl.signal.aborted) setCatalog(v.items);
          })
          .catch(() => {});
      }, 200);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [lookupTerm]);
  const lookup = useCallback((campus: string, q: string) => {
    setCatalog([]);
    setLookup({ campus, q });
  }, []);
  const replaceDrafts = useCallback((next: Map<string, GridDraft>) => {
    draftRef.current = next;
    setDrafts(next);
  }, []);
  const stage = useCallback(
    (changes: { row: RmpAdminRow; patch: Partial<GridFields> }[]) => {
      if (saveLock.current) return false;
      const next = new Map(draftRef.current);
      for (const { row, patch } of changes) {
        if (row.sourcePresent === false) continue;
        const key = gridKey(row),
          old = next.get(key),
          base = old?.row ?? row,
          fields = updateFields(base, old?.fields ?? gridFields(base), patch);
        if (editedFields(base, fields).length)
          next.set(key, { row: base, fields });
        else next.delete(key);
      }
      if (next.size > GRID_LIMIT) {
        setNotice("capacity");
        return false;
      }
      replaceDrafts(next);
      setNotice("");
      setSaved(0);
      setIssues((old) => {
        const current = new Map(old);
        for (const { row } of changes) {
          const key = gridKey(row),
            issue = current.get(key);
          if (
            !next.has(key) ||
            (issue !== "version_conflict" && issue !== "evidence_changed")
          )
            current.delete(key);
        }
        return current;
      });
      return true;
    },
    [replaceDrafts],
  );
  const edit = useCallback(
    (row: RmpAdminRow, patch: Partial<GridFields>) => {
      stage([{ row, patch }]);
    },
    [stage],
  );
  const select = useCallback(
    (row: RmpAdminRow) =>
      setSelection((old) => {
        const next = new Map(old),
          key = gridKey(row);
        if (next.has(key)) next.delete(key);
        else next.set(key, row);
        return next;
      }),
    [],
  );
  const inspect = useCallback((row: RmpAdminRow) => setInspected(row), []);
  const undo = useCallback(
    (row: RmpAdminRow) => {
      if (saveLock.current) return;
      const next = new Map(draftRef.current),
        key = gridKey(row);
      next.delete(key);
      replaceDrafts(next);
      setIssues((old) => {
        const copy = new Map(old);
        copy.delete(key);
        return copy;
      });
      setNotice("");
    },
    [replaceDrafts],
  );
  const paste = useCallback(
    (row: RmpAdminRow, col: "course" | "reason", values: string[]) => {
      const start = rows.findIndex((r) => gridKey(r) === gridKey(row)),
        range = rows.slice(start, start + values.length);
      if (
        start < 0 ||
        range.length !== values.length ||
        values.some((s) => s.includes("\t")) ||
        range.some((r) => r.sourcePresent === false)
      ) {
        setNotice("paste_range");
        return;
      }
      stage(range.map((r, i) => ({ row: r, patch: { [col]: values[i] } })));
    },
    [rows, stage],
  );
  function rebase(row: RmpAdminRow) {
    const key = gridKey(row),
      old = draftRef.current.get(key);
    if (!old || saveLock.current) return;
    const next = new Map(draftRef.current),
      fields = gridFields(row);
    for (const k of editedFields(old.row, old.fields))
      Object.assign(fields, { [k]: old.fields[k] });
    if (editedFields(row, fields).length) next.set(key, { row, fields });
    else next.delete(key);
    replaceDrafts(next);
    setInspected(row);
    setIssues((old) => {
      const n = new Map(old);
      n.delete(key);
      return n;
    });
    refresh((v) => v + 1);
  }
  function reviewSave() {
    if (!draftRef.current.size || saveLock.current) return;
    const invalid = new Map(issues);
    for (const [key, d] of draftRef.current) {
      const code = draftIssue(d);
      if (code && !invalid.has(key)) invalid.set(key, code);
    }
    setInspected(null);
    setIssues(invalid);
    if (invalid.size) {
      setView("changes");
      setDialog(null);
    } else setDialog("save");
  }
  async function save() {
    if (saveLock.current || !draftRef.current.size) return;
    saveLock.current = true;
    setSaving(true);
    const list = Array.from(draftRef.current.values());
    try {
      const res = await fetch("/api/admin/rmp/batch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          confirmed: true,
          items: list.map(decisionItem),
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        if (body.issues?.length)
          setIssues(
            new Map(
              (body.issues as BatchIssue[]).map((i) => [gridKey(i), i.code]),
            ),
          );
        else setNotice(res.status === 403 ? "forbidden" : "unavailable");
        setView("changes");
        return;
      }
      replaceDrafts(new Map());
      setIssues(new Map());
      setSelection(new Map());
      setSaved(list.length);
      setNotice("");
      setView("records");
      refresh((n) => n + 1);
    } catch {
      setNotice("unavailable");
    } finally {
      setDialog(null);
      saveLock.current = false;
      setSaving(false);
    }
  }
  function navigateCell(e: KeyboardEvent<HTMLTableElement>) {
    if (
      !(e.target instanceof HTMLInputElement) ||
      !e.target.dataset.col ||
      e.nativeEvent.isComposing ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey
    )
      return;
    if (!["ArrowDown", "ArrowUp", "Enter"].includes(e.key)) return;
    const fields = Array.from(
      e.currentTarget.querySelectorAll<HTMLInputElement>(
        'input[data-col="' + e.target.dataset.col + '"]:enabled',
      ),
    );
    const next =
      fields[
        fields.indexOf(e.target) +
          (e.key === "ArrowUp" || (e.key === "Enter" && e.shiftKey) ? -1 : 1)
      ];
    if (next) {
      e.preventDefault();
      next.focus();
      next.select();
    }
  }
  const pageCount = data
    ? Math.max(1, Math.ceil(data.total / data.pageSize))
    : filters.page;
  const sort = (column: string) => {
    const active = filters.sort === column;
    if (active && filters.direction === "desc") {
      changeFilters({ sort: "priority", direction: "asc" });
      return;
    }
    changeFilters({ sort: column, direction: active ? "desc" : "asc" });
  };
  const cols: [string, string, number, string?][] = [
    [t("Source label", "原始标签"), "token", 142],
    [t("Faculty", "教师"), "professor", 168],
    [t("Campus", "校区"), "campus", 70],
    [t("Binding status", "绑定状态"), "state", 210],
    [t("Official course", "官方课号"), "courseKey", 156, "edit"],
    [t("Decision", "绑定操作"), "", 96, "edit"],
    [t("Reason", "修改理由"), "", 200, "edit"],
    [t("Reviews", "评价数"), "", 68],
    [t("Record", "记录"), "", 78],
  ];
  const pagesize = Number(filters.pageSize);
  const canFill =
    selectedRows.length > 0 &&
    selectedRows.length <= GRID_LIMIT &&
    selectedRows.every((r) => r.sourcePresent !== false);
  const refreshData = () => {
    setLoadError("");
    refresh((v) => v + 1);
  };
  return (
    <section
      aria-label={t("Binding editor", "绑定编辑器")}
      className="min-w-0"
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
          e.preventDefault();
          reviewSave();
        }
      }}
    >
      <nav
        className="flex flex-wrap items-center gap-1 border-b border-border"
        aria-label={t("Workspace views", "工作区视图")}
      >
        {(
          [
            {
              id: "records",
              label: t("Course bindings", "课程绑定"),
              Icon: Database,
            },
            { id: "changes", label: t("Changes", "待保存"), Icon: Pencil },
            { id: "ai", label: t("AI access", "AI 协作"), Icon: Sparkles },
          ] as const
        ).map(({ id, label, Icon }) => (
          <button
            key={id}
            aria-current={view === id ? "page" : undefined}
            onClick={() => setView(id)}
            className={cn(
              "flex shrink-0 items-center gap-2 border-b-2 border-transparent px-3 py-2.5 text-control font-medium text-muted-foreground sm:px-4",
              view === id && "border-primary text-primary",
            )}
          >
            <Icon size={16} />
            {label}
            {id === "changes" && drafts.size > 0 && (
              <span className="rounded bg-amber-100 px-1.5 text-xs text-amber-900 tabular-nums">
                {drafts.size}
              </span>
            )}
          </button>
        ))}
        {development && (
          <span
            title={
              devPreview === false
                ? t(
                    "Public pages use published bindings.",
                    "公开页面使用生产绑定。",
                  )
                : undefined
            }
            className="ml-auto shrink-0 rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs text-amber-900"
          >
            {t("Development database", "开发数据库")}
          </span>
        )}
      </nav>
      {view === "ai" ? (
        <div className="mt-3">
          <AiWorkspace
            selected={selectedRows}
            onApplied={refreshData}
            development={development}
          />
        </div>
      ) : (
        <>
          {view === "records" && (
            <div className="flex flex-wrap items-center gap-2 py-3">
              <label className="relative max-w-xl min-w-48 flex-[2]">
                <Search
                  size={17}
                  className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  type="search"
                  aria-label={t("Search bindings", "搜索绑定")}
                  className="h-9 min-h-9 rounded-md pl-9 max-sm:pl-9"
                  maxLength={120}
                  placeholder={t(
                    "Course, instructor or OSU username",
                    "搜索课号、教师或 OSU 用户名",
                  )}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
              <select
                className={filterClass}
                aria-label={t("State filter", "状态筛选")}
                value={filters.status}
                onChange={(e) => changeFilters({ status: e.target.value })}
              >
                {Object.entries(gridStates).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v[zh ? 1 : 0]}
                  </option>
                ))}
              </select>
              <select
                className={filterClass}
                aria-label={t("Review decision filter", "核对决定筛选")}
                value={filters.review}
                onChange={(e) => changeFilters({ review: e.target.value })}
              >
                {Object.entries(gridReviewStates).map(([key, labels]) => (
                  <option key={key} value={key}>
                    {labels[zh ? 1 : 0]}
                  </option>
                ))}
              </select>
              <select
                className={filterClass}
                aria-label={t("Campus filter", "校区筛选")}
                value={filters.campus}
                onChange={(e) => changeFilters({ campus: e.target.value })}
              >
                {["ALL", "COL", "MNS", "LMA", "MRN", "NWK", "WST"].map((k) => (
                  <option key={k} value={k}>
                    {k === "ALL"
                      ? t("All campuses", "全部校区")
                      : localizedCampus(k, zh ? "zh" : "en")}
                  </option>
                ))}
              </select>
              <Button
                size="sm"
                variant={advanced ? "secondary" : "outline"}
                aria-expanded={advanced}
                onClick={() => setAdvanced((v) => !v)}
              >
                <ListFilter />
                {t("More filters", "更多筛选")}
              </Button>
            </div>
          )}
          {view === "records" && advanced && (
            <div className="mb-3 grid gap-2 rounded-md border border-border bg-card p-2 sm:grid-cols-3">
              {(
                [
                  ["course", t("Course or title", "课程号或名称")],
                  ["professor", t("Instructor", "教师")],
                  ["keyword", t("Review text or evidence", "评价或证据关键词")],
                ] as const
              ).map(([key, label]) => (
                <label className="text-xs text-muted-foreground" key={key}>
                  {label}
                  <Input
                    maxLength={
                      key === "keyword" ? 200 : key === "professor" ? 120 : 80
                    }
                    defaultValue={filters[key]}
                    onBlur={(e) => {
                      if (e.target.value !== filters[key])
                        changeFilters({ [key]: e.target.value });
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                    }}
                  />
                </label>
              ))}
              <label className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground sm:col-span-3">
                {t("Sort order", "排序")}
                <select
                  className={filterClass}
                  aria-label={t("Sort order", "排序")}
                  value={filters.sort}
                  onChange={(e) =>
                    changeFilters({ sort: e.target.value, direction: "asc" })
                  }
                >
                  {Object.entries({
                    priority: t("Review priority", "核对优先级"),
                    updatedAt: t("Last updated", "更新时间"),
                    token: t("Source label", "原始标签"),
                    professor: t("Faculty", "教师"),
                    campus: t("Campus", "校区"),
                    state: t("Status", "状态"),
                    courseKey: t("Official course", "官方课号"),
                  }).map(([k, label]) => (
                    <option value={k} key={k}>
                      {label}
                    </option>
                  ))}
                </select>
                <select
                  className={filterClass}
                  aria-label={t("Direction", "排序方向")}
                  value={filters.direction}
                  onChange={(e) => changeFilters({ direction: e.target.value })}
                >
                  <option value="asc">{t("Ascending", "升序")}</option>
                  <option value="desc">{t("Descending", "降序")}</option>
                </select>
              </label>
            </div>
          )}
          {view === "changes" && (
            <p className="py-3 text-control text-muted-foreground">
              {t(
                "Edited cells are highlighted. Changes across pages are saved together.",
                "已修改的单元格会高亮，跨页修改可一起保存。",
              )}
            </p>
          )}
          <div className="overflow-hidden rounded-lg border border-border bg-card">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-b border-border px-2.5 py-2">
              <strong className="mr-1 flex items-center gap-2 text-sm">
                <Layers size={16} />
                {view === "records"
                  ? t("Records", "数据表")
                  : t("Changed rows", "已修改行")}
              </strong>
              <span className="mr-auto text-xs text-muted-foreground tabular-nums">
                {view === "changes"
                  ? drafts.size.toLocaleString()
                  : (data?.total.toLocaleString() ?? "…")}
              </span>
              {selection.size > 0 && (
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => setSelection(new Map())}
                >
                  {t("Selected", "已选")} {selection.size}
                  <X />
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                disabled={!canFill || saving}
                onClick={() => setDialog("fill")}
              >
                <Pencil />
                {t("Fill selected", "批量填充")}
              </Button>
              <Button
                variant="default"
                size="sm"
                disabled={!drafts.size || saving}
                onClick={reviewSave}
              >
                <Save />
                {t("Save changes", "保存修改")}
                {drafts.size > 0 && " (" + drafts.size + ")"}
              </Button>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={t("Refresh records", "刷新数据")}
                onClick={refreshData}
              >
                <RefreshCw />
              </Button>
            </div>
            {notice && (
              <p
                role="alert"
                className="m-0 border-b border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
              >
                {gridError(notice, zh)}
              </p>
            )}
            {issues.size > 0 && (
              <p
                role="alert"
                className="m-0 border-b border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900"
              >
                {t(
                  "Review the marked rows before saving.",
                  "请先处理表中标记的问题。",
                )}{" "}
                ({issues.size})
              </p>
            )}
            {saved > 0 && (
              <p
                role="status"
                className="m-0 flex items-center gap-2 border-b border-border px-3 py-1 text-sm text-emerald-800"
              >
                <Check size={16} />
                {t(
                  "Saved " +
                    saved +
                    (saved === 1 ? " binding change." : " binding changes."),
                  "已保存 " + saved + " 行绑定修改。",
                )}
              </p>
            )}
            <Table
              onKeyDown={navigateCell}
              aria-label={t("Course binding sheet", "课程绑定表")}
              containerClassName="max-h-[clamp(17rem,59dvh,55rem)] overflow-auto rounded-none border-0"
              className="w-full min-w-[1110px] table-fixed"
            >
              <colgroup>
                <col style={{ width: 40 }} />
                {cols.map(([label, , w]) => (
                  <col key={label} style={{ width: w }} />
                ))}
              </colgroup>
              <TableHeader className="sticky top-0 z-[3] bg-muted">
                <TableRow className="hover:bg-muted">
                  <TableHead className="sticky left-0 z-10 w-10 bg-muted p-0 text-center">
                    <input
                      type="checkbox"
                      className="size-4 align-middle accent-primary"
                      aria-label={t("Select current page", "选择当前页")}
                      checked={allSelected}
                      disabled={!rows.length || saving}
                      onChange={() =>
                        setSelection((old) => {
                          const next = new Map(old);
                          for (const r of rows) {
                            if (allSelected) next.delete(gridKey(r));
                            else next.set(gridKey(r), r);
                          }
                          return next;
                        })
                      }
                    />
                  </TableHead>
                  {cols.map(([label, by, , kind], i) => (
                    <TableHead
                      key={label}
                      aria-sort={
                        view === "records" && by && filters.sort === by
                          ? filters.direction === "desc"
                            ? "descending"
                            : "ascending"
                          : undefined
                      }
                      className={cn(
                        "h-9 border-l border-border/60 px-2 text-xs font-semibold whitespace-nowrap",
                        i === 0 && "sticky left-10 z-10 bg-muted",
                        kind && "text-foreground",
                      )}
                    >
                      {by && view === "records" ? (
                        <button
                          className="inline-flex w-full items-center gap-1 text-left"
                          onClick={() => sort(by)}
                        >
                          {label}
                          {filters.sort === by ? (
                            filters.direction === "desc" ? (
                              " ↓"
                            ) : (
                              " ↑"
                            )
                          ) : kind ? (
                            <Pencil size={11} />
                          ) : null}
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          {label}
                          {kind && <Pencil size={11} />}
                        </span>
                      )}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row, i) => (
                  <RmpGridRow
                    key={gridKey(row)}
                    row={row}
                    draft={drafts.get(gridKey(row))}
                    issue={issues.get(gridKey(row))}
                    selected={selection.has(gridKey(row))}
                    zh={zh}
                    index={
                      (view === "changes" ? 0 : (filters.page - 1) * pagesize) +
                      i +
                      1
                    }
                    locked={saving}
                    edit={edit}
                    select={select}
                    inspect={inspect}
                    undo={undo}
                    lookup={lookup}
                    paste={paste}
                  />
                ))}
                {!rows.length && (
                  <TableRow>
                    <TableCell
                      colSpan={10}
                      className="h-32 text-left align-middle text-muted-foreground"
                    >
                      <div className="sticky left-0 w-fit max-w-[80vw] px-4">
                        {view === "changes" ? (
                          t("No unsaved changes.", "没有待保存的修改。")
                        ) : loadError ? (
                          <>
                            <span role="alert">
                              {loadError === "forbidden"
                                ? gridError("forbidden", zh)
                                : t(
                                    "Could not load records.",
                                    "未能读取记录。",
                                  )}
                            </span>{" "}
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={refreshData}
                            >
                              {t("Retry", "重试")}
                            </Button>
                          </>
                        ) : !data ? (
                          t("Loading records…", "正在读取数据…")
                        ) : (
                          t("No matching records.", "没有匹配记录。")
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
            <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-card px-3 py-2 text-xs text-muted-foreground">
              <span>
                {drafts.size
                  ? t(drafts.size + " unsaved rows", drafts.size + " 行未保存")
                  : t("No unsaved changes", "无待保存修改")}
              </span>
              {view === "records" && (
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    className="rounded border border-border bg-card px-1.5 py-1"
                    aria-label={t("Rows per page", "每页行数")}
                    value={pagesize}
                    onChange={(e) =>
                      changeFilters({ pageSize: Number(e.target.value) })
                    }
                  >
                    {[30, 50, 100].map((n) => (
                      <option key={n} value={n}>
                        {n} {t("/ page", "行 / 页")}
                      </option>
                    ))}
                  </select>
                  <Button
                    size="icon-sm"
                    variant="outline"
                    aria-label={t("Previous page", "上一页")}
                    disabled={filters.page <= 1}
                    onClick={() => changeFilters({ page: filters.page - 1 })}
                  >
                    <ChevronLeft />
                  </Button>
                  <span className="tabular-nums">
                    {filters.page} / {data ? pageCount : "…"}
                  </span>
                  <Button
                    size="icon-sm"
                    variant="outline"
                    aria-label={t("Next page", "下一页")}
                    disabled={!data || filters.page >= pageCount}
                    onClick={() => changeFilters({ page: filters.page + 1 })}
                  >
                    <ChevronRight />
                  </Button>
                </div>
              )}
            </footer>
          </div>
          <datalist id="rmp-grid-courses">
            {catalog.map((c, i) => (
              <option key={c.key + i} value={c.key}>
                {c.title}
              </option>
            ))}
          </datalist>
        </>
      )}
      {inspected && (
        <Inspector
          key={gridKey(inspected)}
          row={drafts.get(gridKey(inspected))?.row ?? inspected}
          draft={drafts.get(gridKey(inspected))}
          issue={issues.get(gridKey(inspected))}
          zh={zh}
          disabled={saving || inspected.sourcePresent === false}
          onClose={() => setInspected(null)}
          edit={edit}
          rebase={rebase}
        />
      )}
      {dialog === "fill" && (
        <FillRows
          zh={zh}
          count={selectedRows.length}
          close={() => setDialog(null)}
          apply={(patch) => {
            stage(selectedRows.map((row) => ({ row, patch })));
            setDialog(null);
          }}
        />
      )}
      {dialog === "save" && (
        <SaveGridDialog
          zh={zh}
          drafts={draftList}
          saving={saving}
          close={() => setDialog(null)}
          save={save}
        />
      )}
    </section>
  );
}

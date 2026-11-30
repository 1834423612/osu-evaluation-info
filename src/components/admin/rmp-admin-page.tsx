"use client";
import { CampusIcon, CampusLabel } from "@/components/ui/campus-label";
import { localizedCampus } from "@/lib/i18n";
import { PageHeader } from "@/components/ui/page-header";
import { WorkspacePanel } from "@/components/ui/workspace-panel";
import { AppShell } from "@/components/layout/app-shell";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { AdminFilters } from "@/lib/rmp/admin-input";
import {
  AlertTriangle,
  LockKeyhole,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
} from "@/components/ui/icons";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { RmpBatchPanel } from "./rmp-batch-panel";
import { RmpAssistancePanel } from "./rmp-assistance-panel";
import { RmpReasonTemplates } from "./rmp-reason-templates";
import { usePreferences } from "@/hooks/use-preferences";
import { useAdminAccess } from "@/hooks/use-admin-access";
import type {
  RmpAdminRow,
  RmpAdminDetail,
  RmpAdminResult,
} from "@/lib/rmp/admin-types";
const statuses = {
  all: ["All states", "全部状态"],
  pending: ["Needs review", "待核对"],
  accepted: ["Automatic match", "自动匹配"],
  ambiguous: ["Ambiguous", "有歧义"],
  unresolved: ["Unresolved", "未解析"],
  stale: ["Stale", "已过期"],
  bound: ["Manually bound", "人工绑定"],
  unbound: ["Unbound", "已解绑"],
  rejected: ["Rejected", "已拒绝"],
};
const rowKey = (row: RmpAdminRow) =>
  JSON.stringify([row.professorId, row.campus, row.token]);
async function read<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal, cache: "no-store" });
  if (!response.ok)
    throw Error(response.status === 403 ? "forbidden" : "unavailable");
  return response.json();
}
export function RmpAdminPage({
  initialFilters,
}: {
  initialFilters: AdminFilters;
}) {
  const { locale } = usePreferences(),
    zh = locale === "zh",
    t = (en: string, cn: string) => (zh ? cn : en);
  const access = useAdminAccess();
  const { page: initialPage, ...initialFields } = initialFilters;
  const [draft, setDraft] = useState(initialFields),
    [filters, setFilters] = useState(initialFields),
    [page, setPage] = useState(initialPage),
    [retry, setRetry] = useState(0);
  const [development, setDevelopment] = useState(false);
  const [selection, setSelection] = useState<Map<string, RmpAdminRow>>(
    () => new Map(),
  );
  const [developmentCourseView, setDevelopmentCourseView] = useState(false);
  const [data, setData] = useState<RmpAdminResult | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const [detail, setDetail] = useState<RmpAdminDetail | null>(null),
    [opening, setOpening] = useState(false);
  const [target, setTarget] = useState(""),
    [reason, setReason] = useState(""),
    [links, setLinks] = useState(""),
    [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false),
    [saveError, setSaveError] = useState(""),
    [catalog, setCatalog] = useState<
      {
        key: string;
        title: string;
        source?: string;
        term?: string | null;
      }[]
    >([]);
  useEffect(() => {
    const controller = new AbortController();
    void read<{
      development: boolean;
      developmentCourseView?: boolean;
    }>("/api/admin/rmp?access=1", controller.signal)
      .then((access) => {
        if (!controller.signal.aborted) {
          setDevelopment(access.development);
          setDevelopmentCourseView(!!access.developmentCourseView);
        }
      })
      .catch(() => {});
    void read<RmpAdminResult>(
      "/api/admin/rmp?" +
        new URLSearchParams({ ...filters, page: String(page) }),
      controller.signal,
    )
      .then((value) => {
        if (!controller.signal.aborted) {
          setData(value);
          setError("");
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setData(null);
          setError(e.message);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [filters, page, retry, access.admin]);
  useEffect(() => {
    if (!detail || target.trim().length < 2) {
      return;
    }
    const controller = new AbortController(),
      timer = setTimeout(() => {
        void read<{
          items: {
            key: string;
            title: string;
          }[];
        }>(
          "/api/admin/rmp?catalog=" +
            encodeURIComponent(target) +
            "&campus=" +
            encodeURIComponent(detail.row.campus),
          controller.signal,
        )
          .then((result) => setCatalog(result.items))
          .catch(() => {});
      }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [target, detail]);
  async function open(row: RmpAdminRow, preserveDraft = false) {
    setOpening(true);
    setSaveError("");
    try {
      const next = await read<RmpAdminDetail>(
        "/api/admin/rmp?" +
          new URLSearchParams({
            professorId: row.professorId,
            campus: row.campus,
            token: row.token,
          }),
      );
      setDetail(next);
      if (!preserveDraft) {
        setTarget(next.row.courseKey ?? next.row.candidates[0] ?? "");
        setReason("");
        setLinks("");
        setDirty(false);
      }
    } catch {
      setError("unavailable");
    } finally {
      setOpening(false);
    }
  }
  async function decide(action: "bind" | "unbind" | "reject", advance = false) {
    if (!detail || saving) return;
    setSaving(true);
    setSaveError("");
    try {
      const response = await fetch("/api/admin/rmp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          professorId: detail.row.professorId,
          campus: detail.row.campus,
          token: detail.row.token,
          action,
          courseKey:
            action === "bind"
              ? target.toUpperCase().replace(/[^A-Z0-9.]/g, "")
              : null,
          reason,
          evidenceUrls: links
            .split(/\n/)
            .map((url) => url.trim())
            .filter(Boolean),
          expectedVersion: detail.row.version,
        }),
      });
      if (!response.ok) {
        const body = await response.json();
        throw Error(body.error ?? "unavailable");
      }
      setDirty(false);
      setReason("");
      setLinks("");
      if (advance) {
        const index =
          data?.items.findIndex((row) => rowKey(row) === rowKey(detail.row)) ??
          -1;
        const next = data?.items
          .slice(index + 1)
          .find(
            (row) => !["bound", "accepted", "rejected"].includes(row.state),
          );
        if (next) await open(next);
        else setDetail(null);
      } else await open(detail.row);
      setSelection((old) => {
        const next = new Map(old);
        next.delete(rowKey(detail.row));
        return next;
      });
      setRetry((value) => value + 1);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "unavailable");
    } finally {
      setSaving(false);
    }
  }
  const stateLabel = (state: string) =>
    statuses[state as keyof typeof statuses]?.[zh ? 1 : 0] ?? state;
  const refresh = () => {
    setSelection(new Map());
    setLoading(true);
    setRetry((value) => value + 1);
  };
  const selectedRows = [...selection.values()];
  const allSelected =
    !!data?.items.length &&
    data.items.every((row) => selection.has(rowKey(row)));
  return (
    <>
      <AppHeader active="rmp" />
      <AppShell className="saved-shell explorer-shell">
        <PageHeader
          title={t("RMP reconciliation", "RMP 数据核对")}
          description={t(
            "Review course labels and their evidence",
            "核对课程标签及其证据",
          )}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Link href="/admin/users">
                {t("Accounts & permissions", "账号与权限")}
              </Link>
              <Link href="/rmp">{t("Browse RMP", "浏览 RMP")}</Link>
            </div>
          }
        />
        {development || data?.development ? (
          <aside
            className="mb-5 flex gap-3 rounded-[12px] p-[16px_18px] text-foreground [background:color-mix(in_srgb,_#e0a132_15%,_var(--surface))] [border:2px_solid_var(--warning,_#a15c00)] max-[700px]:p-3"
            role="status"
          >
            <AlertTriangle
              className="[flex:0_0_auto] [color:var(--warning,_#a15c00)]"
              size={22}
            />
            <div>
              <strong>
                {t(
                  "Development mode · administrator checks relaxed",
                  "开发模式 · 管理员认证已放宽",
                )}
              </strong>
              <p className="m-[4px_0_0] text-control">
                {t(
                  "Private network access verified. Decisions are written to the development schema.",
                  "已验证私有网络访问；人工决定写入开发数据库命名空间。",
                )}
                {!developmentCourseView ? (
                  <>
                    {" "}
                    {t(
                      "Development course preview is inactive; public RMP pages still show published bindings.",
                      "开发课程预览未启用；公开 RMP 页面仍显示已发布的绑定。",
                    )}
                  </>
                ) : null}
              </p>
            </div>
          </aside>
        ) : null}
        {error === "forbidden" || (!access.loading && !access.admin) ? (
          <WorkspacePanel>
            <h2 className="m-[0_0_12px] flex items-center gap-2 text-section-title font-semibold">
              <LockKeyhole size={18} />
              {t("Administrator access required", "需要管理员权限")}
            </h2>
            <p>
              {t(
                "Sign in with a verified administrator account. Permission changes apply to your current session.",
                "请使用已验证的管理员账号登录。权限变更会应用于当前会话。",
              )}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button asChild variant="outline">
                <a href="/account">{t("Account", "账号")}</a>
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  access.refresh();
                  refresh();
                }}
              >
                {t("Check access", "检查权限")}
              </Button>
            </div>
          </WorkspacePanel>
        ) : (
          <>
            <form
              className="flex flex-wrap items-end gap-2.5 rounded-[10px] bg-card p-3.5 [border:1px_solid_var(--line)]"
              onSubmit={(event) => {
                event.preventDefault();
                setSelection(new Map());
                setLoading(true);
                setFilters({ ...draft });
                setPage(1);
                window.history.replaceState(
                  null,
                  "",
                  "?" + new URLSearchParams(draft),
                );
              }}
            >
              {(
                [
                  ["course", "Course", "课程"],
                  ["professor", "Professor / profile ID", "教授 / 档案 ID"],
                  [
                    "keyword",
                    "Keyword in evidence or reviews",
                    "证据或评论关键词",
                  ],
                ] as const
              ).map(([key, en, cn]) => (
                <label
                  className="grid min-w-0 [flex:1_1_160px] gap-[5px] text-meta text-muted-foreground max-[700px]:[flex:1_1_calc(50%_-_10px)] max-[700px]:[&:nth-child(3)]:[flex-basis:100%] [&:nth-child(n_+_4)]:[flex:0_1_145px] max-[700px]:[&:nth-child(n_+_4)]:[flex:1_1_calc(50%_-_10px)]"
                  key={key}
                >
                  {t(en, cn)}
                  <SearchField
                    className="min-h-9.5 w-full rounded-[6px] bg-background p-[8px_10px] text-control text-foreground [border:1px_solid_var(--line)] focus-visible:[outline:2px_solid_var(--primary)] focus-visible:outline-offset-[2px]"
                    value={draft[key]}
                    maxLength={
                      key === "keyword" ? 200 : key === "professor" ? 120 : 80
                    }
                    onValueChange={(value) =>
                      setDraft({ ...draft, [key]: value })
                    }
                  />
                </label>
              ))}
              <label className="grid min-w-0 [flex:1_1_160px] gap-[5px] text-meta text-muted-foreground max-[700px]:[flex:1_1_calc(50%_-_10px)] max-[700px]:[&:nth-child(3)]:[flex-basis:100%] [&:nth-child(n_+_4)]:[flex:0_1_145px] max-[700px]:[&:nth-child(n_+_4)]:[flex:1_1_calc(50%_-_10px)]">
                {t("Status", "状态")}
                <ChoiceSelect
                  value={draft.status}
                  onValueChange={(value) =>
                    setDraft({
                      ...draft,
                      status: value as AdminFilters["status"],
                    })
                  }
                >
                  {Object.keys(statuses).map((state) => (
                    <option key={state} value={state}>
                      {stateLabel(state)}
                    </option>
                  ))}
                </ChoiceSelect>
              </label>
              <label className="grid min-w-0 [flex:1_1_160px] gap-[5px] text-meta text-muted-foreground max-[700px]:[flex:1_1_calc(50%_-_10px)] max-[700px]:[&:nth-child(3)]:[flex-basis:100%] [&:nth-child(n_+_4)]:[flex:0_1_145px] max-[700px]:[&:nth-child(n_+_4)]:[flex:1_1_calc(50%_-_10px)]">
                {t("Campus", "校区")}
                <ChoiceSelect
                  leadingIcon={<CampusIcon />}
                  value={draft.campus}
                  onValueChange={(value) =>
                    setDraft({
                      ...draft,
                      campus: value as AdminFilters["campus"],
                    })
                  }
                >
                  {["ALL", "COL", "MNS", "LMA", "MRN", "NWK", "WST"].map(
                    (campus) => (
                      <option key={campus} value={campus}>
                        {campus === "ALL"
                          ? t("All campuses", "全部校区")
                          : localizedCampus(campus, locale)}
                      </option>
                    ),
                  )}
                </ChoiceSelect>
              </label>
              <Button type="submit">{t("Filter", "筛选")}</Button>
              <Button
                type="button"
                variant="ghost"
                aria-label={t("Refresh", "刷新")}
                disabled={loading}
                onClick={refresh}
              >
                <RefreshCw size={16} />
              </Button>
            </form>
            <div className="my-3 flex flex-wrap items-center gap-2">
              <ToggleGroup
                type="single"
                value={filters.status}
                onValueChange={(status) => {
                  if (!Object.hasOwn(statuses, status)) return;
                  const next = {
                    ...draft,
                    status: status as AdminFilters["status"],
                  };
                  setDraft(next);
                  setFilters(next);
                  setPage(1);
                  setLoading(true);
                  setSelection(new Map());
                  window.history.replaceState(
                    null,
                    "",
                    "?" + new URLSearchParams(next),
                  );
                }}
                className="max-w-full flex-wrap"
                aria-label={t("Review queue", "核对队列")}
              >
                {(
                  [
                    "all",
                    "pending",
                    "ambiguous",
                    "unresolved",
                    "bound",
                  ] as const
                ).map((status) => (
                  <ToggleGroupItem key={status} value={status}>
                    {stateLabel(status)}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              <span className="course-credits preview-summary-label helper-text text-meta text-muted-foreground">
                {t(
                  "Pending first · bound records last",
                  "待处理在前 · 已绑定在后",
                )}
              </span>
            </div>
            {error ? (
              <p
                role="alert"
                className="rounded-[8px] p-[12px_14px] text-control wrap-anywhere [background:var(--subtle-surface)] [border:1px_solid_var(--line)]"
              >
                {t(
                  "Data unavailable. Check the RMP administration migration and database connection.",
                  "数据暂不可用，请检查 RMP 管理迁移和数据库连接。",
                )}
              </p>
            ) : null}
            <div className="m-[18px_0_10px] flex items-center justify-between gap-3 text-control">
              <strong aria-live="polite">
                {loading
                  ? t("Loading…", "读取中…")
                  : `${data?.total.toLocaleString() ?? 0} ${t(data?.total === 1 ? "record" : "records", "条记录")}`}
              </strong>
              <span className="text-meta text-muted-foreground max-[700px]:hidden">
                {t(
                  "One profile · campus · source label per record",
                  "每条记录对应一个档案、校区与原始标签",
                )}
              </span>
            </div>
            <div className="course-credits preview-summary-label helper-text m-[10px_0] flex flex-wrap items-center gap-2.5 text-meta text-muted-foreground">
              <label className="flex min-h-9 cursor-pointer items-center gap-[7px] text-foreground max-[700px]:min-h-11">
                <input
                  className="h-4 w-4 [accent-color:var(--primary)]"
                  type="checkbox"
                  checked={allSelected}
                  ref={(node) => {
                    if (node)
                      node.indeterminate =
                        !!data?.items.some((row) =>
                          selection.has(rowKey(row)),
                        ) && !allSelected;
                  }}
                  disabled={loading || !data?.items.length}
                  onChange={(event) =>
                    setSelection((old) => {
                      const next = new Map(old);
                      for (const row of data?.items ?? []) {
                        if (!event.target.checked) next.delete(rowKey(row));
                        else if (next.size < 100) next.set(rowKey(row), row);
                      }
                      return next;
                    })
                  }
                />
                {t("Select current page", "选择当前页")}
              </label>
              <span aria-live="polite">
                {selectedRows.length}{" "}
                {t(
                  "selected across pages · maximum 100",
                  "条跨页记录已选 · 最多 100 条",
                )}
              </span>
              <RmpBatchPanel
                selected={selectedRows}
                onApplied={refresh}
                development={development}
              />
              {selectedRows.length ? (
                <Button
                  className="max-[700px]:min-h-11"
                  variant="ghost"
                  onClick={() => setSelection(new Map())}
                >
                  {t("Clear selection", "清除选择")}
                </Button>
              ) : null}
            </div>
            <div
              className="overflow-x-auto rounded-[10px] [border:1px_solid_var(--line)]"
              aria-busy={loading}
            >
              <table className="w-full [border-collapse:collapse] bg-card text-control leading-[1.35] max-[700px]:block max-[700px]:w-full!">
                <thead className="max-[700px]:hidden">
                  <tr className="group/rmp-table-row max-[700px]:grid max-[700px]:w-full max-[700px]:grid-cols-[minmax(0,_1fr)_auto] max-[700px]:p-[10px_0] max-[700px]:[border-bottom:1px_solid_var(--line)]">
                    <th className="p-[10px_12px] text-left font-semibold text-muted-foreground [background:var(--surface-alt,_var(--canvas))] [border-bottom:1px_solid_var(--line)]">
                      {t("Professor", "教授")}
                    </th>
                    <th className="p-[10px_12px] text-left font-semibold text-muted-foreground [background:var(--surface-alt,_var(--canvas))] [border-bottom:1px_solid_var(--line)]">
                      {t("Source → course", "原始标签 → 课程")}
                    </th>
                    <th className="p-[10px_12px] text-left font-semibold text-muted-foreground [background:var(--surface-alt,_var(--canvas))] [border-bottom:1px_solid_var(--line)]">
                      {t("Status", "状态")}
                    </th>
                    <th className="p-[10px_12px] text-left font-semibold text-muted-foreground [background:var(--surface-alt,_var(--canvas))] [border-bottom:1px_solid_var(--line)]">
                      {t("Evidence", "证据")}
                    </th>
                    <th className="p-[10px_12px] text-left font-semibold text-muted-foreground [background:var(--surface-alt,_var(--canvas))] [border-bottom:1px_solid_var(--line)]">
                      <span className="sr-only">{t("Actions", "操作")}</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="max-[700px]:block max-[700px]:w-full!">
                  {(data?.items ?? []).map((row) => (
                    <tr
                      className="group/rmp-table-row hover:[background:color-mix(in_srgb,_var(--primary)_4%,_var(--surface))] max-[700px]:grid max-[700px]:w-full max-[700px]:grid-cols-[minmax(0,_1fr)_auto] max-[700px]:p-[10px_0] max-[700px]:[border-bottom:1px_solid_var(--line)]"
                      key={`${row.professorId}:${row.campus}:${row.token}`}
                    >
                      <td className="p-[6px_12px] [vertical-align:middle] [border-bottom:1px_solid_var(--line)] group-last/rmp-table-row:border-b-0 first:w-[25%] last:w-22.5 last:text-right max-[700px]:block max-[700px]:w-full! max-[700px]:min-w-0 max-[700px]:p-[4px_12px] max-[700px]:[border:0] max-[700px]:first:col-[1] max-[700px]:last:col-[2] max-[700px]:last:row-[3_/_5] max-[700px]:last:self-end [&:nth-child(2)]:w-[25%] max-[700px]:[&:nth-child(2)]:col-[1] max-[700px]:[&:nth-child(3)]:col-[2] max-[700px]:[&:nth-child(3)]:row-[1_/_3] max-[700px]:[&:nth-child(3)]:text-right max-[700px]:[&:nth-child(4)]:col-[1]">
                        <div className="flex min-w-0 items-center gap-2">
                          <label className="flex min-h-8 min-w-6 cursor-pointer items-center justify-center max-[700px]:min-h-11 max-[700px]:min-w-7">
                            <input
                              className="h-4 w-4 [accent-color:var(--primary)]"
                              type="checkbox"
                              aria-label={t(
                                `Select ${row.name} ${row.campus} ${row.token}`,
                                `选择 ${row.name} ${row.campus} ${row.token}`,
                              )}
                              checked={selection.has(rowKey(row))}
                              disabled={
                                loading ||
                                (selection.size >= 100 &&
                                  !selection.has(rowKey(row)))
                              }
                              onChange={(event) =>
                                setSelection((old) => {
                                  const next = new Map(old);
                                  if (event.target.checked)
                                    next.set(rowKey(row), row);
                                  else next.delete(rowKey(row));
                                  return next;
                                })
                              }
                            />
                          </label>
                          <div className="min-w-0 wrap-anywhere">
                            <strong>{row.name}</strong>
                            <small className="block text-meta leading-[1.25] wrap-anywhere text-muted-foreground">
                              {row.department}
                            </small>
                            <small className="block text-meta leading-[1.25] wrap-anywhere text-muted-foreground">
                              #{row.professorId} ·{" "}
                              <CampusLabel value={row.campus} locale={locale} />
                            </small>
                          </div>
                        </div>
                      </td>
                      <td className="p-[6px_12px] [vertical-align:middle] [border-bottom:1px_solid_var(--line)] group-last/rmp-table-row:border-b-0 first:w-[25%] last:w-22.5 last:text-right max-[700px]:block max-[700px]:w-full! max-[700px]:min-w-0 max-[700px]:p-[4px_12px] max-[700px]:[border:0] max-[700px]:first:col-[1] max-[700px]:last:col-[2] max-[700px]:last:row-[3_/_5] max-[700px]:last:self-end [&:nth-child(2)]:w-[25%] max-[700px]:[&:nth-child(2)]:col-[1] max-[700px]:[&:nth-child(3)]:col-[2] max-[700px]:[&:nth-child(3)]:row-[1_/_3] max-[700px]:[&:nth-child(3)]:text-right max-[700px]:[&:nth-child(4)]:col-[1]">
                        <code>{row.token || "∅"}</code>
                        <span className="[display:inline-block] p-[0_8px] text-muted-foreground">
                          →
                        </span>
                        <strong>{row.courseKey ?? "—"}</strong>
                        <small className="block text-meta leading-[1.25] wrap-anywhere text-muted-foreground">
                          {row.reviewCount} {t("reviews", "条评论")}
                        </small>
                      </td>
                      <td className="p-[6px_12px] [vertical-align:middle] [border-bottom:1px_solid_var(--line)] group-last/rmp-table-row:border-b-0 first:w-[25%] last:w-22.5 last:text-right max-[700px]:block max-[700px]:w-full! max-[700px]:min-w-0 max-[700px]:p-[4px_12px] max-[700px]:[border:0] max-[700px]:first:col-[1] max-[700px]:last:col-[2] max-[700px]:last:row-[3_/_5] max-[700px]:last:self-end [&:nth-child(2)]:w-[25%] max-[700px]:[&:nth-child(2)]:col-[1] max-[700px]:[&:nth-child(3)]:col-[2] max-[700px]:[&:nth-child(3)]:row-[1_/_3] max-[700px]:[&:nth-child(3)]:text-right max-[700px]:[&:nth-child(4)]:col-[1]">
                        <span
                          className="inline-flex items-center rounded-[20px] p-[3px_8px] text-meta whitespace-nowrap [border:1px_solid_var(--line)] [&[data-state='accepted']]:[background:color-mix(in_srgb,_#20855d_12%,_var(--surface))] [&[data-state='ambiguous']]:[background:color-mix(in_srgb,_#d59a26_12%,_var(--surface))] [&[data-state='bound']]:[background:color-mix(in_srgb,_#20855d_12%,_var(--surface))] [&[data-state='rejected']]:[background:color-mix(in_srgb,_#be3838_12%,_var(--surface))] [&[data-state='unresolved']]:[background:color-mix(in_srgb,_#d59a26_12%,_var(--surface))]"
                          data-state={row.state}
                        >
                          {stateLabel(row.state)}
                        </span>
                        {row.version > 0 ? (
                          <small className="block text-meta leading-[1.25] wrap-anywhere text-muted-foreground">
                            v{row.version} · {t("manual", "人工")}
                          </small>
                        ) : null}
                      </td>
                      <td className="p-[6px_12px] [vertical-align:middle] [border-bottom:1px_solid_var(--line)] group-last/rmp-table-row:border-b-0 first:w-[25%] last:w-22.5 last:text-right max-[700px]:block max-[700px]:w-full! max-[700px]:min-w-0 max-[700px]:p-[4px_12px] max-[700px]:[border:0] max-[700px]:first:col-[1] max-[700px]:last:col-[2] max-[700px]:last:row-[3_/_5] max-[700px]:last:self-end [&:nth-child(2)]:w-[25%] max-[700px]:[&:nth-child(2)]:col-[1] max-[700px]:[&:nth-child(3)]:col-[2] max-[700px]:[&:nth-child(3)]:row-[1_/_3] max-[700px]:[&:nth-child(3)]:text-right max-[700px]:[&:nth-child(4)]:col-[1]">
                        <small className="block text-meta leading-[1.25] wrap-anywhere text-muted-foreground">
                          {row.username
                            ? `${t("Verified identity", "已核实身份")}: ${row.username}`
                            : t("Identity unconfirmed", "身份未核实")}
                        </small>
                        <small className="block text-meta leading-[1.25] wrap-anywhere text-muted-foreground">
                          {row.candidates.length}{" "}
                          {t("course candidates", "个课程候选")}
                        </small>
                      </td>
                      <td className="p-[6px_12px] [vertical-align:middle] [border-bottom:1px_solid_var(--line)] group-last/rmp-table-row:border-b-0 first:w-[25%] last:w-22.5 last:text-right max-[700px]:block max-[700px]:w-full! max-[700px]:min-w-0 max-[700px]:p-[4px_12px] max-[700px]:[border:0] max-[700px]:first:col-[1] max-[700px]:last:col-[2] max-[700px]:last:row-[3_/_5] max-[700px]:last:self-end [&:nth-child(2)]:w-[25%] max-[700px]:[&:nth-child(2)]:col-[1] max-[700px]:[&:nth-child(3)]:col-[2] max-[700px]:[&:nth-child(3)]:row-[1_/_3] max-[700px]:[&:nth-child(3)]:text-right max-[700px]:[&:nth-child(4)]:col-[1]">
                        <Button
                          className="max-[700px]:min-h-11"
                          variant="ghost"
                          disabled={opening}
                          onClick={() => void open(row)}
                        >
                          {t("Preview", "预览")}
                        </Button>
                        <RmpBatchPanel
                          selected={[row]}
                          onApplied={refresh}
                          compact
                        />
                      </td>
                    </tr>
                  ))}
                  {!loading && !data?.items.length ? (
                    <tr className="group/rmp-table-row hover:[background:color-mix(in_srgb,_var(--primary)_4%,_var(--surface))] max-[700px]:grid max-[700px]:w-full max-[700px]:grid-cols-[minmax(0,_1fr)_auto] max-[700px]:p-[10px_0] max-[700px]:[border-bottom:1px_solid_var(--line)]">
                      <td
                        colSpan={5}
                        className="ui-components-admin-rmp-admin-empty p-8! p-[6px_12px] text-center [vertical-align:middle] text-muted-foreground [border-bottom:1px_solid_var(--line)] group-last/rmp-table-row:border-b-0 first:w-[25%] last:w-22.5 last:text-right max-[700px]:col-[1_/_-1] max-[700px]:block max-[700px]:w-full! max-[700px]:min-w-0 max-[700px]:p-[4px_12px] max-[700px]:[border:0] max-[700px]:first:col-[1] max-[700px]:last:col-[2] max-[700px]:last:row-[3_/_5] max-[700px]:last:self-end [&:nth-child(2)]:w-[25%] max-[700px]:[&:nth-child(2)]:col-[1] max-[700px]:[&:nth-child(3)]:col-[2] max-[700px]:[&:nth-child(3)]:row-[1_/_3] max-[700px]:[&:nth-child(3)]:text-right max-[700px]:[&:nth-child(4)]:col-[1]"
                      >
                        {t(
                          "No records match these filters.",
                          "没有符合筛选的记录。",
                        )}
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
            <nav
              className="mt-3.5 flex items-center justify-end gap-2 text-control"
              aria-label={t("Result pages", "结果分页")}
            >
              <span className="mr-auto text-muted-foreground">
                {t("Page", "第")} {page} /{" "}
                {Math.max(1, Math.ceil((data?.total ?? 0) / 30))}
                {zh ? " 页" : ""}
              </span>
              <Button
                className="max-[700px]:min-h-11"
                variant="outline"
                disabled={loading || page === 1}
                onClick={() => {
                  setLoading(true);
                  setPage((n) => n - 1);
                }}
              >
                <ChevronLeft size={16} />
                {t("Previous", "上一页")}
              </Button>
              <Button
                className="max-[700px]:min-h-11"
                variant="outline"
                disabled={loading || page * 30 >= (data?.total ?? 0)}
                onClick={() => {
                  setLoading(true);
                  setPage((n) => n + 1);
                }}
              >
                {t("Next", "下一页")}
                <ChevronRight size={16} />
              </Button>
            </nav>
            <RmpAssistancePanel
              selected={selectedRows}
              onApplied={refresh}
              development={development}
            />
          </>
        )}
      </AppShell>
      <AppFooter />
      <WorkspaceDialog
        open={!!detail && access.admin}
        onOpenChange={(open) => {
          if (!open) setDetail(null);
        }}
        title={
          detail
            ? `${detail.row.name} · ${detail.row.token}`
            : t("Record preview", "记录预览")
        }
        description={t(
          "Review source evidence before saving a course decision.",
          "保存人工课程决定前，请核对来源证据。",
        )}
        closeLabel={t("Close", "关闭")}
        wide
        dirty={dirty}
        detectFormChanges={false}
      >
        {detail ? (
          <div className="grid min-w-0 gap-5.5">
            <div className="flex flex-wrap items-center gap-2.5 text-control">
              <span
                className="inline-flex items-center rounded-[20px] p-[3px_8px] text-meta whitespace-nowrap [border:1px_solid_var(--line)] [&[data-state='accepted']]:[background:color-mix(in_srgb,_#20855d_12%,_var(--surface))] [&[data-state='ambiguous']]:[background:color-mix(in_srgb,_#d59a26_12%,_var(--surface))] [&[data-state='bound']]:[background:color-mix(in_srgb,_#20855d_12%,_var(--surface))] [&[data-state='rejected']]:[background:color-mix(in_srgb,_#be3838_12%,_var(--surface))] [&[data-state='unresolved']]:[background:color-mix(in_srgb,_#d59a26_12%,_var(--surface))]"
                data-state={detail.row.state}
              >
                {stateLabel(detail.row.state)}
              </span>
              <span>
                <CampusLabel value={detail.row.campus} locale={locale} /> · v
                {detail.row.version}
              </span>
              <a
                className="ml-auto inline-flex items-center gap-[5px]"
                href={`https://www.ratemyprofessors.com/professor/${detail.row.professorId}`}
                target="_blank"
                rel="noreferrer"
              >
                RMP <ExternalLink size={14} />
              </a>
            </div>
            <p className="m-0 p-3 text-control text-muted-foreground [background:var(--surface-alt,_var(--canvas))] [border-left:3px_solid_var(--line)]">
              {t(
                "Course-label inference does not verify an official teaching assignment. Identity and official teaching evidence are shown separately.",
                "课程标签推断不代表官方授课关系。身份与官方授课证据分别展示。",
              )}
            </p>
            <section>
              <h3 className="m-[0_0_10px] text-card-title font-semibold">
                {t("Official teaching evidence", "官方授课证据")}
              </h3>
              {detail.teaching.length ? (
                <div className="grid max-h-55 grid-cols-[repeat(auto-fill,_minmax(170px,_1fr))] gap-1.5 overflow-auto">
                  {detail.teaching.map((fact) => (
                    <div
                      className="rounded-[6px] p-2 text-control [border:1px_solid_var(--line)]"
                      key={`${fact.source}:${fact.source_record_key}`}
                    >
                      <strong>{fact.course_key}</strong>
                      <small className="block text-meta text-muted-foreground">
                        {fact.campus_code} · {fact.latest_term} ·{" "}
                        {fact.source === "official_catalog"
                          ? t("Official OSU catalog", "OSU 官方课程目录")
                          : fact.source === "official_evaluation"
                            ? t("Official OSU evaluations", "OSU 官方教学评价")
                            : fact.source}
                      </small>
                    </div>
                  ))}
                </div>
              ) : (
                <p>
                  {t(
                    "No verified official teaching evidence for this identity.",
                    "该身份暂无已核实的官方授课证据。",
                  )}
                </p>
              )}
            </section>
            <section>
              <h3 className="m-[0_0_10px] text-card-title font-semibold">
                {t("Course candidates", "课程候选")}
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                {detail.row.candidates.map((course) => (
                  <Button
                    className="max-[700px]:min-h-11"
                    key={course}
                    variant="outline"
                    onClick={() => {
                      setTarget(course);
                      setDirty(true);
                    }}
                  >
                    {course}
                  </Button>
                ))}
                {!detail.row.candidates.length ? (
                  <span>{t("No automatic candidates", "暂无自动候选")}</span>
                ) : null}
              </div>
            </section>
            <section className="grid gap-3 rounded-[10px] p-4 [border:1px_solid_var(--line)]">
              <h3 className="m-[0_0_10px] text-card-title font-semibold">
                {t("Manual decision", "人工决定")}
              </h3>
              <p className="m-0 text-control text-muted-foreground">
                {t(
                  `Applies to all ${detail.row.reviewCount} active reviews with this source label for this profile and campus. If the group mixes different courses, leave it ambiguous.`,
                  `此决定作用于该档案、该校区下所有 ${detail.row.reviewCount} 条使用此原始标签的有效评论；若混合了不同课程，请保留歧义。`,
                )}
              </p>
              <label className="grid gap-[5px] text-control">
                {t("Official course code", "官方课程代码")}
                <SearchField
                  className="min-h-9.5 w-full rounded-[6px] bg-background p-[8px_10px] text-control text-foreground [border:1px_solid_var(--line)] focus-visible:[outline:2px_solid_var(--primary)] focus-visible:outline-offset-[2px]"
                  value={target}
                  list="rmp-official-courses"
                  onValueChange={(value) => {
                    setTarget(value);
                    setDirty(true);
                  }}
                  placeholder="MATH 1131"
                  autoComplete="off"
                />
                <datalist id="rmp-official-courses">
                  {catalog.map((course) => (
                    <option
                      key={`${course.key}:${course.title}`}
                      value={course.key}
                    >
                      {[
                        course.title,
                        course.source === "official_evaluation"
                          ? t("Official evaluation history", "官方教学评价历史")
                          : course.source === "official_catalog_history"
                            ? t("Official catalog history", "官方课程目录历史")
                            : t("Published catalog", "已发布课程目录"),
                        course.term,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </option>
                  ))}
                </datalist>
              </label>
              <label className="grid gap-[5px] text-control">
                {t("Reason (required)", "理由（必填）")}
                <textarea
                  className="min-h-9.5 w-full rounded-[6px] bg-background p-[8px_10px] text-control text-foreground [border:1px_solid_var(--line)] focus-visible:[outline:2px_solid_var(--primary)] focus-visible:outline-offset-[2px]"
                  value={reason}
                  minLength={3}
                  maxLength={2000}
                  onChange={(event) => {
                    setReason(event.target.value);
                    setDirty(true);
                  }}
                  rows={3}
                />
              </label>
              <RmpReasonTemplates
                zh={zh}
                onSelect={(value) => {
                  setReason(value);
                  setDirty(true);
                }}
              />
              <label className="grid gap-[5px] text-control">
                {t(
                  "Evidence URLs · one HTTPS link per line",
                  "证据链接 · 每行一个 HTTPS 链接",
                )}
                <textarea
                  className="min-h-9.5 w-full rounded-[6px] bg-background p-[8px_10px] text-control text-foreground [border:1px_solid_var(--line)] focus-visible:[outline:2px_solid_var(--primary)] focus-visible:outline-offset-[2px]"
                  value={links}
                  onChange={(event) => {
                    setLinks(event.target.value);
                    setDirty(true);
                  }}
                  rows={2}
                />
              </label>
              {detail.row.manualReason ? (
                <p>
                  {t("Current decision:", "当前人工理由：")}{" "}
                  {detail.row.manualReason}
                </p>
              ) : null}
              {saveError ? (
                <p
                  role="alert"
                  className="rounded-[8px] p-[12px_14px] text-control wrap-anywhere [background:var(--subtle-surface)] [border:1px_solid_var(--line)]"
                >
                  {saveError === "conflict"
                    ? t(
                        "Another administrator changed this record. Reload and review the new version before saving.",
                        "其他管理员已修改此记录，请重新读取并核对新版本后再保存。",
                      )
                    : t(
                        "Could not save. Use a published official course, a reason of at least 3 characters and valid HTTPS evidence links.",
                        "保存失败。请填写已发布的官方课程、至少 3 个字符的理由及有效的 HTTPS 证据链接。",
                      )}
                </p>
              ) : null}
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  className="max-[700px]:min-h-11"
                  disabled={
                    saving || reason.trim().length < 3 || !target.trim()
                  }
                  onClick={() => void decide("bind", true)}
                >
                  {t("Bind & next", "绑定并处理下一条")}
                </Button>
                <Button
                  className="max-[700px]:min-h-11"
                  variant="outline"
                  disabled={
                    saving || reason.trim().length < 3 || !target.trim()
                  }
                  onClick={() => void decide("bind")}
                >
                  {t("Bind course", "绑定课程")}
                </Button>
                <Button
                  className="max-[700px]:min-h-11"
                  variant="outline"
                  disabled={saving || reason.trim().length < 3}
                  onClick={() => void decide("unbind")}
                >
                  {t("Unbind", "解绑")}
                </Button>
                <Button
                  className="max-[700px]:min-h-11"
                  variant="destructive"
                  disabled={saving || reason.trim().length < 3}
                  onClick={() => void decide("reject")}
                >
                  {t("Reject match", "拒绝匹配")}
                </Button>
                {saveError === "conflict" ? (
                  <Button
                    className="max-[700px]:min-h-11"
                    variant="ghost"
                    onClick={() => void open(detail.row, true)}
                  >
                    {t("Reload record", "重新读取记录")}
                  </Button>
                ) : null}
              </div>
            </section>
            <details>
              <summary className="cursor-pointer text-control font-semibold">
                {t("Resolution evidence", "解析证据")}
              </summary>
              <pre className="max-h-70 overflow-auto rounded-[8px] p-3 text-meta wrap-anywhere whitespace-pre-wrap [border:1px_solid_var(--line)]">
                {JSON.stringify(detail.row.evidence, null, 2)}
              </pre>
            </details>
            <section>
              <h3 className="m-[0_0_10px] text-card-title font-semibold">
                {t("Source review samples", "原始评论样本")}
              </h3>
              {detail.reviews.map((review) => (
                <blockquote
                  className="m-[10px_0] pl-3 text-control [border-left:2px_solid_var(--line)]"
                  key={review.id}
                >
                  <small className="text-meta text-muted-foreground">
                    {review.course} · {review.date ?? "—"} · #{review.id}
                  </small>
                  <p className="m-[6px_0]">{review.comment}</p>
                </blockquote>
              ))}
            </section>
            <details>
              <summary className="cursor-pointer text-control font-semibold">
                {t("Decision audit history", "人工决定审计历史")} (
                {detail.history.length})
              </summary>
              {detail.history.map((entry) => (
                <pre
                  className="max-h-70 overflow-auto rounded-[8px] p-3 text-meta wrap-anywhere whitespace-pre-wrap [border:1px_solid_var(--line)]"
                  key={entry.id}
                >
                  {JSON.stringify(
                    { recordedAt: entry.recorded_at, ...entry.decision },
                    null,
                    2,
                  )}
                </pre>
              ))}
            </details>
          </div>
        ) : null}
      </WorkspaceDialog>
    </>
  );
}

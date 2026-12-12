"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/layout/app-shell";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { PageHeader } from "@/components/ui/page-header";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { Button } from "@/components/ui/button";
import { WorkspacePanel, StateNotice } from "@/components/ui/workspace-panel";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { ChevronRight, MapPin, RefreshCw } from "@/components/ui/icons";
import { useAdminAccess } from "@/hooks/use-admin-access";
import { usePreferences } from "@/hooks/use-preferences";
import {
  statuses,
  type Feedback,
  type FeedbackStatus,
} from "@/lib/feedback/protocol";
import { categoryLabel, statusLabel } from "./labels";
import { MarkPreview } from "./marks";

type Item = {
  id: string;
  status: FeedbackStatus;
  revision: number;
  created_at: string;
  summary: string;
  category: Feedback["category"];
  route: string;
  marks: number;
};
type Page = { items: Item[]; next: string | null };
type Detail = Pick<Item, "id" | "status" | "revision" | "created_at"> & {
  payload: Feedback;
  observed_context: unknown;
};
async function read<T>(params: URLSearchParams, signal: AbortSignal) {
  const response = await fetch("/api/admin/feedback?" + params, {
    cache: "no-store",
    signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
  });
  if (!response.ok) throw new Error();
  return response.json() as Promise<T>;
}

function ReportView({
  id,
  onClose,
  onUpdated,
}: {
  id: string;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const zh = usePreferences().locale === "zh";
  const [detail, setDetail] = useState<Detail | null>(null),
    [busy, setBusy] = useState(false),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void read<Detail>(new URLSearchParams({ id }), controller.signal)
      .then((report) => {
        if (!controller.signal.aborted) setDetail(report);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [id]);
  async function change(status: FeedbackStatus) {
    if (!detail || busy) return;
    setBusy(true);
    try {
      const response = await fetch("/api/admin/feedback", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id, status, revision: detail.revision }),
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw new Error();
      onUpdated();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  const report = detail?.payload;
  const target = report?.target;
  return (
    <WorkspaceDialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
      title={zh ? "反馈详情" : "Report details"}
      description={id}
      closeLabel={zh ? "关闭" : "Close"}
      guard={false}
      detectFormChanges={false}
    >
      {failed ? (
        <StateNotice tone="error">
          {zh
            ? "记录不可用或已更新，请关闭后重新打开。"
            : "Report unavailable or changed. Close and reopen it."}
        </StateNotice>
      ) : !report || !detail ? (
        <StateNotice>{zh ? "加载中…" : "Loading…"}</StateNotice>
      ) : (
        <div
          className="rr-block grid min-w-0 gap-3 text-control wrap-anywhere"
          data-telemetry-private
        >
          <p className="text-meta text-muted-foreground">
            {categoryLabel(report.category, zh)} ·{" "}
            {new Date(detail.created_at).toLocaleString()} · {report.route}
          </p>
          <p className="whitespace-pre-wrap">{report.message}</p>
          {target && (
            <div className="grid gap-1 rounded-md bg-muted p-3">
              <strong>{target.label}</strong>
              <span>
                {target.kind} · {target.id}
              </span>
              {target.kind === "comment" &&
                /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(
                  target.id,
                ) && (
                  <Link
                    className="text-primary underline"
                    href={{
                      pathname: "/admin/community",
                      query: { id: target.id },
                    }}
                  >
                    {zh ? "查看被举报的评价" : "Review reported comment"}
                  </Link>
                )}
            </div>
          )}
          {report.contact && (
            <p>
              <strong>{zh ? "联系方式" : "Contact"}</strong> {report.contact}
            </p>
          )}
          {report.annotations.map((mark, i) => (
            <article
              key={i}
              className="grid min-w-0 gap-2 border-t border-border pt-3"
            >
              <MarkPreview mark={mark} index={i} />
              <p className="whitespace-pre-wrap">{mark.detail}</p>
              <details>
                <summary className="cursor-pointer text-meta text-primary">
                  {zh ? "还原布局快照" : "Inspect layout snapshot"}
                </summary>
                <div className="mt-2 [&_figcaption]:mt-2 [&_figure]:block [&_figure>svg]:h-auto [&_figure>svg]:max-h-[65dvh] [&_figure>svg]:w-full">
                  <MarkPreview mark={mark} index={i} />
                </div>
                <code className="text-meta">
                  {mark.trail} · {mark.box.join(", ")}
                </code>
              </details>
            </article>
          ))}
          {report.diagnostics && (
            <details className="min-w-0">
              <summary className="cursor-pointer text-primary">
                {zh ? "浏览器与错误日志" : "Browser and error logs"}
              </summary>
              <p className="mt-2 text-meta">
                {zh ? "服务端观察值" : "Server observations"}
              </p>
              <pre className="max-h-40 overflow-auto bg-muted p-2 text-meta wrap-anywhere whitespace-pre-wrap">
                {JSON.stringify(detail.observed_context, null, 2)}
              </pre>
              <p className="mt-2 text-meta">
                {zh ? "客户端上报值（未验证）" : "Client report (unverified)"}
              </p>
              <pre className="max-h-80 overflow-auto bg-muted p-2 text-meta wrap-anywhere whitespace-pre-wrap">
                {JSON.stringify(report.diagnostics, null, 2)}
              </pre>
            </details>
          )}
          <div className="flex flex-wrap gap-2 border-t border-border pt-3">
            {statuses.map((status) => (
              <Button
                key={status}
                size="sm"
                variant={detail.status === status ? "default" : "outline"}
                aria-pressed={detail.status === status}
                disabled={busy || status === detail.status}
                onClick={() => void change(status)}
              >
                {statusLabel(status, zh)}
              </Button>
            ))}
          </div>
        </div>
      )}
    </WorkspaceDialog>
  );
}

function Inbox() {
  const zh = usePreferences().locale === "zh";
  const [filter, setFilter] = useState(""),
    [reload, setReload] = useState(0),
    [open, setOpen] = useState("");
  const [page, setPage] = useState<Page | null>(null),
    [error, setError] = useState(false),
    [loading, setLoading] = useState(true);
  const [cursor, setCursor] = useState<string | null>(null);
  const refresh = (before: string | null = null) => {
    setCursor(before);
    setPage(null);
    setError(false);
    setLoading(true);
    setReload((n) => n + 1);
  };
  useEffect(() => {
    const controller = new AbortController(),
      params = new URLSearchParams();
    if (filter) params.set("status", filter);
    if (cursor) params.set("before", cursor);
    void read<Page>(params, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setPage(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [filter, reload, cursor]);
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <ChoiceSelect
          value={filter}
          onValueChange={(value) => {
            setFilter(value);
            refresh();
          }}
          aria-label={zh ? "筛选状态" : "Filter by status"}
        >
          <option value="">{zh ? "所有状态" : "All statuses"}</option>
          {statuses.map((status) => (
            <option key={status} value={status}>
              {statusLabel(status, zh)}
            </option>
          ))}
        </ChoiceSelect>
        <Button variant="outline" onClick={() => refresh()} size="sm">
          <RefreshCw />
          {zh ? "刷新" : "Refresh"}
        </Button>
      </div>
      {error ? (
        <StateNotice tone="error">
          {zh
            ? "无法加载反馈，请刷新重试。"
            : "Reports unavailable. Refresh to retry."}
        </StateNotice>
      ) : loading ? (
        <StateNotice>{zh ? "加载中…" : "Loading…"}</StateNotice>
      ) : !page?.items.length ? (
        <StateNotice>{zh ? "暂无相关反馈" : "No matching reports"}</StateNotice>
      ) : (
        <WorkspacePanel className="divide-y divide-border p-0 sm:p-0">
          {page.items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setOpen(item.id)}
              className="flex w-full min-w-0 items-center gap-3 p-4 text-left text-control hover:bg-muted"
            >
              <span className="grid min-w-0 flex-1 gap-1">
                <span className="flex flex-wrap items-center gap-2 text-meta text-muted-foreground">
                  <strong className="text-primary">
                    {categoryLabel(item.category, zh)}
                  </strong>
                  <span>{statusLabel(item.status, zh)}</span>
                  <span>{new Date(item.created_at).toLocaleString()}</span>
                  <span>{item.route}</span>
                  {item.marks > 0 && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin size={14} />
                      {item.marks}
                    </span>
                  )}
                </span>
                <span className="line-clamp-2 wrap-anywhere">
                  {item.summary}
                </span>
              </span>
              <ChevronRight className="shrink-0" />
            </button>
          ))}
        </WorkspacePanel>
      )}
      <div className="flex justify-between gap-2">
        {cursor && (
          <Button variant="outline" onClick={() => refresh()}>
            {zh ? "回到最新" : "Back to latest"}
          </Button>
        )}
        {page?.next && (
          <Button variant="outline" onClick={() => refresh(page.next)}>
            {zh ? "下一页" : "Next page"}
          </Button>
        )}
      </div>
      {open && (
        <ReportView
          id={open}
          onClose={() => setOpen("")}
          onUpdated={() => {
            setOpen("");
            refresh();
          }}
        />
      )}
    </>
  );
}

export function FeedbackInbox() {
  const { locale } = usePreferences(),
    zh = locale === "zh",
    access = useAdminAccess();
  return (
    <>
      <AppHeader />
      <AppShell width="form" className="rr-block" data-telemetry-private>
        <PageHeader
          title={zh ? "反馈收件箱" : "Feedback inbox"}
          description={zh ? "最近 30 天" : "Last 30 days"}
        />
        {access.loading ? (
          <StateNotice>{zh ? "核验权限中…" : "Checking access…"}</StateNotice>
        ) : access.admin ? (
          <Inbox key={access.accountId ?? "dev"} />
        ) : (
          <StateNotice tone="error">
            {zh ? "需要管理员权限" : "Administrator access required"}
          </StateNotice>
        )}
      </AppShell>
      <AppFooter />
    </>
  );
}

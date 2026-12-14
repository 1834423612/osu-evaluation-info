"use client";
import { publicationFetch } from "../../lib/user-data/publication-fetch.ts";
import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { AppShell } from "@/components/layout/app-shell";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { AdminHeading } from "@/components/admin/admin-tools";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { FeedbackDialog, TopicIcon } from "./topics";
import { FeedbackFlight } from "./flight";
import { Button } from "@/components/ui/button";
import { StateNotice } from "@/components/ui/workspace-panel";
import {
  ChevronRight,
  MapPin,
  RefreshCw,
  Clock3,
  Mail,
  CheckCircle2,
  Circle,
  ArrowLeft,
  ArrowRight,
  Monitor,
  Activity,
  X,
  LoaderCircle,
  ShieldCheck,
} from "@/components/ui/icons";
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
  desktop,
}: {
  desktop: boolean;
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
      const response = await publicationFetch("/api/admin/feedback", {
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

  const content = (
    <>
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
          className="rr-block grid min-w-0 gap-4 text-control wrap-anywhere"
          data-telemetry-private
        >
          <div className="grid gap-1">
            <div className="flex items-center gap-2 text-section-title font-semibold">
              <TopicIcon topic={report.category} />
              {categoryLabel(report.category, zh)}
            </div>
            <p className="flex flex-wrap items-center gap-1.5 text-meta text-muted-foreground">
              <Clock3 size={14} />
              {new Date(detail.created_at).toLocaleString(
                zh ? "zh-CN" : "en-US",
              )}{" "}
              · {report.route}
            </p>
          </div>
          <div className="grid gap-1">
            <span className="text-meta text-muted-foreground">
              {zh ? "更新处理状态" : "Update report status"}
            </span>
            <div
              role="group"
              aria-label={zh ? "处理状态" : "Report status"}
              className="flex w-fit max-w-full flex-nowrap items-center gap-1 border-b border-border"
            >
              {statuses.map((status) => (
                <Button
                  key={status}
                  size="sm"
                  variant="ghost"
                  className="rounded-none border-b-[3px] border-transparent text-muted-foreground hover:bg-muted disabled:opacity-100 aria-pressed:border-[#62428d] aria-pressed:text-[#513779] max-sm:has-[>svg]:px-1.5 max-[365px]:[&>svg]:hidden"
                  aria-pressed={detail.status === status}
                  disabled={busy || status === detail.status}
                  onClick={() => void change(status)}
                >
                  <StatusIcon status={status} />
                  {statusLabel(status, zh)}
                </Button>
              ))}
            </div>
          </div>
          <p className="max-w-[72ch] text-body whitespace-pre-wrap text-[#172b4b]">
            {report.message}
          </p>
          {target && (
            <div className="grid gap-1 border-l-[3px] border-[#1396a3] bg-[#ebf8fa] p-3 text-[#164856]">
              <strong className="font-semibold">{target.label}</strong>
              <span className="text-meta text-[#376071]">
                {target.kind} · {target.id}
              </span>
              {target.kind === "comment" &&
                /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(
                  target.id,
                ) && (
                  <Link
                    className="font-medium text-[#5c3f80] underline"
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
            <p className="flex flex-wrap items-center gap-1.5 text-muted-foreground">
              <Mail size={17} />
              <strong>{zh ? "联系方式" : "Contact"}</strong> {report.contact}
            </p>
          )}
          {report.annotations.map((mark, i) => (
            <article
              key={i}
              className="grid min-w-0 gap-2 border-t border-border pt-4"
            >
              <MarkPreview mark={mark} index={i} />
              <p className="whitespace-pre-wrap">{mark.detail}</p>
              <details>
                <summary className="w-fit cursor-pointer text-control font-medium text-[#564582] underline-offset-4 hover:underline max-sm:py-2">
                  {zh ? "还原布局快照" : "Inspect layout snapshot"}
                </summary>
                <div className="mt-2 [&_figcaption]:mt-2 [&_figure]:block [&_figure>svg]:h-auto [&_figure>svg]:max-h-[65dvh] [&_figure>svg]:w-full [&_figure>svg]:max-w-none">
                  <MarkPreview mark={mark} index={i} technical />
                </div>
                <code className="text-meta">
                  {mark.trail} · {mark.box.join(", ")}
                </code>
              </details>
            </article>
          ))}
          {report.diagnostics && (
            <details className="min-w-0">
              <summary className="cursor-pointer border-y border-border py-3 font-medium text-[#564582]">
                <Activity className="mr-2 inline" size={16} />
                {zh ? "浏览器与错误日志" : "Browser and error logs"}
              </summary>
              <p className="mt-2 text-meta">
                {zh ? "服务端观察值" : "Server observations"}
              </p>
              <pre className="max-h-40 overflow-auto bg-[#282331] p-3 text-meta wrap-anywhere whitespace-pre-wrap text-[#c4f0fb]">
                {JSON.stringify(detail.observed_context, null, 2)}
              </pre>
              <p className="mt-2 text-meta">
                {zh ? "客户端上报值（未验证）" : "Client report (unverified)"}
              </p>
              <pre className="max-h-80 overflow-auto bg-[#282331] p-3 text-meta wrap-anywhere whitespace-pre-wrap text-[#c4f0fb]">
                {JSON.stringify(report.diagnostics, null, 2)}
              </pre>
            </details>
          )}
        </div>
      )}
    </>
  );
  if (desktop)
    return (
      <section
        aria-label={zh ? "反馈详情" : "Report details"}
        className="min-w-0 px-6 py-4"
      >
        <header className="mb-4 flex items-center justify-between gap-2 border-b border-border pb-3 text-meta text-muted-foreground">
          <span className="wrap-anywhere tabular-nums">
            {zh ? "编号" : "Reference"} · {id}
          </span>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            disabled={busy}
            aria-label={zh ? "关闭" : "Close"}
            className="hover:bg-muted hover:text-foreground"
            onClick={onClose}
          >
            <X />
          </Button>
        </header>
        {content}
      </section>
    );
  return (
    <FeedbackDialog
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
      {content}
    </FeedbackDialog>
  );
}
function watchDesktop(change: () => void) {
  const mq = matchMedia("(min-width: 1024px)");
  mq.addEventListener("change", change);
  return () => mq.removeEventListener("change", change);
}
function StatusIcon({ status }: { status: FeedbackStatus }) {
  return status === "new" ? (
    <Circle size={14} className="fill-current" />
  ) : status === "reviewing" ? (
    <Clock3 size={15} />
  ) : (
    <CheckCircle2 size={15} />
  );
}
function Inbox() {
  const zh = usePreferences().locale === "zh";
  const desktop = useSyncExternalStore(
    watchDesktop,
    () => matchMedia("(min-width: 1024px)").matches,
    () => false,
  );
  const [filter, setFilter] = useState(""),
    [reload, setReload] = useState(0),
    [open, setOpen] = useState("");
  const [page, setPage] = useState<Page | null>(null),
    [error, setError] = useState(false),
    [loading, setLoading] = useState(true);
  const [cursor, setCursor] = useState<string | null>(null);
  const refresh = (before: string | null = null) => {
    setOpen("");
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
    <div className="min-w-0 border-b border-border">
      <div className="flex flex-wrap items-stretch justify-between border-b border-border">
        <RadioGroup
          value={filter || "all"}
          onValueChange={(value) => {
            setFilter(value === "all" ? "" : value);
            refresh();
          }}
          aria-label={zh ? "筛选状态" : "Filter by status"}
          className="flex min-w-0 flex-1 flex-wrap gap-0"
        >
          {(["all", ...statuses] as const).map((status) => (
            <RadioGroupItem
              value={status}
              key={status}
              className="inline-flex aspect-auto h-auto min-h-11 w-auto items-center justify-center gap-1.5 rounded-none border-0 border-b-[3px] border-b-transparent px-2 text-meta text-muted-foreground shadow-none hover:bg-muted focus-visible:ring-inset data-[state=checked]:border-b-[#634580] data-[state=checked]:font-semibold data-[state=checked]:text-[#533b7d] max-sm:flex-auto max-sm:px-1 sm:mr-3 sm:gap-2 sm:text-control"
            >
              {status !== "all" && (
                <span className="hidden sm:block">
                  <StatusIcon status={status} />
                </span>
              )}
              {status === "all"
                ? zh
                  ? "全部"
                  : "All"
                : statusLabel(status, zh)}
            </RadioGroupItem>
          ))}
        </RadioGroup>
        <Button
          type="button"
          variant="ghost"
          aria-label={zh ? "刷新" : "Refresh"}
          className="h-auto min-h-10 min-w-10 px-2 text-muted-foreground hover:bg-muted"
          onClick={() => refresh()}
        >
          <RefreshCw
            className={loading ? "motion-safe:animate-spin" : undefined}
          />
          <span className="hidden sm:inline">{zh ? "刷新" : "Refresh"}</span>
        </Button>
      </div>
      {error ? (
        <StateNotice tone="error">
          {zh
            ? "无法加载反馈，请刷新重试。"
            : "Reports unavailable. Refresh to retry."}
        </StateNotice>
      ) : loading || !page?.items.length ? (
        <div
          role="status"
          className="grid min-h-64 place-content-center justify-items-center gap-3 text-muted-foreground"
        >
          {loading ? (
            <LoaderCircle className="motion-safe:animate-spin" />
          ) : (
            <CheckCircle2 className="text-teal-600" size={36} />
          )}
          {loading
            ? zh
              ? "加载中…"
              : "Loading…"
            : zh
              ? "暂无相关反馈"
              : "No matching reports"}
        </div>
      ) : (
        <div className="grid min-w-0 lg:min-h-[480px] lg:grid-cols-[minmax(340px,37%)_minmax(0,1fr)]">
          <div className="min-w-0 lg:max-h-[calc(100dvh-16rem)] lg:min-h-120 lg:[scrollbar-width:thin] lg:overflow-y-auto lg:border-r lg:border-border">
            {page.items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setOpen(item.id)}
                aria-pressed={open === item.id}
                className="group grid w-full min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-3 border-b border-l-[3px] border-b-border border-l-transparent py-3.5 pr-3 pl-2 text-left text-control hover:bg-muted focus-visible:-outline-offset-2 aria-pressed:border-l-[#6b498f] aria-pressed:bg-[#f0ebf5] lg:pl-4"
              >
                <span className="pt-0.5">
                  <TopicIcon topic={item.category} size={18} />
                </span>
                <span className="grid min-w-0 gap-1.5">
                  <span className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                    <strong className="font-semibold">
                      {categoryLabel(item.category, zh)}
                    </strong>
                    <time
                      dateTime={item.created_at}
                      className="text-meta text-muted-foreground tabular-nums"
                    >
                      {new Date(item.created_at).toLocaleString(
                        zh ? "zh-CN" : "en-US",
                        {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        },
                      )}
                    </time>
                  </span>
                  <span className="line-clamp-2 wrap-anywhere text-muted-foreground">
                    {item.summary}
                  </span>
                  <span className="flex flex-wrap items-center gap-2 text-meta text-muted-foreground">
                    <span
                      className={
                        item.status === "new"
                          ? "inline-flex items-center gap-1 text-[#564582]"
                          : item.status === "reviewing"
                            ? "inline-flex items-center gap-1 text-[#92500f]"
                            : "inline-flex items-center gap-1 text-teal-700"
                      }
                    >
                      <StatusIcon status={item.status} />
                      {statusLabel(item.status, zh)}
                    </span>
                    <span className="max-w-32 truncate">{item.route}</span>
                    {item.marks > 0 && (
                      <span className="inline-flex items-center gap-1 text-[#046c82]">
                        <MapPin size={13} />
                        {item.marks}
                      </span>
                    )}
                    <ChevronRight
                      className="ml-auto text-slate-400 group-hover:text-[#634580]"
                      size={16}
                    />
                  </span>
                </span>
              </button>
            ))}
            {(cursor || page.next) && (
              <div className="flex flex-wrap justify-between gap-1 p-2">
                {cursor && (
                  <Button variant="ghost" size="sm" onClick={() => refresh()}>
                    <ArrowLeft />
                    {zh ? "回到最新" : "Back to latest"}
                  </Button>
                )}
                {page.next && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="ml-auto"
                    onClick={() => refresh(page.next)}
                  >
                    {zh ? "下一页" : "Next page"}
                    <ArrowRight />
                  </Button>
                )}
              </div>
            )}
          </div>
          {open ? (
            <div
              key={open}
              className="min-w-0 lg:max-h-[calc(100dvh-16rem)] lg:min-h-120 lg:[scrollbar-width:thin] lg:overflow-y-auto lg:bg-card"
            >
              <ReportView
                id={open}
                desktop={desktop}
                onClose={() => setOpen("")}
                onUpdated={() => refresh()}
              />
            </div>
          ) : (
            <div className="hidden min-w-0 place-content-center justify-items-center p-5 lg:grid">
              <FeedbackFlight className="w-56 max-w-full" />
              <p className="flex items-center gap-2 text-control text-muted-foreground">
                <Monitor size={17} />
                {zh ? "选择一条反馈查看详情" : "Select a report to review"}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
export function FeedbackInbox() {
  const { locale } = usePreferences(),
    zh = locale === "zh",
    access = useAdminAccess();
  return (
    <>
      <AppHeader />
      <AppShell className="rr-block max-w-[1360px]" data-telemetry-private>
        <AdminHeading
          section="feedback"
          title={zh ? "反馈收件箱" : "Feedback inbox"}
          description={
            <span className="inline-flex items-center gap-1.5 text-meta text-muted-foreground">
              <ShieldCheck size={15} />{" "}
              {zh ? "仅管理员可见 · 最近 30 天" : "Admins only · Last 30 days"}
            </span>
          }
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

"use client";
import { ReportDetail } from "./report-detail";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  RefreshCw,
  Download,
  LockKeyhole,
} from "@/components/ui/icons";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { Button } from "@/components/ui/button";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { EmptyResult } from "@/components/brand/empty-result";
import { usePreferences } from "@/hooks/use-preferences";
import { useAdminAccess } from "@/hooks/use-admin-access";
import { text } from "@/lib/i18n";
import { sharingDate } from "@/lib/saved/share-links";
type Context = {
  id: string;
  user_agent: string;
  accept_language: string;
  language: string;
  languages: string[];
  time_zone: string;
  viewport: string;
  ip: string | null;
  network_source: string;
  browser_context?: Record<string, unknown>;
  network_location?: {
    city?: string;
    region?: string;
    country?: string;
  } | null;
  umami_id?: string | null;
  account_id?: string | null;
  created_at: string;
  environment: string;
};
type Overview = {
  asOf: string;
  totals: {
    type: string;
    count: string;
  }[];
  searches: {
    query: string;
    submissions: string;
  }[];
  outcomes: {
    status: string;
    count: string;
  }[];
  paths: {
    path: string;
    views: string;
  }[];
  contexts: Context[];
  contextsNext?: string | null;
  latency?: {
    bucket: string;
    count: string;
  }[];
  pageLinks: {
    links: string;
    previews: string;
    opens: string;
  };
};
type Reports = {
  items: {
    id: string;
    captured_at: string;
    readings: number;
    summary?: Record<string, unknown>;
    created_at: string;
  }[];
  next: string | null;
};
const metrics: Record<string, [string, string]> = {
  page_view: ["Page views", "页面访问"],
  search: ["Searches", "搜索"],
  search_result: ["Search responses", "搜索响应"],
  course_open: ["Course opens", "课程查看"],
  favorite_add: ["Saved", "收藏添加"],
  favorite_remove: ["Removed", "收藏移除"],
};
function download(data: unknown) {
  const url = URL.createObjectURL(
      new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
    ),
    a = document.createElement("a");
  a.href = url;
  a.download = "course-atlas-statistics.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function json<T>(path: string, signal?: AbortSignal): Promise<T> {
  const r = await fetch(path, { signal, cache: "no-store" });
  if (!r.ok) throw Error(r.status === 403 ? "forbidden" : "unavailable");
  return r.json();
}
export function StatisticsPage() {
  const { locale } = usePreferences(),
    zh = locale === "zh",
    access = useAdminAccess();
  const [days, setDays] = useState("7"),
    [environment, setEnvironment] = useState(
      process.env.NODE_ENV === "production" ? "production" : "development",
    ),
    [retry, setRetry] = useState(0),
    [data, setData] = useState<Overview | null>(null),
    [reports, setReports] = useState<Reports | null>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [detail, setDetail] = useState<unknown>(null),
    [reportLoading, setReportLoading] = useState(false),
    [contextLoading, setContextLoading] = useState(false),
    [contextPages, setContextPages] = useState<
      {
        contexts: Context[];
        contextsNext?: string | null;
      }[]
    >([]),
    [reportPages, setReportPages] = useState<Reports[]>([]);
  useEffect(() => {
    if (!access.admin) return;
    const c = new AbortController();
    void Promise.all([
      json<Overview>(
        "/api/admin/analytics?" + new URLSearchParams({ days, environment }),
        c.signal,
      ),
      json<Reports>("/api/admin/diagnostics", c.signal),
    ])
      .then(([overview, reports]) => {
        if (!c.signal.aborted) {
          setData(overview);
          setReports(reports);
          setContextPages([]);
          setReportPages([]);
        }
      })
      .catch((e) => {
        if (!c.signal.aborted)
          setError(e instanceof Error ? e.message : "unavailable");
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [access.admin, days, environment, retry]);
  async function moreReports() {
    if (!reports?.next) return;
    setReportLoading(true);
    try {
      const page = await json<Reports>(
        "/api/admin/diagnostics?before=" + encodeURIComponent(reports.next),
      );
      setReportPages((old) => [...old, reports]);
      setReports(page);
    } catch {
      setError("unavailable");
    } finally {
      setReportLoading(false);
    }
  }
  async function moreContexts() {
    if (!data?.contextsNext) return;
    setContextLoading(true);
    try {
      const page = await json<{
        items: Context[];
        next: string | null;
      }>(
        "/api/admin/analytics/contexts?" +
          new URLSearchParams({ environment, before: data.contextsNext }),
      );
      setContextPages((old) => [
        ...old,
        { contexts: data.contexts, contextsNext: data.contextsNext },
      ]);
      setData((old) =>
        old ? { ...old, contexts: page.items, contextsNext: page.next } : old,
      );
    } catch {
      setError("unavailable");
    } finally {
      setContextLoading(false);
    }
  }
  async function openReport(id: string) {
    setReportLoading(true);
    try {
      setDetail(
        await json(
          "/api/admin/diagnostics/detail?id=" + encodeURIComponent(id),
        ),
      );
    } catch {
      setError("unavailable");
    } finally {
      setReportLoading(false);
    }
  }
  const empty = (label: string) => (
    <EmptyResult layout="stack" size={48}>
      {label}
    </EmptyResult>
  );
  return (
    <>
      <AppHeader active="diagnostics" />
      <main
        id="main-content"
        tabIndex={-1}
        className="saved-shell explorer-shell page-shell mx-auto w-full max-w-[1480px] flex-1 px-8 pt-9 pb-16 max-sm:px-4 max-sm:pt-6"
      >
        <div className="page-header mb-7 flex flex-wrap items-start justify-between gap-5">
          <div>
            <h1 className="m-0 text-page-title font-semibold">
              <BarChart3 size={22} />
              {text(locale, "Site statistics", "网站统计")}
            </h1>
            <p>
              {text(
                locale,
                "First-party events and submitted diagnostics",
                "本站事件与主动提交的诊断报告",
              )}
            </p>
          </div>
          <a
            className="text-control leading-[1.65] text-muted-foreground"
            href="/diagnostics"
          >
            {text(locale, "Browser diagnostics", "浏览器诊断")}
          </a>
        </div>
        {!access.admin ? (
          <section className="mb-4 w-full min-w-0 rounded-[18px] bg-card p-6 [border:1px_solid_var(--line)] [&_h2]:m-[0_0_12px] [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2 [&_h2]:text-section-title [&_h2]:font-semibold [@media_(max-width:_600px)]:p-3.5">
            <h2>
              <LockKeyhole size={18} />
              {text(locale, "Administrator access", "管理端访问")}
            </h2>
            <p className="text-control leading-[1.65] text-muted-foreground">
              {text(
                locale,
                "Sign in with a verified administrator account.",
                "请使用已验证的管理员账号登录。",
              )}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button asChild variant="outline">
                <Link href="/account">{text(locale, "Account", "账号")}</Link>
              </Button>
              <Button
                variant="ghost"
                disabled={access.loading}
                onClick={access.refresh}
              >
                {text(locale, "Check access", "检查权限")}
              </Button>
            </div>
          </section>
        ) : (
          <>
            <section className="mb-4 w-full min-w-0 rounded-[18px] bg-card p-6 [border:1px_solid_var(--line)] [&_h2]:m-[0_0_12px] [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2 [&_h2]:text-section-title [&_h2]:font-semibold [@media_(max-width:_600px)]:p-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <label className="grid min-w-27.5 gap-[5px] text-meta">
                  {text(locale, "Period", "时间范围")}
                  <ChoiceSelect
                    value={days}
                    onValueChange={(value) => {
                      setDays(value);
                      setLoading(true);
                      setError("");
                      setData(null);
                    }}
                  >
                    {[1, 7, 30, 90].map((n) => (
                      <option key={n} value={n}>
                        {text(
                          locale,
                          `${n} ${n === 1 ? "day" : "days"}`,
                          `${n} 天`,
                        )}
                      </option>
                    ))}
                  </ChoiceSelect>
                </label>
                <label className="grid min-w-27.5 gap-[5px] text-meta">
                  {text(locale, "Environment", "环境")}
                  <ChoiceSelect
                    value={environment}
                    onValueChange={(value) => {
                      setEnvironment(value);
                      setLoading(true);
                      setError("");
                      setData(null);
                    }}
                  >
                    {["production", "staging", "development", "all"].map(
                      (value) => (
                        <option key={value} value={value}>
                          {zh
                            ? (
                                {
                                  production: "生产",
                                  staging: "预发布",
                                  development: "开发",
                                  all: "全部",
                                } as Record<string, string>
                              )[value]
                            : value}
                        </option>
                      ),
                    )}
                  </ChoiceSelect>
                </label>
                <Button
                  variant="outline"
                  disabled={loading}
                  onClick={() => {
                    setLoading(true);
                    setError("");
                    setRetry((n) => n + 1);
                  }}
                >
                  <RefreshCw size={14} />
                  {text(locale, "Refresh", "刷新")}
                </Button>
                <Button
                  variant="ghost"
                  disabled={!data || loading}
                  onClick={() => download({ overview: data, reports })}
                >
                  <Download size={14} />
                  {text(locale, "Export view", "导出当前结果")}
                </Button>
              </div>
              {data ? (
                <p className="text-control leading-[1.65] text-muted-foreground">
                  {sharingDate(data.asOf, locale)} ·{" "}
                  {text(locale, "Daily totals use UTC.", "按 UTC 日期汇总。")}
                </p>
              ) : null}
            </section>
            {error ? (
              <p
                className="rounded-[8px] p-[12px_14px] text-control wrap-anywhere [background:var(--subtle-surface)] [border:1px_solid_var(--line)]"
                role="status"
              >
                {text(
                  locale,
                  error === "forbidden"
                    ? "Administrator access changed. Check your account permissions."
                    : "Statistics are unavailable. Check migrations and database access.",
                  error === "forbidden"
                    ? "管理权限已变更，请检查账号权限。"
                    : "统计暂不可用，请检查数据库迁移和连接。",
                )}
              </p>
            ) : loading && !data ? (
              <p role="status">{text(locale, "Loading…", "正在读取…")}</p>
            ) : null}
            {data ? (
              <>
                <div className="mb-4 grid grid-cols-[repeat(6,_minmax(0,_1fr))] gap-2.5 [&_>_div]:grid [&_>_div]:gap-[7px] [&_>_div]:rounded-[10px] [&_>_div]:bg-card [&_>_div]:p-3.5 [&_>_div]:[border:1px_solid_var(--line)] [&_small]:text-meta [&_small]:text-muted-foreground [&_strong]:text-section-title [&_strong]:tabular-nums [@media_(max-width:_720px)]:grid-cols-[repeat(3,_minmax(0,_1fr))] [@media_(max-width:_720px)]:[&_strong]:text-section-title">
                  {Object.entries(metrics).map(([type, label]) => (
                    <div key={type}>
                      <small>{label[zh ? 1 : 0]}</small>
                      <strong>
                        {Number(
                          data.totals.find((r) => r.type === type)?.count ?? 0,
                        ).toLocaleString(locale)}
                      </strong>
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-[1fr_1fr] items-start gap-4 [&_>_section]:min-w-0 [@media_(max-width:_720px)]:grid-cols-[1fr] [@media_(max-width:_720px)]:gap-0">
                  <section className="mb-4 w-full min-w-0 rounded-[18px] bg-card p-6 [border:1px_solid_var(--line)] [&_h2]:m-[0_0_12px] [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2 [&_h2]:text-section-title [&_h2]:font-semibold [@media_(max-width:_600px)]:p-3.5">
                    <h2>{text(locale, "Search terms", "搜索词")}</h2>
                    {!data.searches.length ? (
                      empty(text(locale, "No searches", "暂无搜索"))
                    ) : (
                      <ol className="m-0 max-h-80 overflow-auto [overscroll-behavior:contain] p-0 [list-style:none] [&_code]:[word-break:break-all] [&_li]:flex [&_li]:items-start [&_li]:justify-between [&_li]:gap-3 [&_li]:p-[9px_0] [&_li]:text-meta [&_li]:wrap-anywhere [&_li]:[border-top:1px_solid_var(--line)] [&_strong]:[flex:none] [&_strong]:tabular-nums">
                        {data.searches.map((row) => (
                          <li key={row.query}>
                            <span>{row.query}</span>
                            <strong>
                              {Number(row.submissions).toLocaleString(locale)}
                            </strong>
                          </li>
                        ))}
                      </ol>
                    )}
                  </section>
                  <section className="mb-4 w-full min-w-0 rounded-[18px] bg-card p-6 [border:1px_solid_var(--line)] [&_h2]:m-[0_0_12px] [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2 [&_h2]:text-section-title [&_h2]:font-semibold [@media_(max-width:_600px)]:p-3.5">
                    <h2>{text(locale, "Search results", "搜索结果")}</h2>
                    {!data.outcomes.length ? (
                      empty(text(locale, "No results logged", "暂无结果统计"))
                    ) : (
                      <dl className="grid gap-0 text-meta [&_>_div]:grid [&_>_div]:grid-cols-[minmax(100px,_1fr)_minmax(0,_2fr)] [&_>_div]:gap-3 [&_>_div]:p-[9px_0] [&_>_div]:wrap-anywhere [&_>_div]:[border-top:1px_solid_var(--line)] [&_dd]:m-0 [&_dt]:text-muted-foreground [@media_(max-width:_720px)]:[&_>_div]:grid-cols-[1fr] [@media_(max-width:_720px)]:[&_>_div]:gap-[5px]">
                        {data.outcomes.map((row) => (
                          <div key={row.status}>
                            <dt>
                              {zh
                                ? ((
                                    {
                                      matches: "有结果",
                                      no_matches: "无匹配",
                                      error: "请求错误",
                                      cancelled: "已取消",
                                    } as Record<string, string>
                                  )[row.status] ?? row.status)
                                : row.status}
                            </dt>
                            <dd>{Number(row.count).toLocaleString(locale)}</dd>
                          </div>
                        ))}
                      </dl>
                    )}
                    <details className="mt-4 text-meta [&_summary]:cursor-pointer [&_summary]:text-muted-foreground">
                      <summary>
                        {text(locale, "Search latency", "搜索耗时")}
                      </summary>
                      <dl className="grid gap-0 text-meta [&_>_div]:grid [&_>_div]:grid-cols-[minmax(100px,_1fr)_minmax(0,_2fr)] [&_>_div]:gap-3 [&_>_div]:p-[9px_0] [&_>_div]:wrap-anywhere [&_>_div]:[border-top:1px_solid_var(--line)] [&_dd]:m-0 [&_dt]:text-muted-foreground [@media_(max-width:_720px)]:[&_>_div]:grid-cols-[1fr] [@media_(max-width:_720px)]:[&_>_div]:gap-[5px]">
                        {(data.latency ?? []).map((row) => (
                          <div key={row.bucket}>
                            <dt>
                              {(
                                {
                                  under250: "< 250 ms",
                                  under1000: "250–999 ms",
                                  under3000: "1–3 s",
                                  under10000: "3–10 s",
                                  over10000: "≥ 10 s",
                                } as Record<string, string>
                              )[row.bucket] ?? row.bucket}
                            </dt>
                            <dd>{Number(row.count).toLocaleString(locale)}</dd>
                          </div>
                        ))}
                      </dl>
                    </details>
                    <h2 className="mt-6!">
                      {text(
                        locale,
                        "Attributed links · all time",
                        "分享链接 · 累计",
                      )}
                    </h2>
                    <dl className="grid gap-0 text-meta [&_>_div]:grid [&_>_div]:grid-cols-[minmax(100px,_1fr)_minmax(0,_2fr)] [&_>_div]:gap-3 [&_>_div]:p-[9px_0] [&_>_div]:wrap-anywhere [&_>_div]:[border-top:1px_solid_var(--line)] [&_dd]:m-0 [&_dt]:text-muted-foreground [@media_(max-width:_720px)]:[&_>_div]:grid-cols-[1fr] [@media_(max-width:_720px)]:[&_>_div]:gap-[5px]">
                      {["links", "previews", "opens"].map((key) => (
                        <div key={key}>
                          <dt>
                            {text(
                              locale,
                              key,
                              (
                                {
                                  links: "链接",
                                  previews: "预览",
                                  opens: "打开",
                                } as Record<string, string>
                              )[key],
                            )}
                          </dt>
                          <dd>
                            {Number(
                              data.pageLinks[
                                key as keyof Overview["pageLinks"]
                              ],
                            ).toLocaleString(locale)}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                </div>
                <section className="mb-4 w-full min-w-0 rounded-[18px] bg-card p-6 [border:1px_solid_var(--line)] [&_h2]:m-[0_0_12px] [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2 [&_h2]:text-section-title [&_h2]:font-semibold [@media_(max-width:_600px)]:p-3.5">
                  <h2>{text(locale, "Pages", "页面")}</h2>
                  {!data.paths.length ? (
                    empty(text(locale, "No page views", "暂无访问"))
                  ) : (
                    <ol className="m-0 max-h-80 overflow-auto [overscroll-behavior:contain] p-0 [list-style:none] [&_code]:[word-break:break-all] [&_li]:flex [&_li]:items-start [&_li]:justify-between [&_li]:gap-3 [&_li]:p-[9px_0] [&_li]:text-meta [&_li]:wrap-anywhere [&_li]:[border-top:1px_solid_var(--line)] [&_strong]:[flex:none] [&_strong]:tabular-nums">
                      {data.paths.map((row) => (
                        <li key={row.path}>
                          <code>{row.path}</code>
                          <strong>
                            {Number(row.views).toLocaleString(locale)}
                          </strong>
                        </li>
                      ))}
                    </ol>
                  )}
                </section>
                <section className="mb-4 w-full min-w-0 rounded-[18px] bg-card p-6 [border:1px_solid_var(--line)] [&_h2]:m-[0_0_12px] [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2 [&_h2]:text-section-title [&_h2]:font-semibold [@media_(max-width:_600px)]:p-3.5">
                  <div className="mb-3 flex items-center justify-between gap-3 [&_h2]:m-0">
                    <h2>{text(locale, "Request context", "请求信息")}</h2>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={!contextPages.length || contextLoading}
                        onClick={() => {
                          const previous = contextPages.at(-1);
                          if (previous) {
                            setData((old) =>
                              old ? { ...old, ...previous } : old,
                            );
                            setContextPages((old) => old.slice(0, -1));
                          }
                        }}
                      >
                        {text(locale, "Previous", "上一页")}
                      </Button>
                      <span className="text-control leading-[1.65] text-muted-foreground">
                        {contextPages.length + 1}
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={contextLoading || !data.contextsNext}
                        onClick={() => void moreContexts()}
                      >
                        {text(locale, "Older sessions", "更早会话")}
                      </Button>
                    </div>
                  </div>
                  <p className="text-control leading-[1.65] text-muted-foreground">
                    {text(
                      locale,
                      "100 sessions per page, within 7 days. Network sources distinguish trusted ingress and browser-reported public IP.",
                      "最近 7 天的会话，每页 100 条。网络来源区分可信入口与浏览器上报公网 IP。",
                    )}
                  </p>
                  {!data.contexts.length ? (
                    empty(text(locale, "No request context", "暂无请求信息"))
                  ) : (
                    <div className="max-h-110 overflow-auto [overscroll-behavior:contain] rounded-[10px] p-[0_13px] [border:1px_solid_var(--line)] [&_>_details]:p-[11px_0] [&_>_details]:[border-top:1px_solid_var(--line)] [&_summary]:flex [&_summary]:cursor-pointer [&_summary]:flex-wrap [&_summary]:justify-between [&_summary]:gap-3 [&_summary]:text-meta [&_summary_>_span:last-child]:text-muted-foreground">
                      {data.contexts.map((row) => (
                        <details key={row.id}>
                          <summary>
                            <span>{sharingDate(row.created_at, locale)}</span>
                            <span>
                              {row.ip ?? row.language} ·{" "}
                              {String(
                                row.browser_context?.model ||
                                  row.browser_context?.platform ||
                                  row.time_zone,
                              )}
                            </span>
                          </summary>
                          <dl className="grid gap-0 text-meta [&_>_div]:grid [&_>_div]:grid-cols-[minmax(100px,_1fr)_minmax(0,_2fr)] [&_>_div]:gap-3 [&_>_div]:p-[9px_0] [&_>_div]:wrap-anywhere [&_>_div]:[border-top:1px_solid_var(--line)] [&_dd]:m-0 [&_dt]:text-muted-foreground [@media_(max-width:_720px)]:[&_>_div]:grid-cols-[1fr] [@media_(max-width:_720px)]:[&_>_div]:gap-[5px]">
                            {[
                              [
                                "IP",
                                row.ip ??
                                  text(locale, "Not available", "未获取"),
                              ],
                              [
                                text(locale, "IP source", "IP 来源"),
                                row.network_source,
                              ],
                              [
                                text(locale, "Network location", "网络归属地"),
                                [
                                  row.network_location?.city,
                                  row.network_location?.region,
                                  row.network_location?.country,
                                ]
                                  .filter(Boolean)
                                  .join(" · ") ||
                                  text(locale, "Unavailable", "未获取"),
                              ],
                              ["Umami ID", row.umami_id ?? "—"],
                              [
                                text(locale, "Account", "账号"),
                                row.account_id ?? "—",
                              ],
                              [
                                text(locale, "Browser context", "浏览器上下文"),
                                JSON.stringify(row.browser_context ?? {}),
                              ],
                              ["User-Agent", row.user_agent],
                              ["Accept-Language", row.accept_language],
                              [
                                text(locale, "Browser languages", "浏览器语言"),
                                row.languages.join(", "),
                              ],
                              [text(locale, "Viewport", "视口"), row.viewport],
                              [
                                text(locale, "Environment", "环境"),
                                row.environment,
                              ],
                            ].map(([key, value]) => (
                              <div key={key}>
                                <dt>{key}</dt>
                                <dd>{value}</dd>
                              </div>
                            ))}
                          </dl>
                        </details>
                      ))}
                    </div>
                  )}
                </section>
              </>
            ) : null}
            <section className="mb-4 w-full min-w-0 rounded-[18px] bg-card p-6 [border:1px_solid_var(--line)] [&_h2]:m-[0_0_12px] [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2 [&_h2]:text-section-title [&_h2]:font-semibold [@media_(max-width:_600px)]:p-3.5">
              <div className="mb-3 flex items-center justify-between gap-3 [&_h2]:m-0">
                <h2>{text(locale, "Diagnostic reports", "诊断报告")}</h2>
                <small className="text-control leading-[1.65] text-muted-foreground">
                  {text(locale, "7-day retention", "保留 7 天")}
                </small>
              </div>
              <p className="text-control leading-[1.65] text-muted-foreground">
                {text(
                  locale,
                  "Client values are unverified. Server-observed fields appear separately in each report.",
                  "客户端数据未经验证；每份报告单独列出服务器观察值。",
                )}
              </p>
              {!reports?.items.length ? (
                empty(text(locale, "No submitted reports", "暂无提交报告"))
              ) : (
                <ul className="m-0 max-h-110 overflow-auto [overscroll-behavior:contain] rounded-[10px] p-0 [border:1px_solid_var(--line)] [list-style:none] [&_button]:flex [&_button]:w-full [&_button]:cursor-pointer [&_button]:justify-between [&_button]:gap-3 [&_button]:p-[13px] [&_button]:text-left [&_button]:text-meta [&_button]:[border-top:1px_solid_var(--line)] [&_button_>_span]:min-w-0 [&_button_>_span_>_small]:[display:inline-block] [&_button_>_span_>_small]:text-meta [&_button_>_span_>_strong]:mr-2 [&_button_>_span_>_strong]:[display:inline-block] [&_button_>_span_>_strong]:[font-family:monospace] [&_button_>_span_>_strong]:text-primary [&_small]:text-muted-foreground">
                  {reports.items.map((row) => (
                    <li key={row.id}>
                      <button
                        disabled={reportLoading}
                        onClick={() => void openReport(row.id)}
                      >
                        <span>
                          <strong>{row.id.slice(0, 8)}</strong>
                          <small>{sharingDate(row.created_at, locale)}</small>
                          <span className="mt-[7px] flex flex-wrap gap-[5px] [&_>_span]:max-w-57.5 [&_>_span]:overflow-hidden [&_>_span]:rounded-[5px] [&_>_span]:p-[2px_5px] [&_>_span]:text-meta [&_>_span]:text-ellipsis [&_>_span]:whitespace-nowrap [&_>_span]:text-muted-foreground [&_>_span]:[border:1px_solid_var(--line)]">
                            {Object.entries(row.summary ?? {})
                              .filter(([key]) =>
                                ["os", "browser", "ip", "tz"].includes(key),
                              )
                              .map(([key, value]) => (
                                <span key={key}>
                                  {typeof value === "string"
                                    ? value
                                    : JSON.stringify(value).slice(0, 90)}
                                </span>
                              ))}
                          </span>
                        </span>
                        <small>
                          {row.readings} {text(locale, "readings", "项数据")}
                        </small>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-3.5 flex flex-wrap items-center gap-2">
                <Button
                  variant="ghost"
                  disabled={!reportPages.length || reportLoading}
                  onClick={() => {
                    const previous = reportPages.at(-1);
                    if (previous) {
                      setReports(previous);
                      setReportPages((old) => old.slice(0, -1));
                    }
                  }}
                >
                  {text(locale, "Previous", "上一页")}
                </Button>
                <span className="text-control leading-[1.65] text-muted-foreground">
                  {reportPages.length + 1}
                </span>
                {reports?.next ? (
                  <Button
                    disabled={reportLoading}
                    variant="outline"
                    onClick={() => void moreReports()}
                  >
                    {text(locale, "Older reports", "更早报告")}
                  </Button>
                ) : null}
              </div>
            </section>
          </>
        )}
        <WorkspaceDialog
          open={detail !== null && access.admin}
          onOpenChange={(open) => {
            if (!open) setDetail(null);
          }}
          title={text(locale, "Diagnostic report", "诊断报告")}
          description={text(
            locale,
            "Submitted values and independent request observations.",
            "主动提交的数据及独立的请求观察值。",
          )}
          closeLabel={text(locale, "Close", "关闭")}
        >
          <ReportDetail detail={detail} locale={locale} />
          <Button variant="outline" onClick={() => download(detail)}>
            <Download size={14} />
            {text(locale, "Download JSON", "下载 JSON")}
          </Button>
        </WorkspaceDialog>
      </main>
      <AppFooter />
    </>
  );
}

"use client";
import { PublicationNotice } from "@/components/user-data/publication-notice";
import { publicationFetch } from "../../lib/user-data/publication-fetch.ts";
import { PageHeader } from "@/components/ui/page-header";
import { StateNotice } from "@/components/ui/workspace-panel";
import { AppShell } from "@/components/layout/app-shell";

import { useAdminAccess } from "@/hooks/use-admin-access";
import { ProbeMonitor } from "./probe-monitor";
import { createLocalTextIndex } from "@/lib/search/local-text";
import { SearchField } from "@/components/ui/search-field";
import { browserUuid } from "@/lib/uuid";
import { useEffect, useRef, useState } from "react";
import { Iconify } from "@/components/ui/icons";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { Button } from "@/components/ui/button";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { EmptyResult } from "@/components/brand/empty-result";
import { usePreferences } from "@/hooks/use-preferences";
import { text } from "@/lib/i18n";
import {
  registry,
  boundedValue,
  probeCategory,
  batchProbe,
  allowBulkSelection,
  type DiagnosticResult,
  type DiagnosticReport,
  type DiagnosticStatus,
} from "@/lib/diagnostics/protocol";
import { runDiagnostics, runProbe } from "@/lib/diagnostics/runner";
import { readJpegExif } from "@/lib/diagnostics/exif";
const groups: Record<string, string> = {
  Network: "网络",
  "Network exits": "网络出口",
  "Request headers": "请求头",
  Locale: "语言与地区",
  Device: "设备",
  Browser: "浏览器",
  Fingerprints: "指纹",
};
// Index only static labels. Private readings and selected values stay outside search.
const probeIndex = createLocalTextIndex(registry, (row) => [
  row.id,
  row.label.zh,
  row.label.en,
  row.group,
  groups[row.group] ?? "",
  row.method ?? "",
]);
const groupIcons: Record<string, string> = {
  Network: "lucide:globe",
  "Network exits": "lucide:arrow-right-left",
  "Request headers": "lucide:code",
  Locale: "lucide:languages",
  Device: "lucide:monitor",
  Browser: "lucide:laptop",
  Fingerprints: "lucide:fingerprint",
};
const statuses: Record<DiagnosticStatus, [string, string]> = {
  available: ["Read", "已读取"],
  unsupported: ["Unavailable", "不支持或未提供"],
  denied: ["Permission denied", "权限被拒绝"],
  blocked: ["Blocked", "被阻止"],
  timed_out: ["Timed out", "超时"],
  failed: ["Failed", "检测失败"],
  not_configured: ["Not configured", "未配置"],
  not_run: ["Not run", "未运行"],
};
const sources: Record<DiagnosticResult["source"], [string, string]> = {
  browser: ["Browser API", "浏览器 API"],
  server: ["Request", "请求观察"],
  trusted_proxy: ["Trusted proxy", "可信代理"],
  configured_probe: ["Configured probe", "已配置探针"],
  heuristic: ["Estimate", "推断"],
  local_file: ["Local file", "本地文件"],
};
function download(report: DiagnosticReport) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "course-atlas-diagnostics.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function DiagnosticsPage() {
  const { locale } = usePreferences(),
    zh = locale === "zh";
  const t = (en: string, cn: string) => text(locale, en, cn);
  const { admin } = useAdminAccess();
  const [expanded, setExpanded] = useState(() => new Set(["Locale"]));
  const [lastBatch, setLastBatch] = useState<{
    advanced: boolean;
    network: boolean;
  } | null>(null);
  const [results, setResults] = useState<Record<string, DiagnosticResult>>({}),
    [advanced, setAdvanced] = useState(false),
    [network, setNetwork] = useState(false),
    [running, setRunning] = useState(false),
    [query, setQuery] = useState(""),
    [selected, setSelected] = useState<Set<string>>(new Set()),
    [report, setReport] = useState<DiagnosticReport | null>(null),
    [message, setMessage] = useState(""),
    [sending, setSending] = useState(false),
    [sent, setSent] = useState(false);
  const [controller, setController] = useState<AbortController | null>(null),
    file = useRef<HTMLInputElement>(null);
  useEffect(() => () => controller?.abort(), [controller]);
  const update = (r: DiagnosticResult) => {
    setResults((old) => ({ ...old, [r.id]: r }));
    // A second probe can return a different value. Review it before sharing.
    setSelected((old) => {
      if (!old.has(r.id)) return old;
      const next = new Set(old);
      next.delete(r.id);
      return next;
    });
  };
  async function run(id?: string) {
    controller?.abort();
    const c = new AbortController();
    setController(c);
    setRunning(true);
    setMessage("");
    setReport(null);
    setSent(false);
    if (!id) {
      setLastBatch({ advanced, network });
      setResults({});
      setSelected(new Set());
    }
    try {
      if (id) update(await runProbe(id, c.signal));
      else await runDiagnostics({ advanced, network }, c.signal, update);
    } catch {
      if (!c.signal.aborted)
        setMessage(
          text(locale, "Diagnostics could not finish.", "检测未能完成。"),
        );
    } finally {
      if (!c.signal.aborted) setRunning(false);
    }
  }
  function preview() {
    setSent(false);
    setMessage("");
    setReport({
      version: 1,
      id: browserUuid(),
      capturedAt: new Date().toISOString(),
      consent: "selected-report-v1",
      results: registry
        .filter(
          (r) =>
            selected.has(r.id) &&
            results[r.id] &&
            results[r.id].status !== "not_run",
        )
        .map((r) => results[r.id]),
    });
  }
  async function submit() {
    if (!report) return;
    setSending(true);
    try {
      const response = await publicationFetch("/api/diagnostics/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(report),
      });
      if (!response.ok) throw Error();
      setSent(true);
      setMessage(
        text(
          locale,
          "Report received. Admin access expires in 7 days.",
          "报告已接收，管理端可查看 7 天。",
        ),
      );
    } catch {
      setMessage(
        text(
          locale,
          "Report was not confirmed. Retry with the same report.",
          "尚未确认报告已接收，可重试。",
        ),
      );
    } finally {
      setSending(false);
    }
  }
  const needle = query.trim().toLowerCase();
  const visible = probeIndex.filter(needle);
  const eligible = visible.filter(
    (row) =>
      results[row.id]?.status === "available" && allowBulkSelection(row.id),
  );
  const read = Object.values(results).filter(
    (row) => row.status === "available",
  ).length;
  const done = Object.values(results).filter(
    (row) => row.status !== "not_run",
  ).length;
  const checks = registry.filter(({ id }) =>
    batchProbe(id, { advanced, network }),
  ).length;
  const total = registry.filter(
    ({ id }) =>
      batchProbe(id, lastBatch ?? { advanced, network }) ||
      (results[id] && results[id].status !== "not_run"),
  ).length;
  const canInclude = eligible.some((row) => !selected.has(row.id));
  const groupNames = Object.keys(groups).filter((group) =>
    visible.some((row) => row.group === group),
  );
  const allOpen = groupNames.every((group) => expanded.has(group));
  const choices = [
    {
      id: "advanced",
      checked: advanced,
      change: setAdvanced,
      title: t("Device & fingerprint probes", "设备与指纹检测"),
      note: t(
        "Estimates hardware and graphics capabilities.",
        "读取图形与硬件特征，结果为估算值。",
      ),
    },
    {
      id: "network",
      checked: network,
      change: setNetwork,
      title: t("Network probes", "网络检测"),
      note: t(
        "May contact external IP lookup services.",
        "可能访问第三方 IP 查询服务。",
      ),
    },
  ];
  return (
    <>
      <AppHeader active="diagnostics" />
      <AppShell
        className="saved-shell explorer-shell max-w-[1296px]"
        data-telemetry-private
      >
        <PageHeader
          className="max-sm:relative max-sm:[&_h1]:pr-11"
          title={t("Browser diagnostics", "浏览器诊断")}
          description={t(
            "Check this browser and its requests, then choose what to send.",
            "检测浏览器与请求信息，自选要提交的结果。",
          )}
          actions={
            admin ? (
              <a
                href="/admin/statistics"
                title={t("Admin statistics", "管理统计")}
                className="flex min-h-11 items-center gap-1.5 text-control font-medium text-muted-foreground underline-offset-4 hover:text-primary hover:underline max-sm:absolute max-sm:-top-1 max-sm:right-0 max-sm:min-w-11 max-sm:justify-center"
              >
                <Iconify iconify="lucide:chart-column" size={16} />
                <span className="max-sm:sr-only">
                  {t("Admin statistics", "管理统计")}
                </span>
              </a>
            ) : null
          }
        />
        <div className="grid items-start gap-7 lg:grid-cols-[18rem_minmax(0,1fr)] xl:gap-12">
          <aside className="min-w-0 gap-5 max-lg:grid sm:max-lg:grid-cols-[minmax(12rem,2fr)_minmax(0,3fr)] lg:sticky lg:top-[calc(var(--app-header-height)_+_20px)] [@media(max-height:690px)]:static!">
            <div className="space-y-3">
              <ProbeMonitor
                locale={locale}
                running={running}
                completed={done}
                total={total}
                read={read}
                attempted={!!lastBatch || done > 0}
              />
              <p className="flex gap-2 text-meta leading-5 text-muted-foreground">
                <Iconify
                  iconify="lucide:shield-check"
                  className="mt-0.5 shrink-0 text-[#2e6d59]"
                  size={16}
                />
                {t(
                  "Location, sensors and files require separate actions. No automatic report.",
                  "定位、传感器和文件需单独检测。报告不会自动提交。",
                )}
              </p>
            </div>
            <section aria-labelledby="diagnostics-settings" className="lg:mt-6">
              <h2
                id="diagnostics-settings"
                className="mb-2 flex items-center justify-between gap-2 text-card-title font-semibold"
              >
                {t("Probe settings", "检测设置")}{" "}
                <span className="text-meta font-normal text-muted-foreground tabular-nums">
                  {t(`${checks} checks`, `本次 ${checks} 项`)}
                </span>
              </h2>
              <div className="divide-y divide-border border-y border-border">
                {choices.map(({ id, title, note, checked, change }) => (
                  <label
                    key={id}
                    className="flex min-h-11 cursor-pointer items-start gap-3 py-3 text-control hover:text-primary"
                  >
                    <input
                      type="checkbox"
                      aria-label={title}
                      aria-describedby={"diag-" + id}
                      className="mt-0.5 size-4 shrink-0 accent-primary"
                      checked={checked}
                      disabled={running}
                      onChange={(e) => change(e.target.checked)}
                    />
                    <span className="grid min-w-0 gap-1">
                      <strong className="font-medium">{title}</strong>
                      <span
                        id={"diag-" + id}
                        className="text-meta leading-5 text-muted-foreground"
                      >
                        {note}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Button
                  className="min-h-11 flex-1"
                  disabled={running}
                  onClick={() => void run()}
                >
                  <Iconify
                    iconify={done ? "lucide:refresh-cw" : "lucide:play"}
                    size={16}
                  />
                  {t("Run diagnostics", "开始检测")}
                </Button>
                {running && (
                  <Button
                    className="min-h-11"
                    variant="outline"
                    onClick={() => {
                      controller?.abort();
                      setRunning(false);
                    }}
                  >
                    <Iconify iconify="lucide:square" size={14} />
                    {t("Stop", "停止")}
                  </Button>
                )}
              </div>
              {!!selected.size && (
                <p className="mt-2 text-meta text-muted-foreground">
                  {t(
                    "Running again clears your selection.",
                    "重新检测将清空当前选择。",
                  )}
                </p>
              )}
              {message && !report ? <StateNotice>{message}</StateNotice> : null}
            </section>
          </aside>
          <section className="min-w-0" aria-labelledby="diagnostics-results">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <h2
                id="diagnostics-results"
                className="text-section-title font-semibold"
              >
                {t("Results", "检测结果")}{" "}
                <span className="ml-1 text-control font-normal text-muted-foreground tabular-nums">
                  {visible.length}
                </span>
              </h2>
              <label className="flex min-h-11 min-w-0 cursor-text items-center gap-2 rounded-md border border-[#968b86] bg-white px-3 text-muted-foreground transition-colors focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20 max-sm:w-full sm:w-72">
                <Iconify iconify="lucide:search" size={18} />
                <SearchField
                  className="min-h-10 min-w-0 flex-1 bg-transparent text-base text-foreground outline-none! sm:text-control"
                  value={query}
                  onValueChange={setQuery}
                  placeholder={t("Find a probe", "查找检测项")}
                  aria-label={t("Find a probe", "查找检测项")}
                />
              </label>
            </div>
            <div className="sticky top-[var(--app-header-height)] z-10 -mx-1 mt-2 flex flex-wrap items-center gap-x-2 border-b-2 border-[#514354] bg-background px-1 py-1">
              <Button
                variant="ghost"
                className="-ml-2 min-h-11 gap-1.5 px-2! font-semibold"
                disabled={running || !canInclude}
                onClick={() =>
                  setSelected(
                    (old) =>
                      new Set([...old, ...eligible.map((row) => row.id)]),
                  )
                }
              >
                <Iconify iconify="lucide:check" size={16} />
                {t("Select results", "选择检测结果")}
              </Button>
              {!!selected.size && (
                <Button
                  title={t("Clear selection", "取消选择")}
                  className="min-h-11 px-2! text-muted-foreground max-sm:min-w-11"
                  variant="ghost"
                  onClick={() => setSelected(new Set())}
                >
                  <Iconify className="sm:hidden" iconify="lucide:x" size={17} />
                  <span className="max-sm:sr-only">
                    {t("Clear selection", "取消选择")}
                  </span>
                </Button>
              )}
              <Button
                className="ml-auto min-h-11 gap-1.5 px-3!"
                variant={selected.size ? "default" : "outline"}
                disabled={!selected.size || running}
                onClick={preview}
              >
                <Iconify iconify="lucide:eye" size={16} />
                {t(`Review (${selected.size})`, `预览（${selected.size}）`)}
              </Button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-4 border-b border-border py-2 text-meta leading-5 text-muted-foreground">
              <p className="min-w-0 flex-1 basis-60">
                {t(
                  "Bulk selection adds matching basic results. Pick headers, network data, fingerprints and permission-based checks individually.",
                  "批量选择只添加当前筛选出的基础结果。请求头、网络、指纹和授权项需逐项选择。",
                )}
              </p>
              {!needle && (
                <button
                  type="button"
                  className="inline-flex min-h-11 items-center gap-1 font-medium text-foreground hover:text-primary"
                  onClick={() =>
                    setExpanded(new Set(allOpen ? [] : groupNames))
                  }
                >
                  <Iconify
                    iconify="lucide:chevron-down"
                    className={allOpen ? "rotate-180" : ""}
                    size={15}
                  />
                  {t(
                    allOpen ? "Collapse groups" : "Expand groups",
                    allOpen ? "收起分组" : "展开分组",
                  )}
                </button>
              )}
            </div>
            {!visible.length ? (
              <EmptyResult layout="stack" size={56}>
                {t("No matching probes", "没有匹配的检测项")}
              </EmptyResult>
            ) : (
              groupNames.map((group) => {
                const rows = visible.filter((row) => row.group === group);
                const count = rows.filter(
                  (row) => results[row.id]?.status === "available",
                ).length;
                return (
                  <details
                    key={group}
                    className="group/diag border-b border-border"
                    open={!!needle || expanded.has(group)}
                    onToggle={(e) => {
                      if (needle) return;
                      const open = e.currentTarget.open;
                      setExpanded((old) => {
                        if (old.has(group) === open) return old;
                        const next = new Set(old);
                        if (open) next.add(group);
                        else next.delete(group);
                        return next;
                      });
                    }}
                  >
                    <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 py-2 group-open/diag:text-[#92314a] hover:text-primary [&::-webkit-details-marker]:hidden">
                      <Iconify
                        iconify={groupIcons[group]}
                        size={18}
                        className="shrink-0"
                      />
                      <strong className="text-body font-semibold">
                        {zh ? groups[group] : group}
                      </strong>
                      <span className="ml-auto inline-flex items-center gap-2 text-meta text-muted-foreground tabular-nums">
                        {!!count && (
                          <span className="text-[#25654d]">
                            {count} {t("read", "项已读取")} /
                          </span>
                        )}
                        {rows.length}
                      </span>
                      <Iconify
                        iconify="lucide:chevron-down"
                        size={16}
                        className="group-open/diag:rotate-180"
                      />
                    </summary>
                    <div className="divide-y divide-border border-t border-border">
                      {rows.map((row) => {
                        const result = results[row.id],
                          status = result?.status ?? "not_run",
                          category = probeCategory(row.id);
                        return (
                          <article
                            key={row.id}
                            data-probe={row.id}
                            className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 px-2 py-3 has-checked:bg-[#e4f3ed] sm:grid-cols-[minmax(9rem,2fr)_minmax(0,3fr)_auto] sm:px-3"
                          >
                            <label className="flex min-h-11 min-w-0 cursor-pointer items-start gap-3 text-control has-disabled:cursor-default">
                              <input
                                type="checkbox"
                                className="mt-1 size-4 shrink-0 accent-primary"
                                disabled={running || status === "not_run"}
                                checked={selected.has(row.id)}
                                onChange={(event) => {
                                  const checked = event.currentTarget.checked;
                                  setSelected((old) => {
                                    const next = new Set(old);
                                    if (checked) next.add(row.id);
                                    else next.delete(row.id);
                                    return next;
                                  });
                                }}
                                aria-label={t(
                                  `Include ${row.label.en}`,
                                  `选择${row.label.zh}`,
                                )}
                              />
                              <span className="grid min-w-0 gap-0.5 wrap-anywhere">
                                <strong className="font-medium">
                                  {zh ? row.label.zh : row.label.en}
                                </strong>
                                <code className="text-meta text-muted-foreground">
                                  {row.id}
                                </code>
                              </span>
                            </label>
                            <div className="grid min-w-0 gap-1 wrap-anywhere max-sm:col-span-2 max-sm:row-start-2 max-sm:pl-7 [&_small]:text-meta [&_small]:text-muted-foreground">
                              <span
                                data-status={status}
                                className="flex items-center gap-1.5 text-meta font-medium text-muted-foreground data-[status=available]:text-[#256650] data-[status=blocked]:text-[#855516] data-[status=denied]:text-[#855516] data-[status=failed]:text-primary"
                              >
                                <Iconify
                                  iconify={
                                    status === "available"
                                      ? "lucide:check"
                                      : status === "not_run"
                                        ? "lucide:minus"
                                        : "lucide:alert-circle"
                                  }
                                  size={14}
                                />
                                {statuses[status][zh ? 1 : 0]}
                              </span>
                              {status === "available" && result && (
                                <details className="min-w-0 text-meta">
                                  <summary className="cursor-pointer py-1 font-medium underline-offset-4 hover:underline">
                                    {t("View value", "查看数据")} ·{" "}
                                    {sources[result.source][zh ? 1 : 0]}
                                  </summary>
                                  <pre className="my-1 max-h-40 overflow-y-auto bg-[#eee9e4] px-3 py-2 font-mono text-meta wrap-anywhere whitespace-pre-wrap">
                                    {JSON.stringify(result.value, null, 2)}
                                  </pre>
                                </details>
                              )}
                              <small>{row.method}</small>
                              {row.note.en !== "—" && (
                                <small>{zh ? row.note.zh : row.note.en}</small>
                              )}
                            </div>
                            <div className="justify-self-end max-sm:col-start-2 max-sm:row-start-1">
                              {category === "permission" ||
                              row.id === "agent" ? (
                                <Button
                                  className="min-h-11"
                                  size="sm"
                                  variant="outline"
                                  disabled={running}
                                  onClick={() => void run(row.id)}
                                >
                                  {t("Run separately", "单独检测")}
                                </Button>
                              ) : category === "file" ? (
                                <Button
                                  className="min-h-11"
                                  size="sm"
                                  variant="outline"
                                  disabled={running}
                                  onClick={() => file.current?.click()}
                                >
                                  {t("Choose JPEG", "选择 JPEG")}
                                </Button>
                              ) : null}
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </details>
                );
              })
            )}
          </section>
        </div>
        <input
          ref={file}
          className="hidden"
          type="file"
          accept="image/jpeg"
          aria-label={text(locale, "Read JPEG metadata", "读取 JPEG 元数据")}
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            try {
              if (f.size > 20 * 1024 * 1024) throw Error();
              const value = readJpegExif(
                new Uint8Array(await f.slice(0, 262144).arrayBuffer()),
              );
              if (!boundedValue(value)) throw Error();
              update({
                id: "exif",
                status: "available",
                source: "local_file",
                value,
                duration: 0,
              });
            } catch {
              update({
                id: "exif",
                status: "failed",
                source: "local_file",
                detail: "jpeg_metadata_unavailable",
                duration: 0,
              });
            }
          }}
        />
        <small className="mt-6 block text-meta leading-5 text-muted-foreground [&_a]:underline [&_a]:underline-offset-4">
          {text(locale, "Probe inventory adapted from", "检测清单参考")}{" "}
          <a
            href="https://github.com/yt1988/who-are-you"
            target="_blank"
            rel="noreferrer"
          >
            Who Are You
          </a>{" "}
          · MIT
        </small>
        <WorkspaceDialog
          open={!!report}
          onOpenChange={(open) => {
            if (!open && !sending) setReport(null);
          }}
          title={text(locale, "Review diagnostic report", "预览诊断报告")}
          description={text(
            locale,
            "This report contains the selected values. Access is restricted and the report expires after 7 days.",
            "报告包含下方选中的数据，仅管理端可访问，7 天后到期。",
          )}
          closeLabel={text(locale, "Close", "关闭")}
        >
          {report && (
            <div className="mt-4 min-w-0">
              <h3 className="mb-1 text-control font-semibold">
                {t(
                  `${report.results.length} selected`,
                  `已选 ${report.results.length} 项`,
                )}
              </h3>
              <PublicationNotice locale={locale} />
              <dl className="max-h-[36dvh] divide-y divide-border overflow-y-auto overscroll-contain border-y border-border">
                {report.results.map((item) => {
                  const label = registry.find(
                    (row) => row.id === item.id,
                  )?.label;
                  return (
                    <div
                      key={item.id}
                      className="grid min-w-0 gap-1 py-3 text-control wrap-anywhere sm:grid-cols-[minmax(7rem,1fr)_minmax(0,2fr)] sm:gap-3"
                    >
                      <dt className="font-medium">
                        {label?.[locale] ?? item.id}
                      </dt>
                      <dd className="min-w-0 font-mono text-meta whitespace-pre-wrap">
                        {item.status === "available"
                          ? JSON.stringify(item.value, null, 2)
                          : statuses[item.status][zh ? 1 : 0]}
                      </dd>
                    </div>
                  );
                })}
              </dl>
              <details className="text-control">
                <summary className="min-h-11 cursor-pointer py-3 font-medium text-muted-foreground">
                  {t("Full report (JSON)", "完整报告（JSON）")}
                </summary>
                <pre className="max-h-[28dvh] overflow-auto bg-[#2d273b] p-3 font-mono text-meta wrap-anywhere whitespace-pre-wrap text-white">
                  {JSON.stringify(report, null, 2)}
                </pre>
              </details>
            </div>
          )}
          <div className="mt-3.5 flex flex-wrap items-center justify-end gap-2 [&_button]:min-h-11">
            <Button
              variant="outline"
              onClick={() => report && download(report)}
            >
              <Iconify iconify="lucide:download" size={14} />
              {text(locale, "Download JSON", "下载 JSON")}
            </Button>
            <Button disabled={sending || sent} onClick={() => void submit()}>
              {text(
                locale,
                sending ? "Sending…" : sent ? "Received" : "Submit report",
                sending ? "提交中…" : sent ? "已接收" : "提交报告",
              )}
            </Button>
          </div>
          {message ? (
            <StateNotice
              className={
                sent
                  ? "border-[#26725b] bg-[#e3f3ec] text-[#1a503f]"
                  : undefined
              }
            >
              {message}
            </StateNotice>
          ) : null}
        </WorkspaceDialog>
      </AppShell>
      <AppFooter />
    </>
  );
}

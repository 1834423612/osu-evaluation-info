"use client";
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
  const [results, setResults] = useState<Record<string, DiagnosticResult>>({}),
    [advanced, setAdvanced] = useState(false),
    [expandAll, setExpandAll] = useState(false),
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
  const update = (r: DiagnosticResult) =>
    setResults((old) => ({ ...old, [r.id]: r }));
  async function run(id?: string) {
    controller?.abort();
    const c = new AbortController();
    setController(c);
    setRunning(true);
    setMessage("");
    setReport(null);
    setSent(false);
    if (!id) {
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
        .filter((r) => selected.has(r.id) && results[r.id])
        .map((r) => results[r.id]),
    });
  }
  async function submit() {
    if (!report) return;
    setSending(true);
    try {
      const response = await fetch("/api/diagnostics/report", {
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
  const visible = registry.filter((r) =>
      (r.id + " " + r.label.en + " " + r.label.zh + " " + r.group)
        .toLowerCase()
        .includes(query.toLowerCase()),
    ),
    available = Object.values(results).filter(
      (r) => r.status === "available",
    ).length;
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
              <Iconify iconify="lucide:activity" size={22} />
              {text(locale, "Browser diagnostics", "浏览器诊断")}
            </h1>
            <p>
              {text(
                locale,
                "Read locally. Review selected results before sending.",
                "本机检测，选好项目后预览并提交。",
              )}
            </p>
          </div>
          <a
            href="/admin/statistics"
            className="text-control leading-[1.65] text-muted-foreground"
          >
            {text(locale, "Admin statistics", "管理统计")}
          </a>
        </div>
        <section className="mb-4 w-full min-w-0 rounded-[18px] bg-card p-6 [border:1px_solid_var(--line)] [&_h2]:m-[0_0_12px] [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2 [&_h2]:text-section-title [&_h2]:font-semibold [@media_(max-width:_600px)]:p-3.5">
          <div className="mt-3.5 flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-[0.55rem] text-control [&_input]:h-4 [&_input]:w-4 [&_input]:[flex:none] [&_input]:[accent-color:var(--primary)]">
              <input
                type="checkbox"
                checked={advanced}
                disabled={running}
                onChange={(e) => setAdvanced(e.target.checked)}
              />
              {text(locale, "Device & fingerprint probes", "设备与指纹检测")}
            </label>
            <label className="flex items-center gap-[0.55rem] text-control [&_input]:h-4 [&_input]:w-4 [&_input]:[flex:none] [&_input]:[accent-color:var(--primary)]">
              <input
                type="checkbox"
                checked={network}
                disabled={running}
                onChange={(e) => setNetwork(e.target.checked)}
              />
              {text(locale, "Network probes", "网络检测")}
            </label>
            <Button disabled={running} onClick={() => void run()}>
              <Iconify iconify="lucide:play" size={14} />
              {text(locale, "Run diagnostics", "开始检测")}
            </Button>
            {running ? (
              <Button
                variant="outline"
                onClick={() => {
                  controller?.abort();
                  setRunning(false);
                }}
              >
                <Iconify iconify="lucide:square" size={14} />
                {text(locale, "Stop", "停止")}
              </Button>
            ) : null}
          </div>
          <p className="text-control leading-[1.65] text-muted-foreground">
            {text(
              locale,
              "Location, sensors and files run separately. Fingerprints are estimates, not account identifiers.",
              "定位、传感器和文件需单独运行；指纹结果仅用于诊断。",
            )}
          </p>
          <div
            role="status"
            className="course-credits preview-summary-label helper-text mt-[0.6rem] text-meta text-muted-foreground tabular-nums"
          >
            {Object.keys(results).length} / {registry.length} · {available}{" "}
            {text(locale, "read", "项已读取")}
          </div>
        </section>
        <section className="mb-4 w-full min-w-0 rounded-[18px] bg-card p-6 [border:1px_solid_var(--line)] [&_h2]:m-[0_0_12px] [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2 [&_h2]:text-section-title [&_h2]:font-semibold [@media_(max-width:_600px)]:p-3.5">
          <div className="mb-[0.55rem] flex flex-wrap items-center gap-[0.5rem] [@media_(max-width:_640px)]:[&_>_*]:max-w-full">
            <label className="flex max-w-100 [flex:1_1_180px] items-center gap-[0.4rem] [@media_(max-width:_640px)]:max-w-none">
              <Iconify iconify="lucide:search" size={15} />
              <SearchField
                className="min-h-10.5 w-full rounded-[8px] bg-card p-[9px_12px] text-control text-foreground [border:1px_solid_var(--line)] [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[2px]"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={text(locale, "Find a probe", "查找检测项")}
                aria-label={text(locale, "Find a probe", "查找检测项")}
              />
            </label>
            <Button
              variant="outline"
              disabled={running || !available}
              onClick={() =>
                setSelected(
                  new Set(
                    Object.values(results)
                      .filter(
                        (r) =>
                          r.status === "available" &&
                          !["geoloc", "sensors", "exif", "ip", "lan"].includes(
                            r.id,
                          ),
                      )
                      .map((r) => r.id),
                  ),
                )
              }
            >
              {text(locale, "Select results", "选择检测结果")}
            </Button>
            <Button
              variant="ghost"
              disabled={!selected.size}
              onClick={() => setSelected(new Set())}
            >
              {text(locale, "Clear selection", "取消选择")}
            </Button>
            <Button variant="ghost" onClick={() => setExpandAll((v) => !v)}>
              {text(
                locale,
                expandAll ? "Collapse groups" : "Expand groups",
                expandAll ? "收起分组" : "展开分组",
              )}
            </Button>
            <Button
              variant="outline"
              disabled={!selected.size || running}
              onClick={preview}
            >
              <Iconify iconify="lucide:send" size={14} />
              {text(
                locale,
                `Review (${selected.size})`,
                `预览（${selected.size}）`,
              )}
            </Button>
          </div>
          <small className="text-control leading-[1.65] text-muted-foreground">
            {text(
              locale,
              "Bulk selection excludes IP, local addresses, location, sensors and photo metadata.",
              "批量选择不含 IP、局域网地址、定位、传感器和照片信息。",
            )}
          </small>
          {!visible.length ? (
            <EmptyResult layout="stack" size={56}>
              {text(locale, "No matching probes", "没有匹配的检测项")}
            </EmptyResult>
          ) : (
            Object.keys(groups).map((group) => {
              const rows = visible.filter((r) => r.group === group);
              if (!rows.length) return null;
              return (
                <details
                  className="mt-[1rem] overflow-clip rounded-[10px] [border:1px_solid_var(--line)] [&_>_summary]:flex [&_>_summary]:cursor-pointer [&_>_summary]:items-center [&_>_summary]:justify-between [&_>_summary]:p-[0.7rem_0.85rem] [&_>_summary]:text-control [&_>_summary]:[background:var(--subtle-surface)] [&_>_summary_span]:text-meta [&_>_summary_span]:text-muted-foreground"
                  key={group}
                  open={expandAll || !!query || group === "Locale"}
                >
                  <summary>
                    <strong>{zh ? groups[group] : group}</strong>
                    <span>{rows.length}</span>
                  </summary>
                  <div>
                    {rows.map((row) => {
                      const result = results[row.id],
                        status = result?.status ?? "not_run",
                        category = probeCategory(row.id);
                      return (
                        <article
                          key={row.id}
                          className="grid grid-cols-[minmax(160px,_1fr)_minmax(0,_2fr)_auto] items-start gap-[1rem] p-[0.8rem] [border-top:1px_solid_var(--line)] [@media_(max-width:_640px)]:grid-cols-[minmax(0,_1fr)_auto] [@media_(max-width:_640px)]:gap-[0.6rem]"
                          data-probe={row.id}
                        >
                          <label className="flex items-center gap-[0.55rem] text-control [&_code]:text-meta [&_code]:text-muted-foreground [&_input]:h-4 [&_input]:w-4 [&_input]:[flex:none] [&_input]:[accent-color:var(--primary)] [&_span]:flex [&_span]:min-w-0 [&_span]:flex-col [&_span]:gap-[0.2rem]">
                            <input
                              type="checkbox"
                              disabled={!result || running}
                              checked={selected.has(row.id)}
                              onChange={(e) =>
                                setSelected((old) => {
                                  const next = new Set(old);
                                  if (e.target.checked) next.add(row.id);
                                  else next.delete(row.id);
                                  return next;
                                })
                              }
                              aria-label={text(
                                locale,
                                `Include ${row.label.en}`,
                                `选择${row.label.zh}`,
                              )}
                            />
                            <span>
                              <strong>
                                {zh ? row.label.zh : row.label.en}
                              </strong>
                              <code>{row.id}</code>
                            </span>
                          </label>
                          <div className="grid min-w-0 gap-[0.35rem] [&_details]:min-w-0 [&_details]:text-meta [&_pre]:m-[0.4rem_0_0] [&_pre]:rounded-[8px] [&_pre]:p-[0.7rem] [&_pre]:wrap-anywhere [&_pre]:whitespace-pre-wrap [&_pre]:[background:var(--subtle-surface)] [&_pre]:[border:1px_solid_var(--line)] [&_pre]:[font:0.72rem/1.6_var(--font-mono,_monospace)] [&_small]:text-meta [&_small]:wrap-anywhere [&_small]:text-muted-foreground [&_summary]:cursor-pointer [&_summary]:text-foreground [@media_(max-width:_640px)]:col-[1/-1] [@media_(max-width:_640px)]:row-[2]">
                            <span
                              className="w-[fit-content] rounded-[5px] p-[0.15rem_0.4rem] text-meta text-muted-foreground [border:1px_solid_var(--line)] [&[data-status='available']]:text-foreground [&[data-status='available']]:[background:var(--subtle-surface)]"
                              data-status={status}
                            >
                              {statuses[status][zh ? 1 : 0]}
                            </span>
                            {result?.status === "available" ? (
                              <details>
                                <summary>
                                  {text(locale, "View value", "查看数据")} ·{" "}
                                  {sources[result.source][zh ? 1 : 0]}
                                </summary>
                                <pre>
                                  {JSON.stringify(result.value, null, 2)}
                                </pre>
                              </details>
                            ) : null}
                            <small>{row.method}</small>
                            {row.note.en !== "—" ? (
                              <small>{zh ? row.note.zh : row.note.en}</small>
                            ) : null}
                          </div>
                          <div className="[justify-self:end] [@media_(max-width:_640px)]:col-[2] [@media_(max-width:_640px)]:row-[1]">
                            {category === "permission" || row.id === "agent" ? (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={running}
                                onClick={() => void run(row.id)}
                              >
                                {text(locale, "Run separately", "单独检测")}
                              </Button>
                            ) : category === "file" ? (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={running}
                                onClick={() => file.current?.click()}
                              >
                                {text(locale, "Choose JPEG", "选择 JPEG")}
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
        {message && !report ? (
          <p
            role="status"
            className="rounded-[8px] p-[12px_14px] text-control wrap-anywhere [background:var(--subtle-surface)] [border:1px_solid_var(--line)]"
          >
            {message}
          </p>
        ) : null}
        <small className="text-control leading-[1.65] text-muted-foreground">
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
            "Only the selected values below are submitted. Access is restricted; reports expire after 7 days.",
            "仅提交下面选中的数据，仅管理端可访问，7 天后到期。",
          )}
          closeLabel={text(locale, "Close", "关闭")}
        >
          <pre className="m-[0.4rem_0_0] max-h-[48dvh] overflow-auto rounded-[8px] p-[0.7rem] wrap-anywhere whitespace-pre-wrap [background:var(--subtle-surface)] [border:1px_solid_var(--line)] [font:0.72rem/1.6_var(--font-mono,_monospace)]">
            {report ? JSON.stringify(report, null, 2) : ""}
          </pre>
          <div className="mt-3.5 flex flex-wrap items-center gap-2">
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
            <p
              role="status"
              className="rounded-[8px] p-[12px_14px] text-control wrap-anywhere [background:var(--subtle-surface)] [border:1px_solid_var(--line)]"
            >
              {message}
            </p>
          ) : null}
        </WorkspaceDialog>
      </main>
      <AppFooter />
    </>
  );
}

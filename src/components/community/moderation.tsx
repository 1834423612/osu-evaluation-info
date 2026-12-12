"use client";

import { useState, useEffect, useSyncExternalStore } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { StateNotice } from "@/components/ui/workspace-panel";
import { IntentMark, intentLabel } from "./intent-mark";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  Eye,
  EyeOff,
  ListChecks,
  LockKeyhole,
  RefreshCw,
  RotateCcw,
  Search,
} from "@/components/ui/icons";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { useAdminAccess } from "@/hooks/use-admin-access";
import { usePreferences } from "@/hooks/use-preferences";
import { text } from "@/lib/i18n";
import type { Queue, ModerationItem } from "@/lib/community/model";

function subscribe(change: () => void) {
  const media = window.matchMedia("(max-width: 767px)");
  media.addEventListener("change", change);
  return () => media.removeEventListener("change", change);
}
export function ModerationPanel({ initial }: { initial: string }) {
  const { locale } = usePreferences();
  const t = (en: string, zh: string) => text(locale, en, zh);
  const access = useAdminAccess();
  return (
    <>
      <AppHeader active="rmp" />
      <AppShell className="rr-block max-w-6xl" data-telemetry-private>
        <PageHeader
          title={t("Comment moderation", "评论管理")}
          actions={
            <span className="inline-flex items-center gap-2 text-meta text-[#655e52]">
              <LockKeyhole size={15} />
              {t(
                "Account IDs are visible to administrators only.",
                "仅管理员可见发布者账号 ID。",
              )}
            </span>
          }
        />
        {access.loading ? (
          <StateNotice>{t("Checking access…", "正在检查权限…")}</StateNotice>
        ) : !access.admin ? (
          <StateNotice tone="error">
            {t("Administrator access required.", "需要管理员权限。")}
          </StateNotice>
        ) : (
          <QueueView key={access.accountId} initial={initial} />
        )}
      </AppShell>
      <AppFooter />
    </>
  );
}

function QueueView({ initial }: { initial: string }) {
  const { locale } = usePreferences();
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [search, setSearch] = useState(initial);
  const [filter, setFilter] = useState({ id: initial, cursor: "" });
  const [queue, setQueue] = useState<Queue | null>(null);
  const [selected, setSelected] = useState<ModerationItem | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(false);
  const topic = {
    course: t("Course", "课程"),
    section: t("Section", "班次"),
    instructor: t("Instructor", "老师"),
    "rmp-review": t("RMP review", "RMP 评论"),
    "rmp-profile": t("RMP profile", "RMP 档案"),
    list: t("Course list", "课单"),
    "list-item": t("List entry", "课单项目"),
  };
  const label = (item: ModerationItem) =>
    item.hidden ? t("Restore", "恢复显示") : t("Hide", "隐藏");
  const reload = (id = filter.id, cursor = filter.cursor) => {
    setError(false);
    setQueue(null);
    setFilter({ id, cursor });
  };
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams();
    if (filter.id) params.set("id", filter.id);
    if (filter.cursor) params.set("cursor", filter.cursor);
    fetch("/api/admin/community?" + params, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw Error();
        const data = await response.json();
        if (!controller.signal.aborted) setQueue(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [filter]);
  async function change() {
    if (!selected || busy || !reason.trim()) return;
    setBusy(true);
    setProblem(false);
    try {
      const response = await fetch("/api/admin/community", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: selected.id,
          hidden: !selected.hidden,
          reason,
        }),
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw Error();
      setSelected(null);
      setReason("");
      reload();
    } catch {
      setProblem(true);
    } finally {
      setBusy(false);
    }
  }
  const [activeId, setActiveId] = useState<string | null>(initial || null);
  const [history, setHistory] = useState<string[]>([]);
  const narrow = useSyncExternalStore(
    subscribe,
    () => window.matchMedia("(max-width: 767px)").matches,
    () => false,
  );
  const rows = queue?.items ?? [];
  const current =
    rows.find((row) => row.id === activeId) ??
    (!narrow || rows.length === 1 ? rows[0] : undefined);
  const updateSearch = (value: string) => {
    setActiveId(value || null);
    setSearch(value);
    setHistory([]);
    reload(value, "");
  };
  const date = (value: string, short = false) =>
    new Date(value).toLocaleString(
      locale === "zh" ? "zh-CN" : "en-US",
      short
        ? { month: "short", day: "numeric" }
        : { dateStyle: "medium", timeStyle: "short" },
    );
  const review = current && (
    <article
      aria-label={t("Review comment", "审核评论")}
      className="min-w-0 bg-[#fffefa] p-5 text-control wrap-anywhere md:sticky md:top-22 md:p-8 lg:p-10"
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ded9cf] pb-4">
        <span className="inline-flex items-center gap-2 font-semibold text-[#433e35]">
          <IntentMark tag={current.tag} small />
          {intentLabel(current.tag, locale)}
        </span>
        <time
          dateTime={current.createdAt}
          className="text-meta text-[#6a645b] tabular-nums"
        >
          {date(current.createdAt)}
        </time>
      </header>
      <p className="mt-6 mb-2 text-meta font-medium text-[#6c6458]">
        {topic[current.target.kind]}
      </p>
      <h2 className="mb-6 text-section-title font-semibold tracking-tight text-[#2c2b28]">
        {current.target.id}
      </h2>
      <blockquote
        className="relative m-0 border-l-[3px] border-[#e8a131] pl-4 text-body whitespace-pre-wrap text-[#37332e] sm:pl-5"
        dir="auto"
      >
        {current.body}
      </blockquote>
      <div className="mt-7 flex flex-wrap items-center justify-between gap-2 border-y border-[#e2dcd1] py-3">
        <span
          className={cn(
            "inline-flex items-center gap-2 font-semibold",
            current.hidden ? "text-[#a02849]" : "text-[#08655b]",
          )}
        >
          {current.hidden ? <EyeOff size={17} /> : <Eye size={17} />}
          {current.hidden ? t("Hidden", "已隐藏") : t("Visible", "可见")}
        </span>
        <Button
          type="button"
          className={cn(
            "rounded-sm text-white",
            current.hidden
              ? "bg-[#076254] hover:bg-[#01473c]"
              : "bg-[#302e2b] hover:bg-[#912246]",
          )}
          size="sm"
          onClick={() => {
            setReason("");
            setProblem(false);
            setSelected(current);
          }}
        >
          {current.hidden ? <RotateCcw /> : <EyeOff />}
          {label(current)}
        </Button>
      </div>
      {current.reason && (
        <div className="mt-4 text-control">
          <p className="mb-1 text-meta font-medium text-muted-foreground">
            {t("Last decision", "最近操作原因")}
          </p>
          <p className="whitespace-pre-wrap" dir="auto">
            {current.reason}
          </p>
        </div>
      )}
      <dl className="mt-6 grid gap-x-4 gap-y-2 text-meta sm:grid-cols-[max-content_minmax(0,1fr)]">
        <dt className="text-[#6c6458]">{t("Account ID", "账号 ID")}</dt>
        <dd className="m-0 tabular-nums select-all">{current.accountId}</dd>
        <dt className="text-[#6c6458]">{t("Comment ID", "评论 ID")}</dt>
        <dd className="m-0 tabular-nums select-all">{current.id}</dd>
      </dl>
    </article>
  );
  return (
    <>
      <div className="border-b border-[#ddd9cf] bg-card">
        <div className="flex flex-wrap items-center justify-between gap-4 bg-[#2c2b28] px-4 py-3 text-white sm:px-5">
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="rounded-none border-b-2 border-[#f9bf4e] px-1 text-white hover:bg-white/10 hover:text-white has-[>svg]:px-1"
              onClick={() => updateSearch("")}
            >
              <ListChecks className="text-[#ffcf74]" />
              {t("Latest", "最新")}
            </Button>
            {filter.id && (
              <span className="text-meta text-[#ffe1a5]">
                {t("Filtered by ID", "已按 ID 筛选")}
              </span>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              title={t("Refresh", "刷新")}
              aria-label={t("Refresh", "刷新")}
              className="text-white/80 hover:bg-white/10 hover:text-white"
              onClick={() => reload()}
            >
              <RefreshCw />
            </Button>
          </div>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              updateSearch(search.trim());
            }}
            className="flex w-full min-w-0 items-center gap-2 border-b border-white/50 focus-within:border-[#ffcf74] sm:w-95"
          >
            <Search className="shrink-0 text-white/70" size={16} />
            <Input
              type="search"
              aria-label={t("Comment ID", "评论 ID")}
              className="min-h-9 rounded-none border-none bg-transparent px-0 text-white placeholder:text-[#d1cec7] focus-visible:outline-none max-sm:px-0"
              placeholder={t("Find by comment ID", "输入评论 ID 定位")}
              value={search}
              maxLength={36}
              onChange={(event) => setSearch(event.target.value)}
            />
            <Button
              type="submit"
              size="sm"
              variant="ghost"
              className="px-1 text-[#ffcf74] hover:bg-white/10 hover:text-white"
            >
              {t("Search", "查询")}
              <ArrowRight />
            </Button>
          </form>
        </div>
        {error || !queue || !rows.length ? (
          <div
            role={error ? "alert" : "status"}
            className="flex min-h-56 flex-col items-center justify-center gap-4 px-5 text-center text-control text-[#675e51]"
          >
            {error ? (
              <AlertTriangle size={28} className="text-[#a12746]" />
            ) : queue ? (
              <Search size={28} />
            ) : (
              <RefreshCw size={28} className="motion-safe:animate-spin" />
            )}
            {error
              ? t(
                  "Check the comment ID and your permissions, then try again.",
                  "请检查评论 ID 和管理权限后重试。",
                )
              : queue
                ? t("No comments found.", "没有找到评论。")
                : t("Loading comments…", "正在读取评论…")}
          </div>
        ) : (
          <div className="grid items-start md:grid-cols-[minmax(300px,36%)_minmax(0,1fr)] md:bg-[#fffefa]">
            <div className="min-w-0 bg-card md:max-h-[max(480px,calc(100dvh_-_18rem))] md:overflow-y-auto md:overscroll-contain md:border-r md:border-[#ddd9cf]">
              <ol className="m-0 list-none divide-y divide-[#ece8df] p-0">
                {rows.map((item) => {
                  const active = current?.id === item.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        aria-expanded={narrow ? active : undefined}
                        aria-current={!narrow && active ? "true" : undefined}
                        className={cn(
                          narrow && rows.length === 1 ? "hidden" : "grid",
                          "w-full min-w-0 cursor-pointer grid-cols-[auto_minmax(0,1fr)] items-start gap-3 border-l-[3px] px-4 py-4 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                          active
                            ? "border-[#e8a131] bg-[#fff2d5]"
                            : "border-transparent hover:bg-[#fbf8f2]",
                        )}
                        onClick={() =>
                          setActiveId(
                            active && narrow && rows.length > 1
                              ? null
                              : item.id,
                          )
                        }
                      >
                        <IntentMark tag={item.tag} small />
                        <span className="grid min-w-0 gap-1">
                          <span className="flex items-center gap-2 text-meta text-[#70695d]">
                            <span className="flex-1 truncate font-semibold text-[#3b372f]">
                              {topic[item.target.kind]}
                            </span>
                            {item.hidden && (
                              <EyeOff
                                size={15}
                                className="text-[#a32445]"
                                aria-label={t("Hidden", "已隐藏")}
                              />
                            )}
                            <time dateTime={item.createdAt}>
                              {date(item.createdAt, true)}
                            </time>
                            {narrow && rows.length > 1 && (
                              <ChevronDown
                                size={14}
                                className={active ? "rotate-180" : ""}
                              />
                            )}
                          </span>
                          <span className="truncate text-control font-semibold">
                            {item.target.id}
                          </span>
                          <span
                            className="line-clamp-2 text-control wrap-anywhere text-[#71695d]"
                            dir="auto"
                          >
                            {item.body}
                          </span>
                        </span>
                      </button>
                      {narrow && active && review}
                    </li>
                  );
                })}
              </ol>
              {(history.length > 0 || queue.next) && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#ddd9cf] p-3">
                  {history.length > 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setActiveId(null);
                        setHistory(history.slice(0, -1));
                        reload(filter.id, history[history.length - 1]);
                      }}
                    >
                      <ArrowLeft />
                      {t("Newer", "较新评论")}
                    </Button>
                  )}
                  {queue.next && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="ml-auto"
                      onClick={() => {
                        setActiveId(null);
                        setHistory([...history, filter.cursor]);
                        reload(filter.id, queue.next!);
                      }}
                    >
                      {t("Older comments", "更早的评论")}
                      <ArrowRight />
                    </Button>
                  )}
                </div>
              )}
            </div>
            {!narrow && review}
          </div>
        )}
      </div>
      {selected && (
        <WorkspaceDialog
          open
          title={
            selected.hidden
              ? t("Restore this comment?", "恢复这条评论？")
              : t("Hide this comment?", "隐藏这条评论？")
          }
          description={selected.target.id}
          className="rounded-lg bg-[#fffefa] [&>div:has(>h2)]:border-b-2 [&>div:has(>h2)]:border-[#423d35]"
          closeLabel={t("Close", "关闭")}
          dirty={!!reason.trim()}
          detectFormChanges={false}
          onOpenChange={(next) => {
            if (!next && !busy) setSelected(null);
          }}
        >
          <div className="flex items-start gap-3">
            <IntentMark tag={selected.tag} />
            <p
              className="mb-5 min-w-0 text-body wrap-anywhere whitespace-pre-wrap"
              dir="auto"
            >
              {selected.body}
            </p>
          </div>
          <label className="grid gap-2 text-control font-semibold">
            {t("Reason for this decision", "操作原因")}
            <Textarea
              className="rounded-sm border-[#ded6c4] bg-[#fff9ec] font-normal"
              rows={3}
              maxLength={500}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              disabled={busy}
            />
          </label>
          {problem && (
            <StateNotice tone="error">
              {t(
                "Could not save. Check access and refresh the comment.",
                "未能保存，请检查权限并刷新评论。",
              )}
            </StateNotice>
          )}
          <div className="mt-4 flex items-center justify-between gap-2">
            <span className="text-meta text-muted-foreground tabular-nums">
              {reason.length} / 500
            </span>
            <Button
              type="button"
              className={cn(
                "rounded-sm text-white",
                selected.hidden
                  ? "bg-[#076254] hover:bg-[#01473c]"
                  : "bg-[#9d2847] hover:bg-[#831d38]",
              )}
              disabled={!reason.trim() || busy}
              onClick={change}
            >
              {selected.hidden ? <RotateCcw /> : <EyeOff />}
              {label(selected)}
            </Button>
          </div>
        </WorkspaceDialog>
      )}
    </>
  );
}

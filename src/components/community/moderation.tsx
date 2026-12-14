"use client";
import { publicationFetch } from "../../lib/user-data/publication-fetch.ts";

import { useState, useEffect, useSyncExternalStore } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { AdminHeading, AdminSearch } from "@/components/admin/admin-tools";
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
import { localizedTermCode, text } from "@/lib/i18n";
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
      <AppShell className="rr-block max-w-[1360px]" data-telemetry-private>
        <AdminHeading
          section="moderation"
          title={t("Comment moderation", "评论管理")}
          description={
            <span className="inline-flex items-center gap-1.5 text-meta text-muted-foreground">
              <LockKeyhole size={15} />
              {t(
                "Only admins can see account IDs.",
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
      const response = await publicationFetch("/api/admin/community", {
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
  const expanded = narrow && rows.length > 1;
  const review = current && (
    <article
      aria-label={t("Review comment", "审核评论")}
      className="min-w-0 bg-card p-4 text-control wrap-anywhere md:sticky md:top-22 md:min-h-[23rem] md:p-6 lg:p-8"
    >
      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-border pb-3">
        <span className="inline-flex items-center gap-2 font-semibold text-[#433e35]">
          {!expanded && <IntentMark tag={current.tag} small />}
          {intentLabel(current.tag, locale)}
          {current.termCode && (
            <span className="rounded-md bg-[#def3ed] px-2 py-0.5 text-meta text-[#0b584d]">
              {localizedTermCode(current.termCode, locale)}
            </span>
          )}
        </span>
        <time
          dateTime={current.createdAt}
          className="text-meta text-muted-foreground tabular-nums"
        >
          {date(current.createdAt)}
        </time>
      </header>
      {!expanded && (
        <h2 className="mt-5 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-section-title font-semibold tracking-tight text-foreground">
          <span className="text-control font-medium tracking-normal text-muted-foreground">
            {topic[current.target.kind]}
          </span>
          <span className="min-w-0">{current.target.id}</span>
        </h2>
      )}
      <blockquote
        className="m-0 mt-4 border-l-[3px] border-[#e8a131] pl-3 text-body text-pretty whitespace-pre-wrap text-[#37332e] sm:pl-4"
        dir="auto"
      >
        {current.body}
      </blockquote>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-y border-[#e2dcd1] py-3">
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
      <dl className="mt-4 grid gap-x-4 gap-y-1 text-meta lg:grid-cols-[max-content_minmax(0,1fr)] lg:gap-y-2 max-lg:[&>dt:not(:first-child)]:mt-2">
        <dt className="text-muted-foreground">{t("Account ID", "账号 ID")}</dt>
        <dd className="m-0 tabular-nums select-all">{current.accountId}</dd>
        <dt className="text-muted-foreground">{t("Comment ID", "评论 ID")}</dt>
        <dd className="m-0 tabular-nums select-all">{current.id}</dd>
      </dl>
    </article>
  );
  return (
    <>
      <div className="border-b border-border">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <form
            role="search"
            className="w-full max-w-xl min-w-0 sm:flex-1"
            onSubmit={(event) => {
              event.preventDefault();
              updateSearch(search.trim());
            }}
          >
            <AdminSearch
              locale={locale}
              label={t("Comment ID", "评论 ID")}
              placeholder={t("Enter a comment ID", "输入评论 ID")}
              value={search}
              maxLength={36}
              className="pr-1"
              onChange={setSearch}
              onClear={() => {
                if (filter.id) updateSearch("");
              }}
            >
              <Button
                type="submit"
                size="sm"
                className="bg-[#513c7e] hover:bg-[#402c67]"
              >
                <span className="max-sm:sr-only">{t("Search", "查询")}</span>
                <ArrowRight />
              </Button>
            </AdminSearch>
          </form>
          <div className="flex max-w-full flex-wrap items-center gap-2 text-meta">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-[#5c427c]"
              aria-pressed={!filter.id}
              onClick={() => updateSearch("")}
            >
              <ListChecks />
              {t("Latest", "最新")}
            </Button>
            {filter.id && (
              <span className="text-muted-foreground">
                {t("Filtered by ID", "已按 ID 筛选")}
              </span>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              title={t("Refresh", "刷新")}
              aria-label={t("Refresh", "刷新")}
              onClick={() => reload()}
            >
              <RefreshCw />
            </Button>
          </div>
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
          <div className="grid items-start border-t border-border md:grid-cols-[minmax(300px,36%)_minmax(0,1fr)]">
            <div className="min-w-0 self-stretch md:max-h-[max(480px,calc(100dvh_-_18rem))] md:[scrollbar-width:thin] md:overflow-y-auto md:overscroll-contain md:border-r md:border-border">
              <ol className="m-0 list-none divide-y divide-border p-0">
                {rows.map((item) => {
                  const active = current?.id === item.id;
                  const open = active && expanded;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        aria-expanded={narrow ? active : undefined}
                        aria-current={!narrow && active ? "true" : undefined}
                        className={cn(
                          narrow && rows.length === 1 ? "hidden" : "grid",
                          "w-full min-w-0 cursor-pointer grid-cols-[auto_minmax(0,1fr)] items-start gap-3 border-l-[3px] px-2 py-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:px-4",
                          active
                            ? "border-[#694a93] bg-[#f0ebf5]"
                            : "border-transparent hover:bg-muted",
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
                              {item.termCode &&
                                " · " +
                                  localizedTermCode(item.termCode, locale)}
                            </span>
                            {item.hidden && (
                              <EyeOff
                                size={15}
                                className="text-[#a32445]"
                                aria-label={t("Hidden", "已隐藏")}
                              />
                            )}
                            {!open && (
                              <time dateTime={item.createdAt}>
                                {date(item.createdAt, true)}
                              </time>
                            )}
                            {narrow && rows.length > 1 && (
                              <ChevronDown
                                size={14}
                                className={active ? "rotate-180" : ""}
                              />
                            )}
                          </span>
                          <span
                            className={cn(
                              "text-control font-semibold",
                              open ? "wrap-anywhere" : "truncate",
                            )}
                          >
                            {item.target.id}
                          </span>
                          <span
                            className={cn(
                              "text-control wrap-anywhere text-muted-foreground",
                              open ? "hidden" : "line-clamp-2",
                            )}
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
          className="rounded-lg bg-card [&>div:has(>h2)]:border-border [&>div:has(>h2)>p]:mt-1 [&>div:has(>h2)>p]:max-h-[15dvh] [&>div:has(>h2)>p]:overflow-y-auto"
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
              className="mb-5 min-w-0 text-body text-pretty wrap-anywhere whitespace-pre-wrap text-[#37332e]"
              dir="auto"
            >
              {selected.body}
            </p>
          </div>
          <label className="grid gap-2 text-control font-semibold">
            {t("Reason for this decision", "操作原因")}
            <Textarea
              className="rounded-sm border-[#9c8aad] bg-[#fff9ec] font-normal"
              placeholder={t(
                "Explain the decision for other administrators",
                "说明操作原因，供其他管理员复核",
              )}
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

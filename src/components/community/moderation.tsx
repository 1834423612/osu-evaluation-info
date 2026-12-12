"use client";

import { useState, useEffect } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import {
  FilterBar,
  StateNotice,
  WorkspacePanel,
} from "@/components/ui/workspace-panel";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { useAdminAccess } from "@/hooks/use-admin-access";
import { usePreferences } from "@/hooks/use-preferences";
import { text } from "@/lib/i18n";
import type { Queue, ModerationItem } from "@/lib/community/model";

export function ModerationPanel({ initial }: { initial: string }) {
  const { locale } = usePreferences();
  const t = (en: string, zh: string) => text(locale, en, zh);
  const access = useAdminAccess();
  return (
    <>
      <AppHeader active="rmp" />
      <AppShell width="form" className="rr-block" data-telemetry-private>
        <PageHeader
          title={t("Comment moderation", "评论管理")}
          description={t(
            "Account IDs are visible to administrators only.",
            "仅管理员可见发布者账号 ID。",
          )}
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
  return (
    <>
      <FilterBar
        className="mb-4 flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          reload(search.trim(), "");
        }}
      >
        <label className="min-w-0 flex-auto">
          {t("Comment ID", "评论 ID")}
          <Input
            type="search"
            value={search}
            maxLength={36}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <Button type="submit">{t("Search", "查询")}</Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setSearch("");
            reload("", "");
          }}
        >
          {t("Latest", "最新")}
        </Button>
      </FilterBar>
      {error ? (
        <StateNotice tone="error">
          {t(
            "Check the comment ID and your permissions, then try again.",
            "请检查评论 ID 和管理权限后重试。",
          )}
        </StateNotice>
      ) : !queue ? (
        <StateNotice>{t("Loading…", "正在载入…")}</StateNotice>
      ) : !queue.items.length ? (
        <StateNotice>{t("No comments found.", "没有找到评论。")}</StateNotice>
      ) : (
        <WorkspacePanel className="divide-y divide-border py-1 sm:py-1">
          {queue.items.map((item) => (
            <article
              key={item.id}
              className="grid min-w-0 gap-2 py-4 text-control wrap-anywhere"
            >
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <h2 className="text-card-title font-semibold">
                  {topic[item.target.kind]} · {item.target.id}
                </h2>
                <span className="text-meta text-muted-foreground">
                  {item.hidden ? t("Hidden", "已隐藏") : t("Visible", "可见")} ·{" "}
                  <time dateTime={item.createdAt}>
                    {new Date(item.createdAt).toLocaleString(
                      locale === "zh" ? "zh-CN" : "en-US",
                    )}
                  </time>
                </span>
              </div>
              <p className="text-body whitespace-pre-wrap" dir="auto">
                {item.body}
              </p>
              {item.reason && (
                <p className="rounded-md bg-muted px-3 py-2">
                  {t("Last decision", "最近操作原因")} · {item.reason}
                </p>
              )}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-meta text-muted-foreground">
                  <p>
                    {t("Account", "账号")} · {item.accountId}
                  </p>
                  <p>
                    {t("Comment", "评论")} · {item.id}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setReason("");
                    setProblem(false);
                    setSelected(item);
                  }}
                >
                  {label(item)}
                </Button>
              </div>
            </article>
          ))}
        </WorkspacePanel>
      )}
      {queue?.next && (
        <Button
          type="button"
          variant="outline"
          onClick={() => reload(filter.id, queue.next!)}
        >
          {t("Older comments", "更早的评论")}
        </Button>
      )}
      {selected && (
        <WorkspaceDialog
          open
          title={label(selected)}
          description={selected.id}
          closeLabel={t("Close", "关闭")}
          dirty={!!reason.trim()}
          detectFormChanges={false}
          onOpenChange={(next) => {
            if (!next && !busy) setSelected(null);
          }}
        >
          <p
            className="mb-4 text-control wrap-anywhere whitespace-pre-wrap"
            dir="auto"
          >
            {selected.body}
          </p>
          <label className="grid gap-2 text-control">
            {t("Reason for this decision", "操作原因")}
            <Textarea
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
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
          <Button
            type="button"
            disabled={!reason.trim() || busy}
            onClick={change}
          >
            {label(selected)}
          </Button>
        </WorkspaceDialog>
      )}
    </>
  );
}

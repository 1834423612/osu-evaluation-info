"use client";
import { TermCampusContext } from "@/components/ui/campus-label";
import { HistoryScroll } from "./history-scroll";
import { historyDescription } from "@/lib/history/presentation";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { PageHeader } from "@/components/ui/page-header";
import { StateNotice } from "@/components/ui/workspace-panel";
import { AppShell } from "@/components/layout/app-shell";

import { SearchField } from "@/components/ui/search-field";
import { useActionNotice } from "@/hooks/use-action-notice";
import { useState, useSyncExternalStore, useMemo } from "react";
import { createLocalTextIndex } from "@/lib/search/local-text";
import Link from "next/link";
import type { Route } from "next";
import { Iconify } from "@/components/ui/icons";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { EmptyResult } from "@/components/brand/empty-result";
import { Button } from "@/components/ui/button";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { usePreferences } from "@/hooks/use-preferences";
import { text } from "@/lib/i18n";
import {
  readHistory,
  subscribeHistory,
  historyEnabled,
  setHistoryEnabled,
  editHistory,
} from "@/lib/history/store";
import { historyReplayHref, type HistoryEntry } from "@/lib/history/model";
import { SelectionCheckbox } from "@/components/saved/selection-checkbox";
const empty: HistoryEntry[] = [];
export function HistoryPage() {
  const { locale } = usePreferences(),
    entries = useSyncExternalStore(subscribeHistory, readHistory, () => empty);
  const enabled = useSyncExternalStore(
    subscribeHistory,
    historyEnabled,
    () => true,
  );
  const [selected, setSelected] = useState(new Set<string>());
  const [kind, setKind] = useState<"all" | "search" | "course">("all"),
    [query, setQuery] = useState(""),
    [clearOpen, setClearOpen] = useState(false),
    [notice, setNotice] = useActionNotice();
  const textIndex = useMemo(
    () =>
      createLocalTextIndex(entries, (entry) => {
        const { title, context, details } = historyDescription(entry, locale);
        return [entry.title, entry.context, title, context, details];
      }),
    [entries, locale],
  );
  const textMatches = useMemo(
    () => new Set(textIndex.search(query)),
    [textIndex, query],
  );
  const visible = entries.filter(
    (x) => (kind === "all" || x.kind === kind) && textMatches.has(x),
  );
  const groups = new Map<string, HistoryEntry[]>();
  for (const item of visible) {
    const day = new Date(item.at).toLocaleDateString(
      locale === "zh" ? "zh-CN" : "en-US",
      { year: "numeric", month: "long", day: "numeric", weekday: "short" },
    );
    groups.set(day, [...(groups.get(day) ?? []), item]);
  }
  async function removeSelected() {
    const ids = new Set(selected);
    if (
      await editHistory((current) =>
        current.filter((item) => !ids.has(item.id)),
      )
    )
      setSelected(new Set());
    else setNotice(text(locale, "Could not update history.", "记录更新失败。"));
  }
  function exportHistory() {
    try {
      const data = {
          format: "waho-history",
          version: 1,
          exportedAt: new Date().toISOString(),
          items: readHistory(),
        },
        url = URL.createObjectURL(
          new Blob([JSON.stringify(data, null, 2)], {
            type: "application/json",
          }),
        ),
        a = document.createElement("a");
      a.href = url;
      a.download =
        "waho-history-" + new Date().toISOString().slice(0, 10) + ".json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setNotice(text(locale, "Could not export history.", "记录导出失败。"));
    }
  }
  return (
    <>
      <AppHeader />
      <AppShell className="saved-shell explorer-shell" data-telemetry-private>
        <PageHeader
          title={text(locale, "Recent activity", "最近记录")}
          description={text(
            locale,
            "On this device · 90 days",
            "保存在此设备 · 90 天",
          )}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                disabled={!entries.length}
                onClick={exportHistory}
              >
                <Iconify iconify="lucide:download" size={14} />
                {text(locale, "Export history", "导出记录")}
              </Button>
              <Button
                variant="outline"
                aria-pressed={enabled}
                onClick={() => setHistoryEnabled(!enabled)}
              >
                {text(
                  locale,
                  enabled ? "History on" : "History off",
                  enabled ? "记录已开启" : "记录已关闭",
                )}
              </Button>
              <Button
                variant="outline"
                disabled={!entries.length}
                onClick={() => {
                  setNotice("");
                  setClearOpen(true);
                }}
              >
                <Iconify iconify="lucide:trash2" size={14} />
                {text(locale, "Clear", "清空")}
              </Button>
            </div>
          }
        />
        {notice ? <StateNotice>{notice}</StateNotice> : null}
        <div className="mt-4 min-w-0 space-y-3">
          <ToggleGroup
            type="single"
            value={kind}
            size="sm"
            layout="categories"
            aria-label={text(locale, "Activity type", "记录类型")}
            onValueChange={(next) => {
              if (next === "all" || next === "course" || next === "search") {
                setKind(next);
                setSelected(new Set());
              }
            }}
          >
            {(["all", "search", "course"] as const).map((value) => (
              <ToggleGroupItem
                key={value}
                value={value}
                className="justify-start"
              >
                {value === "search" ? (
                  <Iconify iconify="lucide:search" size={16} />
                ) : value === "course" ? (
                  <Iconify iconify="lucide:book-open" size={16} />
                ) : (
                  <Iconify iconify="lucide:clock3" size={16} />
                )}
                <span className="flex-1 text-left">
                  {text(
                    locale,
                    value === "all"
                      ? "All activity"
                      : value === "search"
                        ? "Searches"
                        : "Viewed courses",
                    value === "all"
                      ? "全部记录"
                      : value === "search"
                        ? "搜索记录"
                        : "浏览课程",
                  )}
                </span>
                <small className="text-meta tabular-nums">
                  {
                    entries.filter((x) => value === "all" || x.kind === value)
                      .length
                  }
                </small>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <section className="min-w-0">
            <label className="flex max-w-2xl items-center gap-2 rounded-lg border border-input bg-card px-3 text-muted-foreground focus-within:ring-2 focus-within:ring-ring [&_input]:min-h-9 [&_input]:w-full [&_input]:min-w-0 [&_input]:border-0 [&_input]:bg-transparent [&_input]:text-control [&_input]:text-foreground [&_input]:outline-0">
              <Iconify iconify="lucide:search" size={17} />
              <SearchField
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={text(
                  locale,
                  "Search your history",
                  "搜索历史记录",
                )}
                aria-label={text(locale, "Search your history", "搜索历史记录")}
              />
            </label>
            {visible.length ? (
              <div className="filter-match-count flex min-h-10 items-center justify-between px-1 text-meta text-muted-foreground">
                <SelectionCheckbox
                  keys={visible.map((x) => x.id)}
                  selected={selected}
                  onChange={setSelected}
                  label={
                    selected.size
                      ? text(
                          locale,
                          selected.size + " selected",
                          selected.size + " 项已选",
                        )
                      : text(locale, "Select entries", "选择记录")
                  }
                />
                {selected.size ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void removeSelected()}
                  >
                    <Iconify iconify="lucide:trash2" size={13} />
                    {text(locale, "Delete selected", "删除所选")}
                  </Button>
                ) : null}
              </div>
            ) : null}
            {[...groups].map(([day, items]) => (
              <section
                key={day}
                className="mb-3 overflow-hidden rounded-lg border border-border bg-card"
              >
                <h2 className="flex items-baseline gap-2 border-b border-border px-3 py-2 text-control font-semibold">
                  {day}
                  <span className="text-meta font-normal text-muted-foreground">
                    {items.length}
                  </span>
                </h2>
                <HistoryScroll
                  label={
                    text(locale, "Activity details", "记录详情") + " · " + day
                  }
                >
                  <ul className="grid w-max min-w-full grid-cols-[max-content_max-content_minmax(max-content,1fr)_max-content]">
                    {items.map((item) => {
                      const { title, context, details } = historyDescription(
                        item,
                        locale,
                      );
                      return (
                        <li
                          key={item.id}
                          data-selected={selected.has(item.id)}
                          className="col-span-full grid grid-cols-subgrid items-center bg-card text-control focus-within:bg-muted hover:bg-muted data-[selected=true]:bg-accent"
                        >
                          <div className="sticky left-0 z-10 flex h-full items-center gap-2 bg-inherit px-2 sm:gap-3 sm:px-3">
                            <input
                              type="checkbox"
                              className="h-4.5 w-4.5 shrink-0 [accent-color:var(--primary,_#ba0c2f)]"
                              aria-label={
                                text(locale, "Select ", "选择 ") + title
                              }
                              checked={selected.has(item.id)}
                              onChange={() =>
                                setSelected((old) => {
                                  const next = new Set(old);
                                  if (next.has(item.id)) next.delete(item.id);
                                  else next.add(item.id);
                                  return next;
                                })
                              }
                            />
                            <time
                              dateTime={item.at}
                              className="text-meta whitespace-nowrap text-muted-foreground tabular-nums"
                            >
                              {new Date(item.at).toLocaleTimeString(
                                locale === "zh" ? "zh-CN" : "en-US",
                                { hour: "2-digit", minute: "2-digit" },
                              )}
                            </time>
                          </div>
                          <Link
                            href={historyReplayHref(item) as Route}
                            prefetch={false}
                            className="col-span-2 grid grid-cols-subgrid items-center rounded-sm py-2 whitespace-nowrap hover:text-primary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                          >
                            <span className="flex items-center gap-2 pr-3">
                              <Iconify
                                iconify={
                                  item.kind === "search"
                                    ? "lucide:search"
                                    : "lucide:book-open"
                                }
                                size={14}
                                className="shrink-0 text-muted-foreground"
                              />
                              <strong className="font-medium">{title}</strong>
                            </span>
                            <small className="text-meta text-muted-foreground">
                              {context && (
                                <TermCampusContext
                                  value={context}
                                  locale={locale}
                                />
                              )}
                              {context && details ? " · " : ""}
                              {details}
                            </small>
                          </Link>
                          <div className="sticky right-0 z-10 flex h-full items-center bg-inherit px-1 sm:px-2">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-8 min-h-8 min-w-8"
                              aria-label={text(
                                locale,
                                "Remove history entry",
                                "删除记录",
                              )}
                              onClick={async () => {
                                if (
                                  !(await editHistory((current) =>
                                    current.filter((x) => x.id !== item.id),
                                  ))
                                )
                                  setNotice(
                                    text(
                                      locale,
                                      "Could not update history.",
                                      "记录更新失败。",
                                    ),
                                  );
                              }}
                            >
                              <Iconify iconify="lucide:trash2" size={14} />
                            </Button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </HistoryScroll>
              </section>
            ))}
            {!visible.length ? (
              <EmptyResult layout="stack">
                <Iconify iconify="lucide:clock3" size={20} />
                {text(
                  locale,
                  query ? "No matching activity" : "No recent activity",
                  query ? "没有匹配的记录" : "暂无历史记录",
                )}
              </EmptyResult>
            ) : null}
          </section>
        </div>
        <WorkspaceDialog
          open={clearOpen}
          onOpenChange={setClearOpen}
          title={text(locale, "Clear recent activity?", "清空最近记录？")}
          description={text(
            locale,
            "Remove search and course history from this browser. Favorites stay saved.",
            "移除此浏览器的搜索和浏览记录，收藏仍保留。",
          )}
          closeLabel={text(locale, "Close", "关闭")}
        >
          <div className="mt-3.5 flex flex-wrap items-center gap-2">
            <Button
              onClick={async () => {
                if (await editHistory(() => [])) setClearOpen(false);
                else
                  setNotice(
                    text(
                      locale,
                      "Could not clear history. Check browser storage.",
                      "清空失败，请检查浏览器存储。",
                    ),
                  );
              }}
            >
              {text(locale, "Clear history", "清空记录")}
            </Button>
            <Button variant="outline" onClick={() => setClearOpen(false)}>
              {text(locale, "Cancel", "取消")}
            </Button>
          </div>
        </WorkspaceDialog>
      </AppShell>
      <AppFooter />
    </>
  );
}

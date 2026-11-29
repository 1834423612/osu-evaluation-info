"use client";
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
import type { HistoryEntry } from "@/lib/history/model";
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
      createLocalTextIndex(entries, (entry) => [entry.title, entry.context]),
    [entries],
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
      <main
        id="main-content"
        tabIndex={-1}
        className="saved-shell explorer-shell page-shell mx-auto w-full max-w-[1480px] flex-1 px-8 pt-9 pb-16 max-sm:px-4 max-sm:pt-6"
        data-telemetry-private
      >
        <div className="page-header mb-7 flex flex-wrap items-start justify-between gap-5">
          <div>
            <h1>{text(locale, "Recent activity", "最近记录")}</h1>
            <p>
              {text(locale, "On this device · 90 days", "保存在此设备 · 90 天")}
            </p>
          </div>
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
        </div>
        {notice ? (
          <p
            className="rounded-[8px] p-[12px_14px] text-control wrap-anywhere [background:var(--subtle-surface)] [border:1px_solid_var(--line)]"
            role="status"
          >
            {notice}
          </p>
        ) : null}
        <div className="mt-9 grid grid-cols-[210px_minmax(0,_1fr)] items-start gap-10.5 [@media_(max-width:_700px)]:mt-6 [@media_(max-width:_700px)]:block">
          <aside className="sticky top-25 grid [scrollbar-width:none] gap-1.5 [&_button]:flex [&_button]:cursor-pointer [&_button]:items-center [&_button]:gap-2.5 [&_button]:rounded-[10px] [&_button]:bg-transparent [&_button]:p-[13px_14px] [&_button]:text-control [&_button]:text-muted-foreground [&_button]:[border:1px_solid_transparent] [&_button_small]:text-meta [&_button_small]:opacity-[0.7] [&_button_span]:[flex:1] [&_button_span]:text-left [&_button[aria-pressed='true']]:[border-color:var(--accent-border)] [&_button[aria-pressed='true']]:bg-accent [&_button[aria-pressed='true']]:text-accent-foreground [&_p]:p-[12px_14px] [&_p]:text-meta [&_p]:leading-[1.9] [&_p]:text-muted-foreground [&::-webkit-scrollbar]:hidden [@media_(max-width:_700px)]:static [@media_(max-width:_700px)]:mb-5 [@media_(max-width:_700px)]:flex [@media_(max-width:_700px)]:gap-[5px] [@media_(max-width:_700px)]:overflow-auto [@media_(max-width:_700px)]:[&_button]:gap-[7px] [@media_(max-width:_700px)]:[&_button]:p-2.5 [@media_(max-width:_700px)]:[&_button]:text-meta [@media_(max-width:_700px)]:[&_button]:whitespace-nowrap [@media_(max-width:_700px)]:[&_p]:hidden">
            <span className="course-credits preview-summary-label helper-text m-[0_14px_12px] text-meta tracking-[0.1em] text-muted-foreground [@media_(max-width:_700px)]:hidden">
              {text(locale, "YOUR ACTIVITY", "我的记录")}
            </span>
            {(["all", "search", "course"] as const).map((value) => (
              <button
                type="button"
                key={value}
                aria-pressed={kind === value}
                onClick={() => {
                  setKind(value);
                  setSelected(new Set());
                }}
              >
                {value === "search" ? (
                  <Iconify iconify="lucide:search" size={16} />
                ) : value === "course" ? (
                  <Iconify iconify="lucide:book-open" size={16} />
                ) : (
                  <Iconify iconify="lucide:clock3" size={16} />
                )}
                <span>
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
                <small>
                  {
                    entries.filter((x) => value === "all" || x.kind === value)
                      .length
                  }
                </small>
              </button>
            ))}
            <p>
              {text(
                locale,
                "History stays in this browser for 90 days. You can pause or delete it at any time.",
                "记录在此浏览器保留 90 天，随时可以暂停或删除。",
              )}
            </p>
          </aside>
          <section className="min-w-0">
            <label className="flex items-center gap-3 rounded-[13px] bg-card p-[13px_16px] text-muted-foreground [border:1px_solid_var(--line)] [&_input]:w-full [&_input]:min-w-0 [&_input]:bg-transparent [&_input]:text-control [&_input]:text-foreground [&_input]:[outline:none] [&_input]:[border:0] [&:focus-within]:[outline:2px_solid_var(--ring)] [&:focus-within]:outline-offset-[3px]">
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
              <div className="filter-match-count flex min-h-13.5 items-center justify-between px-2 text-meta text-muted-foreground">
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
                className="m-[8px_0_30px] [&_a]:min-w-0 [&_a]:[flex:1] [&_h2]:m-0 [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2.5 [&_h2]:p-[13px_8px] [&_h2]:text-section-title [&_h2]:font-semibold [&_h2]:[border-bottom:1px_solid_var(--line)] [&_h2_span]:text-section-title [&_h2_span]:font-normal [&_h2_span]:text-muted-foreground [&_li]:flex [&_li]:items-center [&_li]:gap-3.5 [&_li]:rounded-[10px] [&_li]:p-[12px_8px] [&_li]:[transition:background_150ms] [&_li:hover]:[background:var(--subtle-surface)] [&_li[data-selected='true']]:bg-accent [&_small]:mt-[5px] [&_small]:block [&_small]:text-meta [&_small]:wrap-anywhere [&_small]:text-muted-foreground [&_strong]:text-control [&_strong]:font-medium [&_strong]:wrap-anywhere [&_time]:w-14.5 [&_time]:shrink-0 [&_time]:text-meta [&_time]:text-muted-foreground [&_time]:tabular-nums [&_ul]:m-[6px_0_0] [&_ul]:p-0 [&_ul]:[list-style:none] [@media_(max-width:_700px)]:[&_li]:gap-[9px] [@media_(max-width:_700px)]:[&_time]:w-[47px]"
              >
                <h2>
                  {day}
                  <span>{items.length}</span>
                </h2>
                <ul>
                  {items.map((item) => (
                    <li key={item.id} data-selected={selected.has(item.id)}>
                      <input
                        type="checkbox"
                        className="h-4.5 w-4.5 shrink-0 [accent-color:var(--primary,_#ba0c2f)]"
                        aria-label={
                          text(locale, "Select ", "选择 ") + item.title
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
                      <time dateTime={item.at}>
                        {new Date(item.at).toLocaleTimeString(
                          locale === "zh" ? "zh-CN" : "en-US",
                          { hour: "2-digit", minute: "2-digit" },
                        )}
                      </time>
                      <span className="grid h-8 w-8 shrink-0 [place-items:center] rounded-[10px] bg-card text-muted-foreground [border:1px_solid_var(--line)] [@media_(max-width:_700px)]:hidden">
                        {item.kind === "search" ? (
                          <Iconify iconify="lucide:search" size={16} />
                        ) : (
                          <Iconify iconify="lucide:book-open" size={16} />
                        )}
                      </span>
                      <Link href={item.href as Route}>
                        <strong>{item.title}</strong>
                        {item.context ? <small>{item.context}</small> : null}
                      </Link>
                      <Button
                        variant="ghost"
                        size="icon"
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
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            {!visible.length ? (
              <EmptyResult layout="stack">
                <Iconify iconify="lucide:clock3" size={20} />
                {text(
                  locale,
                  query
                    ? "No matching activity"
                    : "Your next discovery starts here",
                  query ? "没有匹配的记录" : "下一次探索，从这里开始",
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
      </main>
      <AppFooter />
    </>
  );
}

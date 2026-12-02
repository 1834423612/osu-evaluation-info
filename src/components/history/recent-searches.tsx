"use client";
import { useSyncExternalStore } from "react";
import Link from "next/link";
import type { Route } from "next";
import { Iconify } from "@/components/ui/icons";
import { readHistory, subscribeHistory } from "@/lib/history/store";
import { historyReplayHref, type HistoryEntry } from "@/lib/history/model";
import { text, type Locale } from "@/lib/i18n";
const empty: HistoryEntry[] = [];
export function RecentSearches({ locale, onRestore }: {
  locale: Locale;
  onRestore: (href: string) => void;
}) {
  const entries = useSyncExternalStore(subscribeHistory, readHistory, () => empty);
  const searches = entries.filter((item) => item.kind === "search").slice(0, 4);
  if (!searches.length) return null;
  return (
    <div
      className="filter-match-count m-[10px_3px_22px] flex min-w-0 items-center gap-2 text-meta text-muted-foreground max-[700px]:mb-4"
      data-telemetry-private
    >
      <Iconify iconify="lucide:history" size={14} />
      <span className="max-[700px]:hidden">
        {text(locale, "Recent", "最近搜索")}
      </span>
      <div className="flex min-w-0 [flex:1] [scrollbar-width:none] gap-[7px] overflow-x-auto p-[3px_0]">
        {searches.map((item) => (
          <Link
            href={historyReplayHref(item) as Route}
            prefetch={false}
            onNavigate={(event) => {
              event.preventDefault();
              onRestore(historyReplayHref(item));
            }}
            key={item.id}
            className="inline-flex max-w-42.5 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-card px-2.25 py-1.5 text-secondary-foreground hover:border-[var(--accent-border)] hover:text-primary"
          >
            <span className="overflow-hidden text-ellipsis whitespace-nowrap">
              {item.title}
            </span>
            <Iconify iconify="lucide:arrow-up-right" size={11} />
          </Link>
        ))}
      </div>
      <Link
        className="ml-auto inline-flex max-w-42.5 shrink-0 items-center gap-1.5 rounded-lg border-0 bg-transparent px-2.25 py-1.5 text-meta text-muted-foreground hover:border-[var(--accent-border)] hover:text-primary"
        href="/history"
      >
        {text(locale, "All history", "全部记录")}
      </Link>
    </div>
  );
}

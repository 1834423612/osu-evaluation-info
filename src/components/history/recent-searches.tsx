"use client";
import { TermCampusContext } from "@/components/ui/campus-label";
import { useSyncExternalStore } from "react";
import Link from "next/link";
import type { Route } from "next";
import { Iconify } from "@/components/ui/icons";
import { historyReplayHref, type HistoryEntry } from "@/lib/history/model";
import { historyDescription } from "@/lib/history/presentation";
import { readHistory, subscribeHistory } from "@/lib/history/store";
import { text, type Locale } from "@/lib/i18n";
import { HistoryScroll } from "./history-scroll";
const empty: HistoryEntry[] = [];

export function RecentSearches({
  locale,
  onRestore,
}: {
  locale: Locale;
  onRestore: (href: string) => void;
}) {
  const entries = useSyncExternalStore(
    subscribeHistory,
    readHistory,
    () => empty,
  );
  const searches = entries.filter((item) => item.kind === "search").slice(0, 4);
  if (!searches.length) return null;
  const label = text(locale, "Recent searches", "最近搜索");
  return (
    <section
      className="mt-1 grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-1 text-meta text-muted-foreground sm:gap-2"
      aria-label={label}
      data-telemetry-private
    >
      <h2 className="flex min-h-9 items-center gap-1.5 font-medium">
        <Iconify iconify="lucide:history" size={15} />
        <span className="max-sm:sr-only">{label}</span>
      </h2>
      <HistoryScroll label={label}>
        <ul className="flex w-max items-center divide-x divide-border">
          {searches.map((item) => {
            const href = historyReplayHref(item);
            const { title, context, details } = historyDescription(
              item,
              locale,
            );
            return (
              <li key={item.id}>
                <Link
                  className="group inline-flex min-h-9 items-center gap-2 px-2 whitespace-nowrap hover:text-primary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary sm:px-3"
                  href={href as Route}
                  prefetch={false}
                  scroll={false}
                  onNavigate={(event) => {
                    event.preventDefault();
                    onRestore(href);
                  }}
                >
                  <strong className="font-medium text-foreground group-hover:text-primary group-hover:underline group-focus-visible:text-primary">
                    {title}
                  </strong>
                  <small className="text-meta font-normal text-muted-foreground">
                    {context && (
                      <TermCampusContext value={context} locale={locale} />
                    )}
                    {context && details ? " · " : ""}
                    {details}
                  </small>
                </Link>
              </li>
            );
          })}
        </ul>
      </HistoryScroll>
      <Link
        href="/history"
        className="inline-flex min-h-9 items-center gap-1 px-1 font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
      >
        {text(locale, "All history", "全部记录")}
        <Iconify iconify="lucide:arrow-right" size={14} />
      </Link>
    </section>
  );
}

"use client";
import { TermCampusContext } from "@/components/ui/campus-label";
import { useSyncExternalStore } from "react";
import Link from "next/link";
import type { Route } from "next";
import { Iconify } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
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
    <section className="mt-3 min-w-0" aria-label={label} data-telemetry-private>
      <div className="mb-1 flex items-center justify-between gap-2 text-meta text-muted-foreground">
        <h2 className="flex items-center gap-1.5 text-control font-medium">
          <Iconify iconify="lucide:history" size={14} />
          {label}
        </h2>
        <Button asChild variant="ghost" size="xs">
          <Link href="/history">{text(locale, "All history", "全部记录")}</Link>
        </Button>
      </div>
      <HistoryScroll label={label}>
        <ul className="flex w-max min-w-full items-center gap-2 p-0.5">
          {searches.map((item) => {
            const href = historyReplayHref(item);
            const { title, context, details } = historyDescription(
              item,
              locale,
            );
            return (
              <li key={item.id}>
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="h-auto items-start py-1.5"
                >
                  <Link
                    href={href as Route}
                    prefetch={false}
                    scroll={false}
                    onNavigate={(event) => {
                      event.preventDefault();
                      onRestore(href);
                    }}
                  >
                    <span className="grid gap-0.5 text-left">
                      <strong className="text-control font-medium">
                        {title}
                      </strong>
                      <small className="text-meta font-normal text-muted-foreground">
                        {context && (
                          <TermCampusContext value={context} locale={locale} />
                        )}
                        {context && details ? " · " : ""}
                        {details}
                      </small>
                    </span>
                  </Link>
                </Button>
              </li>
            );
          })}
        </ul>
      </HistoryScroll>
    </section>
  );
}

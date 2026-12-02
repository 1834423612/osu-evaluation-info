"use client";
import { ScrollArea } from "radix-ui";
import type { ReactNode } from "react";

/** Keep time and row actions visible while long catalog selections scroll. */
export function HistoryScroll({
  children,
  label,
}: {
  children: ReactNode;
  label: string;
}) {
  return (
    <ScrollArea.Root type="auto" className="relative min-w-0">
      <ScrollArea.Viewport
        data-slot="history-scroll"
        role="region"
        aria-label={label}
        tabIndex={0}
        className="w-full rounded-sm pb-1.5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
      >
        {children}
      </ScrollArea.Viewport>
      <ScrollArea.Scrollbar
        orientation="horizontal"
        className="flex h-1.5 touch-none flex-col p-px select-none"
      >
        <ScrollArea.Thumb className="flex-1 rounded-full bg-muted-foreground/50" />
      </ScrollArea.Scrollbar>
    </ScrollArea.Root>
  );
}

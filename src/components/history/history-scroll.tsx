"use client";
import { ScrollArea } from "radix-ui";
import { useEffect, useRef, type ReactNode } from "react";

/** Keep time and row actions visible while long catalog selections scroll. */
export function HistoryScroll({
  children,
  label,
  pinned = false,
}: {
  children: ReactNode;
  label: string;
  pinned?: boolean;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = viewport.current;
    if (!node || !pinned) return;
    // Only the pinned columns need this cue. Track both the available
    // width and content changes such as filtering or switching languages.
    const markOverflow = () => {
      node.toggleAttribute("data-overflow-left", node.scrollLeft > 1);
      node.toggleAttribute(
        "data-overflow-right",
        node.scrollWidth - node.clientWidth - node.scrollLeft > 1,
      );
    };
    const observer = new ResizeObserver(markOverflow);
    observer.observe(node);
    if (node.firstElementChild) observer.observe(node.firstElementChild);
    node.addEventListener("scroll", markOverflow, { passive: true });
    markOverflow();
    return () => {
      observer.disconnect();
      node.removeEventListener("scroll", markOverflow);
      node.removeAttribute("data-overflow-left");
      node.removeAttribute("data-overflow-right");
    };
  }, [pinned]);
  return (
    <ScrollArea.Root type="auto" className="relative min-w-0">
      <ScrollArea.Viewport
        ref={viewport}
        data-slot="history-scroll"
        role="region"
        aria-label={label}
        tabIndex={0}
        className="group/history w-full rounded-sm pb-1.5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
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

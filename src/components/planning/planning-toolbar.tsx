"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { text, type Locale } from "@/lib/i18n";
export function PlanningToolbar({
  locale,
  children,
}: {
  title: string;
  locale: Locale;
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null),
    anchor = useRef<HTMLSpanElement>(null),
    [stuck, setStuck] = useState(false);
  useEffect(() => {
    const toolbar = root.current,
      main = toolbar?.closest("main"),
      header = document.querySelector<HTMLElement>(".app-header");
    let intersection: IntersectionObserver | undefined;
    const measure = () => {
      if (!toolbar) return;
      const style = getComputedStyle(toolbar);
      const top = parseFloat(style.top) || 0;
      const pinned = style.position === "sticky";
      main?.style.setProperty(
        "--planning-tools-offset",
        Math.ceil(
          (pinned ? toolbar.getBoundingClientRect().height : 0) + top + 16,
        ) + "px",
      );
      intersection?.disconnect();
      if (!pinned) {
        setStuck(false);
        return;
      }
      intersection = new IntersectionObserver(
        ([entry]) =>
          setStuck(!entry.isIntersecting && entry.boundingClientRect.top < top),
        { rootMargin: "-" + top + "px 0px 0px 0px", threshold: [0, 1] },
      );
      if (anchor.current) intersection.observe(anchor.current);
    };
    const observer = new ResizeObserver(measure);
    if (toolbar) observer.observe(toolbar);
    if (header) observer.observe(header);
    const heightQuery = window.matchMedia("(min-height: 32rem)");
    heightQuery.addEventListener("change", measure);
    measure();
    return () => {
      heightQuery.removeEventListener("change", measure);
      observer.disconnect();
      intersection?.disconnect();
      main?.style.removeProperty("--planning-tools-offset");
    };
  }, []);
  return (
    <>
      <span
        ref={anchor}
        className="pointer-events-none mb-[-1px] block h-[1px]"
        aria-hidden="true"
      />
      <div
        ref={root}
        className="top-[calc(var(--app-header-height)+4px)] z-[35] mb-2 w-full min-w-0 rounded-lg border border-border bg-card px-1.5 py-1.5 data-stuck:border-transparent data-stuck:shadow-md max-[600px]:py-1 max-[430px]:[&_[data-mobile-planning-tools]_button_>_span]:sr-only [@media(min-height:32rem)]:sticky"
        data-stuck={stuck || undefined}
        role="region"
        aria-label={text(locale, "Planning tools", "规划工具栏")}
        data-telemetry-private
      >
        <div className="flex min-w-0 flex-wrap items-center justify-end gap-2 max-[600px]:flex-nowrap max-[600px]:justify-between max-[600px]:gap-[5px] max-[600px]:[&_[data-mobile-planning-tools]]:block max-[600px]:[&_[data-mobile-planning-tools]]:shrink-0 max-[600px]:[&_[data-mobile-planning-tools]]:pl-1 max-[600px]:[&_[data-mobile-planning-tools]]:[border-left:1px_solid_var(--line)] [&_[data-plan-library]]:m-0 [&_[data-plan-library]]:min-w-[min(100%,_380px)] [&_[data-plan-library]]:[flex:1] [&_[data-plan-library]]:p-0 [&_[data-plan-library]]:[border:0] max-[600px]:[&_[data-plan-library]]:min-w-0 max-[600px]:[&_[data-plan-library]]:[flex:1] [&_[data-plan-library]_label]:min-w-0 [&_[data-plan-library]_label]:[flex:1] [&_[data-plan-library]_label_>_strong]:hidden [&_[data-plan-library]_p]:hidden [&_[data-planning-tools]]:m-0 [&_[data-planning-tools]]:max-w-full [&_[data-planning-tools]]:flex-nowrap [&_[data-planning-tools]]:overflow-x-auto [&_[data-planning-tools]_>_button]:[flex:0_0_auto] [&_[data-planning-tools]_>_button]:whitespace-nowrap max-[600px]:[&_[data-planning-tools][data-global]]:hidden">
          {children}
        </div>
      </div>
    </>
  );
}

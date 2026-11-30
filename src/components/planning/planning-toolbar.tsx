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
      if (main && header) {
        main.style.setProperty(
          "--planning-header-height",
          header.getBoundingClientRect().height + "px",
        );
      }
      const top = parseFloat(getComputedStyle(toolbar).top) || 0;
      main?.style.setProperty(
        "--planning-tools-offset",
        Math.ceil(toolbar.getBoundingClientRect().height + top + 16) + "px",
      );
      intersection?.disconnect();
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
    measure();
    return () => {
      observer.disconnect();
      intersection?.disconnect();
      main?.style.removeProperty("--planning-tools-offset");
      main?.style.removeProperty("--planning-header-height");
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
        className="sticky top-[calc(var(--planning-header-height,3.5rem)+4px)] z-[35] m-[0_auto_22px] max-w-295 min-w-0 rounded-[10px] bg-card p-[10px_12px] [border:1px_solid_var(--line)] max-[600px]:mb-3.5 max-[600px]:max-w-full max-[600px]:rounded-[8px] max-[600px]:p-[3px_5px] [&[data-stuck]]:[border-color:color-mix(in_srgb,_var(--primary)_42%,_var(--line))] [&[data-stuck]]:[box-shadow:0_8px_26px_color-mix(in_srgb,_var(--ink)_12%,_transparent)]"
        data-stuck={stuck || undefined}
        role="region"
        aria-label={text(locale, "Planning tools", "规划工具栏")}
        data-telemetry-private
      >
        <div className="flex min-w-0 flex-wrap items-center justify-center gap-3 max-[600px]:flex-nowrap max-[600px]:justify-between max-[600px]:gap-[5px] max-[600px]:[&_[data-mobile-planning-tools]]:block max-[600px]:[&_[data-mobile-planning-tools]]:shrink-0 max-[600px]:[&_[data-mobile-planning-tools]]:pl-1 max-[600px]:[&_[data-mobile-planning-tools]]:[border-left:1px_solid_var(--line)] [&_[data-plan-library]]:m-0 [&_[data-plan-library]]:min-w-[min(100%,_380px)] [&_[data-plan-library]]:[flex:1] [&_[data-plan-library]]:p-0 [&_[data-plan-library]]:[border:0] max-[600px]:[&_[data-plan-library]]:min-w-0 max-[600px]:[&_[data-plan-library]]:[flex:1] [&_[data-plan-library]_label]:min-w-0 [&_[data-plan-library]_label]:[flex:1] [&_[data-plan-library]_label_>_strong]:hidden [&_[data-plan-library]_p]:hidden [&_[data-planning-tools]]:m-0 [&_[data-planning-tools]]:max-w-full [&_[data-planning-tools]]:flex-nowrap [&_[data-planning-tools]]:overflow-x-auto [&_[data-planning-tools]_>_button]:[flex:0_0_auto] [&_[data-planning-tools]_>_button]:whitespace-nowrap max-[600px]:[&_[data-planning-tools][data-global]]:hidden">
          {children}
        </div>
      </div>
    </>
  );
}

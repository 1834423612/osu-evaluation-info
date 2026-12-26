"use client";
import {
  createContext,
  useContext,
  useMemo,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";

type Dock = {
  slot: HTMLDivElement | null;
  mount: (el: HTMLDivElement | null) => void;
};
const Bar = createContext<Dock | null>(null);

// Radix opens a menu on pointerdown. Inside the snap track that would
// immediately lock scrolling, before a touch can turn into a swipe.
export function useToolbarMenu() {
  const [open, onOpenChange] = useState(false);
  return {
    root: { open, onOpenChange },
    trigger: {
      onPointerDown: (event: React.PointerEvent<HTMLButtonElement>) => {
        if (event.button === 0) event.preventDefault();
      },
      onClick: () => onOpenChange(!open),
    },
  };
}
export function PlanningBarProvider({ children }: { children: ReactNode }) {
  const [slot, mount] = useState<HTMLDivElement | null>(null);
  const value = useMemo(() => ({ slot, mount }), [slot]);
  return <Bar.Provider value={value}>{children}</Bar.Provider>;
}

// The toolbar owns one scroll-snap track. Keep the actual buttons mounted
// through a portal, so scrolling never re-creates a menu or an open export.
export function ResultTools({ children }: { children: ReactNode }) {
  const dock = useContext(Bar);
  const marker = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = marker.current,
      slot = dock?.slot;
    if (!slot || !node) return;
    const track = slot.parentElement!;
    // The switch is a sibling of the track. Flipping to a taller slide
    // may itself push the result across the observer's viewport boundary.
    const toolbar = track.closest("[data-plan-dock]") ?? track;
    function activate(result: boolean) {
      track.scrollTo({
        left: result ? track.clientWidth : 0,
        behavior: "instant",
      });
      track.dispatchEvent(new Event("scroll"));
    }
    const region = node.closest("[data-study-result]") ?? node;
    const views = track.closest("main")?.querySelector("[data-planning-views]");
    const observer = new IntersectionObserver(() => {
      // A passive calculation or scroll must not make the focused slide inert.
      if (
        toolbar.contains(document.activeElement) ||
        document.activeElement?.closest("[data-plan-settings]")
      )
        return;
      const rect = region.getBoundingClientRect();
      if (
        rect.top >= innerHeight ||
        (views && views.getBoundingClientRect().bottom > 0)
      )
        activate(false);
      else if (rect.bottom > 0) activate(true);
    });
    const reveal = () => activate(true);
    const profile = () => activate(false);
    region.addEventListener("reveal-plan-tools", profile);
    region.addEventListener("reveal-study-tools", reveal);
    observer.observe(region);
    if (views) observer.observe(views);
    return () => {
      observer.disconnect();
      region.removeEventListener("reveal-study-tools", reveal);
      region.removeEventListener("reveal-plan-tools", profile);
      activate(false);
    };
  }, [dock]);
  if (!dock?.slot) return children;
  return (
    <>
      <div ref={marker} className="hidden" data-result-anchor="" />
      {createPortal(children, dock.slot)}
    </>
  );
}

export function PlanningToolbar({
  locale,
  children,
}: {
  title: string;
  locale: Locale;
  children: ReactNode;
}) {
  const dock = useContext(Bar);
  const root = useRef<HTMLDivElement>(null),
    track = useRef<HTMLDivElement>(null),
    profile = useRef<HTMLDivElement>(null);
  const [hasResults, setHasResults] = useState(false),
    [result, setResult] = useState(false);
  const flip = () => {
    const el = track.current;
    if (el)
      el.scrollTo({
        left: el.scrollLeft > el.clientWidth / 2 ? 0 : el.clientWidth,
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      });
  };
  useLayoutEffect(() => {
    const node = root.current,
      el = track.current,
      first = profile.current,
      second = dock?.slot;
    if (!node || !el || !first || !second) return;
    const main = node.closest("main");
    let oldWidth = 0;
    let onRight = false;
    function measure() {
      if (!node || !el || !first || !second) return;
      const ready = !!second.childElementCount;
      if (oldWidth !== el.clientWidth && oldWidth && onRight && ready)
        el.scrollLeft = el.clientWidth;
      oldWidth = el.clientWidth;
      const progress = ready
        ? Math.min(1, Math.max(0, el.scrollLeft / Math.max(1, el.clientWidth)))
        : 0;
      onRight = progress >= 0.5;
      const left = first.offsetHeight,
        right = second.offsetHeight;
      // Reserve the visible height so the first navigation row is reachable
      // even when a restored schedule is already visible at the page top.
      const height = Math.ceil(left + (right - left) * progress);
      node.style.height = height + "px";
      el.style.height = height + "px";
      main?.style.setProperty(
        "--planning-tools-offset",
        Math.ceil(parseFloat(getComputedStyle(node).top) + height + 10) + "px",
      );
      setHasResults(ready);
      setResult(onRight);
    }
    const size = new ResizeObserver(measure);
    size.observe(first);
    size.observe(second);
    const header = document.querySelector(".app-header");
    if (header) size.observe(header);
    const change = new MutationObserver(measure);
    change.observe(second, { childList: true });
    // Attach to the physical track. Both the schedule controls and the
    // overlay menus are portals, and React bubbling follows the logical tree.
    let start: PointerEvent | null = null,
      dragged = false;
    const down = (e: PointerEvent) => {
      if (e.isPrimary) {
        start = e;
        dragged = false;
      }
    };
    const move = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.pointerId) return;
      const dx = Math.abs(e.clientX - start.clientX);
      if (dx >= 6 && dx > Math.abs(e.clientY - start.clientY)) dragged = true;
    };
    const cancel = (e: PointerEvent) => {
      if (start?.pointerId === e.pointerId) dragged = true;
    };
    const click = (e: MouseEvent) => {
      if (e.detail && dragged) {
        e.preventDefault();
        e.stopPropagation();
      }
      start = null;
      dragged = false;
    };
    const abort = new AbortController();
    const capture = { capture: true, signal: abort.signal };
    el.addEventListener("pointerdown", down, capture);
    el.addEventListener("pointermove", move, capture);
    el.addEventListener("pointercancel", cancel, capture);
    el.addEventListener("click", click, capture);
    el.addEventListener("scroll", measure, { passive: true });
    measure();
    return () => {
      abort.abort();
      el.removeEventListener("scroll", measure);
      change.disconnect();
      size.disconnect();
      main?.style.removeProperty("--planning-tools-offset");
    };
  }, [dock]);
  return (
    <div
      ref={root}
      role="region"
      data-plan-dock=""
      data-telemetry-private
      className="sticky top-[var(--app-header-height)] z-[35] mb-2 min-w-0"
      aria-label={text(locale, "Planning tools", "规划工具栏")}
    >
      <div className="relative flex min-w-0 items-start rounded-xl border border-border bg-card shadow-sm max-[1430px]:[&_[data-mobile-planning-tools]]:block max-[1430px]:[&_[data-planning-tools][data-global]]:hidden">
        <div
          data-plan-track=""
          ref={track}
          className="relative flex min-w-0 flex-1 snap-x snap-mandatory [scrollbar-width:none] items-start overflow-x-auto overflow-y-hidden overscroll-x-contain [&::-webkit-scrollbar]:hidden"
        >
          <div
            ref={profile}
            inert={result}
            data-plan-slide="profile"
            className="w-full min-w-0 shrink-0 snap-start px-1.5 py-1.5 max-[600px]:py-1 max-[430px]:[&_[data-mobile-planning-tools]_button_>_span]:sr-only"
          >
            <div className="flex min-w-0 flex-wrap items-center justify-end gap-2 max-[600px]:flex-nowrap max-[600px]:justify-between max-[600px]:gap-[5px] max-[600px]:[&_[data-mobile-planning-tools]]:block max-[600px]:[&_[data-mobile-planning-tools]]:shrink-0 max-[600px]:[&_[data-mobile-planning-tools]]:pl-1 max-[600px]:[&_[data-mobile-planning-tools]]:[border-left:1px_solid_var(--line)] [&_[data-plan-library]]:m-0 [&_[data-plan-library]]:min-w-[min(100%,_380px)] [&_[data-plan-library]]:[flex:1] [&_[data-plan-library]]:p-0 [&_[data-plan-library]]:[border:0] max-[600px]:[&_[data-plan-library]]:min-w-0 max-[600px]:[&_[data-plan-library]]:[flex:1] [&_[data-plan-library]_label]:min-w-0 [&_[data-plan-library]_label]:[flex:1] [&_[data-plan-library]_label_>_strong]:hidden [&_[data-plan-library]_p]:hidden [&_[data-planning-tools]]:m-0 [&_[data-planning-tools]]:max-w-full [&_[data-planning-tools]]:flex-nowrap [&_[data-planning-tools]]:overflow-x-auto [&_[data-planning-tools]_>_button]:[flex:0_0_auto] [&_[data-planning-tools]_>_button]:whitespace-nowrap max-[600px]:[&_[data-planning-tools][data-global]]:hidden">
              {children}
            </div>
          </div>
          <div
            ref={dock?.mount}
            data-plan-slide="results"
            inert={!result}
            className="@container/ref w-full min-w-0 shrink-0 snap-start p-1.5 empty:hidden"
          />
        </div>
        {hasResults && (
          <button
            type="button"
            data-toolbar-switch=""
            aria-label={
              result
                ? text(locale, "Show plan tools", "显示资料工具")
                : text(locale, "Show schedule views", "显示排课工具")
            }
            title={
              result
                ? text(locale, "Plan tools", "资料工具")
                : text(locale, "Schedule views", "排课视图")
            }
            onClick={(event) => {
              event.currentTarget.focus({ preventScroll: true });
              flip();
            }}
            className="grid min-h-11 w-10 shrink-0 cursor-pointer place-content-center justify-items-center gap-1.5 self-stretch rounded-r-xl border-l border-border bg-muted/60 text-[#215954] hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring dark:text-foreground"
          >
            <Iconify
              iconify={
                result ? "lucide:clipboard-list" : "lucide:calendar-days"
              }
              size={17}
            />
            <span className="flex gap-1" aria-hidden>
              <span
                className={
                  result
                    ? "size-1 rounded-full bg-current opacity-35"
                    : "h-1 w-3 rounded-full bg-current"
                }
              />
              <span
                className={
                  result
                    ? "h-1 w-3 rounded-full bg-current"
                    : "size-1 rounded-full bg-current opacity-35"
                }
              />
            </span>
          </button>
        )}
      </div>
    </div>
  );
}

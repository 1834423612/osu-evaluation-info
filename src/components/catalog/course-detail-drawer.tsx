"use client";

import {
  useSyncExternalStore,
  type ComponentProps,
  type ReactNode,
  type RefObject,
} from "react";
import { Drawer, DrawerContent } from "@/components/ui/drawer";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { text, type Locale } from "@/lib/i18n";
import type { DetailTab } from "./course-detail-workspace";

const MOBILE_VIEWPORT = "(max-width: 800px)";
function subscribeToViewport(onChange: () => void) {
  const media = window.matchMedia(MOBILE_VIEWPORT);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}
function isMobileViewport() {
  return window.matchMedia(MOBILE_VIEWPORT).matches;
}
function useMobileViewport() {
  return useSyncExternalStore(
    subscribeToViewport,
    isMobileViewport,
    () => false,
  );
}

export function CourseDetailDrawer({
  tab,
  detailId,
  locale,
  opener: detailOpener,
  onClose: closeDetails,
  planning,
  children,
}: {
  tab: DetailTab | null;
  detailId: string;
  locale: Locale;
  opener: RefObject<HTMLElement | null>;
  onClose: () => void;
  planning?: boolean;
  children: (mobile: boolean) => ReactNode;
}) {
  const isMobile = useMobileViewport();
  const events: Pick<
    ComponentProps<typeof SheetContent>,
    "onCloseAutoFocus" | "onInteractOutside" | "onEscapeKeyDown"
  > = {
    onCloseAutoFocus(event) {
      if (detailOpener.current?.isConnected) {
        event.preventDefault();
        detailOpener.current.focus({ preventScroll: true });
      }
    },
    onInteractOutside(event) {
      if (planning) {
        event.preventDefault();
        return;
      }
      const target = event.detail.originalEvent.target;
      if (
        target instanceof Element &&
        target.closest(
          ".action-toast, [data-language-notice], [data-translation-popover], [data-page-share]",
        )
      )
        event.preventDefault();
    },
    onEscapeKeyDown(event) {
      if (
        event.target instanceof Element &&
        event.target.closest("[data-trend-point]") &&
        event.target
          .closest("[data-trend-chart]")
          ?.querySelector("[data-trend-tooltip]")
      )
        event.preventDefault();
    },
  };
  const context = planning
    ? {
        "data-analytics-area": "planning_course_details",
        "data-telemetry-private": "",
        "aria-label": text(locale, "Course details", "课程详情"),
        "aria-labelledby": undefined,
      }
    : {};
  const open = Boolean(tab);
  const onOpenChange = (open: boolean) => {
    if (!open) closeDetails();
  };
  const details = open && children(isMobile);
  return isMobile ? (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      shouldScaleBackground={false}
      autoFocus
      handleOnly
    >
      <DrawerContent
        className="course-detail-drawer h-[94dvh] max-h-[94dvh] w-full max-w-full overflow-clip overscroll-none rounded-[16px_16px_0_0] border-border bg-white p-0 data-[vaul-drawer-direction=bottom]:max-h-[94dvh] [&::after]:hidden [&>[data-slot=drawer-handle]]:z-10 [&>[data-slot=drawer-handle]]:-mb-3 [@media_(hover:_none),_(pointer:_coarse)]:rounded-[17px_17px_0_0]"
        onHandleDismiss={closeDetails}
        handleLabel={text(
          locale,
          "Drag down to close course details",
          "向下拖动关闭课程详情",
        )}
        {...events}
        {...context}
      >
        {details}
      </DrawerContent>
    </Drawer>
  ) : (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className={`course-detail-panel ${tab === "syllabus" ? "w-[min(1120px,_96vw)]" : "w-[min(760px,_91vw)]"} max-w-none gap-0 overflow-clip [border-left-color:var(--line)] bg-white p-0`}
        showCloseButton={false}
        aria-describedby={`${detailId}-description`}
        {...events}
        {...context}
      >
        {details}
      </SheetContent>
    </Sheet>
  );
}

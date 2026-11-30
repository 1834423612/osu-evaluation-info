"use client";
import { useEffect, useState, useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { createPortal } from "react-dom";
import { Iconify } from "@/components/ui/icons";
import { BrandMascot } from "@/components/brand/brand-mascot";
import { usePreferences } from "@/hooks/use-preferences";
import { text } from "@/lib/i18n";
type ToastDetail = {
  added?: boolean;
  message?: string;
  label?: string;
  undo?: () => void;
  error?: "capacity" | "storage" | "failed";
  limit?: number;
  tone?: "success" | "error" | "info";
};
export function ActionToast() {
  const { locale } = usePreferences();
  const [toast, setToast] = useState<ToastDetail | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [container, setContainer] = useState<Element | null>(null);
  const surface = useRef<HTMLDivElement>(null);
  const previousSize = useRef<{
    width: number;
    height: number;
  } | null>(null);
  useLayoutEffect(() => {
    const element = surface.current;
    if (!element || !toast) {
      previousSize.current = null;
      return;
    }
    const rect = element.getBoundingClientRect(),
      old = previousSize.current;
    previousSize.current = { width: rect.width, height: rect.height };
    if (old && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const animation = element.animate(
        [
          { width: old.width + "px", height: old.height + "px" },
          { width: rect.width + "px", height: rect.height + "px" },
        ],
        { duration: 320, easing: "cubic-bezier(.16,1,.3,1)" },
      );
      return () => animation.cancel();
    }
  }, [toast]);
  useEffect(() => {
    const onToast = (event: Event) => {
      setLeaving(false);
      setToast((event as CustomEvent<ToastDetail>).detail);
    };
    window.addEventListener("course-atlas:toast", onToast);
    window.addEventListener("course-atlas:save-error", onToast);
    return () => {
      window.removeEventListener("course-atlas:toast", onToast);
      window.removeEventListener("course-atlas:save-error", onToast);
    };
  }, []);
  useLayoutEffect(() => {
    if (!toast) return;
    // A picker can dispatch the toast and close in the same React update.
    // Keep its actions inside the remaining modal's pointer and focus scope.
    const followDialog = () => {
      const open = document.querySelectorAll<HTMLElement>(
        '[role="dialog"][data-state="open"]',
      );
      setContainer(
        Array.from(open)
          .filter((node) => !node.closest('[aria-hidden="true"]'))
          .at(-1) ?? null,
      );
    };
    followDialog();
    const observer = new MutationObserver(followDialog);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-state", "aria-hidden"],
    });
    return () => observer.disconnect();
  }, [toast]);
  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setLeaving(true), 4500);
    return () => window.clearTimeout(timeout);
  }, [toast]);
  useEffect(() => {
    if (!leaving) return;
    const timeout = window.setTimeout(() => setToast(null), 170);
    return () => window.clearTimeout(timeout);
  }, [leaving]);
  if (!toast) return null;
  return createPortal(
    <div
      ref={surface}
      className={cn(
        "action-toast rr-block flex w-[max-content] [animation:toast-enter_300ms_cubic-bezier(0.16,_1,_0.3,_1)] items-center gap-[9px] rounded-[18px] p-[12px_14px] text-meta [color:#126348] [box-shadow:0_10px_36px_#18392b1a] [background:#f4fffa] [border:1px_solid_#bce8d6] [transition:background_220ms,_color_220ms,_border-color_220ms] [&_>_span]:min-w-0 [&_>_span]:overflow-hidden [&_>_span]:text-ellipsis [&_>_span]:whitespace-nowrap [&_button]:inline-flex [&_button]:items-center [&_button]:gap-1 [&_button]:text-meta [&_button]:whitespace-nowrap [&_button]:[transition-property:color,_background-color,_border-color,_opacity,_transform] [&_button]:[transition-duration:var(--motion-fast)] [&_button]:[transition-timing-function:var(--ease-out-ui)] [&_button:active]:[transform:scale(0.97)] [&[data-state='error']]:[border-color:#e3c394] [&[data-state='error']]:[color:#774d16] [&[data-state='error']]:[background:#fff8ed] [&[data-state='removed']]:border-border [&[data-state='removed']]:text-secondary-foreground [&[data-state='removed']]:[background:var(--subtle-surface)] [@media_(prefers-reduced-motion:_no-preference)]:[&[data-phase='closing']]:[animation:toast-dismiss_160ms_var(--ease-in-ui)_both] [@media_(prefers-reduced-motion:_reduce)]:[animation:none]! [@media_(prefers-reduced-motion:_reduce)]:[&[data-phase='closing']]:[animation:none]!",
        container?.getAttribute("data-dialog-feedback") === "inline"
          ? "relative mx-3 mb-[max(12px,env(safe-area-inset-bottom))] max-w-[calc(100%_-_24px)] shrink-0 self-center"
          : "fixed top-[max(18px,_env(safe-area-inset-top))] left-[50%] z-[100] max-w-[calc(100vw_-_24px)] [transform:translateX(-50%)]",
      )}
      data-telemetry-private
      data-state={
        toast.error || toast.tone === "error"
          ? "error"
          : toast.added
            ? "added"
            : "removed"
      }
      data-phase={leaving ? "closing" : "open"}
      role="status"
      aria-live="polite"
      aria-atomic="true"
      style={{ pointerEvents: "auto" }}
    >
      {toast.error || toast.tone === "error" ? (
        <Iconify iconify="lucide:circle-alert" size={17} aria-hidden="true" />
      ) : toast.message ? (
        toast.tone === "info" ? (
          <Iconify iconify="lucide:info" size={17} aria-hidden="true" />
        ) : (
          <Iconify iconify="lucide:circle-check" size={17} aria-hidden="true" />
        )
      ) : toast.added ? (
        <BrandMascot expression="belly-laugh" size={32} eager />
      ) : (
        <Iconify iconify="lucide:bookmark" size={17} aria-hidden="true" />
      )}
      <span>
        {toast.message
          ? toast.message
          : toast.error
            ? toast.error === "capacity"
              ? text(
                  locale,
                  `Collection is full (${toast.limit}).`,
                  `收藏已满（${toast.limit}）。`,
                )
              : toast.error === "storage"
                ? text(
                    locale,
                    "Browser storage is full.",
                    "浏览器存储空间已满。",
                  )
                : text(locale, "Could not save this item.", "未能保存此项目。")
            : toast.added
              ? text(locale, "Saved", "已收藏")
              : text(locale, "Removed", "已取消收藏")}{" "}
        <strong>{toast.label}</strong>
      </span>
      {toast.undo ? (
        <button
          type="button"
          onClick={() => {
            setLeaving(true);
            toast.undo?.();
          }}
        >
          <Iconify iconify="lucide:rotate-ccw" size={14} aria-hidden="true" />
          {text(locale, "Undo", "撤回")}
        </button>
      ) : null}
      <button
        type="button"
        className="ml-1"
        aria-label={text(locale, "Dismiss", "关闭提示")}
        onClick={() => setLeaving(true)}
      >
        <Iconify iconify="lucide:x" size={15} aria-hidden="true" />
      </button>
    </div>,
    container ?? document.body,
  );
}

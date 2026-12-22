"use client";
import { useRef, useLayoutEffect } from "react";
import {
  useFloatingLauncher,
  useLauncherHost,
} from "@/components/layout/use-floating-launcher";
import { Button } from "@/components/ui/button";
import { Pencil, Send } from "@/components/ui/icons";
import { usePreferences } from "@/hooks/use-preferences";
import { createPortal } from "react-dom";

let returnFocus = false;

export function Launcher({
  onOpen,
  draft,
  dock = false,
}: {
  onOpen: () => void;
  draft: boolean;
  dock?: boolean;
}) {
  const zh = usePreferences().locale === "zh";
  const { dialog, host } = useLauncherHost();
  const launcher = useRef<HTMLButtonElement>(null);
  useFloatingLauncher(launcher, "feedback", dialog ? null : host);
  useLayoutEffect(() => {
    if (!returnFocus || !host || !launcher.current) return;
    const frame = requestAnimationFrame(() => {
      returnFocus = false;
      if (document.activeElement === document.body)
        launcher.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [host]);
  const label = draft
    ? zh
      ? "继续填写反馈"
      : "Resume feedback"
    : zh
      ? "发送反馈"
      : "Give feedback";
  const button = (
    <Button
      type="button"
      aria-label={label}
      title={label}
      aria-description={
        dialog
          ? undefined
          : zh
            ? "拖动或按方向键移动，按 Esc 取消。"
            : "Drag or use arrow keys to move. Escape cancels."
      }
      aria-keyshortcuts={
        dialog ? undefined : "ArrowUp ArrowDown ArrowLeft ArrowRight Escape"
      }
      ref={launcher}
      data-feedback-launcher
      data-dock={dock ? "" : undefined}
      data-edge={!draft ? "" : undefined}
      data-floating-obstacle
      data-feedback-ui
      data-vaul-no-drag
      size="icon"
      variant="default"
      className="pointer-events-auto fixed right-3 bottom-[calc(84px+env(safe-area-inset-bottom))] z-[8010] cursor-grab touch-none rounded-full border-2 border-white bg-[#144ec0] text-white shadow-[0_3px_14px_rgb(7_39_102/0.24)] transition-[background-color,box-shadow] select-none hover:bg-[#133e91] hover:shadow-[0_4px_20px_rgb(7_39_102/0.32)] active:cursor-grabbing data-[floating-side=left]:rounded-l-none data-[floating-side=left]:rounded-r-xl data-[floating-side=left]:border-l-0 data-[floating-side=right]:rounded-l-xl data-[floating-side=right]:rounded-r-none data-[floating-side=right]:border-r-0 motion-reduce:transition-none max-xl:data-dock:w-8 max-sm:data-edge:w-8 sm:right-5 sm:bottom-16 print:hidden [body:has([data-debug-tools][data-expanded])_&]:invisible max-md:[body:has(main_:is(input,textarea):focus)_&]:invisible"
      onClick={(event) => {
        event.stopPropagation();
        returnFocus = event.detail === 0;
        onOpen();
      }}
    >
      {draft ? <Pencil className="size-5" /> : <Send className="size-[21px]" />}
      {draft && (
        <span
          aria-hidden
          className="absolute top-0 right-0 size-3 rounded-full border-2 border-card bg-[#2de5d2]"
        />
      )}
    </Button>
  );
  // A modal owns its controls and focus. Course and review dialogs have
  // an inline correction trigger and do not need a second floating action.
  return host && (!dialog || draft) ? createPortal(button, host) : null;
}

"use client";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Iconify } from "@/components/ui/icons";
import { useLocaleNotice } from "@/hooks/use-preferences";
export function LanguageNotice() {
  const { notice, dismiss, switchTo } = useLocaleNotice();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!notice || hovered || focused) return;
    const timeout = window.setTimeout(
      dismiss,
      notice.kind === "suggestion" ? 10000 : 8000,
    );
    return () => window.clearTimeout(timeout);
  }, [notice, dismiss, hovered, focused]);
  if (!notice) return null;
  const changed = notice.kind === "changed";
  const target = changed
    ? notice.previousLocale
    : notice.locale === "zh"
      ? "en"
      : "zh";
  const displayLocale = changed ? notice.locale : target;
  const english = displayLocale === "en";
  const actionLabel = changed
    ? target === "en"
      ? "Back to English"
      : "切回中文"
    : target === "en"
      ? "Switch to English"
      : "切换到中文";
  function dismissNotice() {
    setHovered(false);
    setFocused(false);
    dismiss();
  }
  return createPortal(
    <div
      className="pointer-events-auto fixed top-[calc(env(safe-area-inset-top,_0px)_+_92px)] left-[50%] z-[130] flex w-[max-content] max-w-[min(440px,_calc(100vw_-_24px))] [transform:translateX(-50%)] items-center gap-2 rounded-[10px] bg-card p-[6px_8px_6px_12px] text-foreground [box-shadow:0_6px_24px_rgb(0_0_0_/_10%)] [border:1px_solid_var(--line)] max-[800px]:top-[calc(env(safe-area-inset-top,_0px)_+_82px)] [&[data-kind='changed']]:[border-color:var(--positive-border)] [&[data-kind='changed']]:[background:var(--positive-soft)]"
      data-language-notice=""
      data-kind={notice.kind}
      role="status"
      aria-live="polite"
      aria-atomic="true"
      lang={english ? "en" : "zh-CN"}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          setFocused(false);
      }}
    >
      <p className="m-0 flex min-w-0 items-center gap-[7px] text-meta leading-[1.5] font-medium [&_>_svg]:[flex:0_0_auto] [&_>_svg]:[color:var(--positive)]">
        {changed ? (
          <Iconify iconify="lucide:circle-check" size={17} aria-hidden="true" />
        ) : null}
        <span>
          {changed
            ? english
              ? "Switched to English"
              : "已切换为中文"
            : english
              ? "Prefer English?"
              : "更习惯中文？"}
        </span>
      </p>
      <button
        type="button"
        className="inline-flex min-h-8 min-w-8 [flex:0_0_auto] cursor-pointer items-center justify-center gap-[5px] rounded-[6px] bg-card p-[5px_7px] text-meta leading-[1.4] font-semibold whitespace-nowrap text-accent-foreground [border:1px_solid_var(--accent-border)] [&_>_svg]:pointer-events-none [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[2px] [&:hover]:bg-accent [@media_(pointer:_coarse)]:min-h-10"
        onClick={() => switchTo(target)}
        aria-label={actionLabel}
        title={actionLabel}
        lang={target === "en" ? "en" : "zh-CN"}
        data-analytics-action="locale_switch"
      >
        {changed ? (
          <>
            <Iconify iconify="lucide:rotate-ccw" size={14} aria-hidden="true" />
            {actionLabel}
          </>
        ) : (
          <Iconify iconify="lucide:languages" size={17} aria-hidden="true" />
        )}
      </button>
      <button
        type="button"
        className="inline-flex min-h-8 w-7 [flex:0_0_auto] cursor-pointer items-center justify-center rounded-[6px] bg-transparent p-0 text-muted-foreground [border:0] [&_>_svg]:pointer-events-none [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[2px] [&:hover]:bg-secondary [&:hover]:text-foreground [@media_(pointer:_coarse)]:min-h-10"
        onClick={dismissNotice}
        aria-label={english ? "Dismiss language notification" : "关闭语言提示"}
      >
        <Iconify iconify="lucide:x" size={16} aria-hidden="true" />
      </button>
    </div>,
    document.body,
  );
}

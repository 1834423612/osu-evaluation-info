"use client";
import { showAttachedPopover } from "@/components/ui/attached-popover";
import { useRef, useSyncExternalStore } from "react";
import { useActiveDialog } from "@/components/ui/use-active-dialog";
import { createPortal } from "react-dom";
import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";
import { buildInfoStore } from "@/lib/layout/build-info-client";
import {
  availableUpdate,
  updateNoticeStore,
} from "@/lib/layout/update-notice-client";
export function UpdateNotice({ locale }: { locale: Locale }) {
  const build = useSyncExternalStore(
    buildInfoStore.subscribe,
    buildInfoStore.getSnapshot,
    buildInfoStore.getServerSnapshot,
  );
  const state = useSyncExternalStore(
    updateNoticeStore.subscribe,
    updateNoticeStore.getSnapshot,
    updateNoticeStore.getServerSnapshot,
  );
  const release = availableUpdate(build, buildInfoStore.getServerSnapshot());
  const preview = state.preview !== null;
  const visible = preview || (!!release && release.sha !== state.dismissed);
  const dialog = useActiveDialog(visible);
  const previousFocus = useRef<HTMLElement | null>(null);
  if (!visible) return null;
  return createPortal(
    <aside
      popover="manual"
      ref={showAttachedPopover}
      onFocusCapture={(event) => {
        if (
          event.relatedTarget instanceof HTMLElement &&
          !event.currentTarget.contains(event.relatedTarget)
        )
          previousFocus.current = event.relatedTarget;
      }}
      className="pointer-events-auto fixed inset-auto top-[calc(env(safe-area-inset-top,_0px)_+_12px)] left-[50%] z-[180] m-0 grid w-[min(620px,_calc(100vw_-_24px))] [transform:translateX(-50%)] [animation:ui-components-layout-update-notice-enter_220ms_ease-out] grid-cols-[32px_minmax(0,_1fr)_auto_36px] items-center gap-3 rounded-[14px] bg-card p-3 text-foreground [box-shadow:0_8px_32px_rgb(49_25_34_/_14%)] [border:1px_solid_#e7d9dc] max-[480px]:grid-cols-[28px_minmax(0,_1fr)_auto_36px] max-[480px]:gap-2 max-[480px]:p-2.5 max-[360px]:grid-cols-[28px_minmax(0,_1fr)_36px] max-[360px]:gap-[7px_8px] [&_button:focus-visible]:[outline:2px_solid_var(--ring)] [&_button:focus-visible]:outline-offset-[3px] [@media_(prefers-reduced-motion:_reduce)]:[animation:none]"
      aria-label={text(locale, "Website update", "网站更新")}
      data-update-notice
      data-update-preview={preview || undefined}
      data-floating-obstacle
    >
      <span className="grid h-8 w-8 [place-items:center] rounded-[10px] bg-accent text-primary max-[480px]:h-7 max-[480px]:w-7 max-[360px]:col-[1] max-[360px]:row-[1] max-[360px]:self-start">
        <Iconify
          iconify="lucide:arrow-up-circle"
          size={20}
          aria-hidden="true"
        />
      </span>
      <div
        className="min-w-0 max-[360px]:col-[2] max-[360px]:row-[1] [&_p]:m-[2px_0_0] [&_p]:[display:-webkit-box] [&_p]:overflow-hidden [&_p]:text-meta [&_p]:leading-[1.5] [&_p]:wrap-anywhere [&_p]:text-muted-foreground [&_p]:[-webkit-box-orient:vertical] [&_p]:[-webkit-line-clamp:2] [&_small]:rounded-[4px] [&_small]:bg-accent [&_small]:p-[1px_5px] [&_small]:text-meta [&_small]:font-medium [&_small]:text-primary [&_strong]:flex [&_strong]:items-center [&_strong]:gap-[7px] [&_strong]:text-control [&_strong]:leading-[1.6] [&_strong]:font-semibold"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        <strong>
          {text(locale, "A new version is ready", "网站有新版本啦")}
          {preview ? <small>{text(locale, "Preview", "测试")}</small> : null}
        </strong>
        <p title={preview ? undefined : release?.message}>
          {preview
            ? text(
                locale,
                "Test preview · refresh reloads this page.",
                "测试预览 · 点击刷新会重载当前页面。",
              )
            : release?.message ||
              text(
                locale,
                "Refresh when you’re ready to get the latest improvements.",
                "方便时刷新，即可使用最新改进。",
              )}
        </p>
      </div>
      <button
        type="button"
        className="inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-[8px] bg-primary p-[7px_12px] text-meta font-semibold whitespace-nowrap text-white [transition:filter_160ms_ease] max-[480px]:min-h-10 max-[480px]:px-2.5 max-[360px]:col-[2] max-[360px]:row-[2] max-[360px]:[justify-self:start] [&:hover]:[filter:brightness(1.12)] [@media_(prefers-reduced-motion:_reduce)]:[transition:none]"
        onClick={() => window.location.reload()}
      >
        <Iconify iconify="lucide:refresh-cw" size={14} aria-hidden="true" />
        {text(locale, "Refresh", "刷新")}
      </button>
      <button
        type="button"
        className="grid h-9 w-9 cursor-pointer [place-items:center] rounded-[8px] text-muted-foreground max-[480px]:h-10 max-[360px]:col-[3] max-[360px]:row-[1] max-[360px]:self-start [&:hover]:bg-accent [&:hover]:text-primary"
        aria-label={text(locale, "Dismiss update notice", "关闭更新提示")}
        onClick={() => {
          if (
            previousFocus.current?.isConnected &&
            (!dialog || dialog.contains(previousFocus.current))
          ) {
            previousFocus.current.focus({ preventScroll: true });
          } else {
            dialog?.focus({ preventScroll: true });
          }
          previousFocus.current = null;
          if (preview) updateNoticeStore.dismissPreview();
          else if (release) updateNoticeStore.dismiss(release.sha);
        }}
      >
        <Iconify iconify="lucide:x" size={17} aria-hidden="true" />
      </button>
    </aside>,
    dialog ?? document.body,
  );
}

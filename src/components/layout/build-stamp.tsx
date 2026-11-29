"use client";
import { useSyncExternalStore } from "react";
import { Iconify } from "@/components/ui/icons";
import { Popover } from "radix-ui";
import { brand } from "@/lib/brand";
import { text, type Locale } from "@/lib/i18n";
import { formatReleaseTime } from "@/lib/layout/release-time";
import { buildInfoStore } from "@/lib/layout/build-info-client";
import { availableUpdate } from "@/lib/layout/update-notice-client";
function subscribeTimeZone(update: () => void) {
  window.addEventListener("focus", update);
  document.addEventListener("visibilitychange", update);
  return () => {
    window.removeEventListener("focus", update);
    document.removeEventListener("visibilitychange", update);
  };
}
const browserTimeZone = () =>
  Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
export function BuildStamp({ locale = "en" }: { locale?: Locale }) {
  const timeZone = useSyncExternalStore(
    subscribeTimeZone,
    browserTimeZone,
    () => "UTC",
  );
  const build = useSyncExternalStore(
    buildInfoStore.subscribe,
    buildInfoStore.getSnapshot,
    buildInfoStore.getServerSnapshot,
  );
  if (!build) return null;
  const hash = build.sha.slice(0, 8);
  const message = build.message;
  const updatedAt = build.updatedAt ?? "";
  const bundled = buildInfoStore.getServerSnapshot();
  const newerVersion = availableUpdate(build, bundled);
  const updated = formatReleaseTime(updatedAt, locale, timeZone);
  return (
    <Popover.Root
      onOpenChange={(open) => {
        if (open) void buildInfoStore.refresh();
      }}
    >
      <Popover.Trigger asChild>
        <button
          type="button"
          className="group/build-stamp filter-match-count grid min-h-7 w-full max-w-full min-w-0 cursor-pointer grid-cols-[14px_minmax(0,_1fr)_11px] items-center justify-start gap-[5px] rounded-[5px] bg-transparent p-[4px_2px] text-left text-meta leading-[1.5] text-muted-foreground [transition:color_160ms_ease] max-[640px]:grid-cols-[10px_minmax(0,_1fr)_9px] max-[640px]:gap-[3px] max-[640px]:text-meta [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[3px] [&:hover]:text-primary [&[data-state='open']]:text-primary [@media_(prefers-reduced-motion:_reduce)]:[transition:none]"
          title={text(locale, "View update details", "查看更新详情")}
          aria-label={text(
            locale,
            `Update details · ${hash}`,
            `查看更新详情 · ${hash}`,
          )}
          data-build-stamp
        >
          <Iconify
            iconify="lucide:history"
            size={14}
            className="[flex:0_0_auto] max-[640px]:h-2.5 max-[640px]:w-2.5"
            data-build-update-icon
            aria-hidden="true"
          />
          <span className="flex min-w-0 flex-wrap items-center justify-start gap-[2px_5px] max-[640px]:flex-nowrap max-[640px]:gap-1">
            {updated ? (
              <>
                <span className="max-[640px]:hidden">
                  {text(locale, "Updated", "更新于")}
                </span>
                <time
                  className="whitespace-nowrap"
                  dateTime={updatedAt}
                  title={updated.full}
                >
                  <span className="max-[640px]:hidden">{updated.label}</span>
                  <span className="hidden max-[640px]:inline">
                    {updated.compact}
                  </span>
                </time>
              </>
            ) : null}
            <code className="text-meta whitespace-nowrap text-foreground">
              {hash}
            </code>
          </span>
          <Iconify
            iconify="lucide:chevron-down"
            size={11}
            className="shrink-0 transition-transform duration-180 ease-[ease] group-data-[state=open]/build-stamp:rotate-180 motion-reduce:transition-none max-[640px]:size-2.25"
            aria-hidden="true"
          />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="z-[160] max-h-[min(420px,_var(--radix-popover-content-available-height))] w-[min(320px,_calc(100vw_-_32px))] [animation:ui-components-layout-build-stamp-appear_160ms_ease-out] overflow-y-auto rounded-[13px] bg-card p-4 text-foreground [box-shadow:0_12px_36px_rgb(30_23_35_/_12%)] [border:1px_solid_var(--line)] [@media_(prefers-reduced-motion:_reduce)]:[animation:none]"
          sideOffset={8}
          align="end"
          collisionPadding={16}
          aria-label={text(locale, "Update details", "更新详情")}
          data-update-details
          data-floating-obstacle
        >
          <header className="mb-2.25 flex items-center justify-between">
            <span className="flex items-center gap-1.75 text-meta font-semibold">
              <Iconify
                iconify="lucide:git-commit-horizontal"
                size={16}
                aria-hidden="true"
              />
              {text(locale, "Latest update", "最近更新")}
            </span>
            <Popover.Close
              className="grid h-7 w-7 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring"
              aria-label={text(locale, "Close update details", "关闭更新详情")}
            >
              <Iconify iconify="lucide:x" size={15} />
            </Popover.Close>
          </header>
          {updated ? (
            <time
              className="block text-meta leading-[1.6] text-muted-foreground"
              dateTime={updatedAt}
              title={updated.full}
            >
              {text(
                locale,
                build.timeKind === "build" ? "Built · " : "Committed · ",
                build.timeKind === "build" ? "构建于 · " : "提交于 · ",
              )}
              {updated.full}
            </time>
          ) : null}
          <p className="mt-3 mb-3.75 text-control leading-[1.65] wrap-anywhere">
            {message || text(locale, "Latest version", "最新版本")}
          </p>
          {newerVersion ? (
            <div
              className="filter-match-count mb-3 flex items-center justify-between gap-2.5 rounded-[7px] bg-accent p-[8px_10px] text-meta text-muted-foreground"
              role="status"
            >
              <span>
                {text(locale, "A newer version is ready.", "新版本已发布。")}
              </span>
              <button
                className="inline-flex min-h-7 cursor-pointer items-center gap-1.25 font-semibold text-primary underline underline-offset-3 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring"
                type="button"
                onClick={() => window.location.reload()}
              >
                <Iconify
                  iconify="lucide:refresh-cw"
                  size={12}
                  aria-hidden="true"
                />
                {text(locale, "Refresh page", "刷新页面")}
              </button>
            </div>
          ) : null}
          <div className="flex flex-wrap justify-between gap-2.5 pt-[11px] [border-top:1px_solid_var(--line)]">
            <a
              className="inline-flex items-center gap-1 text-meta text-[#496080] underline underline-offset-3 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring"
              href={`${brand.links.repository}/commit/${build.sha}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <code>{hash}</code>
              <Iconify
                iconify="lucide:arrow-up-right"
                size={12}
                aria-hidden="true"
              />
            </a>
            <a
              className="inline-flex items-center gap-1 text-meta text-[#496080] underline underline-offset-3 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring"
              href={brand.links.mainBranch}
              target="_blank"
              rel="noopener noreferrer"
            >
              {text(locale, "View source", "查看源码")}
              <Iconify
                iconify="lucide:arrow-up-right"
                size={12}
                aria-hidden="true"
              />
            </a>
          </div>
          <Popover.Arrow className="[fill:var(--surface)]" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

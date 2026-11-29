"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Popover } from "radix-ui";
import { Iconify } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import type { CatalogCourse } from "@/lib/catalog/types";
import { courseSnapshotSchema } from "@/lib/saved/exchange";
import { pageShareHref, courseShareHref } from "@/lib/saved/page-link";
import { copyLink, ensureActorSession } from "@/lib/saved/share-links";
import { text, type Locale } from "@/lib/i18n";
import { notify } from "@/lib/notify";
export function PageShare({
  locale,
  course,
  compact = false,
}: {
  locale: Locale;
  course?: CatalogCourse;
  compact?: boolean;
}) {
  const pathname = usePathname();
  const generation = useRef(0);
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  const [busy, setBusy] = useState(false),
    [url, setUrl] = useState(""),
    [open, setOpen] = useState(false),
    [copied, setCopied] = useState(false),
    [notice, setNotice] = useState("");
  if (!course) {
    try {
      pageShareHref(pathname);
    } catch {
      return null;
    }
  }
  const title = course
    ? course.subject + " " + course.catalogNumber + " · " + course.title
    : undefined;
  async function shareOnDevice(link: string, current: number) {
    try {
      await navigator.share({ title: title ?? document.title, url: link });
      if (generation.current === current) setOpen(false);
    } catch (error) {
      if (generation.current !== current) return;
      if (error instanceof Error && error.name === "AbortError") setOpen(false);
      else
        setNotice(
          text(
            locale,
            "Choose Share on device or copy the link.",
            "可使用设备分享或复制链接。",
          ),
        );
    }
  }
  async function publish() {
    const current = ++generation.current;
    setBusy(true);
    setNotice("");
    setCopied(false);
    try {
      const href = course
        ? courseShareHref(course, location.search)
        : pageShareHref(location.pathname + location.search + location.hash);
      let link = location.origin + href;
      setUrl(link);
      try {
        await ensureActorSession();
        const r = await fetch("/api/page-links", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            href,
            title: (title ?? document.title).slice(0, 200),
            course: course
              ? courseSnapshotSchema.parse({
                  ...course,
                  description: course.description.slice(0, 4000),
                  sections: [],
                  sectionsPartial: true,
                })
              : undefined,
          }),
          signal: AbortSignal.timeout(4000),
        });
        if (r.ok) {
          const data = await r.json();
          if (/^[a-f0-9-]{36}$/.test(data.id))
            link = location.origin + "/l/" + data.id;
        }
      } catch {}
      if (current !== generation.current) return;
      setUrl(link);
      if (typeof navigator.share === "function") {
        await shareOnDevice(link, current);
        return;
      }
      const copied = await copyLink(link);
      if (current !== generation.current) return;
      setCopied(copied);
      if (copied) notify(text(locale, "Link copied", "链接已复制"), "success");
      else
        setNotice(
          text(locale, "Select the link to copy it.", "请选择链接后手动复制。"),
        );
    } catch {
      if (current !== generation.current) return;
      setNotice(
        text(locale, "A link could not be created.", "暂时无法生成链接。"),
      );
    } finally {
      if (current === generation.current) setBusy(false);
    }
  }
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) void publish();
        else {
          generation.current++;
          setBusy(false);
        }
      }}
    >
      <Popover.Trigger asChild>
        <Button
          variant="ghost"
          size={compact ? "icon-sm" : "sm"}
          aria-label={text(
            locale,
            course ? "Share course" : "Share this page",
            course ? "分享课程" : "分享此页",
          )}
          data-analytics-action="share_link_create"
        >
          <Iconify iconify="lucide:share2" size={14} />
          {compact ? null : text(locale, "Share", "分享")}
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="pointer-events-auto z-[9100] w-[min(330px,_calc(100vw_-_24px))] [animation:ui-components-sharing-page-share-share-enter_160ms_ease-out] rounded-[14px] bg-card p-4 text-foreground [box-shadow:0_12px_45px_#21121d1c] [border:1px_solid_var(--line)] [&_p]:m-[6px_0_12px] [&_p]:text-meta [&_p]:leading-[1.7] [&_p]:wrap-anywhere [&_p]:text-muted-foreground [&_small]:mt-[9px] [&_small]:block [&_small]:text-meta [&_small]:text-muted-foreground [&_strong]:text-control [&_strong]:font-semibold [@media_(prefers-reduced-motion:_reduce)]:[animation:none]"
          data-page-share
          sideOffset={8}
          collisionPadding={12}
          onClick={(e) => e.stopPropagation()}
        >
          <strong>{text(locale, "Share link", "分享链接")}</strong>
          <p>{title ?? text(locale, "Current page", "当前页面")}</p>
          <div className="flex items-center gap-[7px] [&_input]:h-8.5 [&_input]:min-w-0 [&_input]:[flex:1] [&_input]:rounded-[7px] [&_input]:p-[6px_9px] [&_input]:text-meta [&_input]:text-muted-foreground [&_input]:[background:var(--subtle-surface)] [&_input]:[border:1px_solid_var(--line)]">
            <input
              readOnly
              value={url}
              aria-label={text(locale, "Share link", "分享链接")}
              onFocus={(e) => e.target.select()}
            />
            <Button
              size="icon-sm"
              variant="outline"
              disabled={!url || busy}
              aria-label={text(locale, "Copy link", "复制链接")}
              onClick={async () => {
                const ok = await copyLink(url);
                setCopied(ok);
                if (ok) {
                  window.dispatchEvent(
                    new CustomEvent("course-atlas:toast", {
                      detail: {
                        message: text(locale, "Link copied.", "链接已复制。"),
                      },
                    }),
                  );
                } else
                  setNotice(
                    text(
                      locale,
                      "Select the link to copy it.",
                      "请选择链接后手动复制。",
                    ),
                  );
              }}
            >
              {busy ? (
                <Iconify
                  iconify="lucide:loader-circle"
                  size={15}
                  className="[animation:spin_1s_linear_infinite] [@media_(prefers-reduced-motion:_reduce)]:[animation:none]!"
                />
              ) : copied ? (
                <Iconify iconify="lucide:check" size={15} />
              ) : (
                <Iconify iconify="lucide:copy" size={15} />
              )}
            </Button>
          </div>
          {typeof navigator !== "undefined" &&
            typeof navigator.share === "function" && (
              <Button
                variant="outline"
                size="sm"
                disabled={busy || !url}
                onClick={() => void shareOnDevice(url, generation.current)}
              >
                {text(locale, "Share on device", "使用设备分享")}
              </Button>
            )}
          {notice ? <small role="status">{notice}</small> : null}
          <Popover.Arrow className="[fill:var(--surface)]" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

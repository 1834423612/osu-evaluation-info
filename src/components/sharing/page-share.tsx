"use client";
import { PublicationNotice } from "@/components/user-data/publication-notice";
import { authenticatedAccount } from "@/lib/saved/scope";
import {
  publicationFetch,
  publicationScope,
} from "../../lib/user-data/publication-fetch.ts";
import { flushSync } from "react-dom";
import {
  ShareLinkField,
  copyShareField,
  confirmShareAction,
} from "@/components/sharing/share-link-field";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Popover } from "radix-ui";
import { Iconify } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import type { CatalogCourse } from "@/lib/catalog/types";
import { courseSnapshotSchema } from "@/lib/saved/exchange";
import { pageShareHref, courseShareHref } from "@/lib/saved/page-link";
import { ensureActorSession } from "@/lib/saved/share-links";
import { text, type Locale } from "@/lib/i18n";
export function PageShare({
  locale,
  course,
  compact = false,
}: {
  locale: Locale;
  course?: CatalogCourse;
  compact?: boolean;
}) {
  const field = useRef<HTMLInputElement>(null);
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
      if (
        !(await confirmShareAction(locale, {
          resource: "page",
          id: link.split("/").at(-1)!,
          channel: "system-share",
        })) ||
        current !== generation.current
      )
        return;
      await navigator.share({ title: title ?? document.title, url: link });
      if (generation.current === current) setNotice("");
    } catch (error) {
      if (generation.current !== current) return;
      if (error instanceof Error && error.name === "AbortError") return;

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
    const account = authenticatedAccount();
    const current = ++generation.current;
    setBusy(true);
    setUrl("");
    setNotice("");
    setCopied(false);
    try {
      const href = course
        ? courseShareHref(course, location.search)
        : pageShareHref(location.pathname + location.search + location.hash);
      await ensureActorSession();
      if (current !== generation.current) return;
      if (account !== authenticatedAccount()) throw Error("account_changed");
      const r = await publicationFetch("/api/page-links", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "X-Waho-Publication-Scope": publicationScope(account),
        },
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
        signal: AbortSignal.timeout(7000),
      });
      if (!r.ok) throw Error("link_unavailable");
      const data = await r.json();
      if (
        typeof data.id !== "string" ||
        !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(data.id)
      )
        throw Error("link_unavailable");
      if (current !== generation.current) return;
      if (account !== authenticatedAccount()) throw Error("account_changed");
      flushSync(() => setUrl(location.origin + "/l/" + data.id));
      const copied = await copyShareField(field.current, locale, "issued");
      if (current === generation.current) setCopied(copied);
    } catch {
      if (current !== generation.current) return;
      setNotice(
        account !== authenticatedAccount()
          ? text(
              locale,
              "Your account changed. Try again to create a link under the current account.",
              "账号已切换，请在当前账号下重新生成链接。",
            )
          : text(locale, "A link could not be created.", "暂时无法生成链接。"),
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
          setUrl("");
          setBusy(false);
        }
      }}
    >
      <Popover.Trigger asChild>
        <Button
          variant="ghost"
          size={compact ? "icon" : "sm"}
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
          className="pointer-events-auto z-[9100] max-h-[var(--radix-popover-content-available-height)] w-[min(340px,calc(100vw-24px))] overflow-y-auto rounded-lg border border-border bg-card p-4 text-foreground shadow-lg max-sm:p-3 [&_small]:mt-2 [&_small]:block [&_small]:text-meta [&_small]:text-muted-foreground"
          data-page-share
          sideOffset={8}
          collisionPadding={12}
          onClick={(e) => e.stopPropagation()}
        >
          <strong className="flex items-center gap-2 text-control">
            <Iconify
              iconify="lucide:link2"
              className="text-primary"
              size={16}
            />
            {text(locale, "Share link", "分享链接")}
          </strong>
          <p className="my-2 text-meta wrap-anywhere text-muted-foreground">
            {title ?? text(locale, "Current page", "当前页面")}
          </p>
          <div className="flex items-center gap-2">
            <ShareLinkField
              ref={field}
              value={url}
              label={text(locale, "Share link", "分享链接")}
            />
            <Button
              size="icon"
              variant="default"
              disabled={!url || busy}
              aria-label={text(locale, "Copy link", "复制链接")}
              onClick={async () => {
                const current = generation.current;
                const ok = await copyShareField(field.current, locale, {
                  resource: "page",
                  id: url.split("/").at(-1)!,
                });
                if (current === generation.current) setCopied(ok);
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
            typeof navigator.share === "function" &&
            window.matchMedia("(pointer: coarse)").matches && (
              <Button
                variant="ghost"
                className="mt-2 w-full"
                size="sm"
                disabled={busy || !url}
                onClick={() => void shareOnDevice(url, generation.current)}
              >
                {text(locale, "Share on device", "使用设备分享")}
              </Button>
            )}
          {notice ? <small role="status">{notice}</small> : null}
          {!url && !busy && notice && (
            <Button
              type="button"
              variant="outline"
              className="mt-2 w-full"
              onClick={() => void publish()}
            >
              {text(locale, "Try again", "重新生成")}
            </Button>
          )}
          <PublicationNotice locale={locale} />
          <Popover.Arrow className="[fill:var(--surface)]" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

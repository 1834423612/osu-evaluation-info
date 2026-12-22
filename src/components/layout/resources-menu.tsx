"use client";

import Link from "next/link";
import { Fragment, useSyncExternalStore, type ReactNode } from "react";
import { DropdownMenu } from "radix-ui";
import { Iconify } from "@/components/ui/icons";
import { restoreMenuTriggerFocus } from "@/components/ui/menu-focus";
import { privateStudentTool } from "@/lib/analytics/privacy";
import { authClient } from "@/lib/auth/client";
import { useDevelopmentAccount } from "@/lib/development/client";
import { text, type Locale } from "@/lib/i18n";
import {
  navigationGroup,
  navigationItems,
  type NavigationGroup,
  type NavigationItem,
  type NavigationPage,
} from "@/lib/layout/navigation";
import { cn } from "@/lib/utils";

const menus = {
  explore: {
    icon: "lucide:search",
    short: ["Courses", "课程"],
    label: ["Courses and teachers", "课程与教师"],
  },
  study: {
    icon: "lucide:graduation-cap",
    short: ["Study", "学业"],
    label: ["Study tools", "学业工具"],
  },
  saved: {
    icon: "lucide:bookmark",
    short: ["Saved", "收藏"],
    label: ["Saved and sharing", "收藏与分享"],
  },
  personal: {
    icon: "lucide:user-round",
    short: ["Account", "我的"],
    label: ["My account and history", "我的账号与记录"],
  },
  guides: {
    icon: "lucide:circle-help",
    short: ["Help", "帮助"],
    label: ["Help and guides", "帮助与说明"],
  },
} as const;

function subscribePrimaryLinks(update: () => void) {
  const queries = [
    window.matchMedia("(min-width: 64rem)"),
    window.matchMedia("(min-width: 80rem)"),
  ];
  queries.forEach((query) => query.addEventListener("change", update));
  return () =>
    queries.forEach((query) => query.removeEventListener("change", update));
}

function primaryLinkSnapshot() {
  if (window.matchMedia("(min-width: 80rem)").matches) return 2;
  return window.matchMedia("(min-width: 64rem)").matches ? 1 : 0;
}

type MenuProps = {
  locale: Locale;
  page?: NavigationPage;
};

// A fresh document discards any replay script loaded by the previous page.
// Next calls onNavigate only for in-tab transitions, preserving modified clicks.
function destination(href: NavigationItem["href"]) {
  if (!privateStudentTool(href) && href !== "/planning") return { href };
  return {
    href,
    prefetch: false as const,
    onNavigate(event: { preventDefault(): void }) {
      event.preventDefault();
      window.location.assign(href);
    },
  };
}

function AccountDetails({ locale, hint }: { locale: Locale; hint: string }) {
  const { data: session } = authClient.useSession();
  const development = useDevelopmentAccount(session?.user.id);
  return (
    <small className="mt-0.5 block min-w-0 text-meta text-muted-foreground">
      {session ? (
        <>
          <span className="block truncate">{session.user.name}</span>
          <span className="block truncate">{session.user.email}</span>
        </>
      ) : (
        hint
      )}
      {development.development && (
        <span className="text-[#246453]">
          {text(locale, "Developer", "开发账号")}
        </span>
      )}
    </small>
  );
}

const navStyle =
  "group relative inline-flex h-full min-h-11 items-center justify-center gap-1.5 px-2 text-control font-medium whitespace-nowrap text-muted-foreground transition-colors after:absolute after:inset-x-2 after:bottom-0 after:h-[3px] after:origin-center after:scale-x-0 after:bg-[#ffcf83] after:transition-transform hover:text-foreground hover:after:scale-x-50 data-[active=true]:text-[#ffe0ad] data-[active=true]:after:scale-x-100 data-[state=open]:text-white motion-reduce:after:transition-none";

function NavigationMenu({
  locale,
  page,
  group,
  status,
  directLinks = 0,
  updates,
}: MenuProps & {
  group: NavigationGroup;
  status?: ReactNode;
  directLinks?: number;
  updates?: string;
}) {
  const info = menus[group];
  const localize = (value: readonly [string, string]) =>
    text(locale, value[0], value[1]);
  const selected = navigationGroup(page, directLinks) === group;
  const help = group === "guides";
  const items = navigationItems.filter(
    (item) =>
      item.group === group && navigationGroup(item.page, directLinks) === group,
  );
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        className={cn(
          navStyle,
          help
            ? "max-[360px]:w-9 max-[28rem]:size-11 max-[28rem]:p-0 md:max-[70rem]:size-11 md:max-[70rem]:p-0"
            : "max-[360px]:gap-0.5 max-[360px]:px-0.5 max-[360px]:text-meta max-md:flex-auto max-md:gap-1 max-md:px-1 md:max-lg:gap-1 md:max-lg:px-1.5",
        )}
        data-active={selected}
        data-nav-group={group}
        aria-current={selected ? "true" : undefined}
        aria-label={localize(info.label)}
        title={help ? localize(info.label) : undefined}
      >
        <Iconify
          iconify={info.icon}
          className={help ? "" : "max-[28rem]:hidden md:max-lg:hidden"}
          size={help ? 18 : 16}
        />
        <span
          className={
            help ? "max-[28rem]:hidden md:max-[70rem]:hidden" : undefined
          }
        >
          {localize(info.short)}
        </span>
        {status}
        <Iconify
          className={cn(
            "size-3.5 shrink-0 transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none max-[360px]:size-3",
            help && "max-[28rem]:hidden md:max-[70rem]:hidden",
          )}
          iconify="lucide:chevron-down"
          size={14}
          strokeWidth={2.25}
        />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          onCloseAutoFocus={restoreMenuTriggerFocus}
          className="surface-panel z-[120] max-h-[var(--radix-dropdown-menu-content-available-height)] w-[21rem] max-w-[calc(100vw-20px)] overflow-y-auto overscroll-contain rounded-xl border border-border bg-card p-1.5 shadow-popover"
          align={help || group === "personal" ? "end" : "start"}
          sideOffset={6}
          collisionPadding={10}
          loop
        >
          {items.map((item) => {
            const current = item.page === page;
            const account = item.page === "account";
            const label = localize(item.title);
            const hint = localize(item.detail);
            return (
              <Fragment key={item.page}>
                {["updates", "feedback", "share", "history"].includes(
                  item.page,
                ) && (
                  <DropdownMenu.Separator className="mx-2 my-1 h-px bg-border" />
                )}
                <DropdownMenu.Item textValue={label} asChild>
                  <Link
                    {...destination(item.href)}
                    aria-current={current ? "page" : undefined}
                    data-nav-page={item.page}
                    data-telemetry-private={account ? "" : undefined}
                    className={cn(
                      "flex min-h-12 items-center gap-3 rounded-lg px-3 py-2.5 text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset aria-[current=page]:bg-accent aria-[current=page]:text-primary data-highlighted:bg-muted",
                      account && "rr-block",
                      item.page === "planning" && "lg:hidden",
                      item.page === "calendar" && "xl:hidden",
                    )}
                  >
                    <Iconify
                      iconify={item.icon}
                      size={19}
                      className="shrink-0"
                    />
                    <span className="min-w-0 flex-1">
                      <b className="block text-control font-semibold">
                        {label}
                      </b>
                      {account ? (
                        <AccountDetails locale={locale} hint={hint} />
                      ) : (
                        <small className="mt-0.5 block text-meta text-muted-foreground">
                          {hint}
                        </small>
                      )}
                      {updates && item.page === "saved" && (
                        <span className="block text-meta font-medium text-primary">
                          {updates}
                        </span>
                      )}
                    </span>
                    {current && (
                      <Iconify
                        iconify="lucide:check"
                        size={16}
                        className="shrink-0"
                      />
                    )}
                  </Link>
                </DropdownMenu.Item>
              </Fragment>
            );
          })}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function MainNavigation({
  locale,
  page,
  count,
  updates,
}: MenuProps & { count: number; updates?: string }) {
  const directLinks = useSyncExternalStore(
    subscribePrimaryLinks,
    primaryLinkSnapshot,
    () => 0,
  );
  const props = { locale, page, directLinks };
  return (
    <>
      <NavigationMenu group="explore" {...props} />
      <NavigationMenu group="study" {...props} />
      {(["planning", "calendar"] as const).map((key) => {
        const item = navigationItems.find((item) => item.page === key)!;
        return (
          <Link
            key={key}
            {...destination(item.href)}
            className={cn(
              navStyle,
              "nav-item hidden",
              key === "planning" ? "lg:inline-flex" : "xl:inline-flex",
            )}
            data-active={page === key}
            aria-current={page === key ? "page" : undefined}
          >
            <Iconify iconify={item.icon} size={16} />
            {key === "planning"
              ? text(locale, "Planning", "学期规划")
              : text(locale, "Calendar", "日程")}
          </Link>
        );
      })}
      <NavigationMenu
        group="saved"
        {...props}
        updates={updates}
        status={
          <>
            <span
              className="nav-count text-meta font-semibold text-[#d7cbd7] tabular-nums group-data-[active=true]:text-[#ffcf84]"
              title={String(count)}
            >
              {count > 99 ? (
                <>
                  <span className="min-[28rem]:hidden">99+</span>
                  <span className="max-[28rem]:hidden">{count}</span>
                </>
              ) : (
                count
              )}
            </span>
            {updates && (
              <span
                className="size-[7px] shrink-0 rounded-full bg-primary"
                role="status"
                aria-label={updates}
                title={updates}
              />
            )}
          </>
        }
      />
      <NavigationMenu group="personal" {...props} />
    </>
  );
}

export function ResourcesMenu(props: MenuProps) {
  return <NavigationMenu {...props} group="guides" />;
}

"use client";
import Link from "next/link";
import { authClient } from "@/lib/auth/client";
import { useDevelopmentAccount } from "@/lib/development/client";
import { useSyncExternalStore, type ReactNode } from "react";
import type { Route } from "next";
import {
  Iconify,
  BookOpen,
  Activity,
  FileChartColumn,
  LibraryBig,
  MessageSquare,
  Search,
  History,
  UserRound,
  ArrowRightLeft,
  Link as LinkIcon,
  TrendingUp,
  Bookmark,
  CalendarDays,
} from "@/components/ui/icons";
import { DropdownMenu } from "radix-ui";
import { restoreMenuTriggerFocus } from "@/components/ui/menu-focus";
import { text, type Locale } from "@/lib/i18n";
type Page =
  | "calendar"
  | "planning"
  | "explore"
  | "lists"
  | "feedback"
  | "saved"
  | "methodology"
  | "reference"
  | "rmp"
  | "updates"
  | "history"
  | "account"
  | "transfer"
  | "share"
  | "popular"
  | "diagnostics";
type NavigationItem = {
  page: Page;
  href: Route;
  Icon: typeof Search;
  title: string;
  detail: string;
};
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
function NavigationMenu({
  locale,
  page,
  group,
  status,
}: {
  locale: Locale;
  page?: Page;
  group: "explore" | "guides" | "personal" | "saved";
  status?: ReactNode;
}) {
  const { data: session } = authClient.useSession();
  const development = useDevelopmentAccount(session?.user.id);
  const primaryLinks = useSyncExternalStore(
    subscribePrimaryLinks,
    primaryLinkSnapshot,
    () => 0,
  );
  const exploring = group === "explore",
    saved = group === "saved",
    personal = group === "personal",
    primary = group !== "guides";
  const items: {
    page: Page;
    href: Route;
    Icon: typeof Search;
    title: string;
    detail: string;
  }[] = exploring
    ? [
        {
          page: "explore",
          href: "/",
          Icon: Search,
          title: text(locale, "Course search", "课程搜索"),
          detail: text(
            locale,
            "Classes, syllabi and ratings",
            "开课、教学大纲与评分",
          ),
        },
        {
          page: "rmp",
          href: "/rmp",
          Icon: MessageSquare,
          title: text(locale, "RMP faculty library", "RMP 教师库"),
          detail: text(
            locale,
            "Teachers and course reviews",
            "教师档案与课程评价",
          ),
        },
        {
          page: "updates",
          href: "/updates",
          Icon: History,
          title: text(locale, "Course updates", "课程更新"),
          detail: text(
            locale,
            "New offerings and catalog changes",
            "新增开课与目录变化",
          ),
        },
        {
          page: "popular",
          href: "/popular",
          Icon: TrendingUp,
          title: text(locale, "Discover", "发现好课"),
          detail: text(
            locale,
            "Courses, sections and instructors",
            "课程、班次与教师",
          ),
        },
      ]
    : personal || saved
      ? (
          [
            {
              page: "saved" as Page,
              href: "/saved" as Route,
              Icon: Bookmark,
              title: text(locale, "My saved items", "我的收藏"),
              detail: text(
                locale,
                "Courses, sections, teachers and syllabi",
                "课程、班次、教授与大纲",
              ),
            },
            {
              page: "lists",
              href: "/lists",
              Icon: LibraryBig,
              title: text(locale, "Course lists", "推荐课单"),
              detail: text(
                locale,
                "Explore, save and build course lists",
                "发现、收藏与编写课单",
              ),
            },
            {
              page: "calendar" as Page,
              href: "/calendar" as Route,
              Icon: CalendarDays,
              title: text(locale, "My calendars", "我的日程"),
              detail: text(
                locale,
                "Schedules, assignments and calendar feeds",
                "课程表、作业与日历订阅",
              ),
            },
            {
              page: "planning",
              href: "/planning",
              Icon: BookOpen,
              title: text(locale, "Schedule planning", "学期规划"),
              detail: text(
                locale,
                "Private plans and official curricula",
                "私有规划与官方培养方案",
              ),
            },
            {
              page: "account",
              href: "/account",
              Icon: UserRound,
              title: text(locale, "Account & devices", "账号与设备"),
              detail: text(
                locale,
                "Sign in, devices and cloud favorites",
                "登录、设备与云端收藏",
              ),
            },
            {
              page: "history",
              href: "/history",
              Icon: History,
              title: text(locale, "Recent activity", "最近记录"),
              detail: text(
                locale,
                "Searches and viewed courses",
                "搜索与浏览过的课程",
              ),
            },
            {
              page: "share",
              href: "/share",
              Icon: LinkIcon,
              title: text(locale, "Open a share code", "打开分享码"),
              detail: text(
                locale,
                "Preview and save a shared collection",
                "预览并转存收藏清单",
              ),
            },
            {
              page: "transfer",
              href: "/transfer",
              Icon: ArrowRightLeft,
              title: text(locale, "Temporary transfer", "临时转存"),
              detail: text(
                locale,
                "Send, receive and manage device transfers",
                "发送、接收与管理设备转存",
              ),
            },
          ] satisfies NavigationItem[]
        ).filter((item) =>
          saved
            ? ["saved", "lists", "share", "transfer"].includes(item.page)
            : !["saved", "lists", "share", "transfer", "account"].includes(
                item.page,
              ),
        )
      : [
          {
            page: "reference",
            href: "/reference",
            Icon: LibraryBig,
            title: text(locale, "OSU field guide", "OSU 课程说明"),
            detail: text(
              locale,
              "Class formats and rating scales",
              "授课方式、班次与评价量表",
            ),
          },
          {
            page: "feedback",
            href: "/feedback",
            Icon: MessageSquare,
            title: text(locale, "Send feedback", "网站反馈"),
            detail: text(
              locale,
              "Suggest a feature or report an issue",
              "建议新功能或报告问题",
            ),
          },
          {
            page: "diagnostics",
            href: "/diagnostics",
            Icon: Activity,
            title: text(locale, "Browser diagnostics", "浏览器诊断"),
            detail: text(
              locale,
              "Device checks and report preview",
              "设备检测与报告预览",
            ),
          },
          {
            page: "methodology",
            href: "/methodology",
            Icon: FileChartColumn,
            title: text(locale, "Behind the data", "数据与方法"),
            detail: text(
              locale,
              "Sources, matching and calculations",
              "数据来源、匹配与计算",
            ),
          },
        ];
  // Match the lg/xl direct links, including selection and keyboard navigation.
  const menuItems = items.filter(
    (item) =>
      !(item.page === "planning" && primaryLinks >= 1) &&
      !(item.page === "calendar" && primaryLinks >= 2),
  );
  const selected =
    menuItems.some((item) => item.page === page) ||
    (personal && page === "account");
  const Icon = saved
    ? Bookmark
    : personal
      ? UserRound
      : exploring
        ? page === "rmp"
          ? MessageSquare
          : page === "updates"
            ? History
            : Search
        : BookOpen;
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        className={`group relative inline-flex h-full min-h-11 items-center gap-1.5 px-2 text-control font-medium whitespace-nowrap text-muted-foreground transition-colors after:absolute after:inset-x-2 after:bottom-0 after:h-[3px] after:origin-center after:scale-x-0 after:bg-[#ffcf83] after:transition-transform hover:text-foreground hover:after:scale-x-50 data-[active=true]:text-[#ffe0ad] data-[active=true]:after:scale-x-100 data-[state=open]:text-white motion-reduce:after:transition-none max-md:gap-1 max-md:px-1 ${primary ? "min-w-0 max-md:flex-auto max-md:justify-center" : "max-xl:size-11 max-xl:justify-center max-xl:p-0"}`}
        data-active={selected}
        data-nav-group={group}
        aria-current={selected ? "true" : undefined}
        aria-label={text(
          locale,
          saved
            ? "Saved and sharing"
            : personal
              ? "My account and tools"
              : exploring
                ? "Courses and teachers"
                : "Guides and data",
          saved
            ? "收藏与分享"
            : personal
              ? "账号与个人工具"
              : exploring
                ? "课程与教师"
                : "课程说明与数据方法",
        )}
      >
        <Icon
          className={primary ? "max-[360px]:hidden" : undefined}
          size={15}
          aria-hidden="true"
        />
        <span
          className={
            primary
              ? "max-md:max-w-24 max-md:min-w-0 max-md:truncate"
              : "max-xl:hidden"
          }
        >
          {saved
            ? text(locale, "Saved", "收藏")
            : personal
              ? text(locale, "My space", "我的")
              : exploring
                ? text(
                    locale,
                    page === "updates"
                      ? "Updates"
                      : page === "rmp"
                        ? "Teachers"
                        : page === "popular"
                          ? "Discover"
                          : "Courses",
                    page === "updates"
                      ? "课程更新"
                      : page === "rmp"
                        ? "RMP 教师库"
                        : page === "popular"
                          ? "发现好课"
                          : "课程探索",
                  )
                : text(locale, "Guides & data", "课程说明与数据")}
        </span>
        {status}
        <Iconify
          className={`size-3.5 shrink-0 transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none ${primary ? "" : "max-xl:hidden"}`}
          iconify="lucide:chevron-down"
          size={14}
          strokeWidth={2.25}
          aria-hidden="true"
        />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          onCloseAutoFocus={restoreMenuTriggerFocus}
          className="surface-panel z-[120] max-h-[var(--radix-dropdown-menu-content-available-height)] w-80 max-w-[calc(100vw-24px)] overflow-y-auto rounded-lg border border-border bg-[#fffdf8] py-1.5 shadow-popover"
          align={primary ? "start" : "end"}
          sideOffset={8}
          collisionPadding={10}
        >
          {personal ? (
            <DropdownMenu.Item asChild>
              <Link
                href="/account"
                aria-current={page === "account" ? "page" : undefined}
                data-nav-page="account"
                className="mb-1.25 flex min-h-14 items-center gap-3 border-b border-border bg-[var(--subtle-surface)] px-4 py-3 text-foreground outline-none hover:border-[color-mix(in_srgb,var(--primary)_35%,var(--line))] hover:bg-[color-mix(in_srgb,var(--primary)_5%,var(--surface))] focus-visible:border-[color-mix(in_srgb,var(--primary)_35%,var(--line))] focus-visible:bg-[color-mix(in_srgb,var(--primary)_5%,var(--surface))] aria-[current=page]:bg-accent aria-[current=page]:text-primary data-highlighted:bg-muted"
                data-telemetry-private
              >
                <UserRound className="text-primary" size={19} />
                <span className="min-w-0 flex-1">
                  <b className="block text-control font-medium">
                    {session?.user.name ??
                      text(locale, "Your space", "我的空间")}
                    {development.development && (
                      <span className="ml-2 text-meta text-[#246453]">
                        {text(locale, "Developer", "开发账号")}
                      </span>
                    )}
                  </b>
                  <small className="mt-0.5 block max-w-47.5 overflow-hidden text-meta text-ellipsis whitespace-nowrap text-muted-foreground">
                    {session
                      ? session.user.email
                      : text(
                          locale,
                          "Sign in to sync your favorites",
                          "登录后同步你的收藏",
                        )}
                  </small>
                </span>
                <span className="inline-flex min-w-0 items-center gap-[3px] text-meta whitespace-nowrap text-primary">
                  {text(locale, "Account", "个人中心")}{" "}
                  <Iconify iconify="lucide:chevron-right" size={14} />
                </span>
              </Link>
            </DropdownMenu.Item>
          ) : null}
          {menuItems.map((item) => (
            <DropdownMenu.Item asChild key={item.page}>
              <Link
                className={`flex min-h-12 items-center gap-3 border-l-[3px] border-transparent px-4 py-2.5 text-foreground outline-none aria-[current=page]:border-primary aria-[current=page]:bg-accent aria-[current=page]:text-primary data-highlighted:bg-muted ${item.page === "planning" ? "lg:hidden" : item.page === "calendar" ? "xl:hidden" : ""}`}
                href={item.href}
                onClick={
                  item.page === "planning"
                    ? (event) => {
                        event.preventDefault();
                        // A full navigation destroys any previously loaded session recorder.
                        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
                        window.location.assign("/planning");
                      }
                    : undefined
                }
                aria-current={item.page === page ? "page" : undefined}
                data-nav-page={item.page}
              >
                <item.Icon size={19} className="shrink-0" aria-hidden="true" />
                <span className="min-w-0">
                  <b className="block text-control font-semibold">
                    {item.title}
                  </b>
                  <small className="mt-0.5 block text-meta text-muted-foreground">
                    {item.detail}
                  </small>
                </span>
                {item.page === page ? (
                  <Iconify
                    iconify="lucide:check"
                    size={14}
                    className="ml-auto shrink-0"
                    aria-hidden="true"
                  />
                ) : null}
              </Link>
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
export function ExploreMenu({ locale, page }: { locale: Locale; page?: Page }) {
  return <NavigationMenu locale={locale} page={page} group="explore" />;
}
export function SavedMenu({
  locale,
  page,
  count,
}: {
  locale: Locale;
  page?: Page;
  count: number;
}) {
  return (
    <NavigationMenu
      locale={locale}
      page={page}
      group="saved"
      status={
        <span className="nav-count text-meta font-semibold text-[#d7cbd7] tabular-nums group-data-[active=true]:text-[#ffcf84]">
          {count}
        </span>
      }
    />
  );
}
export function ResourcesMenu({
  locale,
  page,
}: {
  locale: Locale;
  page?: Page;
}) {
  return <NavigationMenu locale={locale} page={page} group="guides" />;
}
export function PersonalMenu({
  locale,
  page,
  status,
}: {
  locale: Locale;
  page?: Page;
  status?: ReactNode;
}) {
  return (
    <NavigationMenu
      locale={locale}
      page={page}
      group="personal"
      status={status}
    />
  );
}

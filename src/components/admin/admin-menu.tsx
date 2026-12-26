"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Route } from "next";
import { DropdownMenu } from "radix-ui";
import { restoreMenuTriggerFocus } from "@/components/ui/menu-focus";
import { useAdminAccess } from "@/hooks/use-admin-access";
import { text, type Locale } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
export function AdminMenu({ locale }: { locale: Locale }) {
  const pathname = usePathname();
  const { admin } = useAdminAccess();
  if (!admin) return null;
  const links = [
    {
      href: "/admin/feedback" as Route,
      icon: "lucide:inbox",
      label: text(locale, "Feedback inbox", "反馈收件箱"),
    },
    {
      href: "/admin/community" as Route,
      icon: "lucide:messages-square",
      label: text(locale, "Review comments", "评论管理"),
    },
    {
      href: "/admin/history" as Route,
      icon: "lucide:history",
      label: text(locale, "Course history review", "历年记录复核"),
    },
    {
      href: "/admin/rmp" as Route,
      icon: "lucide:link",
      label: text(locale, "Course & teacher bindings", "课程与教师绑定"),
    },
    {
      href: "/admin/users" as Route,
      icon: "lucide:users",
      label: text(locale, "Account permissions", "账号权限"),
    },
    {
      href: "/admin/statistics" as Route,
      icon: "lucide:bar-chart3",
      label: text(locale, "Statistics & reports", "统计与报告"),
    },
  ];
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button
          variant="ghost"
          size="sm"
          aria-current={pathname.startsWith("/admin/") ? "true" : undefined}
          className="min-h-11 min-w-11 aria-[current=true]:bg-accent aria-[current=true]:text-primary max-[360px]:min-w-9 max-xl:px-0"
          aria-label={text(locale, "Administration", "管理后台")}
          data-admin-nav=""
        >
          <Iconify iconify="lucide:shield-check" size={18} />
          <span className="max-xl:sr-only">
            {text(locale, "Manage", "管理")}
          </span>
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          onCloseAutoFocus={restoreMenuTriggerFocus}
          align="end"
          sideOffset={8}
          collisionPadding={12}
          className="surface-panel z-[150] max-h-[var(--radix-dropdown-menu-content-available-height)] w-64 max-w-[calc(100vw-24px)] overflow-y-auto overscroll-contain rounded-xl border border-border bg-card p-1.5 shadow-popover"
        >
          {links.map((item) => (
            <DropdownMenu.Item asChild key={item.href}>
              <Link
                href={item.href}
                aria-current={pathname === item.href ? "page" : undefined}
                className="flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-control text-foreground outline-none data-highlighted:bg-muted"
              >
                <Iconify iconify={item.icon} size={18} />
                {item.label}
              </Link>
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
export function AdminShortcut({
  locale,
  href,
  label,
}: {
  locale: Locale;
  href: Route;
  label: string;
}) {
  const { admin } = useAdminAccess();
  return admin ? (
    <Button variant="outline" size="sm" asChild>
      <Link
        href={href}
        aria-label={text(locale, "Administrator: ", "管理员：") + label}
      >
        <Iconify iconify="lucide:shield-check" size={16} />
        {label}
      </Link>
    </Button>
  ) : null;
}

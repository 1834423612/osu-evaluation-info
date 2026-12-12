"use client";
import Link from "next/link";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { AppShell } from "@/components/layout/app-shell";
import { PageStatus } from "@/components/ui/page-status";
import { Button } from "@/components/ui/button";
import { Search } from "@/components/ui/icons";
import { usePreferences } from "@/hooks/use-preferences";
import { text } from "@/lib/i18n";

export default function NotFound() {
  const { locale } = usePreferences();
  return (
    <>
      <AppHeader />
      <AppShell width="form" className="flex items-center">
        <PageStatus
          scene="not-found"
          title={text(locale, "Page not found", "找不到这个页面")}
          description={text(
            locale,
            "Check the address or search for a course. If a link on WahO! brought you here, let us know.",
            "请检查网址，或返回课程查询。如果是从本站链接跳转到这里，可以反馈给我们。",
          )}
        >
          <Button asChild className="min-h-11">
            <Link href="/">
              <Search />
              {text(locale, "Search courses", "查询课程")}
            </Link>
          </Button>
        </PageStatus>
      </AppShell>
      <AppFooter />
    </>
  );
}

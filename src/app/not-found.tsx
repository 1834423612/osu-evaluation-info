"use client";
import { AppShell } from "@/components/layout/app-shell";

import Link from "next/link";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { PageStatus } from "@/components/ui/page-status";
import { Button } from "@/components/ui/button";
import { usePreferences } from "@/hooks/use-preferences";
import { text } from "@/lib/i18n";
export default function NotFound() {
  const { locale } = usePreferences();
  return (
    <>
      <AppHeader />
      <AppShell width="form" className="saved-shell explorer-shell">
        <PageStatus
          scene="not-found"
          title={text(locale, "404 · Page not found", "404 · 页面不存在")}
        >
          <Button asChild>
            <Link href="/">{text(locale, "Explore courses", "探索课程")}</Link>
          </Button>
        </PageStatus>
      </AppShell>
      <AppFooter />
    </>
  );
}

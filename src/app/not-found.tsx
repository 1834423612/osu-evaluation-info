"use client";
import { AppShell } from "@/components/layout/app-shell";

import Link from "next/link";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { SceneMascot } from "@/components/brand/scene-mascot";
import { brand } from "@/lib/brand";
import { Button } from "@/components/ui/button";
import { usePreferences } from "@/hooks/use-preferences";
import { text } from "@/lib/i18n";
export default function NotFound() {
  const { locale } = usePreferences();
  return (
    <>
      <AppHeader />
      <AppShell className="saved-shell explorer-shell">
        <section className="empty-results flex flex-col items-center rounded-lg border border-border bg-card px-4 py-12 text-center sm:py-18">
          <SceneMascot scene="not-found" />
          <p className="mt-4 text-meta font-bold text-primary">404 · {brand.names[locale]}</p>
          <h1 className="status-heading mt-3 text-page-title text-balance">
            {text(locale, "This page is off the map.", "这个页面还不在地图上。")}
          </h1>
          <p className="mt-2 mb-5 text-control text-muted-foreground">
            {text(locale, "Head back and find your next course.", "回到课程查询，继续探索。")}
          </p>
          <Button asChild>
            <Link href="/">{text(locale, "Explore courses", "探索课程")}</Link>
          </Button>
        </section>
      </AppShell>
      <AppFooter />
    </>
  );
}

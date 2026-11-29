"use client";
import Link from "next/link";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { SceneMascot } from "@/components/brand/scene-mascot";
import { Button } from "@/components/ui/button";
import { usePreferences } from "@/hooks/use-preferences";
import { text } from "@/lib/i18n";
import { brand } from "@/lib/brand";
export default function NotFound() {
  const { locale } = usePreferences();
  return (
    <>
      <AppHeader />
      <main
        id="main-content"
        tabIndex={-1}
        className="saved-shell explorer-shell page-shell mx-auto w-full max-w-[1480px] flex-1 px-8 pt-9 pb-16 max-sm:px-4 max-sm:pt-6"
      >
        <div className="empty-results flex flex-col items-center rounded-[8px] border-border bg-white p-[75px_15px] text-center text-muted-foreground [border:1px_solid_var(--line)] [&_.brand-eyebrow]:m-[18px_0_0] [&_.empty-result-illustration_+_h2]:max-w-155 [&_.empty-result-illustration_+_h2]:text-balance [&_h2]:m-[20px_0_0] [&_h2]:text-section-title [&_h2]:text-foreground [&_p]:m-[10px_0_20px] [&_p]:text-meta [@media_(prefers-reduced-motion:_no-preference)]:[animation:surface-fade-in_var(--motion-ui)_ease_both]">
          <SceneMascot scene="not-found" />
          <span className="brand-eyebrow mb-2.5 block text-meta leading-[1.6] font-bold tracking-[0.08em] text-primary">
            404 · {brand.names[locale]}
          </span>
          <h1 className="status-heading mt-4.5 text-metric leading-[1.4]">
            {text(
              locale,
              "This page is off the map.",
              "这个页面还不在地图上。",
            )}
          </h1>
          <p>
            {text(
              locale,
              "Head back and find your next course.",
              "回到课程查询，继续探索。",
            )}
          </p>
          <Button asChild>
            <Link href="/">{text(locale, "Explore courses", "探索课程")}</Link>
          </Button>
        </div>
      </main>
      <AppFooter />
    </>
  );
}

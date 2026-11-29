"use client";
import { useEffect } from "react";
import { captureBrowserError } from "@/components/analytics/umami-analytics";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { SceneMascot } from "@/components/brand/scene-mascot";
import { Button } from "@/components/ui/button";
import { usePreferences } from "@/hooks/use-preferences";
import { text } from "@/lib/i18n";
export default function ErrorPage({
  retry,
  error,
}: {
  error: Error & {
    digest?: string;
  };
  retry: () => void;
}) {
  const { locale } = usePreferences();
  useEffect(() => {
    captureBrowserError(error, "page_boundary");
  }, [error]);
  return (
    <>
      <AppHeader />
      <main
        id="main-content"
        tabIndex={-1}
        className="saved-shell explorer-shell page-shell mx-auto w-full max-w-[1480px] flex-1 px-8 pt-9 pb-16 max-sm:px-4 max-sm:pt-6"
      >
        <div className="empty-results flex flex-col items-center rounded-[8px] border-border bg-white p-[75px_15px] text-center text-muted-foreground [border:1px_solid_var(--line)] [&_.brand-eyebrow]:m-[18px_0_0] [&_.empty-result-illustration_+_h2]:max-w-155 [&_.empty-result-illustration_+_h2]:text-balance [&_h2]:m-[20px_0_0] [&_h2]:text-section-title [&_h2]:text-foreground [&_p]:m-[10px_0_20px] [&_p]:text-meta [@media_(prefers-reduced-motion:_no-preference)]:[animation:surface-fade-in_var(--motion-ui)_ease_both]">
          <SceneMascot scene="error" />
          <h1 className="status-heading mt-4.5 text-metric leading-[1.4]">
            {text(
              locale,
              "Something interrupted this page.",
              "页面暂时无法加载。",
            )}
          </h1>
          <p>
            {text(
              locale,
              "Take a moment, then try again.",
              "稍等片刻，再试一次。",
            )}
          </p>
          <Button onClick={retry}>{text(locale, "Try again", "重试")}</Button>
        </div>
      </main>
      <AppFooter />
    </>
  );
}

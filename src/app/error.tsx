"use client";
import { AppShell } from "@/components/layout/app-shell";

import { useEffect } from "react";
import { captureBrowserError } from "@/components/analytics/umami-analytics";
import { reportFeedbackError } from "@/components/feedback/feedback";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { PageStatus } from "@/components/ui/page-status";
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
    reportFeedbackError(error);
  }, [error]);
  return (
    <>
      <AppHeader />
      <AppShell width="form" className="saved-shell explorer-shell">
        <PageStatus
          scene="error"
          title={text(locale, "This page could not load", "页面暂时无法加载")}
        >
          <Button onClick={retry}>{text(locale, "Try again", "重试")}</Button>
        </PageStatus>
      </AppShell>
      <AppFooter />
    </>
  );
}

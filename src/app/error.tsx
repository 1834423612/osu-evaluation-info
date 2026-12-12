"use client";
import { AppShell } from "@/components/layout/app-shell";

import { useEffect } from "react";
import { captureBrowserError } from "@/components/analytics/umami-analytics";
import { reportFeedbackError } from "@/components/feedback/feedback";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { PageStatus } from "@/components/ui/page-status";
import { RefreshCw } from "@/components/ui/icons";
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
      <AppShell width="form" className="flex items-center">
        <PageStatus
          scene="error"
          description={text(
            locale,
            "Try loading this page again. If it still won’t open, tell us what you were doing when it stopped.",
            "请重试。如果仍然无法打开，可以告诉我们出错前进行了哪些操作。",
          )}
          title={text(locale, "This page could not load", "页面暂时无法加载")}
        >
          <Button className="min-h-11" onClick={retry}>
            <RefreshCw />
            {text(locale, "Try again", "重试")}
          </Button>
        </PageStatus>
      </AppShell>
      <AppFooter />
    </>
  );
}

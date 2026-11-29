"use client";
import Link from "next/link";
import { AdminMenu } from "@/components/admin/admin-menu";
import { PageShare } from "@/components/sharing/page-share";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { Iconify } from "@/components/ui/icons";
import {
  ResourcesMenu,
  ExploreMenu,
  PersonalMenu,
  SavedMenu,
} from "./resources-menu";
import { BrandMascot } from "@/components/brand/brand-mascot";
import { BrandWordmark } from "@/components/brand/brand-wordmark";
import { brand, localizedDocumentTitle } from "@/lib/brand";
import { usePreferences } from "@/hooks/use-preferences";
import { text } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { ActionToast } from "./action-toast";
import { LanguageNotice } from "./language-notice";
import { TranslationGuide } from "@/components/translation/translation-guide";
import { BrowserModelDownload } from "@/components/translation/browser-model-download";
import { DebugTools } from "@/components/debug/debug-tools";
import { ScrollToTop } from "./scroll-to-top";
import { UpdateNotice } from "./update-notice";
import { useSavedSyllabi } from "@/hooks/use-saved-syllabi";
import { syllabusHasUpdate } from "@/lib/syllabus/saved";
import { SyllabusUpdateMonitor } from "@/components/syllabus/syllabus-update-monitor";
export function AppHeader({
  active,
}: {
  active?:
    | "planning"
    | "calendar"
    | "explore"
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
}) {
  const { locale, setLocale, saved, savedSections, savedInstructors } =
    usePreferences();
  const { savedSyllabi } = useSavedSyllabi();
  const savedCount =
    saved.length +
    savedSections.length +
    savedInstructors.length +
    savedSyllabi.length;
  const updates = savedSyllabi.filter(syllabusHasUpdate).length;
  const pathname = usePathname();
  const current =
    pathname === "/calendar"
      ? "calendar"
      : pathname === "/diagnostics"
        ? "diagnostics"
        : pathname === "/popular"
          ? "popular"
          : pathname === "/"
            ? "explore"
            : pathname === "/history"
              ? "history"
              : pathname === "/saved"
                ? "saved"
                : pathname.startsWith("/share")
                  ? "share"
                  : pathname.startsWith("/transfer")
                    ? "transfer"
                    : pathname === "/account"
                      ? "account"
                      : pathname === "/reference"
                        ? "reference"
                        : pathname === "/methodology"
                          ? "methodology"
                          : pathname === "/rmp" || pathname.startsWith("/rmp/")
                            ? "rmp"
                            : pathname === "/updates"
                              ? "updates"
                              : active;
  useEffect(() => {
    document.documentElement.lang = locale === "zh" ? "zh-CN" : "en";
    const title = localizedDocumentTitle(locale, pathname);
    const apply = () => {
      if (document.title !== title) document.title = title;
    };
    apply();
    // Next may finish inserting route metadata after the preference effect.
    const observer = new MutationObserver(apply);
    observer.observe(document.head, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    return () => observer.disconnect();
  }, [locale, pathname]);
  return (
    <>
      <a
        href="#main-content"
        className="sr-only z-[9000] rounded-md bg-primary px-4 py-3 text-control text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        {text(locale, "Skip to content", "跳至主要内容")}
      </a>
      <ActionToast />
      <UpdateNotice locale={locale} />
      <LanguageNotice />
      <TranslationGuide locale={locale} />
      <BrowserModelDownload />
      <DebugTools />
      <SyllabusUpdateMonitor />
      <ScrollToTop locale={locale} />
      <header className="app-header sticky top-0 z-50 h-20 shrink-0 border-b border-border bg-card max-sm:h-28">
        <div
          className={
            "header-inner mx-auto flex h-full w-full max-w-[1480px] items-center gap-8 px-8 max-lg:gap-5 max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:grid-rows-[60px_44px] max-sm:gap-x-2 max-sm:gap-y-0 max-sm:px-4 max-sm:[&_.brand-mark]:size-9 max-sm:[&_.brand-school]:hidden max-sm:[&_[data-analytics-action=locale\_switch]_>svg]:hidden max-sm:[&.header-inner]:gap-x-2"
          }
        >
          <Link
            href="/"
            className="brand flex shrink-0 items-center gap-2.5 text-[22px] font-bold text-foreground no-underline max-sm:col-start-1 max-sm:row-start-1 max-sm:gap-1.5"
            data-debug-logo=""
            aria-label={text(
              locale,
              `${brand.names.en} home`,
              `${brand.names.zh} 首页`,
            )}
          >
            <BrandMascot
              portrait
              size={48}
              className="size-11 shrink-0 max-sm:size-9"
              eager
            />
            <span>
              <BrandWordmark locale={locale} />
              <span className="brand-school mt-1 block text-meta leading-tight font-normal tracking-normal text-muted-foreground max-lg:hidden">
                {text(locale, "OSU COURSES & RATINGS", "OSU 课程与教授评分")}
              </span>
            </span>
          </Link>
          <nav
            className="main-nav flex h-full items-center gap-5 max-lg:gap-3 max-sm:col-span-2 max-sm:row-start-2 max-sm:justify-around max-sm:gap-2"
            aria-label={text(locale, "Main navigation", "主导航")}
          >
            <ExploreMenu locale={locale} page={current} />
            <Link
              href="/planning"
              className="nav-item hidden min-h-11 items-center justify-center gap-2 rounded-md px-2 text-control font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground aria-[current=page]:text-primary lg:inline-flex"
              aria-current={current === "planning" ? "page" : undefined}
            >
              {text(locale, "Planning", "学期规划")}
            </Link>
            <Link
              href="/calendar"
              className="nav-item hidden min-h-11 items-center justify-center gap-2 rounded-md px-2 text-control font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground aria-[current=page]:text-primary xl:inline-flex"
              aria-current={current === "calendar" ? "page" : undefined}
            >
              {text(locale, "Calendar", "日程")}
            </Link>
            <SavedMenu locale={locale} page={current} count={savedCount} />
            <PersonalMenu
              locale={locale}
              page={current}
              status={
                <>
                  {updates ? (
                    <span
                      className="h-[7px] w-[7px] [flex:0_0_7px] rounded-full bg-primary [box-shadow:0_0_0_3px_var(--accent-soft)]"
                      role="status"
                      aria-label={text(
                        locale,
                        `${updates} syllabus updates`,
                        `${updates} 份大纲有更新`,
                      )}
                      title={text(
                        locale,
                        `${updates} syllabus updates`,
                        `${updates} 份大纲有更新`,
                      )}
                    />
                  ) : null}
                </>
              }
            />{" "}
          </nav>
          <div className="header-actions ml-auto flex items-center gap-2 max-sm:col-start-2 max-sm:row-start-1 max-sm:gap-0.5">
            <AdminMenu locale={locale} />
            <PageShare locale={locale} compact />
            <ResourcesMenu locale={locale} page={current} />
            <Button
              variant="outline"
              size="sm"
              className="min-h-10 rounded-md border-border px-2.5 text-control max-lg:[&>svg]:hidden"
              data-analytics-action="locale_switch"
              onClick={() => setLocale(locale === "en" ? "zh" : "en")}
              aria-label={text(locale, "Switch to Chinese", "切换到英文")}
              title={text(locale, "Switch to Chinese", "切换到英文")}
            >
              <Iconify
                iconify="lucide:languages"
                data-icon="inline-start"
                aria-hidden="true"
              />
              <span
                className="text-control font-medium"
                lang={locale === "en" ? "zh-CN" : "en"}
              >
                {locale === "en" ? "中" : "EN"}
              </span>
            </Button>
          </div>
        </div>
      </header>
    </>
  );
}

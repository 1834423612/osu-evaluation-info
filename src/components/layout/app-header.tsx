"use client";
import Link from "next/link";
import { AdminMenu } from "@/components/admin/admin-menu";
import { PageShare } from "@/components/sharing/page-share";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { Iconify } from "@/components/ui/icons";
import { MainNavigation, ResourcesMenu } from "./resources-menu";
import { navigationPage, type NavigationPage } from "@/lib/layout/navigation";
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
export function AppHeader({ active }: { active?: NavigationPage }) {
  const { locale, setLocale, saved, savedSections, savedInstructors } =
    usePreferences();
  const { savedSyllabi } = useSavedSyllabi();
  const savedCount =
    saved.length +
    savedSections.length +
    savedInstructors.length +
    savedSyllabi.length;
  const updates = savedSyllabi.filter(syllabusHasUpdate).length;
  const updateLabel = text(
    locale,
    `${updates} syllabus updates`,
    `${updates} 份大纲有更新`,
  );
  const pathname = usePathname();
  const current = navigationPage(pathname, active);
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
      <SyllabusUpdateMonitor />
      <ScrollToTop locale={locale} />
      <header className="app-header sticky top-0 z-50 h-[var(--app-header-height)] shrink-0 bg-[var(--nav-surface)] text-foreground shadow-[inset_0_-1px_0_#ffffff14] [--accent-foreground:var(--nav-ink)] [--accent-soft:var(--nav-selected)] [--ink:var(--nav-ink)] [--line:#635667] [--muted-surface:var(--nav-selected)] [--muted:var(--nav-muted)] [--primary:var(--nav-focus)] [--ring:var(--nav-focus)] [--secondary:var(--nav-selected)] [--surface:var(--nav-surface)]">
        <div className="group/chrome header-inner mx-auto flex h-full w-full max-w-[1480px] items-center gap-3 px-2 max-md:grid max-md:grid-cols-[minmax(0,1fr)_auto] max-md:grid-rows-[52px_44px] max-md:gap-x-1.5 max-md:gap-y-0 min-[22.5rem]:px-4 md:px-4 lg:px-6 xl:gap-5 xl:px-8">
          <Link
            href="/"
            className="brand flex min-w-0 items-center gap-2.5 text-section-title font-bold text-foreground no-underline max-md:col-start-1 max-md:row-start-1 max-md:gap-1.5"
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
              className="size-8 shrink-0 min-[22.5rem]:size-9 md:size-11"
              eager
            />
            <span className="flex min-w-0 flex-col items-start gap-px">
              <BrandWordmark locale={locale} compact />
              <span className="brand-school block text-[clamp(11px,1.2vw,13px)] leading-[1.12] font-medium tracking-normal text-muted-foreground">
                {text(locale, "OSU Courses", "OSU 课程")}
                <span className="max-[24rem]:group-has-[[data-admin-nav]]/chrome:hidden">
                  {text(locale, " & Ratings", "与教授评分")}
                </span>
              </span>
            </span>
          </Link>
          <nav
            className="main-nav flex h-full min-w-0 items-center gap-0.5 max-md:col-span-2 max-md:row-start-2 max-md:justify-around xl:gap-1"
            aria-label={text(locale, "Main navigation", "主导航")}
          >
            <MainNavigation
              locale={locale}
              page={current}
              count={savedCount}
              updates={updates > 0 ? updateLabel : undefined}
            />
            <DebugTools />
          </nav>
          <div className="header-actions ml-auto flex items-center gap-0.5 max-[360px]:gap-0 max-md:col-start-2 max-md:row-start-1 max-md:gap-0.5">
            <AdminMenu locale={locale} />
            {current !== "lists" && current !== "feedback" && (
              <PageShare locale={locale} compact />
            )}
            <ResourcesMenu locale={locale} page={current} />
            <Button
              variant="ghost"
              size="sm"
              className="min-h-11 min-w-11 gap-1.5 px-2 text-[#ffdfaa] hover:text-[#ffdfaa] max-[360px]:min-w-9"
              data-analytics-action="locale_switch"
              onClick={() => setLocale(locale === "en" ? "zh" : "en")}
              aria-label={text(locale, "Switch to Chinese", "切换到英文")}
              title={text(locale, "Switch to Chinese", "切换到英文")}
            >
              <Iconify
                className="max-xl:hidden"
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

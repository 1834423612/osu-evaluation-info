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
    | "lists"
    | "feedback"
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
  const updateLabel = text(
    locale,
    `${updates} syllabus updates`,
    `${updates} 份大纲有更新`,
  );
  const pathname = usePathname();
  const current = pathname.startsWith("/admin/")
    ? undefined
    : pathname === "/lists" || pathname.startsWith("/lists/")
      ? "lists"
      : pathname === "/feedback"
        ? "feedback"
        : pathname === "/planning"
          ? "planning"
          : pathname === "/calendar"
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
                                : pathname === "/rmp" ||
                                    pathname.startsWith("/rmp/")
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
      <SyllabusUpdateMonitor />
      <ScrollToTop locale={locale} />
      <header className="app-header sticky top-0 z-50 h-[var(--app-header-height)] shrink-0 bg-[var(--nav-surface)] text-foreground shadow-[inset_0_-1px_0_#ffffff14] [--accent-foreground:var(--nav-ink)] [--accent-soft:var(--nav-selected)] [--ink:var(--nav-ink)] [--line:#635667] [--muted-surface:var(--nav-selected)] [--muted:var(--nav-muted)] [--primary:var(--nav-focus)] [--ring:var(--nav-focus)] [--secondary:var(--nav-selected)] [--surface:var(--nav-surface)]">
        <div
          className={
            "header-inner mx-auto flex h-full w-full max-w-[1480px] items-center gap-4 px-2 max-md:grid max-md:grid-cols-[minmax(0,1fr)_auto] max-md:grid-rows-[52px_44px] max-md:gap-x-1.5 max-md:gap-y-0 min-[22.5rem]:px-4 md:px-6 xl:gap-6 xl:px-8"
          }
        >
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
                {text(locale, "OSU Courses & Ratings", "OSU 课程与教授评分")}
              </span>
            </span>
          </Link>
          <nav
            className="main-nav flex h-full min-w-0 items-center gap-0.5 max-md:col-span-2 max-md:row-start-2 max-md:justify-around xl:gap-2"
            aria-label={text(locale, "Main navigation", "主导航")}
          >
            <ExploreMenu locale={locale} page={current} />
            <Link
              href="/planning"
              className="nav-item relative hidden h-full min-h-11 items-center justify-center gap-1.5 px-2 text-control font-medium whitespace-nowrap text-muted-foreground transition-colors after:absolute after:inset-x-2 after:bottom-0 after:h-[3px] after:origin-center after:scale-x-0 after:bg-[#ffcf83] after:transition-transform hover:text-foreground hover:after:scale-x-50 aria-[current=page]:text-[#ffe0ad] aria-[current=page]:after:scale-x-100 motion-reduce:after:transition-none lg:inline-flex"
              aria-current={current === "planning" ? "page" : undefined}
            >
              <Iconify
                iconify="lucide:book-open"
                size={15}
                aria-hidden="true"
              />
              {text(locale, "Planning", "学期规划")}
            </Link>
            <Link
              href="/calendar"
              className="nav-item relative hidden h-full min-h-11 items-center justify-center gap-1.5 px-2 text-control font-medium whitespace-nowrap text-muted-foreground transition-colors after:absolute after:inset-x-2 after:bottom-0 after:h-[3px] after:origin-center after:scale-x-0 after:bg-[#ffcf83] after:transition-transform hover:text-foreground hover:after:scale-x-50 aria-[current=page]:text-[#ffe0ad] aria-[current=page]:after:scale-x-100 motion-reduce:after:transition-none xl:inline-flex"
              aria-current={current === "calendar" ? "page" : undefined}
            >
              <Iconify
                iconify="lucide:calendar-days"
                size={15}
                aria-hidden="true"
              />
              {text(locale, "Calendar", "日程")}
            </Link>
            <SavedMenu locale={locale} page={current} count={savedCount} />
            <PersonalMenu
              locale={locale}
              page={current}
              status={
                updates > 0 ? (
                  <span
                    className="size-[7px] shrink-0 rounded-full bg-primary"
                    role="status"
                    aria-label={updateLabel}
                    title={updateLabel}
                  />
                ) : null
              }
            />
            <DebugTools />
          </nav>
          <div className="header-actions ml-auto flex items-center gap-0.5 max-md:col-start-2 max-md:row-start-1 max-md:gap-0.5">
            <AdminMenu locale={locale} />
            {current !== "lists" && current !== "feedback" && (
              <PageShare locale={locale} compact />
            )}
            <ResourcesMenu locale={locale} page={current} />
            <Button
              variant="ghost"
              size="sm"
              className="min-h-11 min-w-11 gap-1.5 px-2 text-[#ffdfaa] hover:text-[#ffdfaa]"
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

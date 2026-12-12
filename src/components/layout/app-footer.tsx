"use client";
import Link from "next/link";
import { Iconify } from "@/components/ui/icons";
import { GitHubMark } from "@/components/brand/github-mark";
import { BrandMascot } from "@/components/brand/brand-mascot";
import { BrandWordmark } from "@/components/brand/brand-wordmark";
import { usePreferences } from "@/hooks/use-preferences";
import { brand } from "@/lib/brand";
import { text } from "@/lib/i18n";
import { OpenSourceNotice } from "./open-source-notice";
import { BuildStamp } from "./build-stamp";

export function AppFooter() {
  const { locale } = usePreferences();
  return (
    <footer className="site-footer mx-auto mt-auto grid w-full max-w-[1480px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-3 border-t border-[#d5cac2] bg-[#f4f0e8] px-8 py-7 text-meta text-muted-foreground shadow-[0_0_0_100vmax_#f4f0e8] [clip-path:inset(0_-100vmax)] max-[350px]:grid-cols-1 max-sm:gap-x-2.5 max-sm:px-4">
      <div className="footer-identity col-start-1 row-start-1 min-w-0">
        <Link
          href="/"
          className="footer-brand flex items-center gap-2 text-foreground"
          data-debug-logo=""
          aria-label={text(
            locale,
            `${brand.names.en} home`,
            `${brand.names.zh} 首页`,
          )}
        >
          <BrandMascot portrait size={28} />
          <BrandWordmark locale={locale} />
        </Link>
      </div>
      <div className="col-start-2 row-start-1 max-w-full min-w-0 justify-self-end max-[350px]:col-start-1 max-[350px]:row-start-2 max-[350px]:justify-self-start">
        <OpenSourceNotice locale={locale} compact />
      </div>
      <div className="footer-links col-span-full flex flex-wrap items-center gap-x-5 gap-y-2 text-control font-medium text-foreground">
        <Link
          href="/feedback"
          className="inline-flex min-h-9 items-center gap-1.5 hover:text-primary"
        >
          <Iconify iconify="lucide:message-square-text" size={16} />
          {text(locale, "Send feedback", "意见反馈")}
        </Link>
        <Link
          href="/methodology"
          className="underline decoration-border underline-offset-4 transition-colors hover:text-primary hover:decoration-current"
        >
          {text(locale, "Behind the data", "数据与方法")}
        </Link>
        <a
          href="https://buckeyelink.osu.edu/"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 underline decoration-border underline-offset-4 transition-colors hover:text-primary hover:decoration-current"
        >
          {text(
            locale,
            "Confirm enrollment in Buckeye Link",
            "选课请以 Buckeye Link 为准",
          )}
          <Iconify iconify="lucide:arrow-up-right" size={12} />
        </a>
      </div>
      <div className="footer-disclaimer col-span-full w-full min-w-0 border-b border-border pb-4">
        <p className="m-0 w-full text-meta leading-[1.8]">
          {text(
            locale,
            "Independent student project. Not affiliated with or endorsed by The Ohio State University. Course and enrollment information is subject to official OSU records; this site is for informational purposes only. Student reviews reflect personal opinions and do not represent any official position.",
            "本站为独立学生项目，不隶属于俄亥俄州立大学，亦未经其官方认可。课程与选课信息以 OSU 官方记录为准；本站仅做信息整理收录，学生评价代表其个人观点，不构成任何官方立场。",
          )}
        </p>
      </div>
      <nav
        className="col-span-full flex flex-wrap items-center gap-x-4 gap-y-2 sm:col-span-1"
        aria-label={text(locale, "Legal notices", "条款说明")}
      >
        <Link
          href="/legal/terms"
          className="transition-colors hover:text-primary"
        >
          {text(locale, "Terms", "使用条款")}
        </Link>
        <Link
          href="/legal/privacy"
          className="transition-colors hover:text-primary"
        >
          {text(locale, "Privacy", "隐私说明")}
        </Link>
        <Link
          href="/legal/security"
          className="transition-colors hover:text-primary"
        >
          {text(locale, "Account security", "账号数据与安全")}
        </Link>
      </nav>
      <div className="col-span-full flex flex-wrap items-center gap-x-3 gap-y-2 sm:col-span-1 sm:justify-end">
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          Made with{" "}
          <Iconify
            iconify="lucide:heart"
            size={13}
            className="fill-primary/20 text-primary"
            aria-label="love"
          />{" "}
          by
          <a
            href={brand.links.author}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex min-h-7 items-center gap-1 font-medium text-foreground underline decoration-border underline-offset-4 transition-colors hover:text-primary"
          >
            <GitHubMark size={14} /> kjch
          </a>
        </span>
        <span aria-hidden="true" className="h-3 w-px bg-border" />
        <a
          href={brand.links.website}
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex min-h-7 items-center gap-1 underline decoration-border underline-offset-4 transition-colors hover:text-primary"
        >
          <Iconify iconify="lucide:globe2" size={13} />
          {text(locale, "Personal site", "个人网站")}
        </a>
      </div>
      <div className="col-span-full max-w-full justify-self-start">
        <BuildStamp locale={locale} />
      </div>
    </footer>
  );
}

"use client";
import { useState } from "react";
import Link from "next/link";
import { Iconify } from "@/components/ui/icons";
import { usePreferences } from "@/hooks/use-preferences";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { Button } from "@/components/ui/button";
import { text, type Locale } from "@/lib/i18n";
import type { LegalContent, LegalDocument } from "@/content/legal/policy";
export function LegalPage({
  document,
  en,
  zh,
}: {
  document: LegalDocument;
  en: LegalContent;
  zh: LegalContent;
}) {
  const { locale: preferred } = usePreferences();
  const [override, setOverride] = useState<Locale | null>(null);
  const locale = override ?? preferred,
    content = locale === "zh" ? zh : en;
  return (
    <>
      <AppHeader />
      <main
        id="main-content"
        tabIndex={-1}
        className="saved-shell explorer-shell page-shell mx-auto w-full max-w-[1480px] flex-1 px-8 pt-9 pb-16 max-sm:px-4 max-sm:pt-6 [&_article]:max-w-[75ch] [&_li]:text-body [&_li]:leading-[1.8] [&_p]:text-body [&_p]:leading-[1.8]"
        lang={locale === "zh" ? "zh-CN" : "en"}
      >
        <div className="filter-match-count flex items-center justify-between gap-3 text-meta text-muted-foreground [&_>_span]:flex [&_>_span]:items-center [&_>_span]:gap-[7px]">
          <span>
            <Iconify iconify="lucide:shield-check" size={16} />
            {text(locale, "Your account, your choices", "账号与个人选择")}
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setOverride(locale === "zh" ? "en" : "zh")}
          >
            <Iconify iconify="lucide:languages" size={14} />
            {locale === "zh" ? "English" : "简体中文"}
          </Button>
        </div>
        <nav
          className="m-[28px_0] flex flex-wrap gap-2 [&_a]:rounded-[8px] [&_a]:p-[8px_11px] [&_a]:text-meta [&_a]:[border:1px_solid_var(--line)] [&_a[aria-current='page']]:[border-color:var(--accent-border)] [&_a[aria-current='page']]:bg-accent [&_a[aria-current='page']]:text-accent-foreground"
          aria-label={text(locale, "Related notices", "关联说明")}
        >
          {(
            [
              ["terms", "Terms", "使用条款"],
              ["privacy", "Privacy", "隐私说明"],
              ["security", "Account security", "账号数据与安全"],
            ] as const
          ).map(([id, en, zh]) => (
            <Link
              key={id}
              href={("/legal/" + id) as "/legal/terms"}
              aria-current={document === id ? "page" : undefined}
            >
              {text(locale, en, zh)}
            </Link>
          ))}
        </nav>
        <h1 className="mb-3 text-page-title font-semibold">{content.title}</h1>
        <p className="my-3 text-body leading-[1.8] text-secondary-foreground">
          {content.intro}
        </p>
        <article className="mt-8 max-w-[75ch]">
          {content.sections.map((section, index) => (
            <section key={section.title} className="my-7 first:mt-0 last:mb-0">
              <h2 className="mt-0 mb-3 text-section-title font-semibold">
                {index + 1}. {section.title}
              </h2>
              {section.paragraphs.map((p) => (
                <p
                  key={p}
                  className="my-3 text-body leading-[1.8] text-secondary-foreground"
                >
                  {p}
                </p>
              ))}
            </section>
          ))}
        </article>
        <div className="flex flex-wrap gap-4.5 pt-5.5 text-meta text-primary [border-top:1px_solid_var(--line)]">
          <a href="https://kjch.net/" target="_blank" rel="noreferrer">
            {text(locale, "Contact maintainer", "联系维护者")}
          </a>
          <a
            href="https://github.com/1834423612/osu-evaluation-info/issues"
            target="_blank"
            rel="noreferrer"
          >
            {text(locale, "Report an issue", "反馈问题")}
          </a>
        </div>
      </main>
      <AppFooter />
    </>
  );
}

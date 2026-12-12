"use client";
import { DocumentOutline } from "@/components/reference/document-outline";
import { PageHeader } from "@/components/ui/page-header";
import { AppShell } from "@/components/layout/app-shell";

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
      <AppShell
        width="workspace"
        className="max-w-[1200px]"
        lang={locale === "zh" ? "zh-CN" : "en"}
      >
        <PageHeader
          title={content.title}
          actions={
            <Button
              variant="ghost"
              className="min-h-10 text-primary"
              size="sm"
              onClick={() => setOverride(locale === "zh" ? "en" : "zh")}
            >
              <Iconify iconify="lucide:languages" size={14} />
              {locale === "zh" ? "English" : "简体中文"}
            </Button>
          }
        />
        <nav
          className="mb-5 flex flex-wrap gap-x-5 border-b border-border text-control sm:gap-x-8"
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
              className="inline-flex min-h-11 items-center border-b-[3px] border-transparent text-muted-foreground hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:font-semibold aria-[current=page]:text-primary"
              aria-current={document === id ? "page" : undefined}
            >
              {text(locale, en, zh)}
            </Link>
          ))}
        </nav>

        <div className="mb-6 grid min-w-0 items-start gap-y-3 md:grid-cols-[minmax(0,1fr)_minmax(13rem,26%)] md:gap-x-10 lg:gap-x-16">
          <DocumentOutline
            label={text(locale, "On this page", "本页目录")}
            sections={content.sections.map((section, index) => ({
              id: `notice-section-${index + 1}`,
              title: section.title,
            }))}
          />
          <article className="max-w-[72ch] min-w-0 wrap-anywhere md:col-start-1 md:row-start-1">
            <p className="mt-0 mb-6 text-body leading-relaxed text-muted-foreground">
              {content.intro}
            </p>
            {content.sections.map((section, index) => (
              <section
                id={`notice-section-${index + 1}`}
                key={section.title}
                tabIndex={-1}
                aria-labelledby={`notice-heading-${index + 1}`}
                className="mb-7 scroll-mt-[calc(var(--app-header-height)+1rem)] border-t border-border pt-5 last:mb-0 focus-visible:outline-2 focus-visible:outline-ring"
              >
                <h2
                  id={`notice-heading-${index + 1}`}
                  className="mt-0 mb-3 text-section-title leading-snug font-semibold target:text-primary"
                >
                  <span className="font-mono text-primary">{index + 1}.</span>{" "}
                  {section.title}
                </h2>
                {section.paragraphs.map((p) => (
                  <p
                    key={p}
                    className="my-3 text-body leading-[1.8] text-foreground"
                  >
                    {p}
                  </p>
                ))}
              </section>
            ))}
          </article>
        </div>
        <div className="flex flex-wrap gap-5 border-t border-border pt-5 text-control text-primary [&_a]:underline [&_a]:underline-offset-4">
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
      </AppShell>
      <AppFooter />
    </>
  );
}

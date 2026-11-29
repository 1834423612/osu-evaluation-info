"use client";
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
        width="reading"
        className="saved-shell explorer-shell"
        lang={locale === "zh" ? "zh-CN" : "en"}
      >
        <PageHeader
          title={content.title}
          actions={
            <Button
              variant="outline"
              size="sm"
              onClick={() => setOverride(locale === "zh" ? "en" : "zh")}
            >
              <Iconify iconify="lucide:languages" size={14} />
              {locale === "zh" ? "English" : "简体中文"}
            </Button>
          }
        />
        <nav
          className="my-4 flex flex-wrap gap-2 [&_a]:rounded-[8px] [&_a]:p-[8px_11px] [&_a]:text-meta [&_a]:[border:1px_solid_var(--line)] [&_a[aria-current='page']]:[border-color:var(--accent-border)] [&_a[aria-current='page']]:bg-accent [&_a[aria-current='page']]:text-accent-foreground"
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

        <p className="my-3 text-body leading-[1.625rem] text-secondary-foreground">
          {content.intro}
        </p>
        <article className="mt-5 max-w-[72ch] rounded-lg border border-border bg-card p-4 sm:p-6">
          {content.sections.map((section, index) => (
            <section key={section.title} className="my-7 first:mt-0 last:mb-0">
              <h2 className="mt-0 mb-3 text-section-title font-semibold">
                {index + 1}. {section.title}
              </h2>
              {section.paragraphs.map((p) => (
                <p
                  key={p}
                  className="my-3 text-body leading-[1.625rem] text-secondary-foreground"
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
      </AppShell>
      <AppFooter />
    </>
  );
}

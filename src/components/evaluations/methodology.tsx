"use client";
import { AppShell } from "@/components/layout/app-shell";

import { Iconify } from "@/components/ui/icons";
import { PageHeader } from "@/components/ui/page-header";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { usePreferences } from "@/hooks/use-preferences";
import { methodology as en } from "@/content/methodology/en";
import { methodology as zh } from "@/content/methodology/zh";
export function Methodology() {
  const { locale } = usePreferences();
  const copy = locale === "zh" ? zh : en;
  return (
    <>
      <AppHeader active="methodology" />
      <AppShell className={copy.className}>
        <PageHeader title={copy.title} description={copy.intro} />
        <ol className="my-4 grid list-none grid-cols-3 gap-4 p-0 max-md:grid-cols-1 [&_h2]:mt-0 [&_h2]:mb-2 [&_h2]:text-card-title [&_li]:flex [&_li]:gap-3 [&_li]:border-b [&_li]:border-border [&_li]:pb-4 [&_li>span]:text-meta [&_li>span]:text-muted-foreground [&_p]:m-0 [&_p]:text-control [&_p]:text-muted-foreground">
          {copy.steps.map((step, index) => (
            <li key={step.title}>
              <span>0{index + 1}</span>
              <div>
                <h2>{step.title}</h2>
                <p>{step.detail}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(180px,22%)] items-start gap-8 max-md:grid-cols-1">
          <details className="rounded-lg border border-border bg-card px-3 text-control md:hidden">
            <summary className="cursor-pointer py-3">{copy.navigation}</summary>
            <nav aria-label={copy.navigation} className="grid gap-1 pb-2">
              {copy.sections.map((section) => (
                <a
                  key={section.id}
                  href={`#${section.id}`}
                  className="rounded-md px-2 py-2 hover:bg-muted"
                >
                  {section.title}
                </a>
              ))}
            </nav>
          </details>
          <nav
            className="sticky top-28 grid gap-2 text-control max-md:hidden md:col-start-2 md:row-start-1 md:border-l md:border-border md:pl-4 [&_a]:min-h-10 [&_a]:rounded-md [&_a]:px-3 [&_a]:py-2 [&_a]:text-secondary-foreground hover:[&_a]:bg-muted hover:[&_a]:text-primary [&_strong]:mb-2 [&_strong]:text-meta [&_strong]:font-medium [&_strong]:text-muted-foreground max-md:[&_strong]:w-full"
            aria-label={copy.navigation}
          >
            <strong>{copy.navigation}</strong>
            {copy.sections.map((section) => (
              <a href={`#${section.id}`} key={section.id}>
                {section.title}
              </a>
            ))}
          </nav>
          <article className="surface-panel w-full min-w-0 rounded-xl border border-border bg-card px-7 max-sm:px-4 md:col-start-1 md:row-start-1 [&_:is(p,li)]:text-body [&_:is(p,li)]:text-secondary-foreground [&_h2]:mt-0 [&_h2]:mb-3 [&_h2]:text-section-title [&_li+li]:mt-2 [&_p]:my-3 [&_section]:relative [&_section]:scroll-mt-32 [&_section]:py-5 [&_section+section]:border-t [&_section+section]:border-border [&_ul]:my-4 [&_ul]:list-disc [&_ul]:pl-5">
            {copy.sections.map((section) => (
              <section id={section.id} key={section.id}>
                <h2>{section.title}</h2>
                {section.paragraphs.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
                {section.facts ? (
                  <ul>
                    {section.facts.map((fact) => (
                      <li key={fact}>{fact}</li>
                    ))}
                  </ul>
                ) : null}
                {section.link ? (
                  <a
                    className="mt-2 inline-flex items-center gap-[5px] text-meta text-primary underline [text-underline-offset:3px]"
                    href={section.link.href}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {section.link.label}
                    <Iconify iconify="lucide:arrow-up-right" size={13} />
                  </a>
                ) : null}
              </section>
            ))}
          </article>
        </div>
      </AppShell>
      <AppFooter />
    </>
  );
}

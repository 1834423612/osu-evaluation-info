"use client";
import { DocumentOutline } from "@/components/reference/document-outline";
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
      <AppShell className={`max-w-[1200px] ${copy.className}`}>
        <PageHeader title={copy.title} description={copy.intro} />
        <ol className="mb-7 grid min-w-0 list-none gap-x-6 gap-y-4 border-y border-border py-5 md:grid-cols-3">
          {copy.steps.map((step, index) => (
            <li
              key={step.title}
              className="relative flex min-w-0 items-start gap-3"
            >
              <Iconify
                iconify={
                  [
                    "lucide:file-search",
                    "lucide:users",
                    "lucide:chart-no-axes-combined",
                  ][index]
                }
                size={23}
                aria-hidden="true"
                className="mt-0.5 shrink-0 text-primary"
              />
              <div>
                <h2 className="mb-1 text-card-title font-semibold">
                  {step.title}
                </h2>
                <p className="text-control leading-relaxed text-muted-foreground">
                  {step.detail}
                </p>
              </div>
            </li>
          ))}
        </ol>
        <div className="grid min-w-0 items-start gap-y-3 md:grid-cols-[minmax(0,1fr)_minmax(13rem,26%)] md:gap-x-10 lg:gap-x-16">
          <DocumentOutline label={copy.navigation} sections={copy.sections} />
          <article className="max-w-[72ch] min-w-0 wrap-anywhere md:col-start-1 md:row-start-1 [&_:is(p,li)]:text-body [&_:is(p,li)]:leading-[1.8] [&_h2]:mb-3 [&_h2]:text-section-title [&_h2]:font-semibold [&_li]:marker:text-primary [&_li+li]:mt-2 [&_p]:my-3 [&_section]:scroll-mt-[calc(var(--app-header-height)+1rem)] [&_section]:pb-6 [&_section+section]:border-t [&_section+section]:border-border [&_section+section]:pt-6 [&_ul]:my-4 [&_ul]:list-disc [&_ul]:pl-5">
            {copy.sections.map((section) => (
              <section id={section.id} key={section.id} tabIndex={-1}>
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
                {section.links?.map((link) => (
                  <a
                    key={link.href}
                    className="flex min-h-11 w-fit max-w-full items-center gap-1 text-control text-primary underline underline-offset-4 hover:decoration-2 focus-visible:outline-2 focus-visible:outline-ring"
                    href={link.href}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {link.label}
                    <Iconify
                      iconify="lucide:arrow-up-right"
                      size={13}
                      className="shrink-0"
                      aria-hidden="true"
                    />
                  </a>
                ))}
              </section>
            ))}
          </article>
        </div>
      </AppShell>
      <AppFooter />
    </>
  );
}

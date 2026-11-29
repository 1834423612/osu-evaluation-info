"use client";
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
      <main
        id="main-content"
        tabIndex={-1}
        className={`mx-auto w-full max-w-[1480px] flex-1 px-8 pt-9 pb-16 max-sm:px-4 max-sm:pt-6 ${copy.className}`}
      >
        <PageHeader title={copy.title} description={copy.intro} />
        <ol className="my-7 grid list-none grid-cols-3 gap-4 p-0 max-md:grid-cols-1 [&_h2]:mt-0 [&_h2]:mb-2 [&_h2]:text-card-title [&_li]:flex [&_li]:gap-3 [&_li]:border-b [&_li]:border-border [&_li]:pb-4 [&_li>span]:text-meta [&_li>span]:text-muted-foreground [&_p]:m-0 [&_p]:text-control [&_p]:text-muted-foreground">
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
        <div className="grid grid-cols-[220px_minmax(0,1fr)] items-start gap-8 max-md:grid-cols-1">
          <nav
            className="sticky top-28 grid gap-2 text-control max-md:static max-md:flex max-md:flex-wrap [&_a]:min-h-10 [&_a]:rounded-md [&_a]:px-3 [&_a]:py-2 [&_a]:text-secondary-foreground hover:[&_a]:bg-muted hover:[&_a]:text-primary [&_strong]:mb-2 [&_strong]:text-meta [&_strong]:font-medium [&_strong]:text-muted-foreground max-md:[&_strong]:w-full"
            aria-label={copy.navigation}
          >
            <strong>{copy.navigation}</strong>
            {copy.sections.map((section) => (
              <a href={`#${section.id}`} key={section.id}>
                {section.title}
              </a>
            ))}
          </nav>
          <article className="surface-panel max-w-[80ch] min-w-0 rounded-xl border border-border bg-card px-7 max-sm:px-4 [&_:is(p,li)]:text-body [&_:is(p,li)]:leading-[1.8] [&_:is(p,li)]:text-secondary-foreground [&_h2]:mt-0 [&_h2]:mb-3 [&_h2]:text-section-title [&_li+li]:mt-2 [&_p]:my-3 [&_section]:relative [&_section]:scroll-mt-32 [&_section]:py-7 [&_section+section]:border-t [&_section+section]:border-border [&_ul]:my-4 [&_ul]:list-disc [&_ul]:pl-5">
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
      </main>
      <AppFooter />
    </>
  );
}

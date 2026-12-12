import { Iconify } from "@/components/ui/icons";
import { reference as en } from "@/content/reference/en";
import { reference as zh } from "@/content/reference/zh";
import type { ReferenceTopic } from "@/content/reference/types";
import type { Locale } from "@/lib/i18n";
export function ReferenceContent({
  topic,
  locale,
  compact = false,
}: {
  topic: ReferenceTopic;
  locale: Locale;
  compact?: boolean;
}) {
  const copy = locale === "zh" ? zh : en;
  return (
    <div
      className="@container/guide text-secondary-foreground [&_h3]:mb-3 [&_h3]:text-card-title [&_h3]:font-semibold [&_h3]:text-foreground data-[compact]:[&_li]:py-2 [&_p]:my-2 [&_p]:text-body [&_p]:leading-[1.8] data-[compact]:[&_p]:text-control data-[compact]:[&_p]:leading-relaxed [&_section]:py-6 data-[compact]:[&_section]:py-4 [&_section+section]:border-t [&_section+section]:border-border"
      data-compact={compact || undefined}
      data-reference-content={topic.id}
    >
      {topic.sections.map((section, sectionIndex) => (
        <section
          key={section.title}
          id={compact ? undefined : `${topic.id}--${sectionIndex + 1}`}
          className="scroll-mt-[calc(var(--app-header-height)+1rem)] outline-none target:[&_h3]:text-primary"
          tabIndex={compact ? undefined : -1}
        >
          <h3>{section.title}</h3>
          {section.body?.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
          {section.entries ? (
            <ol
              className="divide-y divide-dashed divide-border"
              data-numbered={section.ordered || undefined}
            >
              {section.entries.map((entry, index) => (
                <li
                  key={entry.title}
                  id={
                    !compact && entry.code
                      ? `${topic.id}--${sectionIndex + 1}--${entry.code}`
                      : undefined
                  }
                  tabIndex={!compact && entry.code ? -1 : undefined}
                  className="flex scroll-mt-[calc(var(--app-header-height)+1rem)] items-start gap-3 py-3 outline-none target:bg-[#faedbe] [&_p]:mt-1 [&_p]:mb-0"
                >
                  {entry.code ? (
                    <code className="min-w-10 shrink-0 pt-0.5 font-mono text-control font-bold text-primary">
                      {entry.code}
                    </code>
                  ) : section.ordered ? (
                    <span className="min-w-6 shrink-0 pt-0.5 text-right font-mono text-control font-semibold text-primary tabular-nums">
                      {index + 1}
                    </span>
                  ) : null}
                  <div>
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-body font-medium text-foreground [&_>span]:text-control [&_>span]:font-normal [&_>span]:text-muted-foreground">
                      {entry.title}
                      {entry.badge ? <span>{entry.badge}</span> : null}
                    </div>
                    {entry.detail ? <p>{entry.detail}</p> : null}
                  </div>
                </li>
              ))}
            </ol>
          ) : null}
          {section.scale ? (
            <ol className="mt-4 grid @min-[31rem]/guide:grid-cols-5">
              {section.scale.map((item) => (
                <li
                  key={item.value}
                  data-value={item.value}
                  className="flex items-baseline gap-3 border-l-[5px] border-[#ab483e] px-3 py-1.5 text-control data-[value=2]:border-[#d88964] data-[value=3]:border-[#c2a243] data-[value=4]:border-[#7eae8a] data-[value=5]:border-[#35735e] @min-[31rem]/guide:flex-col @min-[31rem]/guide:items-center @min-[31rem]/guide:gap-1 @min-[31rem]/guide:border-t-[5px] @min-[31rem]/guide:border-l-0 @min-[31rem]/guide:px-1 @min-[31rem]/guide:text-center [&_b]:text-card-title [&_b]:font-semibold [&_b]:tabular-nums"
                >
                  <b>{item.value}</b>
                  <span>{item.label}</span>
                </li>
              ))}
            </ol>
          ) : null}
          {section.formula ? (
            <details className="group/math mt-4 border-y border-border open:pb-2">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-control font-semibold text-primary hover:underline [&::-webkit-details-marker]:hidden">
                <Iconify
                  iconify="lucide:calculator"
                  size={16}
                  aria-hidden="true"
                />
                {copy.formula}
                <Iconify
                  iconify="lucide:chevron-down"
                  size={16}
                  className="ml-auto group-open/math:rotate-180"
                  aria-hidden="true"
                />
              </summary>
              <div
                className="flex items-center justify-center gap-2 bg-[#fcf1d6] py-5 font-serif text-[clamp(1rem,6cqi,1.5rem)] text-foreground [&_sub]:text-meta [&_sup]:text-meta"
                role="math"
                aria-label={copy.equation}
              >
                <i>S</i>
                <span>=</span>
                <span className="grid gap-[5px] text-center [&_>_span:first-child]:p-[0_7px_6px] [&_>_span:first-child]:[border-bottom:1px_solid_currentColor]">
                  <span>
                    ∑ n<sub>i</sub> m<sub>i</sub> 2
                    <sup>
                      −a<sub>i</sub>/2
                    </sup>
                  </span>
                  <span>
                    ∑ n<sub>i</sub> 2
                    <sup>
                      −a<sub>i</sub>/2
                    </sup>
                  </span>
                </span>
              </div>
              <p>{copy.variables}</p>
            </details>
          ) : null}
        </section>
      ))}
      <footer className="grid gap-2 border-t border-border pt-5 [&_a]:inline-flex [&_a]:min-h-8 [&_a]:items-center [&_a]:gap-1.5 [&_a]:text-control [&_a]:leading-relaxed [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-4 [&_a_svg]:shrink-0 [&_small]:text-meta [&_small]:text-muted-foreground">
        <h3>{copy.sources}</h3>
        {topic.sources.map((source) => (
          <a
            key={source.url}
            href={source.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            {source.title}
            <Iconify iconify="lucide:external-link" size={12} />
          </a>
        ))}
        <small>{copy.checked}</small>
      </footer>
    </div>
  );
}

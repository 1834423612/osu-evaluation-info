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
      className="data-[compact]:[&_h3]:text-sm data-[compact]:[&_section]:py-3 data-[compact]:[&_li]:py-1.5 data-[compact]:[&_li>div>div]:text-[13px] data-[compact]:[&_p]:text-[13px] data-[compact]:[&_p]:leading-relaxed text-secondary-foreground [&_h3]:mt-0 [&_h3]:mb-3 [&_h3]:text-card-title [&_h3]:text-foreground [&_p]:my-2 [&_p]:text-body [&_p]:leading-[1.8] [&_section]:py-6 [&_section+section]:border-t [&_section+section]:border-border"
      data-compact={compact || undefined}
      data-reference-content={topic.id}
    >
      {topic.sections.map((section) => (
        <section key={section.title}>
          <h3>{section.title}</h3>
          {section.body?.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
          {section.entries ? (
            <ol
              className="m-0 grid gap-0 p-0 [list-style:none] [&_code]:min-w-7.5 [&_code]:shrink-0 [&_code]:rounded-[5px] [&_code]:p-[3px_5px] [&_code]:text-center [&_code]:text-meta [&_code]:[color:#3e685e] [&_code]:tabular-nums [&_code]:[background:#eff6f3] [&_code]:[border:1px_solid_#cdddd6] [&_li]:flex [&_li]:items-start [&_li]:gap-2.5 [&_li]:p-[10px_0] [&_li_+_li]:[border-top:1px_dashed_#e1e7e4] [&_li_>_div]:min-w-0 [&_li_>_div]:[flex:1] [&_p]:m-[3px_0_0]"
              data-numbered={section.ordered || undefined}
            >
              {section.entries.map((entry, index) => (
                <li key={entry.title}>
                  {entry.code ? (
                    <code>{entry.code}</code>
                  ) : section.ordered ? (
                    <span className="min-w-7.5 shrink-0 rounded-[5px] p-[3px_5px] text-center text-meta [color:#3e685e] tabular-nums [background:#eff6f3] [border:1px_solid_#cdddd6]">
                      {index + 1}
                    </span>
                  ) : null}
                  <div>
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-card-title font-semibold text-foreground [&_>span]:rounded-sm [&_>span]:bg-muted [&_>span]:px-2 [&_>span]:py-0.5 [&_>span]:text-meta [&_>span]:font-normal">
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
            <ol className="m-[12px_0_0] grid grid-cols-[repeat(5,_minmax(0,_1fr))] gap-[5px] p-0 [list-style:none] [&_b]:text-body [&_b]:font-semibold [&_li]:grid [&_li]:gap-1 [&_li]:rounded-[6px] [&_li]:p-[8px_3px] [&_li]:text-center [&_li]:[color:#935440] [&_li]:content-[start] [&_li]:[background:#fdf6f3] [&_li]:[border:1px_solid_#e0d8d3] [&_li[data-value='3']]:[color:#826629] [&_li[data-value='3']]:[background:#faf8ee] [&_li[data-value='4']]:[border-color:#d0e1d7] [&_li[data-value='4']]:[color:#356b50] [&_li[data-value='4']]:[background:#eff7f2] [&_li[data-value='5']]:[border-color:#d0e1d7] [&_li[data-value='5']]:[color:#356b50] [&_li[data-value='5']]:[background:#eff7f2] [&_span]:text-meta [&_span]:leading-[1.5] [&_span]:wrap-anywhere max-[650px]:[&_span]:text-meta">
              {section.scale.map((item) => (
                <li key={item.value} data-value={item.value}>
                  <b>{item.value}</b>
                  <span>{item.label}</span>
                </li>
              ))}
            </ol>
          ) : null}
          {section.formula ? (
            <details className="mt-3.5 rounded-[7px] p-[10px_12px] [background:#f7faf8] [border:1px_solid_#d7dedc] [&_summary]:cursor-pointer [&_summary]:text-meta [&_summary]:[color:#386a5d]">
              <summary>{copy.formula}</summary>
              <div
                className="flex items-center justify-center gap-3 p-[20px_0_12px] [font:21px_Georgia,_serif] [&_sub]:text-meta [&_sup]:text-meta"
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
      <footer className="grid gap-[9px] pt-5 [border-top:1px_solid_#dce5e1] [&_a]:inline-flex [&_a]:items-center [&_a]:gap-[5px] [&_a]:text-meta [&_a]:leading-[1.7] [&_a]:[color:#386a5d] [&_a]:underline [&_a]:[text-underline-offset:3px] [&_h3]:m-0 [&_h3]:text-card-title [&_h3]:text-muted-foreground [&_small]:mt-1 [&_small]:text-meta [&_small]:text-muted-foreground">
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

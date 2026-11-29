"use client";
import { SearchField } from "@/components/ui/search-field";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { registry } from "@/lib/diagnostics/protocol";
import { text, type Locale } from "@/lib/i18n";
type Reading = {
  id: string;
  status: string;
  source: string;
  value?: unknown;
  detail?: string;
};
export function ReportDetail({
  detail,
  locale,
}: {
  detail: unknown;
  locale: Locale;
}) {
  const [mode, setMode] = useState<"visual" | "json">("visual"),
    [query, setQuery] = useState("");
  const report = detail as {
    id?: string;
    payload?: {
      results?: Reading[];
    };
    observed_context?: Reading[];
  };
  const readings = Array.isArray(report?.payload?.results)
    ? report.payload.results
    : [];
  const known = readings.filter((x) => x.status === "available").length;
  return (
    <>
      <div className="mb-4 flex items-center gap-[7px]">
        <Button
          size="sm"
          variant={mode === "visual" ? "secondary" : "ghost"}
          aria-pressed={mode === "visual"}
          onClick={() => setMode("visual")}
        >
          {text(locale, "Overview", "可视化")}
        </Button>
        <Button
          size="sm"
          variant={mode === "json" ? "secondary" : "ghost"}
          aria-pressed={mode === "json"}
          onClick={() => setMode("json")}
        >
          JSON
        </Button>
      </div>
      {mode === "json" ? (
        <pre className="max-h-[55dvh] overflow-auto rounded-[8px] p-3 wrap-anywhere whitespace-pre-wrap [background:var(--subtle-surface)] [border:1px_solid_var(--line)] [font:11px/1.6_monospace]">
          {JSON.stringify(detail, null, 2)}
        </pre>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-[repeat(3,_minmax(0,_1fr))] gap-2 [&_span]:grid [&_span]:gap-[5px] [&_span]:rounded-[9px] [&_span]:p-3 [&_span]:text-meta [&_span]:text-muted-foreground [&_span]:[background:var(--subtle-surface)] [&_span]:[border:1px_solid_var(--line)] [&_strong]:text-section-title [&_strong]:text-foreground">
            <span>
              <strong>{readings.length}</strong>
              {text(locale, "Readings", "检查项")}
            </span>
            <span>
              <strong>{known}</strong>
              {text(locale, "Available", "已获取")}
            </span>
            <span>
              <strong>{readings.length - known}</strong>
              {text(locale, "Other states", "其他状态")}
            </span>
          </div>
          <label className="course-credits preview-summary-label helper-text grid gap-1.5 text-meta text-muted-foreground [&_input]:rounded-[8px] [&_input]:bg-card [&_input]:p-[9px] [&_input]:text-control [&_input]:text-foreground [&_input]:[border:1px_solid_var(--line)]">
            {text(locale, "Find a field", "查找字段")}
            <SearchField
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          {[
            {
              title: text(locale, "Browser report", "浏览器上报"),
              rows: readings,
            },
            {
              title: text(locale, "Server observations", "服务器观察值"),
              rows: report.observed_context ?? [],
            },
          ].map((section) => (
            <section key={section.title}>
              <h3 className="m-[22px_0_12px] text-control">{section.title}</h3>
              <div className="grid grid-cols-[repeat(2,_minmax(0,_1fr))] gap-[9px] [&_article]:min-w-0 [&_article]:rounded-[10px] [&_article]:p-3 [&_article]:[border:1px_solid_var(--line)] [&_header]:flex [&_header]:flex-wrap [&_header]:items-center [&_header]:justify-between [&_header]:gap-1.5 [&_header_span]:text-meta [&_header_span]:text-muted-foreground [&_header_span[data-available='true']]:[color:#386a5d] [&_p]:m-[9px_0] [&_p]:max-h-40 [&_p]:overflow-auto [&_p]:wrap-anywhere [&_p]:whitespace-pre-wrap [&_p]:[font:11px/1.7_monospace] [&_small]:block [&_small]:text-meta [&_small]:leading-[1.5] [&_small]:wrap-anywhere [&_small]:text-muted-foreground [&_strong]:text-meta [@media_(max-width:_600px)]:grid-cols-[1fr]">
                {section.rows
                  .filter((row) =>
                    [
                      row.id,
                      registry.find((x) => x.id === row.id)?.label[locale],
                      row.source,
                    ]
                      .join(" ")
                      .toLowerCase()
                      .includes(query.toLowerCase()),
                  )
                  .map((row) => (
                    <article key={row.id}>
                      <header>
                        <strong>
                          {registry.find((x) => x.id === row.id)?.label[
                            locale
                          ] ?? row.id}
                        </strong>
                        <span data-available={row.status === "available"}>
                          {row.status}
                        </span>
                      </header>
                      <p>
                        {row.value === undefined
                          ? "—"
                          : typeof row.value === "object"
                            ? JSON.stringify(row.value, null, 2)
                            : String(row.value)}
                      </p>
                      <small>
                        {row.source}
                        {row.detail ? " · " + row.detail : ""}
                      </small>
                    </article>
                  ))}
              </div>
            </section>
          ))}
        </>
      )}
    </>
  );
}

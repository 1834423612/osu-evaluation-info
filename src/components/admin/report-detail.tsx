"use client";
import { createLocalTextMatcher } from "@/lib/search/local-text";
import { AdminSearch } from "./admin-tools";
import { useState } from "react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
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
  const [query, setQuery] = useState("");
  const matches = createLocalTextMatcher(query);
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
    <Tabs defaultValue="visual">
      <TabsList aria-label={text(locale, "Report view", "报告视图")}>
        <TabsTrigger value="visual" className="min-w-17 whitespace-nowrap">
          {text(locale, "Overview", "可视化")}
        </TabsTrigger>
        <TabsTrigger value="json">JSON</TabsTrigger>
      </TabsList>
      <TabsContent value="json">
        <pre className="mb-4 max-h-[55dvh] overflow-auto bg-[#282331] p-3 font-mono text-meta text-[#f8f4e5]">
          {JSON.stringify(detail, null, 2)}
        </pre>
      </TabsContent>
      <TabsContent value="visual">
        <div className="my-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-meta text-muted-foreground [&_strong]:mr-1.5 [&_strong]:text-control [&_strong]:text-foreground [&_strong]:tabular-nums">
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
        <AdminSearch
          locale={locale}
          value={query}
          onChange={setQuery}
          label={text(locale, "Find a field", "查找字段")}
        />
        {[
          {
            title: text(locale, "Browser report", "浏览器上报"),
            rows: readings,
          },
          {
            title: text(locale, "Server observations", "服务器观察值"),
            rows: report.observed_context ?? [],
          },
        ].map((section) => {
          const filtered = section.rows.filter((row) =>
            matches(
              [
                row.id,
                registry.find((x) => x.id === row.id)?.label[locale],
                row.source,
              ].join(" "),
            ),
          );
          return (
            <section key={section.title} className="my-4">
              <h3 className="mb-2 flex items-center gap-2 text-control font-semibold">
                {section.title}
                <span className="text-meta font-normal text-muted-foreground">
                  {filtered.length}
                </span>
              </h3>
              {filtered.length === 0 && (
                <p className="text-meta text-muted-foreground">
                  {query.trim()
                    ? text(locale, "No matching fields", "无匹配字段")
                    : text(locale, "No readings", "暂无数据")}
                </p>
              )}
              <div className="divide-y divide-border border-t border-border">
                {filtered.map((row) => (
                  <article
                    key={row.id}
                    className="grid gap-x-3 gap-y-1 py-3 text-meta wrap-anywhere sm:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]"
                  >
                    <header className="flex flex-wrap items-start gap-x-2">
                      <strong>
                        {registry.find((x) => x.id === row.id)?.label[locale] ??
                          row.id}
                      </strong>
                      <span
                        className="text-muted-foreground data-[available=true]:text-[#116350]"
                        data-available={row.status === "available"}
                      >
                        {row.status}
                      </span>
                    </header>
                    <p className="max-h-40 overflow-auto font-mono whitespace-pre-wrap">
                      {row.value === undefined
                        ? "—"
                        : typeof row.value === "object"
                          ? JSON.stringify(row.value, null, 2)
                          : String(row.value)}
                    </p>
                    <small className="text-meta text-muted-foreground sm:col-span-full">
                      {row.source}
                      {row.detail ? " · " + row.detail : ""}
                    </small>
                  </article>
                ))}
              </div>
            </section>
          );
        })}
      </TabsContent>
    </Tabs>
  );
}

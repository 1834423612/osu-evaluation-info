"use client";
import { AppShell } from "@/components/layout/app-shell";

import { useSyncExternalStore } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { Iconify } from "@/components/ui/icons";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { usePreferences } from "@/hooks/use-preferences";
import { reference as en } from "@/content/reference/en";
import { reference as zh } from "@/content/reference/zh";
import { ReferenceContent } from "./reference-content";
const subscribe = (listener: () => void) => {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
};
const snapshot = () => window.location.hash.slice(1);
export function ReferencePage() {
  const { locale } = usePreferences();
  const copy = locale === "zh" ? zh : en;
  const hash = useSyncExternalStore(subscribe, snapshot, () => "");
  const selected =
    copy.topics.find((topic) => topic.id === hash) ?? copy.topics[0];
  return (
    <>
      <AppHeader active="reference" />
      <AppShell className="saved-shell explorer-shell">
        <PageHeader title={copy.title} description={copy.intro} />
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(180px,22%)] items-start gap-5 max-md:grid-cols-1">
          <select
            className="h-11 w-full rounded-md border border-border bg-card px-3 text-control md:hidden"
            aria-label={copy.contents}
            value={selected.id}
            onChange={(event) => {
              window.location.hash = event.target.value;
            }}
          >
            {copy.topics.map((topic) => (
              <option key={topic.id} value={topic.id}>
                {topic.title}
              </option>
            ))}
          </select>
          <nav
            className="sticky top-28 grid gap-1 text-control max-md:hidden md:col-start-2 md:row-start-1 md:border-l md:border-border md:pl-4 [&_>strong]:col-span-full [&_>strong]:mb-3 [&_>strong]:text-meta [&_>strong]:font-medium [&_>strong]:text-muted-foreground [&_a]:flex [&_a]:min-h-11 [&_a]:items-center [&_a]:justify-between [&_a]:gap-2 [&_a]:rounded-lg [&_a]:px-3 [&_a]:py-2 [&_a]:text-control [&_a]:text-secondary-foreground [&_a[aria-current]]:bg-accent [&_a[aria-current]]:text-primary [&_small]:hidden [&_small]:text-meta [&_small]:text-muted-foreground sm:[&_small]:block"
            aria-label={copy.contents}
          >
            <strong>{copy.contents}</strong>
            {copy.topics.map((topic) => (
              <a
                href={`#${topic.id}`}
                key={topic.id}
                aria-current={selected.id === topic.id ? "true" : undefined}
              >
                <span>
                  <small>{topic.category}</small>
                  {topic.title}
                </span>
                <Iconify iconify="lucide:arrow-right" size={14} />
              </a>
            ))}
          </nav>
          <article
            className="surface-panel w-full min-w-0 rounded-xl border border-border bg-card p-7 max-sm:p-4 md:col-start-1 md:row-start-1"
            key={selected.id}
          >
            <header className="border-b border-border pb-4 [&_h2]:m-[8px_0_10px] [&_h2]:text-section-title [&_h2]:leading-[1.4] [&_h2]:font-semibold [&_h2]:text-foreground max-[650px]:[&_h2]:text-section-title [&_p]:m-0 [&_p]:text-control [&_p]:leading-[1.625rem] [&_p]:text-secondary-foreground">
              <span className="flex items-center gap-[7px] text-meta font-semibold tracking-[0.06em] [color:#49716c]">
                {selected.category}
              </span>
              <h2>{selected.title}</h2>
              <p>{selected.summary}</p>
            </header>
            <ReferenceContent topic={selected} locale={locale} />
          </article>
        </div>
      </AppShell>
      <AppFooter />
    </>
  );
}

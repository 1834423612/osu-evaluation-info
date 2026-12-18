"use client";
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { SearchField } from "@/components/ui/search-field";
import { PageHeader } from "@/components/ui/page-header";
import { Iconify } from "@/components/ui/icons";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { usePreferences } from "@/hooks/use-preferences";
import { createLocalTextIndex } from "@/lib/search/local-text";
import { reference as en } from "@/content/reference/en";
import { reference as zh } from "@/content/reference/zh";
import type { ReferenceTopic } from "@/content/reference/types";
import { ReferenceContent } from "./reference-content";

const subscribe = (listener: () => void) => {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
};
const snapshot = () => window.location.hash.slice(1);
const normalize = (value: string) => value.normalize("NFKC").toLowerCase();

function sectionText(topic: ReferenceTopic, index: number) {
  const section = topic.sections[index];
  if (!section) return "";
  return [
    topic.title,
    topic.category,
    topic.summary,
    section.title,
    ...(section.body ?? []),
    ...(section.entries ?? []).map(({ code, title, detail, badge }) =>
      [code, title, detail, badge].join(" "),
    ),
    ...(section.scale ?? []).map(({ value, label }) => `${value} ${label}`),
    section.formula
      ? [en.formula, en.variables, zh.formula, zh.variables].join(" ")
      : "",
  ].join(" ");
}

// The source questions and translations share the same identifiers and order.
const topics = new Map(en.topics.map((topic) => [topic.id, topic]));
const sections = zh.topics.flatMap((topic) =>
  topic.sections.map((source, section) => ({
    entries: source.entries,
    id: topic.id,
    section,
    content: [
      sectionText(topic, section),
      sectionText(topics.get(topic.id)!, section),
    ],
  })),
);
const index = createLocalTextIndex(sections, (row) => row.content);

export function ReferencePage() {
  const { locale } = usePreferences();
  const english = locale === "en";
  const copy = english ? en : zh;
  const hash = useSyncExternalStore(subscribe, snapshot, () => "");
  const selected =
    copy.topics.find((topic) => topic.id === hash.split("--")[0]) ??
    copy.topics[0];
  const [draft, setDraft] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const words = normalize(draft.trim()).split(/\s+/).filter(Boolean);
  const searching = words.length > 0;
  const matches = searching
    ? index
        .filter(draft)
        .map((row) => {
          const entry = row.entries?.find(
            ({ code }) => code && normalize(code) === words.join(" "),
          );
          return {
            ...row,
            code: entry?.code,
            target: `${row.id}--${row.section + 1}${entry?.code ? `--${entry.code}` : ""}`,
          };
        })
        .sort((a, b) => Number(!!b.code) - Number(!!a.code))
    : [];
  const categories = [...new Set(copy.topics.map((topic) => topic.category))];
  function go(target: string) {
    setDraft("");
    if (target === hash) {
      requestAnimationFrame(() => {
        const element = document.getElementById(target);
        element?.focus({ preventScroll: true });
        element?.scrollIntoView();
      });
    } else {
      window.location.hash = target;
    }
  }
  useLayoutEffect(() => {
    if (!hash) return;
    const target = document.getElementById(hash);
    if (!target?.closest("article")) return;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "start" });
  }, [hash]);
  return (
    <>
      <AppHeader active="reference" />
      <AppShell className="max-w-[1210px]">
        <PageHeader title={copy.title} description={copy.intro} />
        <div className="grid min-w-0 items-start gap-x-10 gap-y-5 md:grid-cols-[minmax(14rem,28%)_minmax(0,1fr)] lg:gap-x-16">
          <div className="min-w-0 md:sticky md:top-[calc(var(--app-header-height)+1rem)] md:max-h-[calc(100dvh-var(--app-header-height)-2rem)] md:[scrollbar-width:thin] md:overflow-y-auto md:pr-2">
            <label className="flex min-h-12 items-center gap-2 rounded-lg border border-muted-foreground/60 bg-card px-3 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15 focus-within:ring-inset">
              <Iconify
                iconify="lucide:search"
                size={17}
                className="shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <SearchField
                ref={search}
                value={draft}
                onValueChange={setDraft}
                aria-label={english ? "Search the guide" : "搜索课程说明"}
                placeholder={
                  english ? "Code or term, e.g. LEC" : "输入代码或术语，如 LEC"
                }
                className="min-h-11 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-control"
                onKeyDown={(event) => {
                  if (event.nativeEvent.isComposing) return;
                  if (event.key === "Escape") setDraft("");
                  if (event.key === "Enter" && matches.length) {
                    event.preventDefault();
                    go(matches[0].target);
                  }
                }}
              />
            </label>
            <nav aria-label={copy.contents} className="mt-2 text-control">
              {searching ? (
                <>
                  <p
                    role="status"
                    className="mb-2 text-meta text-muted-foreground"
                  >
                    {matches.length
                      ? english
                        ? `${matches.length} matching ${matches.length === 1 ? "section" : "sections"}`
                        : `找到 ${matches.length} 个相关章节`
                      : english
                        ? "No matches. Try SEI, SSLE or LEC."
                        : "暂无匹配，请试试 SEI、SSLE 或 LEC。"}
                  </p>
                  {matches.map(({ id, section, code, target }) => {
                    const topic = copy.topics.find((item) => item.id === id)!;
                    return (
                      <a
                        key={target}
                        href={`#${target}`}
                        onClick={(event) => {
                          if (
                            event.metaKey ||
                            event.ctrlKey ||
                            event.shiftKey ||
                            event.altKey
                          )
                            return;
                          event.preventDefault();
                          go(target);
                        }}
                        className="grid min-h-11 gap-1 border-t border-border py-2 hover:text-primary"
                      >
                        <small className="text-meta text-muted-foreground">
                          {topic.title}
                        </small>
                        <span className="font-semibold">
                          {code && (
                            <code className="mr-2 text-primary">{code}</code>
                          )}
                          {topic.sections[section].title}
                        </span>
                      </a>
                    );
                  })}
                  <button
                    className="min-h-10 text-primary underline underline-offset-4"
                    type="button"
                    onClick={() => {
                      setDraft("");
                      search.current?.focus();
                    }}
                  >
                    {english ? "Clear search" : "清空搜索"}
                  </button>
                </>
              ) : (
                <>
                  <ChoiceSelect
                    className="w-full rounded-none border-0 border-b border-border bg-transparent px-1 font-semibold text-primary md:hidden"
                    aria-label={copy.contents}
                    value={selected.id}
                    onValueChange={go}
                  >
                    {copy.topics.map((topic) => (
                      <option key={topic.id} value={topic.id}>
                        {topic.title}
                      </option>
                    ))}
                  </ChoiceSelect>
                  <div className="hidden md:block">
                    {categories.map((category) => (
                      <div key={category} className="mt-5">
                        <h2 className="mb-1 text-meta text-muted-foreground">
                          {category}
                        </h2>
                        {copy.topics
                          .filter((topic) => topic.category === category)
                          .map((topic) => (
                            <a
                              href={`#${topic.id}`}
                              key={topic.id}
                              aria-current={
                                selected.id === topic.id ? "true" : undefined
                              }
                              className="flex min-h-11 items-center justify-between gap-2 border-l-2 border-border py-2 pl-3 hover:text-primary aria-current:border-primary aria-current:bg-card aria-current:font-semibold aria-current:text-primary"
                            >
                              {topic.title}
                              {selected.id === topic.id && (
                                <Iconify
                                  iconify="lucide:arrow-right"
                                  size={15}
                                  className="mr-2 shrink-0"
                                  aria-hidden="true"
                                />
                              )}
                            </a>
                          ))}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </nav>
          </div>
          <article
            className="max-w-[74ch] min-w-0 scroll-mt-[calc(var(--app-header-height)+1rem)] outline-none"
            key={selected.id}
            id={selected.id}
            tabIndex={-1}
          >
            <header className="border-b-2 border-foreground pb-5">
              <span className="text-meta font-semibold text-primary">
                {selected.category}
              </span>
              <h2 className="my-2 text-section-title leading-snug font-semibold">
                {selected.title}
              </h2>
              <p className="text-body leading-relaxed text-muted-foreground">
                {selected.summary}
              </p>
            </header>
            <ReferenceContent topic={selected} locale={locale} />
          </article>
        </div>
      </AppShell>
      <AppFooter />
    </>
  );
}

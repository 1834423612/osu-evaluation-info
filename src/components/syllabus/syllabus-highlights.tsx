"use client";
import { useMemo } from "react";
import { Iconify } from "@/components/ui/icons";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { extractSyllabusSections } from "@/lib/syllabus/content";
import {
  extractSyllabusSchedule,
  syllabusSectionBody,
  scheduleBlockText,
  type ScheduleBlock,
  type SchedulePart,
} from "@/lib/syllabus/insights";
import type { SyllabusDocument } from "@/lib/syllabus/types";
import { text, type Locale } from "@/lib/i18n";
import { useTranslationPreferences } from "@/components/translation/translate-text";
import { HighlightTranslation } from "./highlight-translation";
export function SyllabusHighlights({
  document,
  locale,
  onNavigate,
}: {
  document: SyllabusDocument;
  locale: Locale;
  onNavigate?: (id: string) => void;
}) {
  const { model } = useTranslationPreferences();
  const highlights = useMemo(
    () =>
      extractSyllabusSections(document)
        .filter((section) =>
          ["grading", "materials", "schedule"].includes(section.category),
        )
        .map((section) => ({
          ...section,
          schedule:
            section.category === "schedule"
              ? extractSyllabusSchedule(section)
              : null,
        })),
    [document],
  );
  if (!highlights.length) return null;
  return (
    <section
      className="m-[16px_0] min-w-0 overflow-hidden rounded-[10px] [background:var(--subtle-surface)] [border:1px_solid_var(--line)]"
      aria-label={text(locale, "Syllabus quick reference", "大纲速览")}
    >
      <Tabs defaultValue={highlights[0].id} className="gap-0">
        <div className="filter-match-count flex flex-wrap items-center gap-[6px_10px] p-[12px_16px_4px] text-meta text-muted-foreground">
          <span className="text-meta font-bold tracking-[0.07em] text-accent-foreground">
            {text(locale, "AT A GLANCE", "大纲速览")}
          </span>
          <span>
            {text(locale, "From the published syllabus", "来自已发布大纲")}
          </span>
        </div>
        <TabsList
          className="h-auto min-h-10 w-full [scrollbar-width:none] justify-start gap-4.5 overflow-x-auto overflow-y-hidden rounded-[0] bg-transparent p-[0_16px] [border-bottom:1px_solid_var(--line)] group-data-[orientation=horizontal]/tabs:h-auto max-[600px]:gap-3.5"
          variant="line"
          aria-label={text(locale, "Syllabus highlights", "大纲重点")}
        >
          {highlights.map((section) => (
            <TabsTrigger
              key={section.id}
              value={section.id}
              className="h-auto min-h-10 flex-none gap-1.5 px-0 py-2 text-meta text-muted-foreground group-data-[variant=line]/tabs-list:after:bottom-0 data-[state=active]:text-primary"
            >
              {section.category === "schedule" ? (
                <Iconify iconify="lucide:calendar-days" size={14} />
              ) : section.category === "grading" ? (
                <Iconify iconify="lucide:list-checks" size={14} />
              ) : (
                <Iconify iconify="lucide:book-open" size={14} />
              )}{" "}
              {section.category === "schedule"
                ? text(locale, "Weekly plan", "课程安排")
                : section.category === "grading"
                  ? text(locale, "Assessment", "考核方式")
                  : text(locale, "Readings & materials", "教材与阅读")}
            </TabsTrigger>
          ))}
        </TabsList>
        {highlights.map((section) => (
          <TabsContent key={section.id} value={section.id} className="min-w-0">
            <div className="max-h-59 [scrollbar-width:thin] overflow-y-auto [overscroll-behavior-y:auto] p-[14px_16px]">
              <HighlightTranslation
                key={document.snapshotId + section.id + model}
                document={document}
                model={model}
                section={section}
                locale={locale}
              >
                {section.schedule?.items.length ? (
                  <>
                    {section.schedule.note ? (
                      <p className="filter-match-count m-[0_0_14px] bg-card p-[8px_10px] text-meta leading-[1.6] [white-space:pre-line] text-muted-foreground [border-left:2px_solid_var(--accent-border)]">
                        {section.schedule.note}
                      </p>
                    ) : null}
                    <ol className="m-0 p-0 [list-style:none] [&_li]:grid [&_li]:grid-cols-[74px_minmax(0,_1fr)] [&_li]:items-start [&_li]:gap-3 max-[600px]:[&_li]:grid-cols-[65px_minmax(0,_1fr)] max-[600px]:[&_li]:gap-2.5 [&_li_>_div]:relative [&_li_>_div]:min-h-12 [&_li_>_div]:p-[4px_0_14px_18px] [&_li_>_div]:[border-left:1px_solid_var(--accent-border)] [&_li:last-child_>_div]:[border-left-color:transparent] [&_li:last-child_>_div]:pb-0 [&_p]:m-0 [&_p]:text-control [&_p]:leading-[1.7] [&_p]:wrap-anywhere [&_p]:text-foreground">
                      {section.schedule.items.map((item, index) => (
                        <li key={`${index}-${item.label}`}>
                          <span className="rounded-[5px] bg-card p-[5px_7px] text-center text-meta font-semibold text-secondary-foreground tabular-nums [border:1px_solid_var(--line)]">
                            {item.weekStart !== null
                              ? text(
                                  locale,
                                  `Week ${item.weekStart}${item.weekEnd !== item.weekStart ? `–${item.weekEnd}` : ""}`,
                                  `第 ${item.weekStart}${item.weekEnd !== item.weekStart ? `–${item.weekEnd}` : ""} 周`,
                                )
                              : item.label}
                          </span>
                          <div>
                            <span className="absolute top-3 -left-1 h-[7px] w-[7px] rounded-full bg-primary [box-shadow:0_0_0_3px_var(--subtle-surface)]" />
                            {item.topic ? (
                              item.topic.length > 240 ? (
                                <details className="[&_summary]:cursor-pointer [&_summary]:text-meta [&_summary]:leading-[1.7] [&_summary]:wrap-anywhere [&_summary]:text-foreground [&[open]_summary]:mb-1.5 [&[open]_summary]:text-muted-foreground">
                                  <summary>
                                    {item.topic
                                      .slice(0, 140)
                                      .replace(/\s+\S*$/, "")}
                                    …
                                  </summary>
                                  <p>
                                    <ScheduleText
                                      parts={
                                        item.topicParts ?? [
                                          { text: item.topic },
                                        ]
                                      }
                                    />
                                  </p>
                                </details>
                              ) : (
                                <p>
                                  <ScheduleText
                                    parts={
                                      item.topicParts ?? [{ text: item.topic }]
                                    }
                                  />
                                </p>
                              )
                            ) : null}
                            <ScheduleBlocks blocks={item.blocks} />
                            {item.sessions.length ? (
                              <div className="mt-2 grid gap-[7px]">
                                {item.sessions.map((session, sessionIndex) => {
                                  const short =
                                    session.blocks.length === 1 &&
                                    scheduleBlockText(session.blocks[0])
                                      .length <= 140;
                                  return short ? (
                                    <div
                                      className="rounded-[5px] bg-card p-[7px_9px] [border:1px_solid_var(--line)] [&_>_strong]:text-meta [&_>_strong]:leading-[1.6] [&_>_strong]:text-secondary-foreground"
                                      key={sessionIndex}
                                    >
                                      <strong>{session.label}</strong>
                                      <ScheduleBlocks blocks={session.blocks} />
                                    </div>
                                  ) : (
                                    <details
                                      className="rounded-[5px] bg-card p-[7px_9px] [border:1px_solid_var(--line)] [&_summary]:cursor-pointer [&_summary]:text-meta [&_summary]:leading-[1.6] [&_summary]:text-secondary-foreground [&_summary_span]:ml-2 [&_summary_span]:text-meta [&_summary_span]:text-muted-foreground [&[open]_summary]:mb-[7px]"
                                      key={sessionIndex}
                                    >
                                      <summary>
                                        <strong>{session.label}</strong>
                                        <span>
                                          {text(
                                            locale,
                                            `${session.blocks.length} items`,
                                            `${session.blocks.length} 项`,
                                          )}
                                        </span>
                                      </summary>
                                      <ScheduleBlocks blocks={session.blocks} />
                                    </details>
                                  );
                                })}
                              </div>
                            ) : null}
                          </div>
                        </li>
                      ))}
                    </ol>
                  </>
                ) : (
                  <div
                    className="text-control leading-[1.8] wrap-anywhere text-secondary-foreground [&_:is(td,_th)]:p-[6px_8px] [&_:is(td,_th)]:[border:1px_solid_var(--line)] [&_:is(ul,_ol)]:pl-5 [&_:is(ul,_ol)]:[list-style:revert] [&_a]:text-primary [&_a]:underline [&_p]:m-[0_0_9px] [&_table]:block [&_table]:max-w-full [&_table]:[border-collapse:collapse] [&_table]:overflow-x-auto"
                    dangerouslySetInnerHTML={{
                      __html: syllabusSectionBody(section.html),
                    }}
                  />
                )}
              </HighlightTranslation>
            </div>
            {onNavigate ? (
              <button
                className="flex min-h-8.5 w-full items-center gap-[5px] bg-card p-[8px_16px] text-left text-meta text-primary [border-top:1px_solid_var(--line)] [border:0]"
                type="button"
                onClick={() => onNavigate(section.id)}
              >
                {text(
                  locale,
                  "View this section in the document",
                  "在正文中查看此章节",
                )}
                <Iconify iconify="lucide:arrow-down-right" size={14} />
              </button>
            ) : null}
          </TabsContent>
        ))}
      </Tabs>
    </section>
  );
}
function ScheduleText({ parts }: { parts: SchedulePart[] }) {
  return parts.map((part, index) =>
    part.href ? (
      <a key={index} href={part.href} target="_blank" rel="noopener noreferrer">
        {part.text}
      </a>
    ) : (
      <span key={index}>
        {part.text
          .split(/(https?:\/\/[^\s<>“”]+)/g)
          .map((piece, pieceIndex) => {
            if (!/^https?:\/\//.test(piece)) return piece;
            const href = piece.replace(/[.,;!?)\]]+$/, "");
            return (
              <span key={pieceIndex}>
                <a href={href} target="_blank" rel="noopener noreferrer">
                  {href}
                </a>
                {piece.slice(href.length)}
              </span>
            );
          })}
      </span>
    ),
  );
}
function ScheduleBlocks({ blocks }: { blocks: ScheduleBlock[] }) {
  if (!blocks?.length) return null;
  return (
    <div className="mt-[5px] grid min-w-0 gap-[5px] [&_[data-reading='true']]:relative [&_[data-reading='true']]:pl-3 [&_[data-reading='true']::before]:absolute [&_[data-reading='true']::before]:left-0 [&_[data-reading='true']::before]:text-muted-foreground [&_[data-reading='true']::before]:[content:'•'] [&_a]:wrap-anywhere [&_a]:text-primary [&_a]:underline [&_a]:[text-underline-offset:2px] [&_p]:text-meta [&_p]:leading-[1.65] [&_p]:text-secondary-foreground">
      {blocks.map((block, index) => (
        <p key={index} data-reading={block.reading}>
          <ScheduleText parts={block.parts} />
        </p>
      ))}
    </div>
  );
}

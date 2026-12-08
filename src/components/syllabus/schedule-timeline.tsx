import type { ReactNode } from "react";
import {
  formatScheduleLabel,
  scheduleBlockText,
  type ScheduleBlock,
  type SchedulePart,
  type SyllabusSchedule,
} from "@/lib/syllabus/insights";
import { text, type Locale } from "@/lib/i18n";
import type { TranslationTarget } from "@/lib/translation/service";

export function ScheduleTimeline({
  schedule,
  locale,
  translations,
  target,
}: {
  schedule: SyllabusSchedule;
  locale: Locale;
  translations?: ReadonlyMap<string, string>;
  target: TranslationTarget;
}) {
  function translation(line: string) {
    const translated = translations?.get(line);
    return translated && translated !== line ? (
      <span lang={target} className="mt-1 block whitespace-pre-line">
        {translated}
      </span>
    ) : null;
  }
  return (
    <div className="grid min-w-0 gap-4">
      {schedule.note ? (
        <p className="filter-match-count bg-card p-[8px_10px] text-meta leading-[1.6] [white-space:pre-line] text-muted-foreground [border-left:2px_solid_var(--accent-border)]">
          {schedule.note}
          {translation(schedule.note)}
        </p>
      ) : null}
      <ol
        data-schedule-timeline
        className="m-0 grid list-none grid-cols-[fit-content(42%)_minmax(0,1fr)] gap-x-3 gap-y-3 p-0 [&_p]:m-0 [&_p]:text-control [&_p]:leading-[1.7] [&_p]:wrap-anywhere [&_p]:text-foreground"
      >
        {schedule.items.map((item, index) => (
          <li
            key={`${index}-${item.label}`}
            className="group/week col-span-full grid grid-cols-subgrid items-start"
          >
            <span className="min-w-0 rounded-[5px] bg-card p-[5px_7px] text-center text-meta font-semibold text-secondary-foreground tabular-nums [border:1px_solid_var(--line)]">
              {formatScheduleLabel(item, locale)}
            </span>
            <div className="relative min-w-0 self-stretch pt-1 pl-4 before:absolute before:top-0 before:-bottom-3 before:left-0 before:border-l before:border-[var(--accent-border)] group-last/week:before:bottom-auto group-last/week:before:h-3.5">
              <span aria-hidden="true" className="absolute top-3 -left-[3px] h-[7px] w-[7px] rounded-full bg-primary [box-shadow:0_0_0_3px_var(--subtle-surface)]" />
              {item.topic ? (
                item.topic.length > 240 ? (
                  <details className="[&_summary]:cursor-pointer [&_summary]:text-meta [&_summary]:leading-[1.7] [&_summary]:wrap-anywhere [&_summary]:text-foreground [&[open]_summary]:mb-1.5 [&[open]_summary]:text-muted-foreground">
                    <summary>
                      {(translations?.get(item.topic) ?? item.topic)
                        .slice(0, 140)
                        .replace(/\s+\S*$/, "")}
                      …
                    </summary>
                    <p>
                      <ScheduleText
                        parts={item.topicParts ?? [{ text: item.topic }]}
                      />
                      {translation(item.topic)}
                    </p>
                  </details>
                ) : (
                  <p>
                    <ScheduleText
                      parts={item.topicParts ?? [{ text: item.topic }]}
                    />
                    {translation(item.topic)}
                  </p>
                )
              ) : null}
              <ScheduleBlocks blocks={item.blocks} translation={translation} />
              {item.sessions.length ? (
                <div className="mt-2 grid gap-[7px]">
                  {item.sessions.map((session, sessionIndex) => {
                    const short =
                      session.blocks.length === 1 &&
                      scheduleBlockText(session.blocks[0]).length <= 140;
                    return short ? (
                      <div
                        className="rounded-[5px] bg-card p-[7px_9px] [border:1px_solid_var(--line)] [&_>_strong]:text-meta [&_>_strong]:leading-[1.6] [&_>_strong]:text-secondary-foreground"
                        key={sessionIndex}
                      >
                        <strong>{session.label}</strong>
                        <ScheduleBlocks
                          blocks={session.blocks}
                          translation={translation}
                        />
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
                        <ScheduleBlocks
                          blocks={session.blocks}
                          translation={translation}
                        />
                      </details>
                    );
                  })}
                </div>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
    </div>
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
function ScheduleBlocks({
  blocks,
  translation,
}: {
  blocks: ScheduleBlock[];
  translation: (line: string) => ReactNode;
}) {
  if (!blocks?.length) return null;
  return (
    <div className="mt-[5px] grid min-w-0 gap-[5px] [&_[data-reading='true']]:relative [&_[data-reading='true']]:pl-3 [&_[data-reading='true']::before]:absolute [&_[data-reading='true']::before]:left-0 [&_[data-reading='true']::before]:text-muted-foreground [&_[data-reading='true']::before]:[content:'•'] [&_a]:wrap-anywhere [&_a]:text-primary [&_a]:underline [&_a]:[text-underline-offset:2px] [&_p]:text-meta [&_p]:leading-[1.65] [&_p]:text-secondary-foreground">
      {blocks.map((block, index) => (
        <p key={index} data-reading={block.reading}>
          <ScheduleText parts={block.parts} />
          {translation(scheduleBlockText(block))}
        </p>
      ))}
    </div>
  );
}

"use client";
import * as React from "react";
import { Iconify } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import { SSLEEnglish } from "./primitives";
import {
  type SSLECalendarProps,
  calendarToday,
  calendarDate,
  calendarShortDate,
  calendarPrimary,
  calendarEvents,
  calendarEventIcon,
} from "./schedule-events";

/** A compact three-stage date rail; each date can open the corresponding month. */
export function SSLEMilestones({
  cycle,
  now,
  publications = [],
  activeWindow,
  selectedDate,
  onSelectDate,
}: SSLECalendarProps) {
  const en = React.useContext(SSLEEnglish);
  const window = calendarPrimary(cycle, activeWindow);
  const today = calendarToday(now);
  const events = calendarEvents(cycle, window, now, publications);
  const stages = ["opens", "closes", "reports"] as const;
  const publication = events.find((event) => event.kind === "updated");
  return (
    <section
      aria-label={
        en
          ? `${cycle.termLabel} SSLE key dates`
          : `${cycle.termLabel} SSLE 关键日期`
      }
      className="min-w-0"
    >
      <ol className="grid grid-cols-3 divide-x divide-border">
        {stages.map((kind, index) => {
          const event = events.find((item) => item.kind === kind);
          const eventToday = event?.date === today;
          const selected = event?.date === selectedDate;
          const label =
            kind === "opens"
              ? en
                ? "Surveys open"
                : "问卷开放"
              : kind === "closes"
                ? en
                  ? "Surveys close"
                  : "问卷截止"
                : en
                  ? "Official reports"
                  : "官方报告";
          const content = (
            <>
              <span
                className={cn(
                  "mb-1 inline-flex items-center gap-1.5 text-meta",
                  kind === "opens"
                    ? "text-success"
                    : kind === "closes"
                      ? "text-primary"
                      : "text-[light-dark(#315b9d,#b2cafa)]",
                )}
              >
                <Iconify
                  icon={calendarEventIcon(kind)}
                  size={14}
                  className="hidden sm:block"
                />
                {label}
              </span>
              <span className="flex flex-wrap items-baseline gap-x-1.5 text-[1.125rem] leading-7 font-semibold tracking-tight tabular-nums sm:text-[1.375rem]">
                {event
                  ? calendarShortDate(event.date)
                  : en
                    ? "Pending"
                    : "待公布"}
                {eventToday && (
                  <span className="text-meta font-medium tracking-normal text-primary">
                    {en ? "Today" : "今天"}
                  </span>
                )}
              </span>
              <span className="mt-0.5 text-meta leading-5 text-muted-foreground">
                {event?.time
                  ? `${event.time} ${event.zone || "ET"}`
                  : event
                    ? en
                      ? "Time unlisted"
                      : "时间未公布"
                    : ""}
              </span>
            </>
          );
          return (
            <li
              key={kind}
              className={cn(
                "min-w-0",
                index === 0
                  ? "pr-2 sm:pr-5"
                  : index === 2
                    ? "pl-2 sm:pl-5"
                    : "px-2 sm:px-5",
              )}
            >
              {event && onSelectDate ? (
                <button
                  type="button"
                  aria-label={
                    en
                      ? `${label}, ${calendarDate(event.date, true, en)}${event.time ? ` ${event.time} ${event.zone || "ET"}` : ""}, view in calendar`
                      : `${label}，${calendarDate(event.date, true, en)}${event.time ? ` ${event.time} ${event.zone || "ET"}` : ""}，在月历中查看`
                  }
                  aria-pressed={selected}
                  onClick={() => onSelectDate(event.date)}
                  className={cn(
                    "flex min-h-[72px] w-full flex-col items-start rounded-md text-left hover:bg-muted/60",
                    selected && "bg-muted/60",
                  )}
                >
                  {content}
                </button>
              ) : (
                <div className="flex min-h-[72px] flex-col items-start">
                  {content}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {publication && (
        <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-border pt-2.5 text-meta">
          <span className="inline-flex items-center gap-1 text-[light-dark(#315221,#c6ecaa)]">
            <Iconify icon="lucide:circle-check" size={14} />
            {en ? "Site ratings updated" : "本站评价已更新"}
          </span>
          <span className="text-muted-foreground">
            {calendarDate(publication.date, false, en)} · {publication.detail}
          </span>
        </div>
      )}
    </section>
  );
}

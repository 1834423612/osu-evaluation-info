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
      <ol className="grid grid-cols-3 py-1">
        {stages.map((kind) => {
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
          const passed = event && event.date < today;
          const content = (
            <>
              <span
                className={cn(
                  "relative z-1 mb-1.5 inline-flex flex-wrap items-center gap-x-1.5 gap-y-1 pr-1 text-meta font-semibold max-[460px]:gap-x-1",
                  kind === "opens"
                    ? "text-success"
                    : kind === "closes"
                      ? "text-primary"
                      : "text-[light-dark(#315b9d,#b2cafa)]",
                )}
              >
                <span
                  className={cn(
                    "grid size-6 shrink-0 place-items-center rounded-full border border-current bg-background max-[360px]:size-5",
                    passed && "bg-muted",
                  )}
                >
                  <Iconify icon={calendarEventIcon(kind)} size={14} />
                </span>
                <span className="bg-background pr-1">
                  {en ? (
                    <>
                      <span className="hidden min-[461px]:inline">{label}</span>
                      <span className="min-[461px]:hidden">
                        {kind === "opens"
                          ? "Opens"
                          : kind === "closes"
                            ? "Closes"
                            : "Reports"}
                      </span>
                    </>
                  ) : (
                    label
                  )}
                </span>
              </span>
              <span className="flex flex-wrap items-baseline gap-x-1.5 text-[1.25rem] leading-7 font-semibold tracking-tight tabular-nums sm:ml-[30px] sm:text-[1.5rem]">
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
              <span className="mt-0.5 pr-1 text-meta leading-5 text-muted-foreground sm:ml-[30px]">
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
              className="relative min-w-0 before:absolute before:top-3 before:right-0 before:left-3 before:border-t before:border-dashed before:border-muted-foreground/50 last:before:hidden"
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
                    "flex min-h-[72px] w-full flex-col items-start text-left hover:text-primary focus-visible:outline-2 focus-visible:outline-ring",
                    selected &&
                      "text-primary underline decoration-2 underline-offset-4",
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

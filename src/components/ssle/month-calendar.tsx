"use client";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import { SSLEEnglish } from "./primitives";
import {
  type SSLECalendarProps,
  calendarValidDate,
  calendarToday,
  calendarDate,
  calendarSession,
  calendarWindows,
  calendarPrimary,
  calendarEvents,
  calendarEventIcon,
  calendarEventWord,
} from "./schedule-events";

export function SSLECalendar({
  cycle,
  now,
  publications = [],
  activeWindow,
  selectedDate,
  onSelectDate,
  onMonthChange,
  onWindowChange,
}: SSLECalendarProps) {
  const en = React.useContext(SSLEEnglish);
  const today = calendarToday(now);
  const primary = calendarPrimary(cycle, activeWindow);
  const [windowId, setWindowId] = React.useState(primary?.id ?? "");
  const windows = calendarWindows(cycle);
  const chosenWindow =
    activeWindow ?? windows.find((window) => window.id === windowId) ?? primary;
  const events = calendarEvents(cycle, chosenWindow, now, publications);
  const initialDate =
    selectedDate && calendarValidDate(selectedDate)
      ? selectedDate
      : (events.find((event) => event.date >= today)?.date ?? today);
  const [month, setMonth] = React.useState(initialDate.slice(0, 7));
  const [previousSelection, setPreviousSelection] =
    React.useState(selectedDate);
  if (previousSelection !== selectedDate) {
    setPreviousSelection(selectedDate);
    if (selectedDate && calendarValidDate(selectedDate))
      setMonth(selectedDate.slice(0, 7));
  }
  const [localSelected, setLocalSelected] = React.useState(initialDate);
  const selected =
    selectedDate && calendarValidDate(selectedDate)
      ? selectedDate
      : localSelected;
  const detailsId = React.useId();
  const [year, monthNumber] = month.split("-").map(Number);
  const offset =
    (new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const cells = Math.ceil((offset + daysInMonth) / 7) * 7;
  const selectedEvents = events.filter((event) => event.date === selected);
  const selectedInWindow = Boolean(
    chosenWindow &&
    selected >= chosenWindow.opens.date &&
    selected <= chosenWindow.closes.date,
  );
  function chooseDate(date: string) {
    setLocalSelected(date);
    onSelectDate?.(date);
  }
  function moveMonth(next: string) {
    setMonth(next);
    onMonthChange?.(next);
  }
  function shiftMonth(delta: number) {
    moveMonth(
      new Date(Date.UTC(year, monthNumber - 1 + delta, 1))
        .toISOString()
        .slice(0, 7),
    );
  }
  function chooseWindow(id: string) {
    const window = windows.find((item) => item.id === id);
    setWindowId(id);
    if (window) {
      onWindowChange?.(window);
      chooseDate(window.opens.date);
      moveMonth(window.opens.date.slice(0, 7));
    }
  }
  return (
    <section
      data-ssle-calendar
      aria-label={
        en ? `${cycle.termLabel} SSLE calendar` : `${cycle.termLabel} SSLE 月历`
      }
      className="min-w-0 border-y border-border bg-card py-4"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-card-title">
            {year}
            {en ? " / " : "年 "}
            {monthNumber}
            {en ? "" : "月"}
          </h3>
          {windows.length > 1 && (
            <label className="min-w-0">
              <span className="sr-only">
                {en ? "Survey session" : "月历中的 SSLE 开放时段"}
              </span>
              <select
                aria-label={en ? "Survey session" : "月历中的 SSLE 开放时段"}
                value={chosenWindow?.id ?? ""}
                onChange={(event) => chooseWindow(event.target.value)}
                className="min-h-8 max-w-full rounded-md border border-border bg-card px-2 text-meta text-foreground pointer-coarse:min-h-11"
              >
                {windows.map((window) => (
                  <option key={window.id} value={window.id}>
                    {calendarSession(window.session, en)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={en ? "Previous month" : "上个月"}
            onClick={() => shiftMonth(-1)}
            className="pointer-coarse:size-11"
          >
            <Iconify icon="lucide:chevron-left" size={17} />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              moveMonth(today.slice(0, 7));
              chooseDate(today);
            }}
            className="px-2 text-meta pointer-coarse:min-h-11"
          >
            {en ? "Today" : "今天"}
          </Button>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={en ? "Next month" : "下个月"}
            onClick={() => shiftMonth(1)}
            className="pointer-coarse:size-11"
          >
            <Iconify icon="lucide:chevron-right" size={17} />
          </Button>
        </div>
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-meta text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="h-2 w-5 bg-success-soft ring-1 ring-success/20 ring-inset"
          />
          {en ? "Survey window" : "填答时段"}
        </span>
        <span>
          {chosenWindow
            ? `${calendarDate(chosenWindow.opens.date, false, en)} — ${calendarDate(chosenWindow.closes.date, false, en)}`
            : en
              ? "Eastern time"
              : "美东时间"}
        </span>
      </div>
      <div className="grid grid-cols-7 text-center text-meta text-muted-foreground">
        {[
          en ? "Mon" : "周一",
          en ? "Tue" : "周二",
          en ? "Wed" : "周三",
          en ? "Thu" : "周四",
          en ? "Fri" : "周五",
          en ? "Sat" : "周六",
          en ? "Sun" : "周日",
        ].map((day) => (
          <div key={day} className="border-b border-border py-2">
            {day}
          </div>
        ))}
      </div>
      <div
        className="grid grid-cols-7"
        role="group"
        aria-label={
          en
            ? `Dates for ${year}/${monthNumber}`
            : `${year}年${monthNumber}月日期`
        }
      >
        {Array.from({ length: cells }, (_, index) => {
          const day = index - offset + 1;
          if (day < 1 || day > daysInMonth)
            return (
              <div
                key={`blank-${index}`}
                aria-hidden="true"
                className="min-h-[58px] border-b border-border/60 bg-muted/25 sm:min-h-[68px]"
              />
            );
          const date = `${month}-${String(day).padStart(2, "0")}`;
          const inWindow = Boolean(
            chosenWindow &&
            date >= chosenWindow.opens.date &&
            date <= chosenWindow.closes.date,
          );
          const dayEvents = events.filter((event) => event.date === date);
          const dateSelected = selected === date;
          return (
            <button
              type="button"
              key={date}
              aria-label={`${calendarDate(date, true, en)}${date === today ? (en ? ", today" : "，今天") : ""}${inWindow ? (en ? ", survey window" : "，SSLE 填答时段") : ""}${dayEvents.map((event) => `，${event.label}${event.time ? ` ${event.time} ${event.zone || "ET"}` : ""}`).join("")}`}
              aria-current={date === today ? "date" : undefined}
              aria-pressed={dateSelected}
              aria-describedby={dateSelected ? detailsId : undefined}
              onClick={() => chooseDate(date)}
              className={cn(
                "relative flex min-h-[58px] min-w-0 flex-col items-center gap-1 border-b border-border/60 px-0.5 py-1.5 text-control tabular-nums transition-colors hover:bg-muted sm:min-h-[68px] sm:px-1 sm:py-2",
                inWindow && "bg-success-soft hover:bg-success-soft",
                dateSelected && "z-[1] ring-2 ring-primary ring-inset",
              )}
            >
              <span
                className={cn(
                  "inline-flex size-6 shrink-0 items-center justify-center rounded-full text-meta",
                  date === today &&
                    "bg-foreground font-semibold text-background",
                )}
              >
                {day}
              </span>
              {dayEvents.length > 0 && (
                <span className="flex max-w-full flex-wrap justify-center gap-0.5">
                  {[...new Set(dayEvents.map((event) => event.kind))].map(
                    (kind) => (
                      <span
                        key={kind}
                        className={cn(
                          "inline-flex max-w-full items-center justify-center rounded-sm px-1 text-meta leading-[18px] font-medium",
                          kind === "opens" &&
                            "bg-[light-dark(#d5f2e7,#21483b)] text-[light-dark(#08654d,#b9eed5)]",
                          kind === "closes" &&
                            "bg-[light-dark(#f9dce3,#4f2530)] text-[light-dark(#a51838,#ffb0c1)]",
                          kind === "reports" &&
                            "bg-[light-dark(#dfe9ff,#273c5b)] text-[light-dark(#315b9d,#b2cafa)]",
                          kind === "updated" &&
                            "bg-[light-dark(#dff4cd,#284329)] text-[light-dark(#315221,#c6ecaa)]",
                        )}
                      >
                        {calendarEventWord(kind, en)}
                      </span>
                    ),
                  )}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div
        id={detailsId}
        aria-live="polite"
        className="mt-3 grid min-w-0 gap-x-4 gap-y-2 border-l-2 border-primary pl-3 sm:grid-cols-[112px_minmax(0,1fr)]"
      >
        <p className="text-control font-medium tabular-nums">
          {calendarDate(selected, false, en)}
        </p>
        <div className="min-w-0 space-y-2">
          {selectedEvents.length ? (
            selectedEvents.map((event) => (
              <div
                key={event.id}
                className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1"
              >
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-control font-medium">
                    <span className="inline-flex items-center gap-1.5">
                      <Iconify icon={calendarEventIcon(event.kind)} size={15} />
                      {event.label}
                    </span>
                    {event.time ? (
                      <span className="text-meta font-normal text-muted-foreground">
                        {event.time} {event.zone || "ET"}
                      </span>
                    ) : (
                      <span className="text-meta font-normal text-muted-foreground">
                        {en ? "Time unlisted" : "具体时间未公布"}
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 text-meta text-muted-foreground">
                    {event.detail}
                  </p>
                </div>
                {event.sourceUrl?.startsWith("https://") && (
                  <a
                    href={event.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-8 items-center gap-1 text-meta text-primary hover:underline pointer-coarse:min-h-11"
                  >
                    {event.kind === "updated"
                      ? en
                        ? "View update"
                        : "查看更新"
                      : en
                        ? "Official schedule"
                        : "官方日程"}
                    <Iconify icon="lucide:arrow-up-right" size={14} />
                  </a>
                )}
              </div>
            ))
          ) : (
            <p className="text-control text-muted-foreground">
              {selectedInWindow
                ? en
                  ? `${chosenWindow ? calendarSession(chosenWindow.session, en) : en ? "Selected session" : "当前时段"} survey window`
                  : `${chosenWindow ? calendarSession(chosenWindow.session, en) : en ? "Selected session" : "当前时段"} SSLE 填答期间`
                : en
                  ? "No SSLE events on this date"
                  : "当天没有 SSLE 日程"}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

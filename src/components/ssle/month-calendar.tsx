"use client";
import { ChoiceSelect } from "@/components/ui/choice-select";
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
  const keyboardHint = React.useId();
  const dateGrid = React.useRef<HTMLDivElement>(null);
  const focusOnMove = React.useRef(false);
  const entryDate = selected.startsWith(month)
    ? selected
    : today.startsWith(month)
      ? today
      : `${month}-01`;

  React.useLayoutEffect(() => {
    if (!focusOnMove.current) return;
    focusOnMove.current = false;
    dateGrid.current
      ?.querySelector<HTMLButtonElement>('[tabindex="0"]')
      ?.focus();
  }, [entryDate]);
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
    const nextMonth = monthNumber - 1 + delta;
    const day = Math.min(
      Number(entryDate.slice(-2)),
      new Date(Date.UTC(year, nextMonth + 1, 0)).getUTCDate(),
    );
    const date = new Date(Date.UTC(year, nextMonth, day))
      .toISOString()
      .slice(0, 10);
    chooseDate(date);
    moveMonth(date.slice(0, 7));
  }
  function navigateDate(event: React.KeyboardEvent, day: number) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "PageUp" || event.key === "PageDown") {
      event.preventDefault();
      focusOnMove.current = true;
      shiftMonth(event.key === "PageUp" ? -1 : 1);
      return;
    }
    const weekday = (day + offset - 1) % 7;
    const delta: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
      Home: -weekday,
      End: 6 - weekday,
    };
    if (!(event.key in delta)) return;
    event.preventDefault();
    if (!delta[event.key]) return;
    const next = new Date(
      Date.UTC(year, monthNumber - 1, day + delta[event.key]),
    )
      .toISOString()
      .slice(0, 10);
    focusOnMove.current = true;
    chooseDate(next);
    if (!next.startsWith(month)) moveMonth(next.slice(0, 7));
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
      className="min-w-0 border-t border-border py-2"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3
            aria-live="polite"
            className="text-card-title font-semibold tabular-nums"
          >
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
              <ChoiceSelect
                aria-label={en ? "Survey session" : "月历中的 SSLE 开放时段"}
                value={chosenWindow?.id ?? ""}
                onValueChange={chooseWindow}
                className="min-h-10 max-w-full cursor-pointer border-b border-muted-foreground/60 bg-transparent px-1 text-control font-semibold text-primary pointer-coarse:min-h-11"
              >
                {windows.map((window) => (
                  <option key={window.id} value={window.id}>
                    {calendarSession(window.session, en)}
                  </option>
                ))}
              </ChoiceSelect>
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
      <span id={keyboardHint} className="sr-only">
        {en
          ? "Arrow keys move by day or week. Page Up and Page Down change month."
          : "方向键按天或周切换，Page Up 和 Page Down 切换月份。"}
      </span>
      <div
        ref={dateGrid}
        className="grid grid-cols-7"
        role="group"
        aria-describedby={keyboardHint}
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
              tabIndex={date === entryDate ? 0 : -1}
              onKeyDown={(event) => navigateDate(event, day)}
              aria-current={date === today ? "date" : undefined}
              aria-pressed={dateSelected}
              aria-describedby={dateSelected ? detailsId : undefined}
              onClick={() => chooseDate(date)}
              className={cn(
                "relative flex min-h-[58px] min-w-0 flex-col items-center gap-1 border-b border-border/60 px-0.5 py-1.5 text-control tabular-nums transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-ring sm:min-h-[68px] sm:px-1 sm:py-2",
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
                          "inline-flex max-w-full items-center justify-center px-1 text-meta leading-[18px] font-medium max-sm:px-0.5 max-sm:text-[11px] max-sm:wrap-anywhere",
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

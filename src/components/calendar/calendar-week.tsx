"use client";
import { CalendarAgendaRow } from "./calendar-agenda-row";
import { cn } from "@/lib/utils";
import { Iconify } from "@/components/ui/icons";
import type { CalendarEvent } from "@/lib/calendar/model";
import { compactCourseCode } from "@/lib/calendar/presentation";
import type { Locale } from "@/lib/i18n";
import {
  allDayEventsByDate,
  weekSegments,
  weekOverlapGroups,
  eventColors,
  noClassEventsForDate,
} from "@/lib/calendar/week";
import { useRef } from "react";
import type { CSSProperties } from "react";
export const calendarDate = (event: CalendarEvent) =>
  event.allDay
    ? event.start
    : new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/New_York",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date(event.start));
/** Shared, date-aware week grid. All seven headings remain on one row on phones. */
export function CalendarWeek({
  events,
  dates,
  locale,
  onEvent,
  fit = false,
  mobilePageFlow = false,
  timeBounds,
}: {
  events: CalendarEvent[];
  dates: string[];
  locale: Locale;
  onEvent?: (event: CalendarEvent, anchor?: HTMLElement) => void;
  fit?: boolean;
  /** Let a standalone week grow on phones to retain complete chart labels. */
  mobilePageFlow?: boolean;
  timeBounds?: {
    start: number;
    end: number;
  };
}) {
  const timed = weekSegments(events, dates);
  const allDayByDate = allDayEventsByDate(events, dates);
  const allDay = [...new Map(allDayByDate.flat().map((event) => [event.id, event])).values()];
  const colors = eventColors(events);
  const groups = weekOverlapGroups(timed);
  const crowded = groups.filter((group) => group.lanes >= 3);
  const legend = [
    ...new Map(
      events
        .filter((event) => event.category === "class")
        .map((event) => [event.title, event]),
    ).values(),
  ];
  const detailRefs = useRef(new Map<string, HTMLDetailsElement>());
  const start =
    timeBounds?.start ??
    Math.max(
      0,
      Math.min(
        480,
        ...timed.map((segment) => Math.floor(segment.from / 60) * 60),
      ),
    );
  const end =
    timeBounds?.end ??
    Math.min(
      1440,
      Math.max(
        1080,
        ...timed.map((segment) => Math.ceil(segment.to / 60) * 60),
      ),
    );
  const hours = Array.from(
    { length: (end - start) / 60 + 1 },
    (_, index) => start + index * 60,
  );
  const clock = new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : "en-US", {
    timeZone: "America/New_York",
    hour: "numeric",
    minute: "2-digit",
  });
  const gridClock = new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : "en-US", {
    timeZone: "America/New_York",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const time = (value: string) => clock.format(new Date(value));
  return (
    <div
      className="min-w-0 data-[fit=true]:flex data-[fit=true]:h-full data-[fit=true]:min-h-0 data-[fit=true]:flex-1 data-[fit=true]:flex-col max-[600px]:data-[mobile-page-flow=true]:h-auto"
      data-fit={fit || undefined}
      data-mobile-page-flow={(fit && mobilePageFlow) || undefined}
      style={{ "--hour-count": (end - start) / 60 } as CSSProperties}
    >
      <div
        className={cn(
          "ui-components-calendar-calendar-week-head grid grid-cols-[43px_repeat(7,_minmax(0,_1fr))] rounded-[10px_10px_0_0] [background:var(--subtle-surface)] [border:1px_solid_var(--line)] max-[600px]:grid-cols-[39px_repeat(7,_minmax(0,_1fr))]",
          fit && "shrink-0",
        )}
      >
        <span className="self-center text-center text-meta text-muted-foreground">
          ET
        </span>
        {dates.map((date) => (
          <strong
            className={cn(
              "p-[9px_2px] text-center text-meta whitespace-nowrap",
              fit && "p-[6px_2px]",
            )}
            key={date}
          >
            {new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : "en-US", {
              timeZone: "UTC",
              weekday: "short",
            }).format(new Date(date + "T12:00:00Z"))}
            <small className="mt-[3px] block text-meta font-normal text-muted-foreground">
              {date.slice(5)}
            </small>
          </strong>
        ))}
      </div>
      {allDay.length > 0 && (
        <section
          className={cn(
            "hidden gap-1 py-2 max-[600px]:grid",
            fit && !mobilePageFlow && "max-h-28 overflow-auto",
          )}
          aria-label={locale === "zh" ? "全天" : "All day"}
        >
          {allDay.map((event) => (
            <CalendarAgendaRow
              key={event.id}
              event={event}
              color={colors[event.id]}
              locale={locale}
              onEvent={onEvent}
            />
          ))}
        </section>
      )}
      {(!fit || allDay.length > 0) && (
        <div
          className={cn(
            "ui-components-calendar-calendar-week-allDay grid max-[600px]:hidden grid-cols-[43px_repeat(7,_minmax(0,_1fr))] p-[5px_0] [border-top:0] [border:1px_solid_var(--line)] max-[600px]:grid-cols-[39px_repeat(7,_minmax(0,_1fr))]",
            fit && "max-h-13 shrink-0 overflow-y-auto",
          )}
        >
          <span className="self-center p-1 text-meta text-muted-foreground">
            {locale === "zh" ? "全天" : "All day"}
          </span>
          {dates.map((date, index) => (
            <div className="min-w-0 px-0.5 py-0" key={date}>
              {allDayByDate[index].map((event) => (
                  <button
                    type="button"
                    onClick={(click) => onEvent?.(event, click.currentTarget)}
                    className="ui-components-calendar-calendar-week-banner m-[2px_0] block w-full min-w-0 cursor-pointer justify-start overflow-hidden rounded-[3px] border border-[color-mix(in_srgb,var(--event-color,#9b7223)_40%,var(--line))] bg-[color-mix(in_srgb,var(--event-color,#9b7223)_13%,var(--surface))] p-[3px] text-left text-meta text-ellipsis whitespace-nowrap text-foreground"
                    data-category={event.category}
                    style={
                      {
                        "--event-color": colors[event.id],
                      } as CSSProperties
                    }
                    key={event.id}
                    title={event.title}
                  >
                    {event.title}
                  </button>
                ))}
            </div>
          ))}
        </div>
      )}
      <div
        className={cn(
          "ui-components-calendar-calendar-week-grid relative grid grid-cols-[43px_repeat(7,_minmax(0,_1fr))] rounded-[0_0_10px_10px] border border-t-0 border-border max-[600px]:grid-cols-[39px_repeat(7,_minmax(0,_1fr))]",
          fit ? "mt-[5px] min-h-45 flex-1" : "mt-2",
          fit &&
            mobilePageFlow &&
            "max-[600px]:min-h-[calc(var(--hour-count)*32px)] max-[390px]:min-h-[calc(var(--hour-count)*48px)]",
        )}
        data-mobile-page-flow={(fit && mobilePageFlow) || undefined}
        style={fit ? undefined : { height: (end - start) * 0.8 }}
      >
        <div className="filter-match-count relative text-meta text-muted-foreground tabular-nums max-[600px]:text-meta">
          {hours.map((hour) => (
            <span
              className="absolute right-[5px] -translate-y-1/2 max-[600px]:right-[3px]"
              key={hour}
              style={{ top: ((hour - start) / (end - start)) * 100 + "%" }}
            >
              {String(hour / 60).padStart(2, "0")}:00
            </span>
          ))}
        </div>
        {dates.map((date, index) => {
          const dayColors = new Set(allDayByDate[index].map((event) => colors[event.id]));
          const noClasses = noClassEventsForDate(events, date);
          const dailyGroups = groups.filter((group) => group.date === date);
          const positioned = dailyGroups
            .filter((group) => group.lanes < 3)
            .flatMap((group) =>
              group.items.map((item) => ({ ...item, lanes: group.lanes })),
            );
          return (
            <div
              key={date}
              className={cn(
                "ui-components-calendar-calendar-week-column relative bg-[repeating-linear-gradient(_to_bottom,_transparent_0,_transparent_47px,_color-mix(in_srgb,_var(--line)_65%,_transparent)_47px,_color-mix(in_srgb,_var(--line)_65%,_transparent)_48px_)] [border-left:1px_solid_var(--line)] [&[data-no-classes='true']::before]:pointer-events-none [&[data-no-classes='true']::before]:absolute [&[data-no-classes='true']::before]:[inset:0] [&[data-no-classes='true']::before]:[content:''] [&[data-no-classes='true']::before]:[background:repeating-linear-gradient(_135deg,_color-mix(in_srgb,_var(--no-class-color)_11%,_transparent)_0,_color-mix(in_srgb,_var(--no-class-color)_11%,_transparent)_7px,_color-mix(in_srgb,_var(--no-class-color)_3%,_transparent)_7px,_color-mix(in_srgb,_var(--no-class-color)_3%,_transparent)_14px_)]",
                fit &&
                  "bg-[repeating-linear-gradient(to_bottom,transparent_0,transparent_calc(100%_/_var(--hour-count)_-_1px),color-mix(in_srgb,var(--line)_65%,transparent)_calc(100%_/_var(--hour-count)_-_1px),color-mix(in_srgb,var(--line)_65%,transparent)_calc(100%_/_var(--hour-count)))]",
              )}
              data-calendar-date={date}
              data-no-classes={noClasses.length > 0 || undefined}
              style={
                noClasses.length
                  ? ({
                      "--no-class-color": colors[noClasses[0].id],
                    } as CSSProperties)
                  : undefined
              }
            >
              {dayColors.size > 0 && (
                <span aria-hidden="true" data-all-day-date={date} className="pointer-events-none absolute inset-0 flex opacity-20">
                  {[...dayColors].map((color) => (
                    <i key={color} className="h-full flex-1" style={{ backgroundColor: color }} />
                  ))}
                </span>
              )}
              {dailyGroups
                .filter((group) => group.lanes >= 3)
                .map((group) => (
                  <button
                    type="button"
                    key={group.id}
                    className="absolute [inset-inline:2px] grid min-h-12 min-w-0 cursor-pointer grid-cols-[minmax(0,_1fr)_auto] grid-rows-[minmax(0,_1fr)_auto] items-center gap-0 overflow-hidden rounded-[6px] p-1 text-left text-meta text-foreground [background:var(--subtle-surface)] [border:1px_solid_color-mix(in_srgb,_var(--primary)_30%,_var(--line))] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary max-[600px]:[inset-inline:1px] max-[600px]:px-0.5"
                    data-calendar-overlap-summary
                    style={{
                      top: `${((group.from - start) / (end - start)) * 100}%`,
                      height: `${((group.to - group.from) / (end - start)) * 100}%`,
                    }}
                    aria-label={
                      locale === "zh"
                        ? `${date}，${group.items.length} 项重叠日程，查看完整清单`
                        : `${date}, ${group.items.length} overlapping events, view full list`
                    }
                    onClick={() => {
                      const detail = detailRefs.current.get(group.id);
                      if (!detail) return;
                      detail.open = true;
                      detail.scrollIntoView({ block: "nearest" });
                      detail
                        .querySelector("summary")
                        ?.focus({ preventScroll: true });
                    }}
                  >
                    <strong className="col-start-1 row-start-1 min-w-0 text-meta leading-[1.4]">
                      <span className="max-[600px]:hidden">
                        {group.items.length}{" "}
                        {locale === "zh" ? "项日程" : "events"}
                      </span>
                      <span className="hidden max-[600px]:inline">
                        {group.items.length}
                      </span>
                    </strong>
                    <span
                      className="col-start-2 row-start-1 flex flex-wrap items-center gap-1 self-center max-[600px]:gap-0.5"
                      data-calendar-overlap-colors
                    >
                      {group.items.slice(0, 3).map(({ event }) => (
                        <i
                          key={event.id}
                          className="block size-2 shrink-0 rounded-full max-[600px]:size-1"
                          style={{
                            background: colors[event.id],
                          }}
                        />
                      ))}
                    </span>
                    <small
                      className="col-span-2 text-meta leading-normal text-primary"
                      data-calendar-overlap-action
                    >
                      <span className="max-[600px]:hidden">
                        {locale === "zh" ? "查看清单" : "View list"}
                      </span>
                      <span className="hidden max-[600px]:inline">
                        {locale === "zh" ? "查看" : "List"}
                      </span>
                    </small>
                  </button>
                ))}
              {positioned.map(({ event, lane, lanes, from, to }) => {
                const duration = Math.max(15, to - from),
                  online = /online|distance|zoom/i.test(
                    event.location + " " + event.description,
                  );
                const editable = !!onEvent;
                const courseCode = compactCourseCode(event.title);
                const numberStart = courseCode?.search(/\d/) ?? 0;
                const startTime = gridClock.format(new Date(event.start));
                const endTime = gridClock.format(new Date(event.end));
                const fullRange = clock.formatRange(new Date(event.start), new Date(event.end));
                const eventLabel = [event.title, fullRange, event.location].filter(Boolean).join(", ");
                const content = (
                  <>
                    <strong
                      className={cn(
                        "ui-components-calendar-calendar-week-eventTitle w-full min-w-0 shrink-0 overflow-hidden text-left text-meta leading-[1.4] [overflow-wrap:normal] text-ellipsis [-webkit-box-orient:vertical] [-webkit-line-clamp:1] [@container_calendar-event_(min-height:_66px)]:[-webkit-line-clamp:2] [@container_calendar-event_(min-width:_82px)_and_(min-height:_112px)]:block [@container_calendar-event_(min-width:_82px)_and_(min-height:_112px)]:[-webkit-line-clamp:unset]",
                        courseCode
                          ? "hidden [@container_calendar-event_(min-width:_82px)_and_(min-height:_58px)_and_(height_<_112px)]:[display:-webkit-box]"
                          : "[display:-webkit-box]",
                        event.start === event.end &&
                          "overflow-hidden text-ellipsis whitespace-nowrap",
                      )}
                      data-has-code={!!courseCode || undefined}
                    >
                      {event.title}
                    </strong>
                    {courseCode && (
                      <strong
                        className={cn(
                          "ui-components-calendar-calendar-week-courseCode block w-full min-w-0 shrink-0 text-left leading-none wrap-anywhere text-clip [-webkit-line-clamp:unset] [@container_calendar-event_(min-width:_82px)_and_(min-height:_58px)]:hidden",
                          lanes === 2
                            ? "pt-px text-chart-code-dense"
                            : "text-chart-code",
                          event.start === event.end &&
                            "overflow-hidden text-ellipsis whitespace-nowrap",
                        )}
                        data-compact-code
                      >
                        {courseCode.slice(0, numberStart)}
                        <wbr />
                        {courseCode.slice(numberStart)}
                      </strong>
                    )}
                    <span className="ui-components-calendar-calendar-week-eventTime hidden max-w-full min-w-0 shrink-0 items-center whitespace-nowrap text-meta leading-[1.4] tabular-nums text-muted-foreground [@container_calendar-event_(min-width:_48px)_and_(min-height:_36px)]:inline-flex">
                      {startTime}
                      {event.end !== event.start && (
                        <span className="hidden [@container_calendar-event_(min-width:_90px)]:inline">–{endTime}</span>
                      )}
                    </span>
                    {event.location && (
                      <span className="ui-components-calendar-calendar-week-eventLocation hidden max-w-full min-w-0 shrink-0 items-center gap-[3px] text-left text-meta leading-[1.4] text-muted-foreground [@container_calendar-event_(min-width:_82px)_and_(min-height:_88px)]:flex">
                        {online ? (
                          <Iconify iconify="lucide:globe2" size={10} />
                        ) : (
                          <Iconify iconify="lucide:map-pin" size={10} />
                        )}
                        {event.location}
                      </span>
                    )}
                    {event.session && (
                      <small className="ui-components-calendar-calendar-week-eventSession hidden text-meta text-muted-foreground [@container_calendar-event_(min-width:_82px)_and_(min-height:_112px)]:block">
                        {event.session}
                      </small>
                    )}
                  </>
                );
                const position = {
                  "--event-color": colors[event.id],
                  top: ((from - start) / (end - start)) * 100 + "%",
                  height: (duration / (end - start)) * 100 + "%",
                  left: (lane / lanes) * 100 + "%",
                  width: 100 / lanes + "%",
                } as CSSProperties;
                return editable ? (
                  <button
                    key={event.id}
                    type="button"
                    className="ui-components-calendar-calendar-week-event absolute box-border flex min-h-0 min-w-0 cursor-pointer flex-col items-start justify-start gap-0.5 overflow-hidden rounded-[5px] border border-[color-mix(in_srgb,var(--event-color,#4784bb)_40%,var(--line))] bg-[color-mix(in_srgb,var(--event-color,#4784bb)_12%,var(--surface))] p-[0_2px] text-left text-foreground [container:calendar-event_/_size] data-[lanes=2]:px-px max-[600px]:data-[lanes=2]:px-0 data-[point=true]:min-h-10 [&:focus-visible]:z-[3] [&:focus-visible]:[outline:2px_solid_var(--primary)] [&:focus-visible]:outline-offset-[1px] [&:hover]:z-[2] [&:hover]:[box-shadow:0_3px_10px_#0001] [&:hover]:[filter:brightness(0.97)] [&[data-online='true']]:[border-style:dashed]"
                    data-category={event.category}
                    data-lanes={lanes}
                    data-online={online}
                    data-point={event.start === event.end || undefined}
                    title={eventLabel}
                    aria-label={eventLabel}
                    style={position}
                    onClick={(click) => onEvent?.(event, click.currentTarget)}
                  >
                    {content}
                  </button>
                ) : (
                  <div
                    key={event.id}
                    className="ui-components-calendar-calendar-week-event absolute box-border flex min-h-0 min-w-0 cursor-pointer flex-col items-start justify-start gap-0.5 overflow-hidden rounded-[5px] border border-[color-mix(in_srgb,var(--event-color,#4784bb)_40%,var(--line))] bg-[color-mix(in_srgb,var(--event-color,#4784bb)_12%,var(--surface))] p-[0_2px] text-left text-foreground [container:calendar-event_/_size] data-[lanes=2]:px-px max-[600px]:data-[lanes=2]:px-0 data-[point=true]:min-h-10 [&:focus-visible]:z-[3] [&:focus-visible]:[outline:2px_solid_var(--primary)] [&:focus-visible]:outline-offset-[1px] [&:hover]:z-[2] [&:hover]:[box-shadow:0_3px_10px_#0001] [&:hover]:[filter:brightness(0.97)] [&[data-online='true']]:[border-style:dashed]"
                    data-category={event.category}
                    data-lanes={lanes}
                    data-online={online}
                    role="group"
                    title={eventLabel}
                    aria-label={eventLabel}
                    data-point={event.start === event.end || undefined}
                    style={position}
                  >
                    {content}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
      {crowded.length ? (
        <div
          className={cn(
            "ui-components-calendar-calendar-week-overlaps mt-4 grid gap-2.5",
            fit && "mt-2 max-h-[28%] shrink-0 overflow-auto",
          )}
        >
          {crowded.map((group) => (
            <details
              className="rounded-[10px] border border-border p-3"
              key={group.id}
              open
              ref={(node) => {
                if (node) detailRefs.current.set(group.id, node);
                else detailRefs.current.delete(group.id);
              }}
            >
              <summary className="cursor-pointer text-meta leading-[1.5] font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
                {new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : "en-US", {
                  month: "short",
                  day: "numeric",
                  weekday: "short",
                  timeZone: "UTC",
                }).format(new Date(group.date + "T12:00:00Z"))}{" "}
                · {String(Math.floor(group.from / 60)).padStart(2, "0")}:
                {String(group.from % 60).padStart(2, "0")} ·{" "}
                {group.items.length}{" "}
                {locale === "zh" ? "项重叠日程" : "overlapping events"}
              </summary>
              <div className="mt-2.5 grid grid-cols-[repeat(auto-fit,_minmax(min(100%,_250px),_1fr))] gap-[7px]">
                {group.items.map(({ event }) => (
                  <button
                    type="button"
                    key={event.id}
                    className="flex w-full items-start justify-start gap-2 rounded-[7px] p-[9px_10px] text-left text-foreground [background:color-mix(in_srgb,_var(--event-color)_8%,_var(--surface))] [border:1px_solid_color-mix(in_srgb,_var(--event-color)_40%,_var(--line))]"
                    data-calendar-overlap-event
                    style={
                      {
                        "--event-color": colors[event.id],
                      } as CSSProperties
                    }
                    onClick={(click) => onEvent?.(event, click.currentTarget)}
                  >
                    <span className="mt-1 block size-2 min-w-0 shrink-0 rounded-full [background:var(--event-color)]" />
                    <span className="min-w-0">
                      <strong className="block text-meta leading-[1.5] wrap-anywhere">
                        {event.title}
                      </strong>
                      <small className="mt-1 block text-meta leading-[1.5] text-muted-foreground">
                        {time(event.start)}
                        {event.end !== event.start ? "–" + time(event.end) : ""}
                        {event.location ? " · " + event.location : ""}
                      </small>
                    </span>
                  </button>
                ))}
              </div>
            </details>
          ))}
        </div>
      ) : null}
      {fit && legend.length > 0 && (
        <div
          className={cn(
            "ui-components-calendar-calendar-week-legend hidden",
            fit &&
              "max-[600px]:flex max-[600px]:shrink-0 max-[600px]:flex-wrap max-[600px]:gap-[4px_10px] max-[600px]:pt-1.5 max-[600px]:text-meta max-[600px]:leading-[1.5]",
          )}
          aria-label={locale === "zh" ? "课程颜色" : "Course colors"}
        >
          {legend.map((event) => (
            <span
              className="max-[600px]:inline-flex max-[600px]:items-center max-[600px]:gap-1"
              key={event.title}
            >
              <i
                className="max-[600px]:size-1.5 max-[600px]:shrink-0 max-[600px]:rounded-full"
                style={{ background: colors[event.id] }}
              />
              {event.title}
            </span>
          ))}
        </div>
      )}
      <p
        className={cn(
          "ui-components-calendar-calendar-week-caption filter-match-count m-[10px_0_0] text-meta text-muted-foreground",
          fit && "mt-1.5 shrink-0 leading-[1.4] max-[600px]:hidden",
        )}
      >
        {locale === "zh"
          ? "美国东部时间 · 线上课程以地球图标标识"
          : "Eastern time · Globe icons indicate online meetings"}
      </p>
    </div>
  );
}

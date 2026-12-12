"use client";
import { useMemo } from "react";
import type { CalendarEvent } from "@/lib/calendar/model";
import type { Locale } from "@/lib/i18n";
import { eventInDateRange, newYorkDate } from "@/lib/calendar/dates";
import {
  allDayEventsByDate,
  calendarTimeBounds,
  eventColors,
  weekSegments,
} from "@/lib/calendar/week";

function previewWeek(events: CalendarEvent[], weekStart?: string) {
  const first = events.find((event) => !event.allDay) ?? events[0];
  if (!weekStart && !first) return [];
  const date =
    weekStart ??
    (first.allDay ? first.start : newYorkDate(new Date(first.start)));
  const monday = new Date(date + "T12:00:00Z");
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, day) =>
    new Date(monday.getTime() + day * 86400000).toISOString().slice(0, 10),
  );
}

/** One representative week per source. The full calendar keeps every event. */
export function CalendarPreview({
  events,
  locale,
  weekStart,
  academic,
}: {
  events: CalendarEvent[];
  weekStart?: string;
  academic?: CalendarEvent[];
  locale: Locale;
}) {
  const { blocks, allDay } = useMemo(() => {
    const sources = academic?.length ? [...events, ...academic] : events;
    const dates = previewWeek(sources, weekStart);
    const visible = dates.length
      ? [
          ...new Map(
            sources
              .filter((event) => eventInDateRange(event, dates[0], dates[6]))
              .map((event) => [event.id, event]),
          ).values(),
        ]
      : [];
    const colors = eventColors(visible);
    const segments = weekSegments(visible, dates).slice(0, 40);
    const { start, end } = calendarTimeBounds(
      segments.map(({ event }) => event),
    );
    return {
      blocks: segments.map(({ event, date, from, to }) => ({
        key: JSON.stringify([date, event.id]),
        color: colors[event.id],
        day: dates.indexOf(date),
        top: (from - start) / (end - start),
        height: (to - from) / (end - start),
      })),
      allDay: allDayEventsByDate(visible, dates).map((items, day) => ({
        date: dates[day],
        colors: [...new Set(items.map((item) => colors[item.id]))],
      })),
    };
  }, [events, academic, weekStart]);
  const days = locale === "zh" ? "一二三四五六日" : "MTWTFSS";
  return (
    <span
      className="ui-components-calendar-calendar-mini grid h-17 w-full max-[800px]:h-12 grid-cols-7 grid-rows-[auto_1fr] overflow-hidden rounded border border-border bg-card text-center text-meta leading-4 text-muted-foreground"
      aria-hidden="true"
    >
      {Array.from(days, (day, i) => (
        <span key={i} className="border-b border-border bg-muted/50">
          {day}
        </span>
      ))}
      <span className="relative col-span-full bg-[repeating-linear-gradient(to_bottom,transparent_0,transparent_calc(25%_-_1px),var(--line)_25%)]">
        <span className="absolute inset-0 grid grid-cols-7">
          {allDay.map(({ date, colors }) => (
            <span
              key={date}
              className="flex h-full border-s border-border/50"
              data-all-day-date={colors.length ? date : undefined}
            >
              {colors.map((color) => (
                <i
                  key={color}
                  className="h-full flex-1 opacity-40"
                  style={{ backgroundColor: color }}
                />
              ))}
            </span>
          ))}
        </span>
        {blocks.map((block) => (
          <i
            key={block.key}
            className="absolute min-h-0.5 rounded-[2px] opacity-75"
            style={{
              backgroundColor: block.color,
              left: `${(block.day * 100) / 7}%`,
              top: `${block.top * 100}%`,
              height: `${block.height * 100}%`,
              width: `${100 / 7 - 1}%`,
            }}
          />
        ))}
      </span>
    </span>
  );
}

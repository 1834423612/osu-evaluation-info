import type { CSSProperties } from "react";
import type { CalendarEvent } from "@/lib/calendar/model";
import { calendarEventWhen } from "@/lib/calendar/presentation";
import { weekEventBands } from "@/lib/calendar/week";
import type { Locale } from "@/lib/i18n";
import { CalendarAgendaRow } from "./calendar-agenda-row";

type EventDisplay = {
  colors: Record<string, string>;
  locale: Locale;
  onEvent?: (event: CalendarEvent, anchor: HTMLElement) => void;
};

/** The seven grid tracks match the date headings in both calendar views. */
export function CalendarDateBands({
  daily,
  colors,
  locale,
  onEvent,
}: EventDisplay & { daily: CalendarEvent[][] }) {
  const Tile = onEvent ? "button" : "div";
  return (
    <div className="relative grid min-w-0 grid-flow-row-dense grid-cols-7 content-start gap-y-0.5">
      {weekEventBands(daily).map(({ event, first, last }) => {
        const when = calendarEventWhen(event, locale);
        const label = [event.title, event.officialScope, when.date, when.time]
          .filter(Boolean)
          .join(", ");
        return (
          <Tile
            key={event.id}
            type={onEvent ? "button" : undefined}
            title={label}
            aria-label={label}
            data-date-band
            data-category={event.category}
            className="mx-px min-h-7 min-w-0 overflow-hidden rounded border-s-2 border-s-[var(--event-color)] bg-[color-mix(in_srgb,var(--event-color)_13%,var(--surface))] px-1 py-1 text-start text-meta leading-tight font-medium text-foreground focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-primary"
            style={
              {
                "--event-color": colors[event.id],
                gridColumn: `${first + 1} / ${last + 2}`,
              } as CSSProperties
            }
            onClick={
              onEvent && ((click) => onEvent(event, click.currentTarget))
            }
          >
            <span className="line-clamp-2 wrap-anywhere">{event.title}</span>
          </Tile>
        );
      })}
    </div>
  );
}

export function CalendarDayAgenda({
  day,
  events,
  locale,
  colors,
  onEvent,
}: EventDisplay & { day: string; events: CalendarEvent[] }) {
  const date = new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : "en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(day + "T12:00:00Z"));
  return (
    <section
      aria-label={date}
      className="relative grid max-h-56 shrink-0 gap-1 overflow-auto border-y border-border bg-muted/40 p-2"
    >
      <h3 className="m-0 px-1 text-control font-semibold">{date}</h3>
      {events.length ? (
        events.map((event) => (
          <CalendarAgendaRow
            key={event.id}
            event={event}
            color={colors[event.id]}
            locale={locale}
            onEvent={onEvent}
          />
        ))
      ) : (
        <p className="m-0 px-1 text-meta text-muted-foreground">
          {locale === "zh" ? "当天没有日程" : "No events on this date"}
        </p>
      )}
    </section>
  );
}

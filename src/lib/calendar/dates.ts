import type { CalendarEvent } from "./model.ts";

const easternDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
export function newYorkDate(date = new Date()) {
  return easternDate.format(date);
}
/** Timed intervals exclude their end. A zero-duration reminder occupies its start instant. */
export function timedEventBounds(event: Pick<CalendarEvent, "start" | "end">) {
  const start = Date.parse(event.start);
  const end = Date.parse(event.end);
  return { start, end, lastInstant: Math.max(start, end - 1) };
}

/** Which events occupy at least one instant in the inclusive Eastern date range? */
export function eventInDateRange(
  event: CalendarEvent,
  from: string,
  to: string,
) {
  if (event.allDay) return event.start <= to && event.end > from;
  const { start, lastInstant } = timedEventBounds(event);
  return (
    newYorkDate(new Date(start)) <= to &&
    newYorkDate(new Date(lastInstant)) >= from
  );
}

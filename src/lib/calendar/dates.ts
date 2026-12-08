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

/** Convert wall time using the actual date's New York DST offset. */
export function newYorkTime(date: string, minute: number) {
  const wall = Date.parse(date + "T00:00:00Z") + minute * 60000;
  let time = wall;
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  for (let pass = 0; pass < 2; pass++) {
    const parts = Object.fromEntries(
      formatter.formatToParts(new Date(time)).map((p) => [p.type, p.value]),
    );
    const displayed = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
      Number(parts.second),
    );
    time += wall - displayed;
  }
  return new Date(time).toISOString();
}

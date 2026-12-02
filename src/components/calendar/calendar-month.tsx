"use client";
import type { CalendarEvent } from "@/lib/calendar/model";
import type { Locale } from "@/lib/i18n";
import { CalendarAgendaRow } from "./calendar-agenda-row";
import { eventInDateRange, newYorkDate } from "@/lib/calendar/dates";
import { eventColors } from "@/lib/calendar/week";
export function CalendarMonth({
  date,
  events,
  locale,
  onEvent,
}: {
  date: string;
  events: CalendarEvent[];
  locale: Locale;
  onEvent: (event: CalendarEvent, anchor?: HTMLElement) => void;
}) {
  const month = date.slice(0, 7),
    first = new Date(month + "-01T12:00:00Z");
  first.setUTCDate(1 - ((first.getUTCDay() + 6) % 7));
  const days = Array.from({ length: 42 }, (_, index) =>
    new Date(+first + index * 86400000).toISOString().slice(0, 10),
  );
  const today = newYorkDate();
  const colors = eventColors(events);
  return (
    <div className="min-w-0 overflow-clip rounded-[12px] [border:1px_solid_var(--line)]">
      <div className="grid grid-cols-[repeat(7,_minmax(0,_1fr))] [background:var(--subtle-surface)] [border-bottom:1px_solid_var(--line)] [&_strong]:p-[12px_2px] [&_strong]:text-center [&_strong]:text-meta [&_strong]:text-muted-foreground max-[600px]:[&_strong]:p-[10px_0] max-[600px]:[&_strong]:text-meta">
        {days.slice(0, 7).map((day) => (
          <strong key={day}>
            {new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : "en-US", {
              weekday: "short",
              timeZone: "UTC",
            }).format(new Date(day + "T12:00:00Z"))}
          </strong>
        ))}
      </div>
      {Array.from({ length: 6 }, (_, index) => {
        const week = days.slice(index * 7, index * 7 + 7);
        const weekEvents = events
          .filter((event) => eventInDateRange(event, week[0], week[6]))
          .sort((a, b) => a.start.localeCompare(b.start));
        return (
          <div
            key={week[0]}
            className="grid grid-cols-7 border-b border-border last:border-b-0"
          >
            {week.map((day) => {
              const daily = weekEvents.filter((event) =>
                eventInDateRange(event, day, day),
              );
              const allDayColors = [
                ...new Set(
                  daily
                    .filter((event) => event.allDay)
                    .map((event) => colors[event.id]),
                ),
              ];
              return (
                <section
                  key={day}
                  aria-label={day}
                  data-outside={!day.startsWith(month) || undefined}
                  className="relative min-w-0 border-e border-border p-1.5 nth-[7n]:border-e-0 data-[outside]:bg-muted/50 data-[outside]:text-muted-foreground min-[601px]:min-h-28.5"
                >
                  {allDayColors.length > 0 && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 flex opacity-15"
                    >
                      {allDayColors.map((color) => (
                        <i
                          className="flex-1"
                          key={color}
                          style={{ backgroundColor: color }}
                        />
                      ))}
                    </span>
                  )}
                  <span
                    data-today={day === today || undefined}
                    className="relative grid size-6 place-items-center rounded-full text-meta tabular-nums data-[today]:bg-primary data-[today]:font-semibold data-[today]:text-white"
                  >
                    {Number(day.slice(-2))}
                  </span>
                  <div className="relative mt-1 hidden min-[601px]:grid gap-1">
                    {daily.slice(0, 3).map((event) => (
                      <button
                        key={event.id}
                        type="button"
                        title={event.title}
                        data-category={event.category}
                        className="min-w-0 rounded border border-border bg-card/90 px-1.5 py-1 text-start text-meta leading-tight wrap-anywhere hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary"
                        onClick={(click) => onEvent(event, click.currentTarget)}
                      >
                        {event.title.split(" | ")[0]}
                      </button>
                    ))}
                    {daily.length > 3 && (
                      <details>
                        <summary className="cursor-pointer p-1 text-meta text-primary">
                          +{daily.length - 3} {locale === "zh" ? "项" : "more"}
                        </summary>
                        {daily.slice(3).map((event) => (
                          <button
                            key={event.id}
                            type="button"
                            title={event.title}
                            className="block w-full rounded px-1.5 py-1 text-start text-meta wrap-anywhere hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary"
                            onClick={(click) =>
                              onEvent(event, click.currentTarget)
                            }
                          >
                            {event.title.split(" | ")[0]}
                          </button>
                        ))}
                      </details>
                    )}
                  </div>
                </section>
              );
            })}
            {weekEvents.length > 0 && (
              <div className="col-span-full grid gap-1 border-t border-border bg-muted/35 p-1 min-[601px]:hidden">
                {weekEvents.map((event) => (
                  <CalendarAgendaRow
                    key={event.id}
                    event={event}
                    locale={locale}
                    color={colors[event.id]}
                    onEvent={onEvent}
                  />
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

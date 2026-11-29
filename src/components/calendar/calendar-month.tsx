"use client";
import type { CalendarEvent } from "@/lib/calendar/model";
import type { Locale } from "@/lib/i18n";
import { newYorkDate } from "@/lib/calendar/dates";
import { eventColors } from "@/lib/calendar/week";
import type { CSSProperties } from "react";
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
      <div className="grid grid-cols-[repeat(7,_minmax(0,_1fr))]">
        {days.map((day) => {
          const daily = events
            .filter(
              (event) =>
                event.start.slice(0, 10) <= day && event.end.slice(0, 10) > day,
            )
            .sort((a, b) => a.start.localeCompare(b.start));
          return (
            <section
              className="min-h-28.5 min-w-0 p-[7px] [border-bottom:1px_solid_var(--line)] [border-right:1px_solid_var(--line)] max-[600px]:min-h-21 max-[600px]:p-[4px_2px] [&_button]:mb-[3px] [&_button]:block [&_button]:w-full [&_button]:cursor-pointer [&_button]:overflow-hidden [&_button]:rounded-[4px] [&_button]:p-[4px_6px] [&_button]:text-left [&_button]:text-meta [&_button]:leading-[1.5] [&_button]:text-ellipsis [&_button]:whitespace-nowrap [&_button]:text-foreground [&_button]:[background:color-mix(_in_srgb,_var(--event-color,_#326fa4)_10%,_var(--surface)_)] [&_button]:[border:1px_solid_color-mix(in_srgb,_var(--event-color,_#326fa4)_35%,_var(--line))] max-[600px]:[&_button]:p-[3px] max-[600px]:[&_button]:text-meta [&_button:focus-visible]:[outline:2px_solid_var(--primary)] [&_button:focus-visible]:outline-offset-[2px] [&_button:hover]:[filter:brightness(0.96)] [&_summary]:cursor-pointer [&_summary]:p-1 [&_summary]:text-meta [&_summary]:text-primary [&_summary:focus-visible]:[outline:2px_solid_var(--primary)] [&_summary:focus-visible]:outline-offset-[2px] [&:nth-child(7n)]:[border-right:0] [&:nth-last-child(-n_+_7)]:[border-bottom:0] [&[data-outside]]:text-muted-foreground [&[data-outside]]:[background:color-mix(in_srgb,_var(--ink)_2%,_var(--surface))]"
              data-outside={!day.startsWith(month) || undefined}
              key={day}
              aria-label={day}
            >
              <span
                className="mb-[5px] grid h-6 w-6 [place-items:center] text-meta tabular-nums [&[data-today]]:rounded-full [&[data-today]]:bg-primary [&[data-today]]:font-semibold [&[data-today]]:text-white"
                data-today={day === today || undefined}
              >
                {Number(day.slice(-2))}
              </span>
              {daily.slice(0, 3).map((event) => (
                <button
                  key={event.id}
                  type="button"
                  data-category={event.category}
                  style={
                    {
                      "--event-color": colors[event.id],
                    } as CSSProperties
                  }
                  title={event.title}
                  onClick={(click) => onEvent(event, click.currentTarget)}
                >
                  {event.title.split(" | ")[0]}
                </button>
              ))}
              {daily.length > 3 ? (
                <details>
                  <summary>
                    +{daily.length - 3} {locale === "zh" ? "项" : "more"}
                  </summary>
                  {daily.slice(3).map((event) => (
                    <button
                      key={event.id}
                      type="button"
                      style={
                        {
                          "--event-color": colors[event.id],
                        } as CSSProperties
                      }
                      onClick={(click) => onEvent(event, click.currentTarget)}
                    >
                      {event.title.split(" | ")[0]}
                    </button>
                  ))}
                </details>
              ) : null}
            </section>
          );
        })}
      </div>
    </div>
  );
}

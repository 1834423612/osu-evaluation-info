"use client";
import type { CalendarEvent } from "@/lib/calendar/model";
import { eventColors } from "@/lib/calendar/week";
import type { CSSProperties } from "react";
/** Same miniature appears in simulation groups, the calendar list and shared previews. */
export function CalendarPreview({ events }: { events: CalendarEvent[] }) {
  const colors = eventColors(events);
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    weekday: "short",
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23",
  });
  const positions = [
    ...new Map(
      events
        .filter((event) => !event.allDay)
        .map((event) => {
          const parts = Object.fromEntries(
            format
              .formatToParts(new Date(event.start))
              .map((p) => [p.type, p.value]),
          );
          const day = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(
            parts.weekday,
          );
          const minute = Number(parts.hour) * 60 + Number(parts.minute),
            duration = Math.max(
              15,
              (Date.parse(event.end) - Date.parse(event.start)) / 60000,
            );
          return [
            `${event.title}-${day}-${minute}`,
            { ...event, day, minute, duration },
          ];
        }),
    ).values(),
  ];
  return (
    <div
      className="ui-components-calendar-calendar-mini filter-match-count grid h-[var(--card-preview-height,100px)] grid-cols-[repeat(7,_1fr)] overflow-hidden rounded-[6px] text-center text-meta text-muted-foreground [background:var(--subtle-surface)] [border:1px_solid_var(--line)]"
      aria-hidden="true"
    >
      {["M", "T", "W", "T", "F", "S", "S"].map((day, index) => (
        <span className="p-[3px]" key={index}>
          {day}
        </span>
      ))}
      <div className="relative col-span-full h-[calc(var(--card-preview-height,100px)_-_20px)] bg-[repeating-linear-gradient(to_bottom,transparent_0,transparent_17px,var(--line)_18px)]">
        {!positions.length &&
          events
            .filter((event) => event.allDay)
            .slice(0, 3)
            .map((event, index) => (
              <i
                className="absolute rounded-[2px] border border-[var(--event-color,#326fa4)] bg-[color-mix(in_srgb,var(--event-color,#326fa4)_50%,transparent)]"
                key={event.id}
                style={
                  {
                    "--event-color": colors[event.id],
                    left: "3%",
                    top: `${8 + index * 26}%`,
                    height: "14%",
                    width: `${90 - index * 9}%`,
                  } as CSSProperties
                }
              />
            ))}
        {positions.slice(0, 40).map((event, index) => (
          <i
            className="absolute rounded-[2px] border border-[var(--event-color,#326fa4)] bg-[color-mix(in_srgb,var(--event-color,#326fa4)_50%,transparent)]"
            key={index}
            style={
              {
                "--event-color": colors[event.id],
                left: `${(event.day * 100) / 7}%`,
                top: `${(Math.max(0, event.minute - 420) / 900) * 100}%`,
                height: `${(Math.min(event.duration, 240) / 900) * 100}%`,
                width: `${100 / 7 - 1}%`,
              } as CSSProperties
            }
          />
        ))}
      </div>
    </div>
  );
}

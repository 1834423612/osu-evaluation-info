"use client";
import { useState } from "react";
import type { CalendarEvent } from "@/lib/calendar/model";
import type { Locale } from "@/lib/i18n";
import { CalendarDateBands, CalendarDayAgenda } from "./calendar-date-bands";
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
  const [selected, setSelected] = useState<string | null>(null);
  const month = date.slice(0, 7);
  const first = new Date(month + "-01T12:00:00Z");
  first.setUTCDate(1 - ((first.getUTCDay() + 6) % 7));
  const days = Array.from({ length: 42 }, (_, index) =>
    new Date(+first + index * 86400000).toISOString().slice(0, 10),
  );
  const today = newYorkDate();
  const colors = eventColors(events);
  const weekday = new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : "en-US", {
    weekday: "short",
    timeZone: "UTC",
  });
  return (
    <div className="min-w-0 overflow-clip border-y border-border bg-card">
      <div className="grid grid-cols-7 border-b border-border bg-[#f5efe3] text-center text-meta text-foreground">
        {days.slice(0, 7).map((day) => (
          <strong key={day} className="py-2">
            {weekday.format(new Date(day + "T12:00:00Z"))}
          </strong>
        ))}
      </div>
      {Array.from({ length: 6 }, (_, index) => {
        const week = days.slice(index * 7, index * 7 + 7);
        const weekEvents = events.filter((event) =>
          eventInDateRange(event, week[0], week[6]),
        );
        const daily = week.map((day) =>
          weekEvents.filter((event) => eventInDateRange(event, day, day)),
        );
        const selectedIndex = selected ? week.indexOf(selected) : -1;
        return (
          <div key={week[0]} className="border-b border-border last:border-b-0">
            <div className="relative min-h-14 pb-1.5 min-[601px]:min-h-24">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 grid grid-cols-7"
              >
                {week.map((day, dayIndex) => (
                  <span
                    key={day}
                    data-outside={!day.startsWith(month) || undefined}
                    className="flex border-e border-border last:border-e-0 data-[outside]:bg-muted/50"
                  >
                    {[
                      ...new Set(
                        daily[dayIndex]
                          .filter((event) => event.allDay)
                          .map((event) => colors[event.id]),
                      ),
                    ].map((color) => (
                      <i
                        key={color}
                        className="flex-1 opacity-10"
                        style={{ backgroundColor: color }}
                      />
                    ))}
                  </span>
                ))}
              </div>
              <div className="relative grid grid-cols-7">
                {week.map((day) => (
                  <button
                    key={day}
                    type="button"
                    aria-label={day}
                    aria-pressed={selected === day}
                    aria-current={day === today ? "date" : undefined}
                    data-outside={!day.startsWith(month) || undefined}
                    className="group grid min-h-10 min-w-0 place-items-center hover:bg-foreground/5 aria-pressed:bg-accent/60 rounded text-meta tabular-nums focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary data-[outside]:text-muted-foreground min-[601px]:place-items-start min-[601px]:p-1"
                    onClick={() => setSelected(selected === day ? null : day)}
                  >
                    <span className="grid size-7 place-items-center rounded-full group-aria-pressed:ring-2 group-aria-pressed:ring-primary group-aria-[current=date]:bg-primary group-aria-[current=date]:font-semibold group-aria-[current=date]:text-primary-foreground">
                      {Number(day.slice(-2))}
                    </span>
                  </button>
                ))}
              </div>
              <CalendarDateBands
                daily={daily}
                colors={colors}
                locale={locale}
                onEvent={onEvent}
              />
            </div>
            {selected && selectedIndex >= 0 && (
              <CalendarDayAgenda
                day={selected}
                events={daily[selectedIndex]}
                colors={colors}
                locale={locale}
                onEvent={onEvent}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

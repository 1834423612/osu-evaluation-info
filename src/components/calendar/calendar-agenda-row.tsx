import type { CSSProperties } from "react";
import { Iconify } from "@/components/ui/icons";
import type { CalendarEvent } from "@/lib/calendar/model";
import { calendarEventWhen } from "@/lib/calendar/presentation";
import { text, type Locale } from "@/lib/i18n";

export function CalendarAgendaRow({
  event,
  color,
  locale,
  onEvent,
}: {
  event: CalendarEvent;
  color?: string;
  locale: Locale;
  onEvent: (event: CalendarEvent, anchor: HTMLElement) => void;
}) {
  const when = calendarEventWhen(event, locale);
  return (
    <button
      type="button"
      data-agenda-row
      data-category={event.category}
      style={{ "--event-color": color } as CSSProperties}
      className="grid w-full min-w-0 cursor-pointer items-baseline gap-x-4 gap-y-1 md:grid-cols-[minmax(0,1fr)_minmax(0,35%)] rounded-md border border-s-4 border-border border-s-[var(--event-color,var(--primary))] bg-card px-3 py-3 text-start whitespace-normal hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary"
      onClick={(click) => onEvent(event, click.currentTarget)}
    >
      <strong className="min-w-0 text-control wrap-anywhere">
        {event.title}
      </strong>
      <span className="text-meta tabular-nums text-muted-foreground md:text-end">
        {when.date} · {when.time ?? text(locale, "All day", "全天")}
      </span>
      {event.location && (
        <span className="flex min-w-0 items-baseline gap-1 text-meta text-muted-foreground">
          <Iconify iconify="lucide:map-pin" size={12} className="shrink-0" />
          <span className="min-w-0 wrap-anywhere">{event.location}</span>
        </span>
      )}
    </button>
  );
}

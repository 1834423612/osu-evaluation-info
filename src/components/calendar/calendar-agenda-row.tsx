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
  onEvent?: (event: CalendarEvent, anchor: HTMLElement) => void;
}) {
  const when = calendarEventWhen(event, locale);
  const Row = onEvent ? "button" : "div";
  return (
    <Row
      type={onEvent ? "button" : undefined}
      data-agenda-row
      data-category={event.category}
      style={{ "--event-color": color } as CSSProperties}
      className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)] items-baseline gap-x-4 gap-y-0.5 bg-card px-2.5 py-3 enabled:hover:bg-muted/50 text-start whitespace-normal focus-visible:outline-2 focus-visible:outline-primary md:grid-cols-[minmax(0,1fr)_minmax(0,35%)] md:p-3"
      onClick={onEvent && ((click) => onEvent(event, click.currentTarget))}
    >
      <span className="min-w-0 wrap-anywhere">
        <strong className="block text-control before:me-2 before:inline-block before:size-2.5 before:rounded-full before:bg-[var(--event-color,var(--primary))]">{event.title}</strong>
        {event.officialScope && (
          <span className="mt-0.5 block text-meta whitespace-pre-line text-muted-foreground">
            {event.officialScope}
          </span>
        )}
      </span>
      <span className="text-meta tabular-nums text-muted-foreground md:text-end">
        {when.date} · {when.time ?? text(locale, "All day", "全天")}
      </span>
      {event.location && (
        <span className="flex min-w-0 items-baseline gap-1 text-meta text-muted-foreground">
          <Iconify iconify="lucide:map-pin" size={12} className="shrink-0" />
          <span className="min-w-0 wrap-anywhere">{event.location}</span>
        </span>
      )}
    </Row>
  );
}

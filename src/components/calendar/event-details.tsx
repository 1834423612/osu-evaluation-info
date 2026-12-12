"use client";
import { Popover } from "radix-ui";
import { useEffect, useId, useRef } from "react";
import { Iconify } from "@/components/ui/icons";
import type { CalendarEvent } from "@/lib/calendar/model";
import type { Locale } from "@/lib/i18n";
import { calendarEventWhen } from "@/lib/calendar/presentation";
import { Button } from "@/components/ui/button";
export type CalendarEventPreview = {
  event: CalendarEvent;
  left: number;
  top: number;
  readOnly?: boolean;
  opener?: HTMLElement;
};
export function EventDetails({
  preview,
  locale,
  onClose,
  onEdit,
  onCopy,
}: {
  preview: CalendarEventPreview | null;
  locale: Locale;
  onClose: () => void;
  onEdit?: (event: CalendarEvent) => void;
  onCopy?: (event: CalendarEvent) => void;
}) {
  const openingEditor = useRef(false);
  const closeButton = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const opener = useRef<HTMLElement | undefined>(undefined);
  useEffect(() => {
    if (preview?.opener) opener.current = preview.opener;
  }, [preview]);
  const event = preview?.event,
    zh = locale === "zh";
  const description =
    event?.officialScope &&
    event.description.startsWith(event.officialScope + "\n")
      ? event.description.slice(event.officialScope.length + 1)
      : event?.description;
  const when = event ? calendarEventWhen(event, locale) : null;
  const online =
    !!event && /online|distance learning|zoom/i.test(event.location);
  return (
    <Popover.Root open={!!preview} onOpenChange={(open) => !open && onClose()}>
      <Popover.Anchor asChild>
        <span
          aria-hidden="true"
          style={{
            position: "fixed",
            left: preview?.left ?? 0,
            top: preview?.top ?? 0,
            width: 1,
            height: 1,
            pointerEvents: "none",
          }}
        />
      </Popover.Anchor>
      <Popover.Portal>
        <Popover.Content
          className="rr-block z-[220] max-h-[min(_600px,_calc(100dvh_-_40px),_var(--radix-popover-content-available-height)_)] w-[min(430px,_calc(100vw_-_24px))] overflow-auto rounded-[16px] bg-card p-5 text-foreground [box-shadow:0_14px_50px_#16243d26] [border:1px_solid_var(--line)] max-[600px]:max-h-[min(380px,_calc(100dvh_-_32px))] max-[600px]:w-[min(300px,_calc(100vw_-_24px))] max-[600px]:rounded-[12px] max-[600px]:p-2.5 [&_h2]:m-[0_0_20px] [&_h2]:text-section-title [&_h2]:leading-[1.4] [&_h2]:font-semibold [&_h2]:tracking-[-0.02em] [&_h2]:wrap-anywhere max-[600px]:[&_h2]:mb-1.5 max-[600px]:[&_h2]:text-control max-[600px]:[&_h2]:leading-[1.4] [&_header]:mb-3 [&_header]:flex [&_header]:items-center [&_header]:justify-between [&_header]:gap-2.5 max-[600px]:[&_header]:mb-1 [&_header_>_div]:flex [&_header_>_div]:gap-1 max-[600px]:[&_header_button]:h-8"
          data-telemetry-private
          onOpenAutoFocus={(opening) => {
            opening.preventDefault();
            closeButton.current?.focus();
          }}
          onCloseAutoFocus={(close) => {
            close.preventDefault();
            if (!openingEditor.current && opener.current?.isConnected)
              opener.current.focus();
            openingEditor.current = false;
          }}
          sideOffset={10}
          collisionPadding={12}
          align="start"
          role="dialog"
          aria-labelledby={titleId}
        >
          {event && (
            <>
              <header>
                <span className="inline-flex items-center gap-[5px] text-meta [color:#347c75] max-[600px]:text-meta">
                  <Iconify iconify="lucide:calendar-days" size={13} />
                  {
                    {
                      class: zh ? "课程" : "Class",
                      assignment: zh ? "作业" : "Assignment",
                      exam: zh ? "考试" : "Exam",
                      holiday: zh ? "假日" : "Holiday",
                      event: zh ? "日程" : "Event",
                    }[event.category]
                  }
                </span>
                <div>
                  {onEdit &&
                    !preview?.readOnly &&
                    !event.id.startsWith("official-") && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-primary"
                        aria-label={zh ? "编辑日程" : "Edit event"}
                        onClick={() => {
                          openingEditor.current = true;
                          onEdit(event);
                          onClose();
                        }}
                      >
                        <Iconify iconify="lucide:pencil" size={15} />
                        {zh ? "编辑" : "Edit"}
                      </Button>
                    )}
                  <Popover.Close asChild>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      ref={closeButton}
                      aria-label={zh ? "关闭日程详情" : "Close event details"}
                    >
                      <Iconify iconify="lucide:x" size={16} />
                    </Button>
                  </Popover.Close>
                </div>
              </header>
              <h2 id={titleId}>{event.title}</h2>
              {event.officialScope && (
                <p className="my-1 text-control whitespace-pre-line text-muted-foreground">
                  {event.officialScope}
                </p>
              )}
              {preview?.readOnly &&
                !event.id.startsWith("official-") &&
                onCopy && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      openingEditor.current = true;
                      onCopy(event);
                      onClose();
                    }}
                  >
                    <Iconify iconify="lucide:pencil" size={14} />
                    {zh ? "创建可编辑副本" : "Create editable copy"}
                  </Button>
                )}
              <div className="mt-4 flex min-w-0 items-start gap-3 text-meta leading-[1.7] max-[600px]:mt-1.5 max-[600px]:gap-1.5 max-[600px]:text-meta max-[600px]:leading-[1.5] [&_>_:last-child]:min-w-0 [&_>_:last-child]:wrap-anywhere [&_>_svg]:mt-[3px] [&_>_svg]:shrink-0 [&_>_svg]:text-muted-foreground [&_p]:m-0 [&_p]:max-h-60 [&_p]:overflow-auto [&_p]:whitespace-pre-wrap max-[600px]:[&_p]:max-h-30 [&_small]:mt-[3px] [&_small]:block [&_small]:text-meta [&_small]:text-muted-foreground [&_strong]:block [&_strong]:font-medium">
                <Iconify iconify="lucide:clock3" size={16} />
                <div>
                  <strong>{when?.date}</strong>
                  {when?.time && (
                    <span className="mt-0.5 block tabular-nums">
                      {when.time}
                    </span>
                  )}
                  <small>
                    {event.allDay
                      ? zh
                        ? "全天"
                        : "All day"
                      : zh
                        ? "美国东部时间"
                        : "Eastern time"}
                    {event.session ? " · " + event.session : ""}
                  </small>
                </div>
              </div>
              {event.location && (
                <div className="mt-4 flex min-w-0 items-start gap-3 text-meta leading-[1.7] max-[600px]:mt-1.5 max-[600px]:gap-1.5 max-[600px]:text-meta max-[600px]:leading-[1.5] [&_>_:last-child]:min-w-0 [&_>_:last-child]:wrap-anywhere [&_>_svg]:mt-[3px] [&_>_svg]:shrink-0 [&_>_svg]:text-muted-foreground [&_p]:m-0 [&_p]:max-h-60 [&_p]:overflow-auto [&_p]:whitespace-pre-wrap max-[600px]:[&_p]:max-h-30 [&_small]:mt-[3px] [&_small]:block [&_small]:text-meta [&_small]:text-muted-foreground [&_strong]:block [&_strong]:font-medium">
                  {online ? (
                    <Iconify iconify="lucide:globe2" size={16} />
                  ) : (
                    <Iconify iconify="lucide:map-pin" size={16} />
                  )}
                  <span>{event.location}</span>
                </div>
              )}
              {description && (
                <div className="mt-4 flex min-w-0 items-start gap-3 text-meta leading-[1.7] max-[600px]:mt-1.5 max-[600px]:gap-1.5 max-[600px]:text-meta max-[600px]:leading-[1.5] [&_>_:last-child]:min-w-0 [&_>_:last-child]:wrap-anywhere [&_>_svg]:mt-[3px] [&_>_svg]:shrink-0 [&_>_svg]:text-muted-foreground [&_p]:m-0 [&_p]:max-h-60 [&_p]:overflow-auto [&_p]:whitespace-pre-wrap max-[600px]:[&_p]:max-h-30 [&_small]:mt-[3px] [&_small]:block [&_small]:text-meta [&_small]:text-muted-foreground [&_strong]:block [&_strong]:font-medium">
                  <Iconify iconify="lucide:align-left" size={16} />
                  <p>{description}</p>
                </div>
              )}
              {event.url && /^https?:\/\//i.test(event.url) && (
                <a
                  href={event.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-5 inline-flex items-center gap-1.5 text-meta text-primary max-[600px]:mt-3"
                >
                  <Iconify iconify="lucide:external-link" size={14} />
                  {zh ? "查看原始日程" : "Open original event"}
                </a>
              )}
            </>
          )}
          <Popover.Arrow className="[fill:var(--surface)]" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

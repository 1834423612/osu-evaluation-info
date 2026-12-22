"use client";
import { requestConfirmation } from "@/components/ui/confirmation";
import { useRef, type ReactNode } from "react";
import { Iconify } from "@/components/ui/icons";
import type { CalendarEvent } from "@/lib/calendar/model";
import type { Locale } from "@/lib/i18n";
import { calendarEventWhen } from "@/lib/calendar/presentation";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
} from "@/components/ui/sheet";

export type CalendarEventPreview = {
  event: CalendarEvent;
  readOnly?: boolean;
  opener?: HTMLElement;
};

export function EventDetails({
  preview,
  locale,
  onClose,
  onEdit,
  onCopy,
  editor,
  source,
}: {
  preview: CalendarEventPreview | null;
  locale: Locale;
  onClose: () => void;
  onEdit?: (event: CalendarEvent) => void;
  onCopy?: (event: CalendarEvent) => void;
  source?: string;
  editor?: { title: string; dirty: boolean; form: ReactNode } | null;
}) {
  const opener = useRef<HTMLElement | null>(null);
  const event = preview?.event;
  const t = (en: string, zh: string) => (locale === "zh" ? zh : en);
  const description =
    event?.officialScope &&
    event.description.startsWith(event.officialScope + "\n")
      ? event.description.slice(event.officialScope.length + 1)
      : event?.description;
  const when = event ? calendarEventWhen(event, locale) : null;
  const online =
    !!event && /online|distance learning|zoom/i.test(event.location);
  const category =
    event &&
    {
      class: t("Class", "课程"),
      assignment: t("Assignment", "作业"),
      exam: t("Exam", "考试"),
      holiday: t("Holiday", "假日"),
      event: t("Event", "日程"),
    }[event.category];
  const action =
    event &&
    !event.id.startsWith("official-") &&
    (preview?.readOnly ? onCopy : onEdit);
  return (
    <Sheet
      open={!!preview || !!editor}
      onOpenChange={async (open) => {
        if (
          !open &&
          (!editor?.dirty ||
            (await requestConfirmation(
              t(
                "Discard your unsaved changes?",
                "有尚未保存的修改，确定放弃？",
              ),
            )))
        )
          onClose();
      }}
    >
      <SheetContent
        className="rr-block z-[8501] w-full max-w-[480px] gap-0 overflow-hidden text-foreground motion-reduce:animate-none"
        overlayZIndex={8500}
        showCloseButton={false}
        data-telemetry-private
        aria-describedby={undefined}
        onOpenAutoFocus={(e) => {
          opener.current =
            preview?.opener ??
            (document.activeElement instanceof HTMLElement
              ? document.activeElement
              : null);
          if (preview) {
            e.preventDefault();
            (e.target as HTMLElement)
              .querySelector<HTMLButtonElement>("[data-event-close]")
              ?.focus({ preventScroll: true });
          }
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          if (opener.current?.isConnected)
            opener.current.focus({ preventScroll: true });
        }}
      >
        <header className="flex shrink-0 items-center gap-2 border-b border-border py-2 ps-5 pe-2">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-primary">
            <Iconify
              iconify={
                editor ? "lucide:calendar-clock" : "lucide:calendar-days"
              }
              size={20}
            />
          </span>
          <div className="min-w-0 flex-1">
            {editor ? (
              <SheetTitle className="text-section-title font-semibold">
                {editor.title}
              </SheetTitle>
            ) : (
              <strong className="text-control">{category}</strong>
            )}
            {source && (
              <p
                className="truncate text-meta text-muted-foreground"
                title={source}
              >
                {source}
              </p>
            )}
          </div>
          <SheetClose asChild>
            <Button
              data-event-close
              variant="ghost"
              size="icon"
              aria-label={
                editor
                  ? t("Close", "关闭")
                  : t("Close event details", "关闭日程详情")
              }
            >
              <Iconify iconify="lucide:x" />
            </Button>
          </SheetClose>
        </header>
        {editor
          ? editor.form
          : event &&
            when && (
              <>
                <div className="min-h-0 overflow-y-auto overscroll-contain p-5 text-control wrap-anywhere max-sm:py-3">
                  <SheetTitle className="mb-4 text-section-title font-semibold max-sm:mb-2 max-sm:text-control">
                    {event.title}
                  </SheetTitle>
                  <div className="flex items-start gap-3 rounded-lg bg-muted/60 p-3">
                    <Iconify
                      iconify="lucide:clock"
                      className="mt-1 shrink-0 text-muted-foreground"
                      size={16}
                    />
                    <div>
                      <p className="font-medium">{when.date}</p>
                      <p className="tabular-nums">
                        {when.time ?? t("All day", "全天")}
                      </p>
                      <p className="text-meta text-muted-foreground">
                        {[
                          when.time && t("Eastern time", "美国东部时间"),
                          event.session,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                  </div>
                  {event.officialScope && (
                    <p className="mt-3 whitespace-pre-line text-muted-foreground">
                      {event.officialScope}
                    </p>
                  )}
                  {event.location && (
                    <div className="mt-3 flex items-start gap-3 px-3">
                      <Iconify
                        iconify={online ? "lucide:globe" : "lucide:map-pin"}
                        size={16}
                        className="mt-1 shrink-0 text-muted-foreground"
                      />
                      <span>{event.location}</span>
                    </div>
                  )}
                  {description && (
                    <div className="mt-3 flex items-start gap-3 px-3">
                      <Iconify
                        iconify="lucide:align-left"
                        size={16}
                        className="mt-1 shrink-0 text-muted-foreground"
                      />
                      <p className="whitespace-pre-wrap">{description}</p>
                    </div>
                  )}
                  {event.url && /^https?:\/\//i.test(event.url) && (
                    <a
                      className="mt-3 inline-flex min-h-11 items-center gap-2 text-primary hover:underline"
                      href={event.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <Iconify iconify="lucide:external-link" size={16} />
                      {t("Open original event", "查看原始日程")}
                    </a>
                  )}
                </div>
                {action && (
                  <footer className="mt-auto flex shrink-0 justify-end border-t border-border p-4 pb-[max(16px,env(safe-area-inset-bottom))]">
                    <Button
                      className="min-h-11 max-sm:w-full"
                      onClick={() => action(event)}
                    >
                      <Iconify
                        iconify={
                          preview?.readOnly ? "lucide:copy" : "lucide:pencil"
                        }
                      />
                      {preview?.readOnly
                        ? t("Create editable copy", "创建可编辑副本")
                        : t("Edit event", "编辑日程")}
                    </Button>
                  </footer>
                )}
              </>
            )}
      </SheetContent>
    </Sheet>
  );
}

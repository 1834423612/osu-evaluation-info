import { cn } from "@/lib/utils";
import { Iconify } from "@/components/ui/icons";
import type { CatalogMeeting } from "@/lib/catalog/types";
import {
  isOnlineMeeting,
  unpostedMeetingLabel,
} from "@/lib/catalog/presentation";
import { text, type Locale } from "@/lib/i18n";
const DAYS = {
  en: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
  zh: ["周一", "周二", "周三", "周四", "周五", "周六", "周日"],
};
const FULL_DAYS = {
  en: [
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
    "Sunday",
  ],
  zh: ["周一", "周二", "周三", "周四", "周五", "周六", "周日"],
};
export function MeetingStrip({
  meeting,
  locale,
  compact = false,
  detail = false,
  instructionMode,
  className,
  timeClassName,
  weekClassName,
}: {
  meeting?: CatalogMeeting;
  locale: Locale;
  compact?: boolean;
  detail?: boolean;
  instructionMode?: string;
  className?: string;
  timeClassName?: string;
  weekClassName?: string;
}) {
  const days = meeting?.days ?? [];
  const online = isOnlineMeeting(meeting, instructionMode);
  return (
    <div
      className={cn(
        "meeting-strip flex min-w-0 flex-wrap items-center gap-2.5 text-control",
        compact && "compact flex-1 gap-2 max-[640px]:gap-y-[5px]",
        detail && "gap-x-2 gap-y-1",
        className,
      )}
    >
      {days.length || !online ? (
        <div
          className={cn(
            "week-strip grid w-full max-w-59.5 shrink-0 grid-cols-[repeat(7,_minmax(0,_1fr))] gap-[3px]",
            detail && "w-[min(100%,11.75rem)] max-w-full gap-px",
            weekClassName,
          )}
          role="img"
          aria-label={
            days.length
              ? days.map((day) => FULL_DAYS[locale][day]).join(", ")
              : text(locale, "Days not posted", "上课日未公布")
          }
        >
          {DAYS[locale].map((label, i) => (
            <span
              key={i}
              className={cn(
                "day flex min-w-0 items-center justify-center leading-none",
                detail
                  ? "h-5 rounded-sm text-[12px] text-muted-foreground"
                  : "filter-match-count h-[25px] rounded-[4px] border border-border bg-secondary text-meta font-semibold text-muted-foreground",
                days.includes(i) &&
                  (detail
                    ? "active bg-accent font-semibold text-accent-foreground"
                    : "active border-primary bg-primary font-bold text-white shadow-[0_2px_5px_color-mix(in_srgb,_var(--primary)_15%,_transparent)]"),
              )}
              aria-hidden="true"
            >
              {label}
            </span>
          ))}
        </div>
      ) : null}
      <span
        className={cn(
          "meeting-time flex items-center gap-[5px] text-control leading-[1.4] font-semibold whitespace-nowrap text-primary tabular-nums max-[640px]:text-control",
          detail &&
            "order-first text-[13px] leading-[18px] font-semibold whitespace-normal text-foreground [&_svg]:text-muted-foreground",
          timeClassName,
        )}
      >
        {online ? (
          <Iconify
            className="[flex:0_0_auto] text-primary"
            iconify="lucide:monitor-play"
            size={13}
            aria-hidden="true"
          />
        ) : (
          <Iconify
            className="[flex:0_0_auto] text-primary"
            iconify="lucide:clock3"
            size={13}
            aria-hidden="true"
          />
        )}
        {meeting?.startTime
          ? `${meeting.startTime} – ${meeting.endTime ?? "?"}`
          : unpostedMeetingLabel(locale, instructionMode ?? "", meeting)}
      </span>
      {!compact && meeting?.location ? (
        <span className="meeting-location flex items-center gap-1.5 text-control leading-[1.4] font-semibold text-secondary-foreground max-[640px]:text-control max-[540px]:w-full">
          <Iconify
            className="text-primary"
            iconify="lucide:map-pin"
            size={13}
          />
          {meeting.location}
        </span>
      ) : null}
    </div>
  );
}

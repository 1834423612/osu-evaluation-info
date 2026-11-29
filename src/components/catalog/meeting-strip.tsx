import { cn } from "@/lib/utils";
import { Iconify } from "@/components/ui/icons";
import type { CatalogMeeting } from "@/lib/catalog/types";
import { isOnlineMeeting } from "@/lib/catalog/presentation";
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
  instructionMode,
  className,
  timeClassName,
  weekClassName,
}: {
  meeting?: CatalogMeeting;
  locale: Locale;
  compact?: boolean;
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
        compact
          ? "meeting-strip compact flex flex-wrap items-center gap-2.5 text-control [&.compact]:min-w-0 [&.compact]:[flex:1] [&.compact]:gap-2 max-[640px]:[&.compact]:flex-wrap max-[640px]:[&.compact]:gap-y-[5px]"
          : "meeting-strip flex flex-wrap items-center gap-2.5 text-control [&.compact]:min-w-0 [&.compact]:[flex:1] [&.compact]:gap-2 max-[640px]:[&.compact]:flex-wrap max-[640px]:[&.compact]:gap-y-[5px]",
        className,
      )}
    >
      {days.length || !online ? (
        <div
          className={cn(
            "week-strip grid w-full max-w-59.5 shrink-0 grid-cols-[repeat(7,_minmax(0,_1fr))] gap-[3px]",
            weekClassName,
          )}
          role="img"
          aria-label={
            days.length
              ? days.map((day) => FULL_DAYS[locale][day]).join(", ")
              : text(locale, "No scheduled meeting days", "无固定上课日期")
          }
        >
          {DAYS[locale].map((label, i) => (
            <span
              key={i}
              className={
                days.includes(i)
                  ? "day filter-match-count active flex h-[25px] w-auto min-w-0 items-center justify-center rounded-[4px] bg-secondary text-meta leading-[1] font-semibold text-muted-foreground [border:1px_solid_var(--line)] max-[600px]:text-meta max-[380px]:text-meta [&.active]:border-primary [&.active]:bg-primary [&.active]:font-bold [&.active]:text-white [&.active]:[box-shadow:0_2px_5px_color-mix(in_srgb,_var(--primary)_15%,_transparent)]"
                  : "day filter-match-count flex h-[25px] w-auto min-w-0 items-center justify-center rounded-[4px] bg-secondary text-meta leading-[1] font-semibold text-muted-foreground [border:1px_solid_var(--line)] max-[600px]:text-meta max-[380px]:text-meta [&.active]:border-primary [&.active]:bg-primary [&.active]:font-bold [&.active]:text-white [&.active]:[box-shadow:0_2px_5px_color-mix(in_srgb,_var(--primary)_15%,_transparent)]"
              }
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
          : online
            ? text(locale, "Online class", "线上课")
            : text(locale, "Time TBA", "时间待定")}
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

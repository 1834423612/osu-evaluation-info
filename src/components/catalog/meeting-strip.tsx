import { cn } from "@/lib/utils";
import { Iconify } from "@/components/ui/icons";
import type { CatalogMeeting } from "@/lib/catalog/types";
import {
  isOnlineMeeting,
  unpostedMeetingLabel,
} from "@/lib/catalog/presentation";
import { text, type Locale } from "@/lib/i18n";
const SHORT_DAYS = {
  en: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
  zh: ["一", "二", "三", "四", "五", "六", "日"],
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
  zh: ["星期一", "星期二", "星期三", "星期四", "星期五", "星期六", "星期日"],
};
export function WeekdayStrip({
  days,
  locale,
  className,
}: {
  days: readonly number[];
  locale: Locale;
  className?: string;
}) {
  const meetingDays = FULL_DAYS[locale].filter((_, day) => days.includes(day));
  return (
    <span
      role="img"
      aria-label={
        meetingDays.join(locale === "zh" ? "、" : ", ") ||
        text(locale, "Days not posted", "上课日未公布")
      }
      className={cn(
        "week-strip inline-grid max-w-full shrink-0 grid-cols-7 overflow-hidden rounded-sm border border-[#d9d1c5] bg-[#fffdf8] align-middle text-[0.75rem] leading-none text-muted-foreground",
        locale === "zh" ? "w-29" : "w-47",
        className,
      )}
    >
      {SHORT_DAYS[locale].map((label, day) => (
        <span
          key={label}
          aria-hidden="true"
          data-active={days.includes(day)}
          className="day inline-flex min-h-5 min-w-0 items-center justify-center border-[#d9d1c5] font-normal whitespace-nowrap not-first:border-l data-[active=true]:bg-[#413454] data-[active=true]:font-semibold data-[active=true]:text-white forced-colors:data-[active=true]:underline"
        >
          {label}
        </span>
      ))}
    </span>
  );
}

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
      {detail || days.length || !online ? (
        <WeekdayStrip days={days} locale={locale} className={weekClassName} />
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

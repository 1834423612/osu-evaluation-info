import { Iconify } from "@/components/ui/icons";
import { isOnlineMeeting } from "@/lib/catalog/presentation";
import type { CatalogSection } from "@/lib/catalog/types";
import { text, type Locale } from "@/lib/i18n";
import { MeetingStrip } from "./meeting-strip";

export function SectionMeetings({
  section,
  locale,
}: {
  section: CatalogSection;
  locale: Locale;
}) {
  if (!section.meetings.length)
    return (
      <MeetingStrip
        detail
        compact
        locale={locale}
        instructionMode={section.instructionMode}
        className="dw-meeting-strip"
        weekClassName="dw-week-strip"
        timeClassName="dw-meeting-time"
      />
    );

  const byDates = new Map<string, CatalogSection["meetings"]>();
  for (const meeting of section.meetings) {
    const range =
      meeting.startDate || meeting.endDate
        ? `${meeting.startDate || "—"} — ${meeting.endDate || "—"}`
        : text(locale, "Dates not posted", "日期待公布");
    const group = byDates.get(range);
    if (group) group.push(meeting);
    else byDates.set(range, [meeting]);
  }
  return Array.from(byDates, ([range, meetings]) => (
    <div key={range} role="group" aria-label={range} className="grid min-w-0 gap-2.5">
      <span className="dw-meeting-dates inline-flex items-center gap-1 text-[11px] text-muted-foreground">
        <Iconify iconify="lucide:calendar-days" size={12} />
        {range}
      </span>
      {meetings.map((meeting, index) => {
        const online = isOnlineMeeting(meeting, section.instructionMode);
        return (
          <div key={index} className="dw-meeting" data-section-meeting>
            <MeetingStrip
              detail
              compact
              meeting={meeting}
              locale={locale}
              instructionMode={section.instructionMode}
              className="dw-meeting-strip"
              weekClassName="dw-week-strip"
              timeClassName="dw-meeting-time"
            />
            <span
              className="dw-meeting-location dw-meeting-place"
              title={meeting.location || undefined}
            >
              <Iconify
                iconify={online ? "lucide:monitor" : "lucide:map-pin"}
                size={12}
              />
              {meeting.location ||
                (online
                  ? text(
                      locale,
                      "Online · Location not specified",
                      "线上 · 地点未指定",
                    )
                  : text(locale, "Location to be announced", "地点待公布"))}
            </span>
          </div>
        );
      })}
    </div>
  ));
}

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
  const meetings = section.meetings;
  const first = meetings[0];
  const commonDates =
    first &&
    (first.startDate || first.endDate) &&
    meetings.every(
      (meeting) =>
        meeting.startDate === first.startDate &&
        meeting.endDate === first.endDate,
    )
      ? `${first.startDate ?? "—"} — ${first.endDate ?? "—"}`
      : null;
  if (!first)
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
  return (
    <>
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
              {meeting.location && (
                <Iconify
                  iconify={online ? "lucide:monitor" : "lucide:map-pin"}
                  size={12}
                />
              )}
              {meeting.location ||
                (online
                  ? text(
                      locale,
                      "Online · Location not specified",
                      "线上 · 地点未指定",
                    )
                  : text(locale, "Location to be announced", "地点待公布"))}
            </span>
            {!commonDates && (
              <span className="dw-meeting-dates">
                {meeting.startDate || meeting.endDate
                  ? `${meeting.startDate ?? "—"} — ${meeting.endDate ?? "—"}`
                  : text(locale, "Dates not posted", "日期待公布")}
              </span>
            )}
          </div>
        );
      })}
      {commonDates && (
        <span className="dw-meeting-dates">
          <Iconify iconify="lucide:calendar-days" size={12} />
          {commonDates}
        </span>
      )}
    </>
  );
}

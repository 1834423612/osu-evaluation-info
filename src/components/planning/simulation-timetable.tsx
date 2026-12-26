"use client";
import { PlanningSurface } from "./planning-surface";
import { SimulationEventLabel } from "./simulation-event-label";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { Popover } from "radix-ui";
import {
  Iconify,
  MapPin,
  MonitorPlay,
  CircleHelp,
} from "@/components/ui/icons";
import type { CatalogCourse } from "@/lib/catalog/types";
import {
  conflictsForMeeting,
  type SimulationChoice,
  type SimulationConflict,
} from "@/lib/planning/simulation";
import {
  conflictLabel,
  ConflictLine,
  SeatBadge,
  simulationTime as timeLabel,
  type ReviewSection,
} from "./simulation-status";
import {
  timetableMeetings,
  timetableFrame,
  timetableLanes,
  type MeetingDelivery,
} from "@/lib/planning/timetable";
import { text, type Locale } from "@/lib/i18n";
import { SessionTimeline } from "@/components/calendar/session-timeline";
import { sessionWeeks } from "@/lib/calendar/session-weeks";
import { isNoClassDate, type AcademicDay } from "@/lib/calendar/academic";
import { simulationCourseColors } from "@/lib/planning/simulation-colors";
import {
  simulationAvailability,
  simulationAvailabilityLabel,
  simulationAvailabilityName,
} from "@/lib/planning/simulation-availability";

const deliveryIcons = {
  online: MonitorPlay,
  "in-person": MapPin,
  unknown: CircleHelp,
};
export function SimulationTimetable({
  choices,
  courses,
  conflicts,
  review,
  locale,
  academic = [],
  warnings = [],
  metrics,
  repair,
}: {
  metrics?: ReturnType<
    typeof import("@/lib/planning/meeting-calendar").meetingMetrics
  >;
  repair?: ReturnType<
    typeof import("@/lib/planning/simulation").simulateSchedule
  >["alternatives"][number]["repair"];
  choices: SimulationChoice[];
  courses: CatalogCourse[];
  conflicts: SimulationConflict[];
  review: ReviewSection;
  locale: Locale;
  academic?: AcademicDay[];
  warnings?: string[];
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [selectedWeek, setSelectedWeek] = useState("");
  const [agenda, setAgenda] = useState(false);
  const weeks = sessionWeeks(choices).weeks;
  const week = weeks.includes(selectedWeek) ? selectedWeek : "";
  const frame = useMemo(() => timetableFrame(courses), [courses]);
  // Keep the denominator fixed when the user cycles between sessions.
  const comparisonWeeks = useMemo(
    () =>
      sessionWeeks(
        courses.map((course) => ({
          key: course.id,
          sections: course.sections,
        })),
      ).weeks.length,
    [courses],
  );
  const dated = metrics && !metrics.daily.some((d) => d.estimated);
  const duration = frame.end - frame.start;
  const hours = Array.from(
    { length: Math.floor(duration / 60) + 1 },
    (_, i) => frame.start + i * 60,
  );
  const axis = useRef<HTMLDivElement | null>(null);
  const [axisHeight, setAxisHeight] = useState(0);
  useEffect(() => {
    const node = axis.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setAxisHeight(Math.floor(entry.contentRect.height));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const visibleHours = new Set([0, hours.length - 1]);
  // Reserve the full 20px label line and a 4px gap; endpoints stay anchored.
  const slots = Math.max(2, Math.floor(axisHeight / 24));
  const stride = Math.max(1, Math.ceil((hours.length - 1) / (slots - 1)));
  let previousTop = 0;
  for (let index = stride; index < hours.length - 1; index += stride) {
    const top = (axisHeight * (hours[index] - frame.start)) / duration - 10;
    if (top >= previousTop + 24 && top + 24 <= axisHeight - 20) {
      visibleHours.add(index);
      previousTop = top;
    }
  }
  const days =
    locale === "zh"
      ? ["周一", "周二", "周三", "周四", "周五", "周六", "周日"]
      : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const sections = new Map(
    choices.flatMap((choice) =>
      choice.sections.map(
        (section) => [`${choice.key}|${section.classNumber}`, section] as const,
      ),
    ),
  );
  const sectionFor = (meeting: { key: string; classNumber: string }) =>
    sections.get(`${meeting.key}|${meeting.classNumber}`)!;
  const meetings = timetableMeetings(choices);
  const dateForDay = (day: number) =>
    new Date(Date.parse(week + "T12:00:00Z") + day * 86400000)
      .toISOString()
      .slice(0, 10);
  const events = timetableLanes(
    meetings.flatMap((meeting) =>
      meeting.slots
        .filter((slot) => {
          if (!week) return true;
          const date = dateForDay(slot.day);
          return (
            (!meeting.startDate || date >= meeting.startDate) &&
            (!meeting.endDate || date <= meeting.endDate) &&
            !isNoClassDate(date, academic)
          );
        })
        .map((slot) => ({
          ...meeting,
          ...slot,
          id: `${meeting.id}|${slot.day}`,
        })),
    ),
  );
  const visibleConflicts = week
    ? conflicts.filter((item) => {
        const date = dateForDay(item.day);
        return (
          !isNoClassDate(date, academic) &&
          item.meetings.every(
            (m) => (!m.from || date >= m.from) && (!m.to || date <= m.to),
          )
        );
      })
    : conflicts;
  const unscheduled = meetings.filter(
    (meeting) =>
      !meeting.slots.length &&
      (!week ||
        ((!meeting.startDate || meeting.startDate <= dateForDay(6)) &&
          (!meeting.endDate || meeting.endDate >= week))),
  );
  const colors = simulationCourseColors(
    courses.map((course) => `${course.subject} ${course.catalogNumber}`),
  );
  const courseStyle = (key: string) =>
    ({ "--course-color": colors[key] }) as CSSProperties;
  const courseTitle = (key: string) =>
    courses.find(
      (course) => `${course.subject} ${course.catalogNumber}` === key,
    )?.title;
  const deliveryLabel = (delivery: MeetingDelivery) =>
    ({
      online: t("Online", "线上"),
      "in-person": t("In person", "线下"),
      unknown: t("TBA", "待定"),
    })[delivery];
  return (
    <div
      className="relative flex min-h-0 min-w-0 [flex:1] flex-col"
      data-simulation-timetable
      data-time-start={frame.start}
      data-time-end={frame.end}
    >
      <div className="mb-1 flex min-h-8 shrink-0 flex-wrap items-center justify-between gap-x-2 text-meta text-muted-foreground">
        <span>
          {timeLabel(frame.start)}–{timeLabel(frame.end)} · {t("ET", "美东")}
        </span>
        <button
          type="button"
          aria-pressed={agenda}
          onClick={() => setAgenda((value) => !value)}
          className="mr-auto inline-flex min-h-8 items-center gap-1 rounded-md px-2 font-medium text-foreground hover:bg-muted aria-pressed:bg-blue-50 aria-pressed:text-blue-900"
        >
          <Iconify
            iconify={agenda ? "lucide:check" : "lucide:list"}
            size={15}
          />
          {t("Agenda", "日程列表")}
        </button>
        <Popover.Root>
          <Popover.Trigger asChild>
            <button
              type="button"
              data-simulation-details-trigger
              className="group inline-flex min-h-8 min-w-0 cursor-pointer items-center gap-1 rounded-md px-1 py-1 text-meta font-medium text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary"
              aria-label={t("Teaching week details", "教学周与时间详情")}
            >
              <Iconify
                iconify="lucide:chevron-right"
                size={12}
                className="shrink-0 group-data-[state=open]:rotate-90"
              />
              {week || t("All weeks", "全部教学周")} · {t("Details", "详情")}
              {unscheduled.length
                ? ` · ${unscheduled.length} ${t("flexible/TBA", "门自主/待定")}`
                : warnings.length
                  ? ` · ${warnings.length}`
                  : ""}
            </button>
          </Popover.Trigger>
          <Popover.Portal>
            <PlanningSurface>
              <Popover.Content
                side="bottom"
                align="end"
                sideOffset={6}
                collisionPadding={12}

                aria-label={t("Teaching week details", "教学周与时间详情")}
                data-telemetry-private
                className="rr-block z-[8505] max-h-[min(500px,_var(--radix-popover-content-available-height))] w-[min(640px,_calc(100vw_-_32px))] [scrollbar-width:thin] overflow-auto overscroll-contain rounded-xl border border-border bg-card p-4 text-meta text-foreground shadow-lg"
              >
                <header className="mb-2 flex items-center justify-between gap-2 text-control">
                  <strong>
                    {t("Teaching week details", "教学周与时间详情")}
                  </strong>
                  <Popover.Close
                    className="grid size-9 place-items-center rounded-md hover:bg-muted"
                    aria-label={t("Close details", "关闭详情")}
                  >
                    <Iconify iconify="lucide:x" size={16} />
                  </Popover.Close>
                </header>
                {!!weeks.length && (
                  <ToggleGroup
                    type="single"
                    value={week ? "one" : "all"}
                    onValueChange={(next) => {
                      if (next === "one") setSelectedWeek(week || weeks[0]);
                      else if (next === "all") setSelectedWeek("");
                    }}
                    aria-label={t("Week selection", "教学周选择")}
                    size="sm"
                  >
                    <ToggleGroupItem value="all">
                      {t("All teaching weeks", "全部教学周")}
                    </ToggleGroupItem>
                    <ToggleGroupItem value="one">
                      {t("Choose a week", "查看某一周")}
                    </ToggleGroupItem>
                  </ToggleGroup>
                )}
                {!week && (
                  <p className="text-meta leading-[1.5]">
                    {t(
                      "All sessions shown together. Choose a week to check its dates.",
                      "当前汇总各课程时段，可选择某一周核对日期。",
                    )}
                  </p>
                )}
                {week && (
                  <SessionTimeline
                    choices={choices}
                    academic={academic}
                    selected={week}
                    onSelect={setSelectedWeek}
                    locale={locale}
                  />
                )}
                {week &&
                  academic
                    .filter(
                      (day) =>
                        day.noClasses &&
                        day.date <=
                          new Date(Date.parse(week) + 6 * 86400000)
                            .toISOString()
                            .slice(0, 10) &&
                        day.end >= week,
                    )
                    .map((day) => (
                      <p
                        className="text-meta leading-[1.5] [color:#a4352a]"
                        key={day.id}
                      >
                        {day.title} · {day.date} — {day.end}
                      </p>
                    ))}
                {metrics && metrics.daily.length > 0 && (
                  <div
                    className="my-2 grid gap-1 rounded-lg bg-muted p-2 text-meta tabular-nums"
                    aria-live="polite"
                  >
                    <strong>{t("Schedule workload", "课表负担")}</strong>
                    {dated && comparisonWeeks > 0 && (
                      <p>
                        {t(
                          `Weekly average over ${comparisonWeeks} weeks`,
                          `按共同的 ${comparisonWeeks} 周计算周均值`,
                        )}
                        {" · "}
                        {Math.round(
                          metrics.weekly.reduce(
                            (sum, w) => sum + w.minutes,
                            0,
                          ) / comparisonWeeks,
                        )}{" "}
                        {t("min", "分钟")}
                        {" · "}
                        {(metrics.campusDays / comparisonWeeks).toFixed(1)}{" "}
                        {t("days on campus", "天到校")}
                      </p>
                    )}
                    <p>
                      {t("Busiest week", "最忙一周")} · {metrics.peakMinutes}{" "}
                      {t("min", "分钟")} · {t("Longest gap", "最长空档")} ·{" "}
                      {metrics.longestGap} {t("min", "分钟")}
                    </p>
                    <p>
                      {t("Most campus days per week", "单周最多到校")} ·{" "}
                      {metrics.peakDays}
                      {t("", " 天")}
                    </p>
                    <p>
                      {t("No campus meetings", "固定无需到校")} ·{" "}
                      {metrics.freeWeekdays
                        .map(
                          (d) =>
                            t(
                              "Mon Tue Wed Thu Fri",
                              "周一 周二 周三 周四 周五",
                            ).split(" ")[d],
                        )
                        .join(" / ") || t("None confirmed", "尚未确认")}
                    </p>
                    {metrics.daily.some((d) => d.uncertain) && (
                      <p>
                        {t(
                          "Some locations need confirmation.",
                          "部分上课地点待确认。",
                        )}
                      </p>
                    )}
                    {dated && metrics.campusDays > 0 && (
                      <details>
                        <summary className="cursor-pointer font-medium">
                          {t(
                            "Campus dates and daily span",
                            "到校日期与每日在校跨度",
                          )}{" "}
                          · {metrics.campusDays}
                        </summary>
                        <ul className="grid max-h-32 gap-1 overflow-auto">
                          {metrics.daily
                            .filter((d) => d.onCampus)
                            .map((d) => (
                              <li key={d.date}>
                                {d.date} · {d.span} {t("min", "分钟")}
                              </li>
                            ))}
                        </ul>
                      </details>
                    )}
                    {repair && (
                      <p>
                        {t(
                          `Across ${repair.sample} options, ${repair.replaceable} sections have replacements and ${repair.locked} are locked.`,
                          `在这 ${repair.sample} 个方案中，${repair.replaceable} 个班次有替代选择，${repair.locked} 个已锁定。`,
                        )}{" "}
                        {repair.lowerBound &&
                          t(
                            "Other replacements may exist.",
                            "可能还有其他替代选择。",
                          )}
                      </p>
                    )}
                  </div>
                )}
                {!!warnings.length && (
                  <ul className="m-[8px_0] pl-4.5 leading-[1.6]">
                    {warnings.map((warning, i) => (
                      <li key={i}>{warning}</li>
                    ))}
                  </ul>
                )}
                {!!unscheduled.length && (
                  <section
                    aria-label={t("Unscheduled meeting times", "时间待定课程")}
                  >
                    <h4 className="mt-3 mb-1.5 text-card-title">
                      {t(
                        "Flexible study & unscheduled classes",
                        "自主学习与待定时间",
                      )}
                    </h4>
                    <p className="text-meta leading-[1.5]">
                      {t(
                        "Self-paced online classes have no fixed time. Check the published times for other TBA classes.",
                        "自主学习课程没有固定时间，其他待定班次仍需核对官方安排。",
                      )}
                    </p>
                    {unscheduled.map((meeting) => {
                      const Icon = deliveryIcons[meeting.delivery];
                      return (
                        <div
                          key={meeting.id}
                          className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-border py-2 text-meta"
                          data-availability={simulationAvailability(
                            sectionFor(meeting),
                          )}
                          style={courseStyle(meeting.key)}
                        >
                          <strong className="mr-auto flex flex-wrap items-center gap-[3px_6px] before:inline-block before:size-[9px] before:shrink-0 before:rounded-full before:bg-[var(--course-color,var(--primary))] before:content-['']">
                            {meeting.key}
                            <small className="basis-full text-meta font-normal text-muted-foreground">
                              {t("Section", "班次")} {meeting.section} ·{" "}
                              {meeting.component} · {meeting.session}
                            </small>
                          </strong>
                          <span
                            className="inline-flex items-center gap-1 text-meta [color:#256d61] [&[data-delivery='online']]:[color:#6a4d9d] [&[data-delivery='unknown']]:[color:#966817]"
                            data-delivery={meeting.delivery}
                          >
                            <Icon size={12} />
                            {meeting.selfPaced
                              ? t("Self-paced online", "线上自主学习")
                              : t("Time TBA", "时间待公布")}
                          </span>
                          <SeatBadge
                            section={sectionFor(meeting)}
                            locale={locale}
                            variant="detail"
                          />
                        </div>
                      );
                    })}
                  </section>
                )}
              </Popover.Content>
            </PlanningSurface>
          </Popover.Portal>
        </Popover.Root>
      </div>
      <div
        role="region"
        className={
          agenda
            ? "min-h-0 flex-1 [scrollbar-width:thin] space-y-4 overflow-y-auto overscroll-contain pt-2 pr-1 max-[600px]:flex-auto max-[600px]:overflow-visible"
            : "grid min-h-0 min-w-0 flex-1 grid-cols-[42px_repeat(var(--day-count),_minmax(0,_1fr))] grid-rows-[26px_minmax(0,_1fr)] max-[600px]:min-h-[calc(26px_+_var(--time-hours)*44px)] max-[600px]:[grid-template-columns:var(--simulation-columns)]"
        }
        style={
          {
            "--day-count": frame.days,
            // Give adjacent collision lanes room to retain both their course numbers and status indicators on phones.
            "--simulation-columns":
              "42px " +
              Array.from({ length: frame.days }, (_, day) => {
                const size = Math.max(
                  1,
                  ...events
                    .filter((event) => event.day === day)
                    .map((event) => event.lanes),
                );
                return "minmax(0," + size + "fr)";
              }).join(" "),
            "--time-hours": duration / 60,
          } as CSSProperties
        }
        aria-label={
          agenda
            ? t("Class agenda", "课程日程列表")
            : t("Week at a glance", "一周课程概览")
        }
      >
        {!agenda && <div aria-hidden="true" />}
        {!agenda &&
          days.slice(0, frame.days).map((day) => (
            <strong
              className="flex items-center justify-center border-b border-border bg-muted/60 text-meta font-semibold text-foreground"
              key={day}
            >
              {day}
            </strong>
          ))}
        <div
          ref={axis}
          className={agenda ? "hidden" : "relative min-h-0"}
          aria-hidden="true"
        >
          {hours.map((hour, i) => (
            <span
              className={cn(
                "absolute right-[5px] [transform:translateY(-50%)] text-meta leading-normal text-muted-foreground tabular-nums data-[edge=first]:[transform:none] data-[edge=last]:[transform:none]",
                !visibleHours.has(i) && "hidden",
              )}
              data-axis-tick
              key={hour}
              style={
                i === hours.length - 1
                  ? { bottom: 0 }
                  : { top: `${((hour - frame.start) / duration) * 100}%` }
              }
              data-edge={
                i === 0 ? "first" : i === hours.length - 1 ? "last" : undefined
              }
              data-minor={i % 2 === 1}
            >
              {timeLabel(hour)}
            </span>
          ))}
        </div>
        {agenda && !events.length && (
          <p className="py-3 text-control text-muted-foreground">
            {t(
              "No timed classes for this view.",
              "当前范围没有已定时间的课程。",
            )}
          </p>
        )}
        {days.slice(0, frame.days).map((day, index) => (
          <div
            className={
              agenda
                ? "grid gap-1.5 empty:hidden"
                : "relative min-h-0 min-w-0 [background-image:linear-gradient(var(--line)_1px,_transparent_1px)] [background-size:100%_calc(100%_/_var(--time-hours))] [border-bottom:1px_solid_var(--line)] [border-left:1px_solid_var(--line)] [&:last-child]:[border-right:1px_solid_var(--line)]"
            }
            key={day}
            aria-label={day}
          >
            {agenda && events.some((e) => e.day === index) && (
              <h4 className="text-control font-semibold">
                {day}
                {week && " · " + dateForDay(index)}
              </h4>
            )}
            {events
              .filter((event) => event.day === index)
              .map((event) => {
                const state = simulationAvailability(sectionFor(event));
                const enrollment = simulationAvailabilityLabel(
                  sectionFor(event),
                  locale,
                );
                const clashes = conflictsForMeeting(visibleConflicts, event);
                const issue = clashes.length > 0;
                const label = [
                  `${enrollment} · ${event.key} · ${day} ${timeLabel(event.start)}–${timeLabel(event.end)} · ${deliveryLabel(event.delivery)} · ${courseTitle(event.key) ?? ""} · ${event.location ?? ""} · ${event.section} ${event.session} ${event.sessionDates}`,
                  ...clashes.map(
                    (conflict) =>
                      conflictLabel(conflict, locale) +
                      " · " +
                      conflict.meetings
                        .map((m) => m.key + " " + m.section)
                        .join(" / "),
                  ),
                ].join(" · ");
                return (
                  <Popover.Root key={event.id}>
                    <Popover.Trigger asChild>
                      <button
                        type="button"
                        className={cn(
                          "min-w-0 cursor-pointer rounded-md border text-left text-foreground hover:z-[1] hover:outline hover:outline-current focus-visible:z-[2] focus-visible:outline-2 focus-visible:outline-primary data-[state=open]:z-[2] data-[state=open]:outline-2 data-[state=open]:outline-primary",
                          agenda
                            ? "relative block w-full p-3 wrap-anywhere"
                            : "absolute block min-h-0.5 overflow-hidden p-0",
                          event.delivery === "online" && "border-dashed",
                          issue
                            ? "border-destructive bg-[#ffe9e6] [background-image:repeating-linear-gradient(-45deg,transparent_0_4px,rgb(180_35_60_/_0.09)_4px_6px)] text-[#922538]"
                            : state === "full"
                              ? "border-[#bf7624] bg-[#ffedce] text-[#81440a]"
                              : state === "waitlist"
                                ? "border-[#8064b0] bg-[#eeeafa] text-[#59388d]"
                                : state === "unknown"
                                  ? "border-dashed border-[#62758d] bg-[#e9eff5] text-[#425670]"
                                  : "border-[var(--course-color)] [background:color-mix(in_srgb,_var(--course-color)_15%,_var(--surface))]",
                        )}
                        style={
                          agenda
                            ? courseStyle(event.key)
                            : {
                                ...courseStyle(event.key),
                                top: `${((event.start - frame.start) / duration) * 100}%`,
                                height: `${((event.end - event.start) / duration) * 100}%`,
                                left: `calc(${(event.lane / event.lanes) * 100}% + 2px)`,
                                width: `calc(${100 / event.lanes}% - 4px)`,
                              }
                        }
                        data-simulation-event
                        data-delivery={event.delivery}
                        data-availability={state}
                        data-conflict={issue}
                        data-short={event.end - event.start < 60}
                        data-narrow={event.lanes > 1}
                        aria-label={label}
                        title={label}
                      >
                        {agenda ? (
                          <span className="flex w-full flex-wrap items-center gap-x-3 gap-y-1">
                            <span className="flex min-w-0 flex-1 basis-48 flex-col gap-1">
                              <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-control font-semibold">
                                {issue && (
                                  <Iconify
                                    iconify="lucide:alert-triangle"
                                    size={14}
                                  />
                                )}
                                <span>{event.key}</span>
                                <span className="text-meta font-medium tabular-nums">
                                  {timeLabel(event.start)}–
                                  {timeLabel(event.end)}
                                </span>
                              </span>
                              <span className="text-control">
                                {courseTitle(event.key)}
                              </span>
                              <span className="text-meta">
                                {event.component} · {event.section} ·{" "}
                                {event.location ||
                                  deliveryLabel(event.delivery)}
                              </span>
                              {!week && event.sessionDates && (
                                <span className="text-meta tabular-nums">
                                  {event.sessionDates}
                                </span>
                              )}
                            </span>
                            <SeatBadge
                              section={sectionFor(event)}
                              locale={locale}
                            />
                          </span>
                        ) : (
                          <SimulationEventLabel
                            section={sectionFor(event)}
                            locale={locale}
                            conflict={issue}
                            code={event.key}
                            start={timeLabel(event.start)}
                            end={timeLabel(event.end)}
                            title={courseTitle(event.key) ?? ""}
                            location={
                              event.location || deliveryLabel(event.delivery)
                            }
                          />
                        )}
                      </button>
                    </Popover.Trigger>
                    <Popover.Portal>
                      <PlanningSurface>
                        <Popover.Content
                          side="top"
                          align="start"
                          sideOffset={5}
                          collisionPadding={10}
                          data-telemetry-private
                          className="rr-block z-[8505] grid max-h-[min(var(--detail-limit),var(--radix-popover-content-available-height))] w-[min(350px,calc(100vw-24px))] gap-2 overflow-auto overscroll-contain rounded-xl border border-border bg-card p-4 text-meta wrap-anywhere text-foreground shadow-lg [&>span]:flex [&>span]:items-center [&>span]:gap-1.5"
                          style={
                            {
                              ...courseStyle(event.key),
                              // The portal measures viewport space, not the grid.
                              // Keep the opposite half of a compressed day reachable.
                              "--detail-limit":
                                agenda || !axisHeight
                                  ? "440px"
                                  : `clamp(160px, ${Math.floor(axisHeight / 2)}px, 440px)`,
                            } as CSSProperties
                          }
                          aria-label={t(
                            "Selected class details",
                            "所选课程详情",
                          )}
                        >
                          <Popover.Close
                            type="button"
                            className="absolute top-1 right-1 grid size-9 place-items-center rounded-md hover:bg-muted"
                            data-simulation-close
                            aria-label={t(
                              "Close class details",
                              "关闭课程详情",
                            )}
                          >
                            <Iconify iconify="lucide:x" size={14} />
                          </Popover.Close>
                          <strong className="flex items-center gap-2 pe-7 text-card-title font-semibold">
                            <i
                              className="size-2.5 shrink-0 rounded-sm bg-[var(--course-color)]"
                              aria-hidden="true"
                            />
                            {event.key} · {t("Section", "班次")} {event.section}
                          </strong>
                          <p className="border-b border-border pb-2 text-control text-muted-foreground">
                            {courseTitle(event.key)}
                          </p>
                          {issue && (
                            <div className="divide-y divide-destructive/15 rounded-md bg-[#fff2ef] px-2 py-1">
                              {clashes.map((conflict, i) => (
                                <ConflictLine
                                  key={i}
                                  conflict={conflict}
                                  locale={locale}
                                />
                              ))}
                            </div>
                          )}
                          <SeatBadge
                            section={sectionFor(event)}
                            locale={locale}
                            variant="detail"
                          />
                          <span>
                            <Iconify iconify="lucide:clock3" size={13} />
                            {day} {timeLabel(event.start)}–
                            {timeLabel(event.end)}
                          </span>
                          <span>
                            {event.delivery === "online" ? (
                              <MonitorPlay size={13} />
                            ) : (
                              <MapPin size={13} />
                            )}
                            {event.delivery === "online"
                              ? deliveryLabel(event.delivery)
                              : event.location ||
                                t("Location TBA", "地点待公布")}
                          </span>
                          <small className="border-t border-border pt-2 text-meta leading-relaxed text-muted-foreground">
                            {event.component} · #{event.classNumber} ·{" "}
                            {event.session} · {event.sessionDates}
                          </small>
                        </Popover.Content>
                      </PlanningSurface>
                    </Popover.Portal>
                  </Popover.Root>
                );
              })}
          </div>
        ))}
      </div>
      <div
        className="mt-2 flex max-h-24 shrink-0 [scrollbar-width:thin] flex-wrap items-center gap-x-3 gap-y-1 overflow-auto overscroll-contain text-meta text-foreground max-[600px]:grid max-[600px]:max-h-none max-[600px]:grid-cols-[repeat(auto-fit,minmax(min(100%,145px),1fr))] max-[600px]:overflow-visible"
        aria-label={t("Course colors", "课程颜色")}
      >
        {choices.map((choice) => {
          const affected = visibleConflicts.filter((item) =>
            item.meetings.some((m) => m.key === choice.key),
          );
          const states = new Map(
            choice.sections.map((s) => [
              simulationAvailabilityName(s, locale),
              s,
            ]),
          );
          const primary =
            choice.sections.find((s) =>
              affected.some((conflict) =>
                conflict.meetings.some(
                  (m) =>
                    m.key === choice.key && m.classNumber === s.classNumber,
                ),
              ),
            ) ??
            choice.sections.find((s) => simulationAvailability(s) !== "open") ??
            choice.sections[0];
          if (!primary) return null;
          const state = simulationAvailability(primary);
          return (
            <span
              key={choice.key}
              className="inline-flex min-w-0 flex-wrap items-center gap-1"
              style={courseStyle(choice.key)}
              data-availability={state}
              title={choice.sections
                .map(
                  (section) =>
                    `${section.section} · ${simulationAvailabilityLabel(section, locale)}`,
                )
                .join(" · ")}
            >
              <button
                type="button"
                className="inline-flex min-h-7 cursor-pointer items-center gap-1.5 rounded-sm text-left font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-primary"
                aria-label={t("Change section for ", "调整班次 ") + choice.key}
                onClick={() => review(choice.key, primary.classNumber)}
              >
                <i
                  aria-hidden="true"
                  className="size-2 shrink-0 rounded-sm bg-[var(--course-color)]"
                />
                {choice.key}
                {affected.length > 0 && (
                  <Iconify
                    iconify="lucide:alert-triangle"
                    size={14}
                    className="text-destructive"
                  />
                )}
              </button>
              {[...states].map(([name, section]) =>
                simulationAvailability(section) !== "open" ? (
                  <SeatBadge key={name} section={section} locale={locale} />
                ) : null,
              )}
            </span>
          );
        })}
      </div>
    </div>
  );
}

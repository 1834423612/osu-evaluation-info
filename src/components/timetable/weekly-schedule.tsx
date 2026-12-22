import { useState } from "react";
import { Iconify } from "@/components/ui/icons";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { Button } from "@/components/ui/button";
import { text, type Locale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { Timetable, TimetableSection } from "@/lib/calendar/timetable";
import {
  courseInk,
  clockTime,
  timeSlot,
  weekdayNames,
  type Week,
  type Block,
} from "@/lib/timetable/week";
import { newYorkDate } from "@/lib/calendar/dates";
import { creditAmount, creditNote } from "@/lib/timetable/credits";

type View = { table: Timetable; week: Week; locale: Locale; busyOnly: boolean };
function meetingPlace(
  m: TimetableSection,
  t: (a: string, b: string) => string,
) {
  return m.online ? t("Online", "线上") : m.location;
}
function tagColor([, color, backgroundColor]: string[]) {
  return { color, backgroundColor };
}
function courseTitle(table: Timetable, m: TimetableSection) {
  return table.courses.find((c) => c.code === m.code && c.campus === m.campus)
    ?.title;
}

export function WeeklySchedule(props: View) {
  const { table, week, locale, busyOnly } = props;
  const t = (a: string, b: string) => text(locale, a, b);
  const [detail, inspect] = useState<Block | null>(null);
  const today = newYorkDate(),
    names = weekdayNames(locale);
  const [list, setList] = useState(false);
  const blocks = week.meetings;
  const record = (m: Block) =>
    table.courses.find((c) => c.code === m.code && c.campus === m.campus);
  const getLabel = (m: Block) =>
    m.code
      ? m.code +
        (record(m)?.registered === false ? t(" · Planned", " · 预排") : "")
      : t("Busy", "忙碌");
  const selected = detail ? record(detail) : undefined;
  const min = week.start,
    end = week.end;
  const scale = (end - min > 780 ? 47 : 60) / 60;
  const rows = (end - min) / 60;
  const dayList = week.dates.slice(0, week.days);
  const onlyOnline = table.unscheduled.length > 0 && !table.meetings.length;
  const height = (end - min) * scale;
  const options = [
    { value: false, label: t("Week", "周表"), icon: "lucide:calendar-days" },
    { value: true, label: t("List", "按天"), icon: "lucide:list" },
  ];
  return (
    <section
      aria-label={t("Weekly schedule", "每周课表")}
      className="min-w-0 self-start overflow-hidden rounded-xl border border-slate-200 bg-white"
    >
      <div className="flex flex-wrap items-center justify-between gap-1 border-b border-slate-200 bg-[#f5f7f8] px-3 py-1">
        <div
          className="flex flex-wrap items-baseline gap-x-1.5 text-meta text-muted-foreground"
          aria-live="polite"
        >
          <strong className="text-control font-semibold text-foreground">
            {blocks.length}{" "}
            {busyOnly
              ? t("blocks", "段时间")
              : t(blocks.length === 1 ? "meeting" : "meetings", "次课")}
          </strong>
          <span className="max-[460px]:hidden">
            · {t("Eastern time", "美东时间")}
          </span>
          <span className="min-[461px]:hidden">· {t("ET", "美东")}</span>
        </div>
        <div
          role="group"
          aria-label={t("Layout", "显示方式")}
          className="flex rounded-lg bg-slate-200/70 p-0.5"
        >
          {options.map(({ value, label, icon }) => (
            <Button
              key={label}
              type="button"
              variant="ghost"
              size="sm"
              aria-pressed={list === value}
              onClick={() => setList(value)}
              className="h-8 gap-1 rounded-md px-2 text-meta text-muted-foreground aria-pressed:bg-white aria-pressed:text-foreground aria-pressed:shadow-sm"
            >
              <Iconify
                iconify={icon}
                size={15}
                className="max-[390px]:hidden"
              />
              {label}
            </Button>
          ))}
        </div>
      </div>
      {!blocks.length ? (
        <div className="mx-auto grid max-w-md justify-items-center gap-2 px-4 py-12 text-center">
          <Iconify
            iconify={
              onlyOnline ? "lucide:laptop-minimal" : "lucide:calendar-days"
            }
            size={35}
            className="text-teal-700"
          />
          <h2 className="font-semibold">
            {t("No timed classes this week", "本周没有定时课程")}
          </h2>
        </div>
      ) : list ? (
        <div data-week-list className="grid divide-y divide-border">
          {dayList.map((d, day) => {
            const entries = blocks.filter((m) => m.day === day);
            return (
              <section
                key={d}
                className="grid grid-cols-[3.25rem_minmax(0,1fr)] gap-1 px-3 py-3 sm:grid-cols-[5rem_minmax(0,1fr)] sm:px-5"
              >
                <h3 className="grid content-start text-meta text-muted-foreground">
                  {names[day]}{" "}
                  <span className="text-card-title font-semibold text-foreground tabular-nums">
                    {+d.slice(-2)}
                  </span>
                </h3>
                <div className="grid min-w-0 gap-1.5">
                  {entries.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 rounded-xl px-3 py-2 text-left hover:brightness-95"
                      onClick={() => inspect(m)}
                      style={tagColor(courseInk(table, m.code, m.campus))}
                    >
                      <span className="text-meta font-semibold tabular-nums">
                        {timeSlot(m)}
                      </span>
                      <span className="text-control font-semibold">
                        {getLabel(m)}
                      </span>
                      <span className="min-w-0 text-meta wrap-anywhere">
                        {[courseTitle(table, m), meetingPlace(m, t)]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </button>
                  ))}
                  {!entries.length && (
                    <span className="self-center text-meta text-muted-foreground">
                      {week.closed[day]
                        ? t("No classes · OSU", "学校停课")
                        : t("Free", "空闲")}
                    </span>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="relative">
          <div
            data-week-grid
            className="grid min-w-0 grid-cols-[2.35rem_minmax(0,1fr)] overflow-x-auto overscroll-x-contain sm:grid-cols-[3.5rem_minmax(0,1fr)]"
            style={{
              gridTemplateColumns:
                "clamp(35px,5vw,56px) repeat(" +
                week.days +
                ",minmax(" +
                (week.days === 7 ? 58 : 47) +
                "px,1fr))",
            }}
          >
            <div className="sticky left-0 z-10 grid border-b border-slate-200 bg-white text-center text-meta text-slate-500">
              <Iconify iconify="lucide:clock3" size={16} className="m-auto" />
            </div>
            {dayList.map((date, d) => (
              <div
                key={date}
                className={cn(
                  "flex min-h-12 flex-col items-center justify-center border-r border-b border-slate-200 bg-[#fbfcfc] px-0.5 text-meta font-semibold text-slate-700 sm:min-h-10 sm:flex-row sm:gap-1",
                  date === today && "bg-rose-50 text-primary",
                )}
              >
                {names[d]}
                <span
                  className={cn(
                    "grid size-6 place-items-center rounded-full text-control font-semibold text-foreground tabular-nums",
                    date === today && "bg-primary text-white",
                  )}
                >
                  {Number(date.slice(-2))}
                </span>
              </div>
            ))}
            <div
              className="sticky left-0 z-10 border-r border-slate-200 bg-white"
              style={{ height }}
            >
              {Array.from({ length: rows }, (_, i) => (
                <span
                  key={i}
                  className="absolute inset-x-0 pt-1 text-center text-[0.6875rem] text-slate-500 tabular-nums sm:text-meta"
                  style={{ top: i * 60 * scale }}
                >
                  {clockTime(min + i * 60)}
                </span>
              ))}
            </div>
            {dayList.map((date, d) => (
              <div
                key={date}
                data-day={date}
                className={cn(
                  "relative border-r border-slate-200 last:border-r-0",
                  d % 2 === 1 && "bg-[#fcfdfd]",
                  date === today && "bg-[#fffaf8]",
                  week.closed[d] && "bg-[#f7f5f1]",
                )}
                style={{ height }}
              >
                {Array.from({ length: rows }, (_, i) => (
                  <div
                    key={i}
                    className="border-b border-[#e9edf0]"
                    style={{ height: 60 * scale }}
                  ></div>
                ))}
                {week.closed[d] && (
                  <span className="absolute inset-x-1 top-2 text-center text-meta font-medium text-stone-600">
                    {t("No classes", "停课")}
                  </span>
                )}
                {blocks
                  .filter((m) => m.day === d)
                  .map((m) => {
                    const ink = courseInk(table, m.code, m.campus),
                      h = (m.end - m.start) * scale;
                    const where = meetingPlace(m, t);
                    const label = [getLabel(m), names[d], timeSlot(m), where]
                      .filter(Boolean)
                      .join(" · ");
                    const tight = m.lanes > 1;
                    return (
                      <button
                        key={m.id}
                        data-meeting={m.code || "busy"}
                        data-planned={
                          record(m)?.registered === false || undefined
                        }
                        type="button"
                        aria-label={label}
                        onClick={() => inspect(m)}
                        style={{
                          ...tagColor(ink),
                          borderColor: ink[0],
                          top: (m.start - min) * scale + 1,
                          left: "calc(" + (100 * m.lane) / m.lanes + "% + 1px)",
                          width: "calc(" + 100 / m.lanes + "% - 2px)",
                          height: Math.max(4, h - 2),
                        }}
                        className={cn(
                          "@container absolute flex cursor-pointer flex-col justify-center gap-0.5 overflow-hidden rounded-md border-l-[3px] px-0.5 text-left outline-offset-1 transition-[filter] hover:brightness-95 focus-visible:z-20 focus-visible:outline-2 sm:px-1.5 lg:px-2",
                          tight && "sm:px-1 lg:px-1",
                          record(m)?.registered === false &&
                            "border border-dashed",
                        )}
                      >
                        {m.code && h >= 50 && (
                          <span className="w-full truncate text-center text-[0.625rem] leading-tight font-semibold tracking-tight @min-[52px]:text-[0.6875rem] @min-[94px]:hidden">
                            {m.code.split(" ")[0]}
                          </span>
                        )}
                        {h >= 17 && (
                          <span className="block w-full truncate text-center text-[0.6875rem] leading-tight font-bold tracking-tight @min-[56px]:text-meta @min-[94px]:text-left @min-[94px]:text-[0.875rem]">
                            <span className="@min-[94px]:hidden">
                              {m.code?.split(" ").at(-1) || t("Busy", "忙")}
                            </span>
                            <span className="hidden @min-[94px]:inline">
                              {getLabel(m)}
                            </span>
                          </span>
                        )}
                        {h >= 37 && (
                          <span className="block w-full truncate text-center text-[0.6875rem] leading-tight tabular-nums @min-[94px]:text-left @min-[94px]:text-[0.75rem]">
                            <span className="@min-[94px]:hidden">
                              {clockTime(m.start)}
                            </span>
                            <span className="hidden @min-[94px]:inline">
                              {timeSlot(m)}
                            </span>
                          </span>
                        )}
                        {where && h >= 54 && (
                          <span className="hidden w-full truncate text-[0.75rem] leading-tight @min-[94px]:block">
                            {where}
                          </span>
                        )}
                      </button>
                    );
                  })}
              </div>
            ))}
          </div>
        </div>
      )}
      <WorkspaceDialog
        open={!!detail}
        onOpenChange={(v) => {
          if (!v) inspect(null);
        }}
        title={detail ? getLabel(detail) : t("Class", "课程")}
        description={
          detail
            ? [
                names[detail.day],
                detail.date,
                timeSlot(detail),
                t("Eastern time", "美东时间"),
              ].join(" · ")
            : ""
        }
        closeLabel={t("Close", "关闭")}
        detectFormChanges={false}
      >
        {detail && (
          <div className="space-y-3 text-control">
            {!busyOnly && (
              <h3
                className="border-l-[3px] pl-2 text-card-title font-semibold"
                style={{
                  borderColor: courseInk(table, detail.code, detail.campus)[0],
                }}
              >
                {courseTitle(table, detail)}
              </h3>
            )}
            {[
              selected?.registered !== undefined &&
                [
                  creditAmount(selected) &&
                    creditAmount(selected) + t(" cr", " 学分"),
                  creditNote(selected, locale),
                ]
                  .filter(Boolean)
                  .join(" · "),
              meetingPlace(detail, t),
              [
                detail.campus,
                detail.component,
                detail.section,
                detail.classNumber && "#" + detail.classNumber,
              ]
                .filter(Boolean)
                .join(" · "),
              detail.instructors.join(", "),
              detail.session,
            ]
              .filter(Boolean)
              .map((x, i) => (
                <p key={i} className="wrap-anywhere">
                  {x}
                </p>
              ))}
            <Button
              variant="outline"
              className="w-full"
              onClick={() => inspect(null)}
            >
              {t("Done", "完成")}
            </Button>
          </div>
        )}
      </WorkspaceDialog>
    </section>
  );
}
